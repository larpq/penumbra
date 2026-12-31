import { beat, type Hit } from "./beat";
import { drawTo, free, Program, target, type GL, type Target } from "./gl";
import { GAP, read, type Reel } from "./reel";
import { Spring } from "./rig";
import { clamp } from "./scene";
import { COPY, FEET, Paper, PUT, upload, type Figure } from "./singer";
import type { Sheet } from "./things/common";

/** The same, but on the app: it keeps off writing and goes behind the dock and menus. */
const ON_APP = `in vec2 vT; uniform sampler2D uArt, uMask; uniform vec2 uRes; uniform float uOn; out vec4 o; void main() { vec3 m = texture(uMask, gl_FragCoord.xy / uRes).rgb; o = texture(uArt, vT) * uOn * (1. - m.b) * (1. - .85 * m.g); }`;

/** How a flat picture is bent: angles in radians, sizes as parts of its own size. */
export type Pose = {
  x: number; // between its feet
  y: number;
  w: number;
  h: number;
  /** leans over, more towards the top */
  lean: number;
  /** a wave that runs up through it */
  wave: number;
  /** pressed flat, or pulled long if it's less than 0 */
  squash: number;
  /** turned around itself, like a cardboard figure */
  turn: number;
  /** -1..1, the side that's nearer to you */
  yaw: number;
};
const [ACROSS, UP] = [6, 14];

/** Somebody's own picture, still or moving, cut out and ready to be bent. */
export class Puppet {
  ready = false;
  /** width of its picture for a height of 1 */
  shape = 1;
  private art: { tex: WebGLTexture };
  private reel: Reel | null = null;
  private at = 0;
  private paint: Program;
  private place: Program;
  private paper: Paper;

  constructor(private gl: GL, readonly blob: Blob, private onReady = () => {}) {
    this.paint = new Program(gl, COPY, PUT);
    this.place = new Program(gl, ON_APP, PUT);
    this.paper = new Paper(gl, 6 * ACROSS * UP);
    this.art = { tex: gl.createTexture()! };
    read(blob).then((reel) => {
      if (gl.isContextLost()) return;
      upload(gl, this.art.tex, reel.sheet);
      this.reel = reel;
      this.shape = reel.w / reel.h;
      this.ready = true;
      this.onReady();
    }, (e) => console.warn("that picture can't be shown:", e));
  }

  /** A moving picture goes along with the music: slower when it's quiet, and every kick pushes it on. */
  step(dt: number) {
    const long = this.reel?.ends.at(-1) ?? 1;
    this.at = (this.at + dt * (0.6 + 0.7 * beat.energy + 1.5 * beat.kick * beat.energy)) % long;
  }

  /** `frame`: the part of the world that's on the canvas or target. `app`: it's drawn right on the app, this much of it. */
  draw(p: Pose, frame: ArrayLike<number>, app?: Sheet, on = 1) {
    const { gl, reel, paper } = this;
    if (!reel) return;
    const i = Math.max(0, reel.ends.findIndex((e) => this.at < e));
    const [cw, ch] = [reel.w + 2 * GAP, reel.h + 2 * GAP];
    const { width: W, height: H } = reel.sheet;
    const u = ((i % reel.cols) * cw + GAP) / W;
    const v = (Math.floor(i / reel.cols) * ch + GAP) / H;
    const step = (p.h * (1 - p.squash)) / UP;
    const side = Math.cos(p.turn);
    let [x, y] = [p.x, p.y];
    let below: number[][] = [];
    for (let j = 0; j <= UP; j++) {
      const k = j / UP;
      const a = p.lean * (0.25 + 1.1 * k) + p.wave * Math.sin(k * 3.4) * k;
      if (j) (x += Math.sin(a) * step), (y -= Math.cos(a) * step);
      const wide = p.w * side * (1 + p.squash * (0.55 + 0.5 * Math.sin(Math.PI * k)));
      const row = Array.from({ length: ACROSS + 1 }, (_, n) => {
        const c = n / ACROSS - 0.5;
        const d = (c + 0.1 * p.yaw * (0.25 - c * c) * 4 * k) * wide;
        return [x + Math.cos(a) * d, y + Math.sin(a) * d, u + ((c + 0.5) * reel.w) / W, v + ((1 - k) * reel.h) / H];
      });
      for (let n = 0; n < ACROSS && j; n++) paper.quad([row[n], row[n + 1], below[n], below[n + 1]]);
      below = row;
    }
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (app) this.place.use({ uArt: this.art, uFrame: frame, uMask: app.mask, uRes: app.res, uOn: on });
    else this.paint.use({ uArt: this.art, uFrame: frame });
    paper.draw();
  }

