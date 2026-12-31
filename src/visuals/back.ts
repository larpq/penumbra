import { context, drawTo, free, fullscreen, NOISE, Program, Quads, target, type GL, type Target, type Value } from "./gl";
import { beat, type Hit } from "./beat";
import type { WorldId } from "./looks";
import type { Part } from "./parts";
import { clamp, rnd, type Scene } from "./scene";
import { COMMON, type MakeWorld, type World } from "./worlds/common";
import { BeastWorld } from "./worlds/beast";
import { BellWorld } from "./worlds/bells";
import { ConcertWorld } from "./worlds/concert";
import { FoilWorld } from "./worlds/foil";
import { RainWorld } from "./worlds/rain";
import { SealWorld } from "./worlds/seal";
import { SkyWorld } from "./worlds/sky";

/** What's behind the app: smoke, the worlds that are switched on, and embers. */

const WORLDS: Record<WorldId, MakeWorld> = { seal: SealWorld, foil: FoilWorld, bells: BellWorld, beast: BeastWorld, rain: RainWorld, concert: ConcertWorld, sky: SkyWorld };
/** Which effects bring a world in, from the furthest to the nearest: first the backdrops, then what stands in front of them. */
const UNDER: [WorldId, Part[]][] = [["sky", ["sky", "clouds", "rainbow"]], ["foil", ["foil", "bleed", "lasers", "haze"]], ["bells", ["storm", "lightning", "waves"]], ["seal", ["smoke", "star", "rings", "runes", "eye", "shock"]], ["rain", ["city", "rain", "fog", "heart", "headlights"]], ["concert", ["wall", "beams"]]];
const OVER: [WorldId, Part[]][] = [["sky", ["rolls"]], ["beast", ["fur", "eyes"]], ["bells", ["bells"]], ["concert", ["singer", "crowd"]]];
/** Everything finds its place in this order, and keeps off what was there before. */
const ORDER: WorldId[] = ["foil", "rain", "concert", "seal", "bells", "beast", "sky"];

const SMOKE = `
uniform vec2 uRes; uniform float uT, uLow; out vec4 o;
${NOISE}
void main() {
  vec2 p = (gl_FragCoord.xy - .5 * uRes) / uRes.y * 2.4;
  vec2 w = vec2(fbm(p * 1.1 + vec2(0, -uT * .05)), fbm(p * 1.1 + vec2(5.2, 1.3 - uT * .06)));
  float d = fbm(p * 1.3 + 1.9 * w + vec2(0, -uT * .09)), f = fbm(p * 8. + w * 2.2 + vec2(0, -uT * .5));
  o = vec4(smoothstep(.22, .82, d), f, noise(p * 21. + vec2(0, -uT * 2.4)), w.x);
}`;

/** Several worlds at once: their light was added up, a drop still bends all of it. */
const TOGETHER = `${COMMON}
uniform sampler2D uRoom; uniform float uWave;
void main() {
  vec2 u = gl_FragCoord.xy / uRes, q = (vec2(u.x, 1. - u.y) * uSize - uC) / uR; float r = length(q), w = exp(-pow((r - (1. - uWave) * 3.2) * 5., 2.)) * uWave;
  vec2 d = q / max(r, 1e-3) * vec2(uSize.y / uSize.x, -1.) * w; vec3 c = texture(uRoom, u - d * .055).rgb;
  if (w > .004) { c.r = texture(uRoom, u - d * .075).r; c.b = texture(uRoom, u - d * .035).b; }
  o = finish(c, u);
}`;

const EMBER = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vC; flat out vec4 vB;
void main() { vC = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vB = b; gl_Position = vec4(((a.xy + vC * a.z) / uSize * 2. - 1.) * vec2(1, -1), 0, 1); }`;
const EMBER_F = `
in vec2 vC; flat in vec4 vB; uniform vec3 uTint, uHot; out vec4 o;
void main() { float r = length(vC), k = smoothstep(1., vB.y, r) * vB.x; vec3 c = mix(uTint, mix(uHot, vec3(1.), .5), vB.z) * k; o = vec4(pow(c, vec3(1. / 2.2)) * step(r, 1.), 0); }`;

/** Where writing is, with a wide soft edge as round as it is. a: the box, b: its corners. */
const SOFT = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vP; flat out vec4 vA, vB;
void main() { vA = a; vB = b; vP = mix(a.xy - 64., a.zw + 64., vec2(gl_VertexID & 1, gl_VertexID >> 1)); gl_Position = vec4((vP / uSize * 2. - 1.) * vec2(1, -1), 0, 1); }`;
const SOFT_F = `
in vec2 vP; flat in vec4 vA, vB; out vec4 o;
void main() {
  vec2 c = (vA.xy + vA.zw) * .5, h = (vA.zw - vA.xy) * .5, d = vP - c;
  float r = d.y < 0. ? (d.x < 0. ? vB.x : vB.y) : d.x < 0. ? vB.w : vB.z; vec2 q = abs(d) - h + r;
  float far = max(length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r + 2., 0.);
  o = vec4(exp(-far * far / 700.));
}`;

type Ember = { x: number; y: number; z: number; vx: number; seed: number };

