import art from "./penny.webp";
import { beat, type Hit } from "./beat";
import { drawTo, free, Program, target, type GL, type Target } from "./gl";
import { Spring } from "./rig";
import { clamp, rnd } from "./scene";

/**
 * Penny, the app's own singer. She's drawn in layers, like a paper puppet, so
 * she can dance, blink, sing and look at the cursor. The drawing is about 1200
 * wide, y goes down. She is put together here, into a picture of her own; the
 * stage makes her a hologram.
 */

export type Box = { x: number; y: number; w: number; h: number };
/** Somebody who can stand on the stage. All places are in the drawing: the feet are at 600, FEET. */
export type Figure = {
  picture: Target | null;
  readonly ready: boolean;
  /** what the picture shows of the drawing */
  frame: Box;
  /** what should be seen, from the most important */
  face: Box;
  body: Box;
  hair: Box;
  /** how many pixels one unit of the drawing gets */
  size(scale: number): void;
  hit(what: Hit, s: number): void;
  /** `gaze`: where to look, -1..1 both ways, y goes up */
  step(dt: number, t: number, gaze: ArrayLike<number>): void;
  draw(t: number): void;
  destroy(): void;
};
export const FEET = 1240;

/** Every layer: where it is in the picture, and where it goes in the drawing. */
const PX = 0.8;
const SHEET = [1024, 1308];
const LAYERS = {
  tie: [957, 6, 57, 81, 47.5, 50], comet: [6, 6, 274, 989, 0, -2.5], back: [286, 6, 391, 386, 357.5, 167.5], legL: [683, 314, 104, 280, 493.75, 896.25], legR: [683, 600, 104, 280, 576.25, 896.25],
  shorts: [720, 1001, 194, 117, 478.75, 800], torso: [528, 1001, 186, 171, 483.75, 626.25], arm: [416, 1001, 106, 238, 455, 646.25], neck: [957, 93, 54, 67, 566.25, 581.25],
  eye: [528, 1178, 77, 83, 470, 428.75], ball: [720, 1124, 70, 82, 476.25, 431.25], face: [683, 6, 268, 302, 432.5, 230], lash: [720, 1212, 99, 76, 445, 398.75], lid: [683, 886, 81, 89, 467.5, 425],
  shut: [416, 1245, 99, 26, 452.5, 473.75], brow: [348, 1247, 61, 19, 478.75, 371.25], smile: [286, 970, 56, 20, 565, 561.25], sing: [957, 166, 56, 37, 565, 556.25],
  sideL: [348, 1001, 62, 240, 400, 296.25], sideR: [286, 398, 84, 318, 730, 296.25], bangs: [6, 1001, 336, 298, 397.5, 131.25], ring: [286, 722, 242, 242, -1.25, -1.25],
} as const;
type Layer = keyof typeof LAYERS;

export const PUT = `
layout(location=0) in vec4 a; uniform vec4 uFrame; out vec2 vT;
void main() { vT = a.zw; gl_Position = vec4(((a.xy - uFrame.xy) / uFrame.zw * 2. - 1.) * vec2(1, -1), 0, 1); }`;
export const COPY = `in vec2 vT; uniform sampler2D uArt; out vec4 o; void main() { o = texture(uArt, vT); }`;

/** Textured triangles: every corner has a place in the drawing and one in the picture. */
export class Paper {
  private vao: WebGLVertexArrayObject;
  private buf: WebGLBuffer;
  private data: Float32Array<ArrayBuffer>;
  private n = 0;
  constructor(private gl: GL, max: number) {
    this.data = new Float32Array(4 * max);
    this.vao = gl.createVertexArray()!;
    this.buf = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.bindVertexArray(null);
  }
  corner(x: number, y: number, u: number, v: number) {
    const o = this.n++ * 4;
    this.data[o] = x; this.data[o + 1] = y; this.data[o + 2] = u; this.data[o + 3] = v;
  }
  /** Top left, top right, bottom left, bottom right. */
  quad(c: number[][]) {
    for (const i of [0, 1, 2, 2, 1, 3]) this.corner(c[i][0], c[i][1], c[i][2], c[i][3]);
  }
  draw() {
    const { gl } = this;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * 4);
    gl.drawArrays(gl.TRIANGLES, 0, this.n);
    gl.bindVertexArray(null);
    this.n = 0;
  }
}