  destroy() {
    this.gl.deleteTexture(this.art.tex);
  }
}

/** It dances where the singer would. */
export class Guest implements Figure {
  picture: Target | null = null;
  frame = { x: 20, y: 30, w: 1160, h: 1260 };
  face = { x: 445, y: 175, w: 310, h: 430 };
  body = { x: 440, y: 620, w: 320, h: 420 };
  hair = this.body;
  private puppet: Puppet;
  private pose: Pose = { x: 600, y: FEET, w: 700, h: 1000, lean: 0, wave: 0, squash: 0, turn: 0, yaw: 0 };
  private s = { lean: new Spring(1.9, 0.4), wave: new Spring(1.3, 0.34), squash: new Spring(3, 0.34), hop: new Spring(2.4, 0.5), turn: new Spring(0.8, 0.8), yaw: new Spring(1.5, 0.7) };
  private side = 1;
  private spin = 0;

  constructor(private gl: GL, readonly blob: Blob) {
    this.puppet = new Puppet(gl, blob, () => {
      const h = Math.min(1040, 940 / this.puppet.shape);
      const w = h * this.puppet.shape;
      Object.assign(this.pose, { w, h });
      this.body = this.hair = { x: 600 - w / 2, y: FEET - h, w, h };
      this.face = { x: 600 - w * 0.36, y: FEET - h, w: w * 0.72, h: h * 0.52 };
    });
  }
  get ready() {
    return this.puppet.ready;
  }

  size(scale: number) {
    const [w, h] = [Math.round(this.frame.w * scale), Math.round(this.frame.h * scale)];
    if (this.picture && Math.abs(this.picture.w - w) < 3) return;
    if (this.picture) free(this.gl, this.picture);
    this.picture = target(this.gl, w, h, this.gl.RGBA8, true, true);
  }

  hit(what: Hit, k: number) {
    const { s } = this;
    if (what === "kick" && k > 0.18) (this.side = -this.side), s.squash.hit(0.1 * k), s.hop.hit(-16 * k);
    if (what === "clap") s.wave.hit(0.12 * k * this.side);
    if (what === "drop") (this.spin += 2 * Math.PI), s.hop.hit(-95), s.squash.hit(-0.16);
  }

  step(dt: number, t: number, gaze: ArrayLike<number>) {
    const { s, side, pose } = this;
    const wild = clamp(beat.energy * 1.3 - 0.2);
    s.lean.step(dt, side * (0.035 + 0.06 * wild));
    s.wave.step(dt, 0.03 * Math.sin(t * 1.4));
    s.squash.step(dt, 0.012 * Math.sin(t * 2.3));
    s.hop.step(dt);
    s.turn.step(dt, this.spin);
    s.yaw.step(dt, gaze[0]);
    this.puppet.step(dt);
    Object.assign(pose, { y: FEET + Math.min(0, s.hop.x), lean: s.lean.x + 0.02 * gaze[0], wave: s.wave.x, squash: clamp(s.squash.x, -0.2, 0.25), turn: s.turn.x, yaw: s.yaw.x });
  }

  draw() {
    const { gl, picture, frame: f } = this;
    if (!picture || !this.ready) return;
    drawTo(gl, picture, true);
    this.puppet.draw(this.pose, [f.x, f.y, f.w, f.h]);
    gl.bindTexture(gl.TEXTURE_2D, picture.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  destroy() {
    this.puppet.destroy();
    if (this.picture) free(this.gl, this.picture);
  }
}
