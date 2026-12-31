import { context, drawTo, free, fullscreen, NOISE, Program, Quads, target, type GL, type Target } from "./gl";
import { beat, type Hit } from "./beat";
import type { WorldId } from "./looks";
import { clamp, rnd, type Scene } from "./scene";
import type { MakeWorld, World } from "./worlds/common";
import { BeastWorld } from "./worlds/beast";
import { BellWorld } from "./worlds/bells";
import { FoilWorld } from "./worlds/foil";
import { SealWorld } from "./worlds/seal";

/** What's behind the app: smoke, a world of the look's own, and embers. */

const WORLDS: Record<WorldId, MakeWorld> = { seal: SealWorld, foil: FoilWorld, bells: BellWorld, beast: BeastWorld };

const SMOKE = `
uniform vec2 uRes; uniform float uT, uLow; out vec4 o;
${NOISE}
void main() {
  vec2 p = (gl_FragCoord.xy - .5 * uRes) / uRes.y * 2.4;
  vec2 w = vec2(fbm(p * 1.1 + vec2(0, -uT * .05)), fbm(p * 1.1 + vec2(5.2, 1.3 - uT * .06)));
  float d = fbm(p * 1.3 + 1.9 * w + vec2(0, -uT * .09)), f = fbm(p * 8. + w * 2.2 + vec2(0, -uT * .5));
  o = vec4(smoothstep(.22, .82, d), f, noise(p * 21. + vec2(0, -uT * 2.4)), w.x);
}`;

const EMBER = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vC; flat out vec4 vB;
void main() { vC = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vB = b; gl_Position = vec4(((a.xy + vC * a.z) / uSize * 2. - 1.) * vec2(1, -1), 0, 1); }`;
const EMBER_F = `
in vec2 vC; flat in vec4 vB; uniform vec3 uTint, uHot; out vec4 o;
void main() { float r = length(vC), k = smoothstep(1., vB.y, r) * vB.x; vec3 c = mix(uTint, mix(uHot, vec3(1.), .5), vB.z) * k; o = vec4(pow(c, vec3(1. / 2.2)) * step(r, 1.), 0); }`;

/** Soft patches behind writing. */
const SOFT = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vP; flat out vec4 vA;
void main() { vA = a; vP = mix(a.xy - 22., a.zw + 22., vec2(gl_VertexID & 1, gl_VertexID >> 1)); gl_Position = vec4((vP / uSize * 2. - 1.) * vec2(1, -1), 0, 1); }`;
const SOFT_F = `
in vec2 vP; flat in vec4 vA; out vec4 o;
void main() { vec2 d = max(vA.xy - vP, vP - vA.zw); o = vec4(smoothstep(18., -6., length(max(d, 0.)) + min(max(d.x, d.y), 0.))); }`;

type Ember = { x: number; y: number; z: number; vx: number; seed: number };