/** A picture to draw with: premultiplied, and smooth when it gets small. */
export function upload(gl: GL, tex: WebGLTexture, img: TexImageSource) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

/** x' = a x + c y + e, y' = b x + d y + f */
type Move = [a: number, b: number, c: number, d: number, e: number, f: number];
const STILL: Move = [1, 0, 0, 1, 0, 0];
const FLIP: Move = [-1, 0, 0, 1, 1200, 0];
/** First n, then m. */
const both = (m: Move, n: Move): Move => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
/** Turned by `deg` (clockwise) and stretched around a point, then moved. */
function about(x: number, y: number, deg: number, sx = 1, sy = 1, dx = 0, dy = 0): Move {
  const [s, c] = [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];
  const [a, b, k, d] = [c * sx, s * sx, -s * sy, c * sy];
  return [a, b, k, d, x + dx - a * x - k * y, y + dy - b * x - d * y];
}
const shift = (dx: number, dy: number): Move => [1, 0, 0, 1, dx, dy];
const at = (m: Move, x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

const KNOTS = 22; // of her comet tail
const LONG = 800;
const WIDE = 106; // half of it

export class Singer implements Figure {
  picture: Target | null = null;
  ready = false;
  frame = { x: 20, y: 30, w: 1480, h: 1260 }; // with room for her hair when it swings out
  face = { x: 445, y: 175, w: 310, h: 430 };
  body = { x: 440, y: 620, w: 320, h: 420 };
  hair = { x: 180, y: 190, w: 860, h: 640 };
  private paint: Program;
  private art: { tex: WebGLTexture };
  private paper: Paper;

  private side = 1; // which way she leans: every kick she goes over to the other
  private since = 0;
  private s = {
    hip: new Spring(2.3, 0.5), lean: new Spring(2, 0.42), tilt: new Spring(1.7, 0.36), drop: new Spring(3.1, 0.4), arm: new Spring(1.9, 0.36), other: new Spring(1.6, 0.42), hoop: new Spring(1.5, 0.3),
    jacket: new Spring(2.7, 0.22), yaw: new Spring(1.5, 0.7), pitch: new Spring(1.5, 0.7), open: new Spring(6, 0.8), hop: new Spring(2.4, 0.5),
  };
  private spin = 0;
  private blink = { at: 2, t: 1 };
  private joy = 0;
  private waves: number[] = []; // seconds since the last kicks, they run down her hair
  private past: { hip: number; tilt: number }[] = [];
  private rate = 60; // frames in a second, to look back in `past`

  constructor(private gl: GL) {
    this.paint = new Program(gl, COPY, PUT);
    this.paper = new Paper(gl, 6 * 80);
    this.art = { tex: gl.createTexture()! };
    const img = new Image();
    img.onload = () => {
      upload(gl, this.art.tex, img);
      this.ready = true;
    };
    img.src = art;
  }

  destroy() {
    this.gl.deleteTexture(this.art.tex);
    if (this.picture) free(this.gl, this.picture);
  }

  size(scale: number) {
    const [w, h] = [Math.round(this.frame.w * scale), Math.round(this.frame.h * scale)];
    if (this.picture && Math.abs(this.picture.w - w) < 3) return;
    if (this.picture) free(this.gl, this.picture);
    this.picture = target(this.gl, w, h, this.gl.RGBA8, true, true);
  }

  hit(what: Hit, s: number) {
    const q = this.s;
    if (what === "kick" && s > 0.18 && this.since > 0.2) {
      this.side = -this.side;
      this.since = 0;
      q.drop.hit(20 * s);
      q.jacket.hit(6 * s);
      this.waves.unshift(0);
    }
    if (what === "clap") q.hoop.hit(26 * s * this.side), q.other.hit(12 * s);
    if (what === "drop") {
      this.spin += 720;
      this.joy = 1.1;
      q.hop.hit(-90);
      this.waves.unshift(0);
    }
  }

  step(dt: number, t: number, gaze: ArrayLike<number>) {
    const { s, side } = this;
    this.since += dt;
    this.joy = Math.max(0, this.joy - dt);
    this.waves = this.waves.map((w) => w + dt).filter((w) => w < 1.6);
    const wild = clamp(beat.energy * 1.3 - 0.25);
    s.hip.step(dt, side * (12 + 10 * wild));
    s.lean.step(dt, side * (2 + 2.4 * wild));
    s.tilt.step(dt, -side * (4 + 4 * wild) + 2 * Math.sin(t * 0.7));
    s.drop.step(dt);
    s.hop.step(dt);
    s.arm.step(dt, 109 + 6 * wild + side * (7 + 8 * wild)); // never in front of her face
    s.other.step(dt, this.joy > 0 ? 118 : 26 + 34 * wild - side * (7 + 9 * wild));
    s.hoop.step(dt, side * (34 + 26 * wild) + this.spin);
    s.jacket.step(dt, -s.hip.v * 0.03);
    s.yaw.step(dt, gaze[0]);
    s.pitch.step(dt, gaze[1]);
    s.open.step(dt, clamp(beat.mid * 1.35 - 0.12));
    const b = this.blink;
    b.t += dt / 0.16;
    if ((b.at -= dt) < 0) (b.at = rnd(1.6, 5)), (b.t = 0);
    this.past.unshift({ hip: s.hip.x, tilt: s.tilt.x });
    this.past.length = Math.min(this.past.length, 90);
    if (dt > 0) this.rate = 1 / dt;
  }

  private layer(name: Layer, m: Move) {
    const [u, v, w, h, x, y] = LAYERS[name];
    const [x1, y1] = [x + w / PX, y + h / PX];
    this.paper.quad([[x, y, u, v], [x1, y, u + w, v], [x, y1, u, v + h], [x1, y1, u + w, v + h]].map(([a, b, p, q]) => [...at(m, a, b), p / SHEET[0], q / SHEET[1]]));
  }
  /** Her hair: her head pulls the first knot along, the others follow one after the other. */
  private comet(head: Move, t: number) {
    const [u, v, w, h] = LAYERS.comet;
    const p = at(head, 742, 236);
    let prev: number[][] | null = null;
    const now = this.past[0] ?? { hip: 0, tilt: 0 };
    let last = 0;
    for (let i = 0; i <= KNOTS; i++) {
      const k = i / KNOTS;
      const then = this.past[Math.min(this.past.length - 1, Math.round(i * 0.02 * this.rate))] ?? now;
      // out from her head, then down
      let a = 66 * Math.exp(-k * 4.2) + 26 * (1 - k) - 10 * k * k;
      a += (then.tilt * 0.9 * (1 - k * 0.6) - (now.hip - then.hip) * 0.55) * (0.3 + 0.7 * k);
      a += (3 + 7 * k) * Math.sin(t * 1.25 - k * 3.1) * 0.9;
      for (const s of this.waves) a += 19 * Math.sin(Math.PI * clamp((s - k * 0.42) / 0.5)) * (0.35 + 0.65 * k);
      const r = (a * Math.PI) / 180;
      const mid = i ? (r + last) / 2 : r;
      last = r;
      const [nx, ny] = [Math.cos(mid) * WIDE, -Math.sin(mid) * WIDE];
      const y = (v + h * k) / SHEET[1];
      const edge = [[p[0] - nx, p[1] - ny, u / SHEET[0], y], [p[0] + nx, p[1] + ny, (u + w) / SHEET[0], y]];
      if (prev) this.paper.quad([...prev, ...edge]);
      prev = edge;
      p[0] += (Math.sin(r) * LONG) / KNOTS;
      p[1] += (Math.cos(r) * LONG) / KNOTS;
    }
  }

  draw(t: number) {
    const { gl, s } = this;
    if (!this.ready || !this.picture) return;
    const down = s.drop.x + 3 * Math.sin(t * 2.1);
    const hop = Math.min(0, s.hop.x);
    // her feet stay where they are, unless she jumps
    const hips = shift(s.hip.x, down + hop);
    const lift = (FEET - 905 - down) / (FEET - 905);
    const skew = s.hip.x / (FEET - 905);
    const legs: Move = [1, 0, -skew, lift, skew * FEET, FEET - lift * FEET + hop];
    const body = both(hips, about(600, 850, s.lean.x, 1 + down * 0.0006, 1 - down * 0.0011));
    const [yaw, pitch] = [s.yaw.x, s.pitch.x];
    const head = both(body, about(600, 632, s.tilt.x + yaw * 2.5, 1, 1, -s.lean.x * 1.2, down * 0.25));
    const turned = (k: number) => both(head, shift(yaw * k, -pitch * k * 0.7));

    // a ring of light behind her head
    const big = 1.75 + 0.1 * beat.kick;
    this.layer("ring", both(turned(-14), both(shift(600, 330), both(about(0, 0, t * 9, big, big), shift(-150, -150)))));
    this.comet(turned(-6), t);
    this.layer("tie", both(turned(-6), both(shift(738, 232), both(about(0, 0, -150), shift(-100, -100)))));
    this.layer("back", turned(-7));
    this.layer("legL", legs);
    this.layer("legR", legs);
    this.layer("shorts", both(body, about(600, 815, 0, 1 + Math.abs(s.jacket.x) * 0.002, 1)));
    this.layer("torso", both(body, about(600, 650, s.jacket.x * 0.35)));
    const other = both(body, both(FLIP, about(520, 672, s.other.x)));
    const raised = s.other.x > 95;
    if (!raised) this.layer("arm", other);

    this.layer("neck", both(body, about(600, 640, s.tilt.x * 0.4)));
    const face = turned(9);
    for (const f of [STILL, FLIP]) this.layer("eye", both(face, f));
    const look = shift(yaw * 11, -pitch * 9);
    this.layer("ball", both(face, look));
    this.layer("ball", both(face, both(shift(160, 0), look)));
    this.layer("face", face);
    // eyes: open, on their way, or shut
    const lids = this.joy > 0 ? 1 : Math.max(0, 1 - Math.abs(this.blink.t * 2 - 1));
    for (const f of [STILL, FLIP]) {
      const m = both(face, f);
      if (lids > 0.02) this.layer("lid", both(m, about(518, 428, 0, 1, Math.max(0.05, lids))));
      if (lids > 0.72) this.layer("shut", both(m, shift(0, this.joy > 0 ? -4 : 6)));
      else this.layer("lash", both(m, about(518, 420, 0, 1, 1 - 0.55 * lids, 0, 44 * lids)));
      this.layer("brow", both(m, shift(0, -5 * beat.energy - 9 * +(this.joy > 0) + 5 * lids)));
    }
    const open = this.joy > 0 ? 1.2 : clamp(s.open.x, 0, 1.2);
    const mouth = turned(13);
    if (open > 0.16) this.layer("sing", both(mouth, about(600, 560, 0, 0.86 + 0.16 * open, 0.35 + 0.8 * open)));
    else this.layer("smile", mouth);
    this.layer("sideL", both(turned(11), about(440, 320, -s.lean.x * 0.7)));
    this.layer("sideR", both(turned(11), about(760, 330, -s.lean.x * 0.9)));
    this.layer("bangs", turned(15));

    // the arm with the hoop is nearest: she holds it at its edge, and it swings around her hand
    if (raised) this.layer("arm", other);
    const arm = both(body, about(520, 672, s.arm.x));
    const [hx, hy] = at(arm, 521, 922);
    const turn = 0.62 + 0.36 * Math.cos(t * 1.7);
    this.layer("ring", both(shift(hx, hy), both(about(0, 0, s.hoop.x + 180, 0.86, 0.86), both(about(0, 0, 0, turn, 1, 0, -107), shift(-150, -150)))));
    this.layer("arm", arm);

    drawTo(gl, this.picture, true);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const { x, y, w, h } = this.frame;
    this.paint.use({ uArt: this.art, uFrame: [x, y, w, h] });
    this.paper.draw();
    gl.bindTexture(gl.TEXTURE_2D, this.picture.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
}