export class Back {
  readonly gl: GL;
  private smoke: Program;
  private together: Program;
  private ember: Program;
  private soft: Program;
  private fog: Target | null = null;
  private hush: Target | null = null;
  private room: Target | null = null;
  private boxes: Quads;
  private hushed = "";
  private dots: Quads;
  private embers: Ember[] = [];
  private size: [number, number] = [1, 1];
  private px = 1;
  private look: [number, number] = [0, 0];
  private low = 0;
  private dropAt = -99;
  private worlds: Partial<Record<WorldId, World>> = {};
  private live: World[] = [];
  private song: [string, string] = ["penumbra", ""];

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = context(canvas);
    if (!gl) throw new Error("no webgl 2 with float textures here");
    this.gl = gl;
    this.smoke = new Program(gl, SMOKE);
    this.together = new Program(gl, TOGETHER);
    this.ember = new Program(gl, EMBER_F, EMBER);
    this.dots = new Quads(gl, 200);
    this.soft = new Program(gl, SOFT_F, SOFT);
    this.boxes = new Quads(gl, 500);
  }

  resize(w: number, h: number, px: number) {
    const { gl } = this;
    this.size = [w, h];
    this.canvas.width = Math.round(w * px);
    this.canvas.height = Math.round(h * px);
    this.px = this.canvas.width / w;
    for (const t of [this.fog, this.hush, this.room]) free(gl, t!);
    this.fog = target(gl, Math.ceil(w / 4), Math.ceil(h / 4), gl.RGBA8);
    this.hush = target(gl, Math.ceil(w / 4), Math.ceil(h / 4), gl.RGBA8);
    this.room = null;
    this.hushed = "";
    this.embers = Array.from({ length: 90 }, () => ({ x: rnd(w), y: rnd(h), z: rnd() ** 2, vx: rnd(-12, 12), seed: rnd(100) }));
  }

  /** Another song plays. */
  name(text: string, seed: string, t: number) {
    this.song = [text, seed];
    for (const w of Object.values(this.worlds)) w.name?.(text, seed, t);
  }

  hit(what: Hit, s: number, c: Scene) {
    if (what === "drop") this.dropAt = c.t;
    for (const w of this.live) w.hit?.(what, s, c);
  }

  /** A world, built when it's first needed: switching back and forth doesn't build it again. */
  private world(id: WorldId, t: number) {
    let w = this.worlds[id];
    if (!w) (w = this.worlds[id] = new WORLDS[id](this.gl)).name?.(...this.song, t);
    return w;
  }

  frame(c: Scene) {
    const { gl, px } = this;
    const { dt, t, main } = c;
    const lit = (list: [WorldId, Part[]][]) => list.filter(([, parts]) => parts.some((p) => c.on[p] > 0)).map(([id]) => id);
    const under = lit(UNDER);
    const over = lit(OVER);
    if (!under.length && over.includes("beast")) under.push("beast"); // its skin
    this.live = ORDER.filter((id) => under.includes(id) || over.includes(id)).map((id) => this.world(id, t));
    c.taken = [];
    for (const w of this.live) w.step?.(c);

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
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); // neighbours melt into each other
      for (const r of c.text) this.boxes.add(r.x, r.y, r.x + r.w, r.y + r.h, ...r.r);
      this.soft.use({ uSize: this.size });
      this.boxes.draw();
      gl.disable(gl.BLEND);
    }

    const [W, H] = [this.canvas.width, this.canvas.height];
    const drop = Math.exp(-(t - this.dropAt) / 0.5);
    const shared: Record<string, Value> = {
      uSmoke: this.fog!, uQuiet: this.hush!, uRes: [W, H], uSize: this.size, uPx: px,
      uC: [cx, cy], uR: Math.min(main.w * 0.46, main.h * 0.52) * (1 + 0.03 * beat.kick), uEye: this.look,
      uAlbum: c.album, uT: t % 3600, uLow: this.low, uMid: beat.mid, uHigh: beat.high, uKick: beat.glow, uHit: beat.kick, uClap: beat.clap,
      uDrop: drop, uEnergy: beat.energy, uPower: c.power, uTint: c.look.light, uHot: c.look.hot, uSeveral: 0,
    };
    const dress = (id: WorldId) => ({ ...shared, uTint: c.worlds[id].light, uHot: c.worlds[id].hot });

    // the backdrops: a single one goes straight to the screen, several add up their light first
    const several = under.length > 1;
    if (several) this.room ??= target(gl, W, H, gl.RGBA16F);
    drawTo(gl, several ? this.room : null, true);
    if (several) {
      shared.uSeveral = 1;
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    for (const id of under) this.worlds[id]!.under?.(c, dress(id));
    gl.disable(gl.BLEND);
    if (several) {
      drawTo(gl, null);
      this.together.use({ ...shared, uRoom: this.room!, uWave: drop * c.on.shock });
      fullscreen(gl);
      shared.uSeveral = 0;
    }

    // what stands in front of them
    for (const id of over) this.worlds[id]!.over?.(c, dress(id));
    for (const id of over) this.worlds[id]!.top?.(c, dress(id));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // embers rise faster when it gets loud; the nearest are out of focus
    if (!c.on.embers) return;
    const [w, h] = this.size;
    for (const e of this.embers) {
      e.y -= (14 + 46 * e.z + (60 + 160 * e.z) * beat.low * beat.energy) * dt;
      e.x += (e.vx + 18 * Math.sin(t * 0.9 + e.seed)) * dt;
      if (e.y < -20) (e.y = h + 20), (e.x = rnd(w));
      const f = 0.45 + 0.55 * Math.sin(t * (3 + e.seed * 0.09) + e.seed);
      const r = 1.1 + 1.2 * e.z + 9 * Math.max(0, e.z - 0.72);
      this.dots.add(e.x, e.y, r, 0, (f * (0.35 + beat.low) * c.look.sparks * c.on.embers * c.power) / (1 + 0.05 * r * r), e.z > 0.72 ? 0.75 : 0.1, 0.2 + 0.5 * f, 0);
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