export class Back {
  readonly gl: GL;
  private smoke: Program;
  private ember: Program;
  private soft: Program;
  private fog: Target | null = null;
  private hush: Target | null = null;
  private boxes: Quads;
  private hushed = "";
  private dots: Quads;
  private embers: Ember[] = [];
  private size: [number, number] = [1, 1];
  private px = 1;
  private look: [number, number] = [0, 0];
  private low = 0;
  private dropAt = -99;
  private world: World | null = null;
  private worlds: Partial<Record<WorldId, World>> = {};
  private kind: WorldId | "" = "";
  private song: [string, string] = ["penumbra", ""];

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = context(canvas);
    if (!gl) throw new Error("no webgl 2 with float textures here");
    this.gl = gl;
    this.smoke = new Program(gl, SMOKE);
    this.ember = new Program(gl, EMBER_F, EMBER);
    this.dots = new Quads(gl, 200);
    this.soft = new Program(gl, SOFT_F, SOFT);
    this.boxes = new Quads(gl, 200);
  }

  resize(w: number, h: number, px: number) {
    const { gl } = this;
    this.size = [w, h];
    this.canvas.width = Math.round(w * px);
    this.canvas.height = Math.round(h * px);
    this.px = this.canvas.width / w;
    free(gl, this.fog!);
    this.fog = target(gl, Math.ceil(w / 4), Math.ceil(h / 4), gl.RGBA8);
    free(gl, this.hush!);
    this.hush = target(gl, Math.ceil(w / 4), Math.ceil(h / 4), gl.RGBA8);
    this.hushed = "";
    this.embers = Array.from({ length: 90 }, () => ({ x: rnd(w), y: rnd(h), z: rnd() ** 2, vx: rnd(-12, 12), seed: rnd(100) }));
  }

  /** Another song plays. */
  name(text: string, seed: string, t: number) {
    this.song = [text, seed];
    this.world?.name?.(text, seed, t);
  }

  hit(what: Hit, s: number, c: Scene) {
    if (what === "drop") this.dropAt = c.t;
    this.world?.hit?.(what, s, c);
  }

  frame(c: Scene) {
    const { gl, px } = this;
    const { dt, t, main } = c;
    if (this.kind !== c.look.world) {
      this.kind = c.look.world;
      this.world = this.worlds[this.kind] ??= new WORLDS[this.kind](gl); // switching back and forth doesn't build them again
      this.world.name?.(...this.song, t);
    }

    const cx = main.x + main.w * 0.5;
    const cy = main.y + main.h * 0.47;
    const to = [clamp((c.mouse.x - cx) / (main.w * 0.6), -1, 1), clamp(-(c.mouse.y - cy) / (main.h * 0.6), -1, 1)];
    for (const i of [0, 1]) this.look[i] += (to[i] - this.look[i]) * (1 - Math.exp(-dt * 9));

    // light follows the bass more slowly than things move with it, so quick notes don't flicker
    this.low += (beat.low - this.low) * (1 - Math.exp(-dt / (beat.low > this.low ? 0.03 : 0.24)));

    gl.disable(gl.BLEND);
    drawTo(gl, this.fog);
    this.smoke.use({ uRes: [this.fog!.w, this.fog!.h], uT: t % 3600, uLow: this.low });
    fullscreen(gl);

    // it gets quieter behind writing
    const key = c.text.map((r) => `${r.x | 0},${r.y | 0},${r.w | 0}`).join();
    if (key !== this.hushed) {
      this.hushed = key;
      drawTo(gl, this.hush, true);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      for (const r of c.text) this.boxes.add(r.x, r.y, r.x + r.w, r.y + r.h, 0, 0, 0, 0);
      this.soft.use({ uSize: this.size });
      this.boxes.draw();
      gl.blendEquation(gl.FUNC_ADD);
      gl.disable(gl.BLEND);
    }

    drawTo(gl, null);
    this.world!.frame(c, {
      uSmoke: this.fog!, uQuiet: this.hush!, uRes: [this.canvas.width, this.canvas.height], uSize: this.size, uPx: px,
      uC: [cx, cy], uR: Math.min(main.w * 0.46, main.h * 0.52) * (1 + 0.03 * beat.kick), uEye: this.look,
      uTint: c.look.light, uHot: c.look.hot, uAlbum: c.album, uT: t % 3600, uLow: this.low, uMid: beat.mid, uHigh: beat.high, uKick: beat.glow, uHit: beat.kick, uClap: beat.clap,
      uDrop: Math.exp(-(t - this.dropAt) / 0.5), uEnergy: beat.energy, uPower: c.power,
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // embers rise faster when it gets loud; the nearest are out of focus
    const [w, h] = this.size;
    for (const e of this.embers) {
      e.y -= (14 + 46 * e.z + (60 + 160 * e.z) * beat.low * beat.energy) * dt;
      e.x += (e.vx + 18 * Math.sin(t * 0.9 + e.seed)) * dt;
      if (e.y < -20) (e.y = h + 20), (e.x = rnd(w));
      const f = 0.45 + 0.55 * Math.sin(t * (3 + e.seed * 0.09) + e.seed);
      const r = 1.1 + 1.2 * e.z + 9 * Math.max(0, e.z - 0.72);
      this.dots.add(e.x, e.y, r, 0, (f * (0.35 + beat.low) * c.look.sparks * c.power) / (1 + 0.05 * r * r), e.z > 0.72 ? 0.75 : 0.1, 0.2 + 0.5 * f, 0);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.ember.use({ uSize: this.size, uTint: c.look.light, uHot: c.look.hot });
    this.dots.draw();
  }

  destroy() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
