import { context, drawTo, free, fullscreen, NOISE, Program, Quads, target, type GL, type Target } from "./gl";
import { beat, type Hit } from "./beat";
import { Crowns } from "./crown";
import { Fur } from "./fur";
import type { Liquid } from "./liquid";
import type { Part } from "./parts";
import { clearest } from "./place";
import { bottomAt, clamp, pick, rnd, sideAt, topAt, wob, type Rect, type Scene } from "./scene";
import { WET } from "./wet";
import { sheet } from "./worlds/beast";

/**
 * The layer that lies on the app and moves with it: liquid that runs down the
 * panels and around the covers, splashes, cracks, claw marks, sparks.
 *
 * Heads of runs, drops and cracks are worked out here and drawn as small
 * shapes into a picture of the liquid's thickness. That picture stays from
 * frame to frame, flows down and dries on the graphics card, and is lit last.
 */

const QUAD = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b;
uniform vec2 uSize; out vec2 vP; flat out vec4 vA, vB;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vec2 d = a.zw - a.xy; float l = length(d);
  vec2 x = l > 1e-4 ? d / l : vec2(1, 0), y = vec2(-x.y, x.x);
  float r = max(b.x, b.y) + 1.5;
  vec2 p = mix(a.xy, a.zw, c.x * .5 + .5) + (x * c.x + y * c.y) * r;
  vP = p; vA = a; vB = b;
  gl_Position = vec4((p / uSize * 2. - 1.) * vec2(1, -1), 0, 1);
}`;

/** One stroke: from a.xy to a.zw, radius b.x to b.y, kind b.z, strength b.w. */
const STROKE = `
in vec2 vP; flat in vec4 vA, vB; out vec4 o;
void main() {
  vec2 d = vA.zw - vA.xy, q = vP - vA.xy;
  float t = clamp(dot(q, d) / max(dot(d, d), 1e-6), 0., 1.), r = mix(vB.x, vB.y, t), e = length(q - d * t) / max(r, 1e-3);
  if (e >= 1.) discard;
  float f = 1. - e * e;
  if (vB.z < .5) o = vec4(f * r * vB.w, 0, 0, 0);            // a flat run
  else if (vB.z < 1.5) o = vec4(0, (1. - e) * r, vB.w, 0);   // a cut into the surface
  else o = vec4(sqrt(f) * r * vB.w, 0, 0, 0);                // a round drop
}`;

/** The liquid between two frames: moves with the page, sags where it is thick, dries. */
const FLOW = `
uniform sampler2D uFilm; uniform vec4 uBox; uniform vec2 uShift; uniform float uDt, uDry, uHeal, uWipe, uSag; out vec4 o;
vec4 at(ivec2 p) { ivec2 s = textureSize(uFilm, 0); return any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, s)) ? vec4(0) : texelFetch(uFilm, p, 0); }
vec4 seen(ivec2 p) {
  vec2 c = vec2(p) + .5;
  if (any(lessThan(c, uBox.xy)) || any(greaterThan(c, uBox.zw))) return at(p);
  vec2 q = c + uShift;
  return any(lessThan(q, uBox.xy)) || any(greaterThan(q, uBox.zw)) ? vec4(0) : at(ivec2(q)) * uWipe;
}
float fall(float h) { return min(h * .45, uSag * h * h * h); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 f = seen(p);
  f.r += fall(seen(p + ivec2(0, 1)).r) - fall(f.r);
  f.r = max(0., f.r * exp(-uDt * uDry) - uDt * .05);
  f.g = max(0., f.g - uDt * uHeal * (.35 + .1 * f.g));
  f.b *= exp(-uDt * .9);
  o = f;
}`;

/** Covers stay clean (red), writing gets a thinner coat (green), and the dock floats above all of it (blue). b: how round every corner is. */
const MASK = `
in vec2 vP; flat in vec4 vA, vB; uniform vec4 uInto; uniform float uSoft; out vec4 o;
void main() {
  vec2 c = (vA.xy + vA.zw) * .5, h = (vA.zw - vA.xy) * .5, d = vP - c;
  float r = d.y < 0. ? (d.x < 0. ? vB.x : vB.y) : d.x < 0. ? vB.w : vB.z; vec2 q = abs(d) - h + r;
  o = uInto * (1. - smoothstep(-.6, uSoft, length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r));
}`;
const BOX = QUAD.replace("float r = max(b.x, b.y) + 1.5;", "float r = 1.;").replace("vec2 d = a.zw - a.xy; float l = length(d);", "float l = 0.; vec2 d = vec2(0);").replace("vec2 p = mix(a.xy, a.zw, c.x * .5 + .5) + (x * c.x + y * c.y) * r;", "vec2 p = mix(a.xy, a.zw, c * .5 + .5) + c * (uSoft + 1.);").replace("uniform vec2 uSize;", "uniform vec2 uSize; uniform float uSoft;");

const LIGHT = `
uniform sampler2D uFilm, uDrops, uMask, uPool; uniform vec2 uRes, uSize, uMouse; uniform vec3 uDeep, uThin, uTint;
uniform float uT, uPx, uMetal, uLow, uKick, uFlash, uGrain, uVig, uPower, uLive; out vec4 o;
${NOISE}${WET}
float pool(vec2 u) { vec2 q = texture(uPool, u).rg; return q.r < .3 ? 0. : 10. * uPx * sqrt(smoothstep(.46, 4.2, q.r)) * (.3 + .8 * q.g / q.r); }
vec4 F(vec2 u) { vec4 a = texture(uFilm, u); a.r = max(a.r, texture(uDrops, u).r); if (uLive > 0.) a.r = max(a.r, pool(u)); return a; }
void over(inout vec4 d, vec3 c, float a) { d = vec4(c * a, a) + d * (1. - a); }
void main() {
  vec2 u = gl_FragCoord.xy / uRes, e = 1.15 / uRes, p = vec2(u.x, 1. - u.y) * uSize;
  vec4 c = F(u), l = F(u - vec2(e.x, 0)), r = F(u + vec2(e.x, 0)), d = F(u - vec2(0, e.y)), t = F(u + vec2(0, e.y));
  vec3 m = texture(uMask, u).rgb;
  o = vec4(0);

  // where the app is broken: dark inside, lit along one wall, glowing from deep down
  float w = (c.g * 2. + l.g + r.g + d.g + t.g) / 6.;
  if (w > .02 && m.r < .99) {
    w /= uPx;
    vec2 g = vec2(r.g - l.g, t.g - d.g) * .5;
    float k = smoothstep(.06, .40, w) * (1. - m.r), rag = noise(p * .55) * .7 + noise(p * 1.9) * .3;
    vec3 n = normalize(vec3(g * 1.6, 1.));
    float wall = max(dot(n.xy, vec2(-.62, .78)), 0.), far = max(dot(n.xy, vec2(.62, -.78)), 0.);
    float rim = smoothstep(1.1, .25, w - rag * .5);                 // only the broken edge catches the light
    vec3 in_ = vec3(.003, .001, .0015) + uDeep * 1.6 * far * rag * smoothstep(.4, 1.4, w);
    in_ += uTint * c.b * (.05 + .35 * uLow + .6 * uKick) * smoothstep(1.2, 4.5, w + rag);
    in_ += vec3(.42, .36, .38) * wall * wall * rim * (.25 + .75 * rag);
    over(o, in_, k * .97);
  }

  // the liquid
  float h = (c.r * 2. + l.r + r.r + d.r + t.r) / 6. / uPx;
  float s = max(texture(uFilm, u + vec2(-1.8, 3.2) * uPx / uRes).r, texture(uDrops, u + vec2(-2.4, 4.6) * uPx / uRes).r) / uPx;
  over(o, vec3(0), (1. - exp(-s * .55)) * .55 * (1. - m.r));
  if (h > .03) {
    vec2 g = vec2(r.r - l.r, t.r - d.r) / 2.3;
    vec3 n = normalize(vec3(-g * mix(1.5, .9, uMetal), 1.));
    float fp = length(fwidth(n.xy));
    float deep = uLive > 0. ? pool(u) / uPx : 0., live = smoothstep(.2, 1.2, deep);
    float k = smoothstep(.10, .62, h) * (1. - max(m.r, m.b * step(.02, deep)));
    vec4 b = wet(n, h * .62, 1., fp * .5, uDeep, uThin, uMetal * (1. + .92 * live), uTint, uKick * .8);
    over(o, b.rgb, k * mix(b.a, b.a * .62, m.g));
  }

  // the edges of the window sink into the dark, a hit lights them
  vec2 q = (p / uSize - .5) * vec2(1.15, 1.);
  float v = smoothstep(.28, .78, length(q));
  over(o, vec3(0), v * uVig * (.8 - .35 * uKick));
  // to screen colours, with the light of a hit simply added on top
  o.rgb = pow(max(o.rgb, 0.), vec3(1. / 2.2)) * pow(max(o.a, 1e-4), .545);
  o.rgb += pow(uTint * (uFlash * (.25 + .75 * v)), vec3(1. / 2.2));


  // film grain, darker and lighter
  float g = hash(gl_FragCoord.xy + fract(uT * 7.13) * 311.) - .5;
  if (g > 0.) o.rgb += g * uGrain; else o = o * (1. + g * uGrain * 1.4) + vec4(0, 0, 0, -g * uGrain * 1.4) * (1. - o.a);
}`;

const SPARK = `
in vec2 vP; flat in vec4 vA, vB; uniform vec3 uTint, uHot; out vec4 o;
void main() {
  vec2 d = vA.zw - vA.xy, q = vP - vA.xy; float t = clamp(dot(q, d) / max(dot(d, d), 1e-6), 0., 1.), e = length(q - d * t) / vB.x;
  float k = max(0., 1. - e); vec3 c = mix(uTint, mix(uHot, vec3(1.), .6), k * k) * k * k * vB.w;
  o = vec4(pow(c, vec3(1. / 2.2)) * .9, 0);
}`;

/** Drops of the live liquid, blurred together so they read as one body. */
const BLOB = `
layout(location=0) in vec4 a; layout(location=1) in float b; uniform vec2 uSize; uniform float uR; out vec2 vC; flat out vec2 vH;
void main() {
  vC = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  float v = length(a.zw), s = 1. + min(v / 850., 1.5);              // fast ones pull out into threads
  vec2 x = v > 30. ? a.zw / v : vec2(1, 0), y = vec2(-x.y, x.x);
  vH = vec2(b, v);
  vec2 p = a.xy + (x * vC.x * s + y * vC.y / sqrt(s)) * uR * (.84 + .34 * b);
  gl_Position = vec4((p / uSize * 2. - 1.) * vec2(1, -1), 0, 1);
}`;
const BLOB_F = `
in vec2 vC; flat in vec2 vH; out vec4 o;
void main() { float k = max(0., 1. - dot(vC, vC)); k *= k * k; o = vec4(k, k * (.5 + vH.x) / (1. + vH.y * .0012), 0, 0); }`;

type Run = { x: number; y: number; r: number; v: number; seed: number; wall: Rect | null; side: number; bend: number; way: [number, number]; born: number };
type Drip = { x: number; y: number; r: number; len: number; max: number; v: number; loose: boolean };
type Fly = { x: number; y: number; vx: number; vy: number; r: number; t: number; end: number; near: number };
type Line = { x0: number; y0: number; x1: number; y1: number; r0: number; r1: number; at: number; heat: number };
type Swipe = { x: number; y: number; len: number; a: number };
type Spark = { x: number; y: number; vx: number; vy: number; r: number; t: number; end: number };

const words = (c: Scene, k = 1) => c.text.map((t) => ({ ...t, k }));
/** Somewhere on the outline of `p`, and the way out from there. */
const rim = (p: Rect) => {
  const right = rnd() < 0.5;
  if (rnd() < 0.5) {
    const y = p.y + rnd(0.1, 0.9) * p.h;
    return { x: sideAt(p, y, right), y, a: right ? 0 : Math.PI };
  }
  const x = p.x + rnd(0.1, 0.9) * p.w;
  return { x, y: right ? topAt(p, x) : bottomAt(p, x), a: right ? -Math.PI / 2 : Math.PI / 2 };
};
/** Where the four cuts of a claw go. */
const cuts = ({ x, y, len, a }: Swipe) => {
  const out: { x: number; y: number }[] = [];
  for (const off of [-40, -6, 28, 62]) for (let s = -0.46 * len; s < 0.46 * len; s += 40) out.push({ x: x - Math.sin(a) * off + Math.cos(a) * s, y: y + Math.cos(a) * off + Math.sin(a) * s });
  return out;
};

export class Front {
  readonly gl: GL;
  private flow: Program;
  private stroke: Program;
  private light: Program;
  private box: Program;
  private glow: Program;
  private blob: Program;
  private pool: Target | null = null;
  private crowns: Crowns;
  private bits: { vao: WebGLVertexArrayObject; buf: WebGLBuffer; size: number };
  private marks: Quads;
  private drops: Quads;
  private boxes: Quads;
  private lights: Quads;
  private film: [Target, Target] | null = null;
  private wetNow: Target | null = null;
  private mask: Target | null = null;
  private px = 1;
  private size: [number, number] = [1, 1];
  private runs: Run[] = [];
  private drips: Drip[] = [];
  private flying: Fly[] = [];
  private lines: Line[] = [];
  private sparks: Spark[] = [];
  private slides: { el: Element; box: Rect; dx: number; dy: number }[] = [];
  private wipe = 1;
  private masked = "";
  private flash = 0;
  private lastFlash = -9;
  private fur: { draw: Fur; locks: Quads; field: WebGLTexture } | null = null;
  private quiet = 0;
  /** the effects that are switched on */
  private want: Scene["want"] = () => false;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = context(canvas);
    if (!gl) throw new Error("no webgl 2 with float textures here");
    this.gl = gl;
    this.flow = new Program(gl, FLOW);
    this.stroke = new Program(gl, STROKE, QUAD);
    this.light = new Program(gl, LIGHT);
    this.box = new Program(gl, MASK, BOX);
    this.glow = new Program(gl, SPARK, QUAD);
    this.blob = new Program(gl, BLOB_F, BLOB);
    this.bits = { vao: gl.createVertexArray()!, buf: gl.createBuffer()!, size: 0 };
    this.marks = new Quads(gl, 6000);
    this.drops = new Quads(gl, 2500);
    this.boxes = new Quads(gl, 520);
    this.lights = new Quads(gl, 600);
    this.crowns = new Crowns(gl);
  }

  /** css size, and how many of its pixels to work with per css pixel */
  resize(w: number, h: number, px: number) {
    const { gl } = this;
    const W = Math.max(8, Math.round(w * px));
    const H = Math.max(8, Math.round(h * px));
    this.size = [w, h];
    if (this.canvas.width === W && this.canvas.height === H && this.film) return;
    this.canvas.width = W;
    this.canvas.height = H;
    this.px = W / w;
    this.film?.forEach((t) => free(gl, t));
    free(gl, this.wetNow!);
    free(gl, this.mask!);
    this.film = [target(gl, W, H, gl.RGBA16F), target(gl, W, H, gl.RGBA16F)];
    this.wetNow = target(gl, W, H, gl.RGBA16F);
    this.mask = target(gl, W, H, gl.RGBA8);
    free(gl, this.pool!);
    this.pool = target(gl, Math.ceil(w / 2), Math.ceil(h / 2), gl.RG16F);
    this.masked = "";
  }

  // ---- things that happen ------------------------------------------------

  private run(x: number, y: number, r: number) {
    if (this.want("runs") && this.runs.length < 110) this.runs.push({ x, y, r, v: 0, seed: rnd(1e3), wall: null, side: 0, bend: 0, way: [0, 1], born: 0 });
  }

  private drip(x: number, y: number, r: number) {
    if (this.drips.length < 60) this.drips.push({ x, y, r, len: 0, max: rnd(10, 34), v: rnd(14, 40), loose: false });
  }

  /** Liquid thrown out from a point, most of it one way. */
  splash(x: number, y: number, s: number, dir = rnd(Math.PI * 2), wide = 1.1) {
    const n = Math.round(10 + 46 * s);
    for (let i = 0; i < n && this.flying.length < 500; i++) {
      const a = dir + (rnd() + rnd() + rnd() - 1.5) * wide;
      const v = (rnd() ** 1.6 * 900 + 60) * (0.35 + s);
      this.flying.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60 * s, r: 0.7 + rnd() ** 3 * 4.6 * (0.5 + s * 0.7), t: 0, end: rnd(0.07, 0.34), near: rnd() ** 4 * s });
    }
  }

  /** The surface gives way around a point. */
  crack(x: number, y: number, s: number) {
    const arms = 4 + Math.floor(rnd(3.5));
    const a0 = rnd(Math.PI * 2);
    const branch = (px: number, py: number, a: number, len: number, w: number, at: number, depth: number) => {
      const n = 4 + Math.floor(rnd(4));
      let r = w;
      for (let i = 0; i < n; i++) {
        a += (rnd() - 0.5) * 1.1;
        const l = (len / n) * rnd(0.6, 1.4);
        const nx = px + Math.cos(a) * l;
        const ny = py + Math.sin(a) * l;
        const nr = Math.max(0.35, r * rnd(0.62, 0.95));
        this.lines.push({ x0: px, y0: py, x1: nx, y1: ny, r0: r, r1: nr, at, heat: 1 });
        at += 0.008;
        if (depth < 2 && rnd() < 0.42) branch(nx, ny, a + (rnd() < 0.5 ? 1 : -1) * rnd(0.5, 1.2), len * rnd(0.25, 0.5), nr * 0.75, at, depth + 1);
        px = nx;
        py = ny;
        r = nr;
      }
    };
    for (let i = 0; i < arms; i++) branch(x, y, a0 + (i / arms) * Math.PI * 2 + rnd(-0.4, 0.4), rnd(50, 150) * (0.5 + s), 1.4 + 1.9 * s, 0, 0);
    if (this.want("sparks")) this.spark(x, y, 6 + 14 * s);
  }

  /** Four long cuts that open one after another and bleed. */
  claw({ x, y, len, a }: Swipe) {
    const nx = -Math.sin(a);
    const ny = Math.cos(a);
    for (let k = 0; k < 4; k++) {
      const off = (k - 1.5) * (30 + rnd(8));
      const l = len * [0.78, 1, 0.94, 0.7][k] * rnd(0.92, 1.06);
      const sx = x + nx * off - Math.cos(a) * l * 0.5 + rnd(-10, 10);
      const sy = y + ny * off - Math.sin(a) * l * 0.5 + rnd(-10, 10);
      const n = 26;
      let px = sx;
      let py = sy;
      const width = (t: number) => (0.5 + 6.6 * Math.sin(Math.PI * Math.min(1, t * 1.25) ** 0.8) ** 0.8 * (1 - t * 0.35)) * [0.75, 1, 1, 0.7][k];
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const bend = Math.sin(t * Math.PI) * 16 + (rnd() - 0.5) * 1.6;
        const qx = sx + Math.cos(a) * l * t + nx * bend;
        const qy = sy + Math.sin(a) * l * t + ny * bend;
        this.lines.push({ x0: px, y0: py, x1: qx, y1: qy, r0: width(t - 1 / n), r1: width(t), at: k * 0.028 + t * 0.075, heat: 0.7 });
        if (i > 4 && rnd() < 0.24) this.later.push({ at: 0.12 + t * 0.2 + rnd(0.25), f: () => this.run(qx, qy + 2, rnd(1.4, 3.4)) });
        px = qx;
        py = qy;
      }
    }
  }
  private later: { at: number; f: () => void }[] = [];

  spark(x: number, y: number, n: number) {
    for (let i = 0; i < n && this.sparks.length < 400; i++) {
      const a = rnd(Math.PI * 2);
      const v = rnd() ** 2 * 520 + 30;
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, r: rnd(0.7, 2), t: 0, end: rnd(0.25, 0.9) });
    }
  }

  /** What's in `el`, seen in `box`, moved by this much, and takes the liquid on it along. */
  scroll(el: Element, box: Rect, dx: number, dy: number) {
    let s = this.slides.find((s) => s.el === el);
    if (!s) this.slides.push((s = { el, box, dx: 0, dy: 0 }));
    s.box = box;
    s.dx += dx;
    s.dy += dy;
    const stays = (q: Run | Drip) => {
      if (!inside(box, q.x, q.y)) return true;
      q.x -= dx;
      q.y -= dy;
      return inside(box, q.x, q.y); // scrolled away
    };
    this.runs = this.runs.filter(stays);
    this.drips = this.drips.filter(stays);
  }

  /** Another page: the old one takes its stains with it. */
  turn(main: Rect) {
    this.slides = [];
    this.wipe = 0.0001;
    this.runs = this.runs.filter((r) => !inside(main, r.x, r.y));
    this.drips = this.drips.filter((r) => !inside(main, r.x, r.y));
  }

  hit(what: Hit, s: number, c: Scene) {
    const want = (this.want = c.want);
    const k = c.power * c.look.liquid;
    const d = c.power * c.look.damage;
    if (what === "kick") {
      const n = s * (1 + 2.4 * k) * (0.5 + rnd());
      for (let i = 0; i < n; i++) this.leak(c, rnd(1.3, 2.2 + 2.6 * s * k));
    }
    if (what === "clap") {
      const p = this.edge(c);
      if (rnd() < 0.35 + 0.5 * s) {
        if (want("splatter")) this.splash(p.x, p.y, 0.25 + 0.55 * s * k, p.a, 0.9);
        if (want("crowns")) this.crowns.add(p.x, p.y, (70 + 150 * s) * (0.5 + 0.6 * k), p.a);
      }
      if (want("cracks") && rnd() < s * 0.55 * d) this.crack(p.x, p.y, s * (0.4 + 0.5 * d));
    }
    if (what === "drop") {
      const { main, stage } = c;
      const some = (x0: number, x1: number, y0: number, y1: number) => ({ x: main.x + main.w * rnd(x0, x1), y: main.y + main.h * rnd(y0, y1) });
      if (want("claws")) {
        // between the covers and the writing: where there is little room, small ones win. They don't show on covers, so better there than on words
        const full = [...words(c, 3), ...[...c.covers, c.dock].map((r) => ({ ...r, k: 0.6 }))];
        const swipe = () => ({ ...some(0.14, 0.86, 0.22, 0.82), len: rnd(220, 560), a: rnd(0.9, 1.25) + (rnd() < 0.5 ? 0 : Math.PI / 2 - 0.4) });
        this.claw(clearest(full, 9, swipe, cuts, 60));
      }
      if (want("cracks")) {
        const p = clearest(words(c), 70, () => rim(stage), (q) => [q], 12);
        this.crack(p.x, p.y, 1.1);
      }
      const big = Math.min(c.w, c.h);
      const burst = (x: number, y: number, size: number, n: number, a?: number, wide?: number) => {
        if (want("crowns")) this.crowns.add(x, y, big * size, a);
        if (want("splatter")) this.splash(x, y, n * k, a, wide);
      };
      const { x, y } = clearest(words(c), 170, () => some(0.25, 0.75, 0.25, 0.65), (q) => [q]);
      burst(x, y, rnd(0.52, 0.64) * (0.6 + 0.4 * k), 1.1, undefined, 6);
      for (let i = 0; i < 2; i++) {
        const p = this.edge(c);
        this.later.push({ at: rnd(0.05, 0.22), f: () => burst(p.x, p.y, rnd(0.2, 0.34), 0.8, p.a, 1.2) });
      }
      for (let i = 0; i < 16 * k; i++) this.leak(c, rnd(2, 5.4));
    }
    if (s > 0.45 && (what === "drop" || what === "kick" || what === "clap") && want("sparks")) {
      const p = this.edge(c);
      this.spark(p.x, p.y, (4 + 18 * s) * c.look.sparks * c.power);
    }
    // never more than about three flashes a second, and only faint ones unless they're switched on
    if ((what === "drop" || (s > 0.6 && what !== "hat")) && c.t - this.lastFlash > 0.4) {
      this.lastFlash = c.t;
      this.flash = (what === "drop" ? 1 : s * 0.6) * (c.flashes ? 1 : 0.16) * c.power;
    }
  }

  /** Somewhere liquid can come out: the top of the window, of the player, of a panel, or under a cover. */
  private leak(c: Scene, r: number) {
    const [runs, drips] = [c.want("runs"), c.want("drips")];
    if (!runs && !drips) return;
    const w = runs && drips ? rnd() : runs ? rnd(0.8) : 0.9;
    const { stage, panels, covers } = c;
    if (w < 0.34) return this.run(rnd(6, c.w - 6), -4, r);
    if (w < 0.62 && stage.w) {
      const x = stage.x + rnd(6, stage.w - 6);
      return this.run(x, topAt(stage, x) + 1, r);
    }
    const list = w < 0.8 && panels.length ? panels : covers;
    const p = pick(list.filter((q) => q.y + q.h > 40 && q.y < c.h - 30));
    if (!p) return this.run(rnd(6, c.w - 6), -4, r);
    const x = p.x + rnd(6, p.w - 6);
    if (list === panels && p.y > 30) this.run(x, topAt(p, x) + 1, r);
    else if (drips) this.drip(x, bottomAt(p, x), r * 0.9);
  }

  /** A point on an edge, away from writing if it can be helped. */
  private edge(c: Scene) {
    const some = [...c.covers.slice(0, 14), ...c.panels, c.stage].filter((q) => q.w > 60 && q.y < c.h - 20 && q.y + q.h > 60);
    return clearest(words(c), 80, () => rim(pick(some) ?? c.main), (p) => [p]);
  }

  // ---- every frame ---------------------------------------------------------

  private step(c: Scene) {
    const { dt } = c;
    const m = this.marks;
    const d = this.drops;
    const push = 0.55 + 1.9 * beat.low * beat.low + 5 * beat.kick * beat.kick;
    if (!c.want("runs")) this.runs = [];
    if (!c.want("drips")) this.drips = [];

    this.later = this.later.filter((l) => (l.at -= dt) > 0 || (l.f(), false));
    this.lines = this.lines.filter((l) => {
      if ((l.at -= dt) > 0) return true;
      m.add(l.x0, l.y0, l.x1, l.y1, l.r0, l.r1, 1, l.heat);
      return false;
    });

    this.runs = this.runs.filter((q) => {
      q.born += dt;
      // blood doesn't run evenly: it hesitates, gathers and lets go
      const stick = clamp(0.62 + 0.75 * wob(q.y * 0.021 + q.seed) + 0.35 * wob(q.born * 1.7 + q.seed), 0.03, 1.4);
      const goal = 26 * q.r ** 1.45 * stick * push;
      q.v += (goal - q.v) * (1 - Math.exp(-dt * 9));
      const ds = Math.min(q.v * dt, 26);
      if (q.wall && !c.covers.includes(q.wall)) q.wall = same(q.wall, c.covers); // measured again
      let { x, y } = q;
      for (let left = ds; left > 0; left -= 6) {
        const d = Math.min(left, 6);
        const w = q.wall;
        const off = q.r * 0.4;
        if (w) {
          // along the top of a cover, around its corner and down the side
          const round = w.r[q.side < 0 ? 0 : 1];
          const end = q.side < 0 ? w.x + round : w.x + w.w - round;
          if (!q.bend && (end - x) * q.side > 0) {
            x += q.side * d * 0.8;
            y = w.y - off;
          } else {
            q.bend += (d * (0.5 + 0.5 * Math.sin(q.bend + 0.25))) / (round + off);
            const a = Math.min(q.bend, Math.PI / 2);
            x = end + q.side * Math.sin(a) * (round + off);
            y = w.y + round - Math.cos(a) * (round + off);
            if (q.bend >= Math.PI / 2) (q.wall = null), (q.bend = 0);
          }
        } else {
          y += d;
          x += d * (0.32 * wob(y * 0.017 + q.seed * 3) + 0.16 * wob(y * 0.06 + q.seed * 7));
          for (const r of c.covers) {
            if (x < r.x - off || x > r.x + r.w + off || y < r.y - off || y > r.y + r.h) continue;
            const right = x > r.x + r.w * (0.5 + 0.2 * wob(q.seed));
            const round = r.r[+right];
            if (y < r.y + round || q.y <= r.y + 6) {
              const top = topAt(r, x) - off;
              if (y < top) continue;
              // it lands on top, or somewhere on the curve
              q.wall = r;
              q.side = right ? 1 : -1;
              const past = (x - (right ? r.x + r.w - round : r.x + round)) * q.side;
              q.bend = past > 0 ? Math.asin(Math.min(1, past / (round + off))) + 1e-3 : 0;
              y = top;
            } else {
              const side = x > r.x + r.w / 2;
              x = sideAt(r, y, side) + (side ? off : -off) * 1.6;
            }
            break;
          }
        }
        const r1 = q.r * (0.62 + 0.16 * wob(y * 0.11 + q.seed));
        m.add(q.x, q.y, x, y, r1, r1, 0, 0.42);
        const l = Math.hypot(x - q.x, y - q.y);
        q.r -= l * (0.0016 + 0.0009 * q.r);
        if (l > 0) for (const i of [0, 1] as const) q.way[i] += (((i ? y - q.y : x - q.x) / l) - q.way[i]) * Math.min(1, l / 7);
        q.x = x;
        q.y = y;
      }
      if (q.r < 0.9 || y > c.h + 12) {
        m.add(x, y, x, y + 1, Math.max(q.r, 1.2) * 1.25, Math.max(q.r, 1.2) * 1.2, 2, 0.5);
        return false;
      }
      const tail = q.r * 1.5 + q.v * 0.012;
      d.add(x - q.way[0] * tail, y - q.way[1] * tail, x, y, q.r * 0.7, q.r * 1.16, 2, 0.62);
      return true;
    });

    this.drips = this.drips.filter((q) => {
      if (!q.loose) {
        q.len += dt * q.v * (0.4 + q.len / q.max) * push;
        const k = clamp(q.len / q.max);
        d.add(q.x, q.y, q.x, q.y + q.len, q.r * (1.1 - 0.75 * k), q.r * (0.55 + 0.6 * k), 2, 0.7);
        m.add(q.x - q.r * 1.4, q.y, q.x + q.r * 1.4, q.y, q.r * 0.7, q.r * 0.7, 0, 0.5);
        if (q.len >= q.max) {
          q.loose = true;
          q.y += q.len;
          q.v = 40;
        }
        return true;
      }
      q.v += 1900 * dt;
      const y = q.y + q.v * dt;
      // it lands on whatever is below: another cover, a panel, the bottom of the window
      const floor = c.covers.find((r) => q.x > r.x && q.x < r.x + r.w && q.y < topAt(r, q.x) && y >= topAt(r, q.x));
      if (floor || y > c.h) {
        const fy = floor ? topAt(floor, q.x) : c.h;
        this.splash(q.x, fy - 1, 0.02 + q.r * 0.02, -Math.PI / 2, 1.6);
        if (floor) this.run(q.x, fy - 7, q.r);
        return false;
      }
      d.add(q.x, q.y, q.x, y, q.r * 0.5, q.r, 2, 0.8);
      q.y = y;
      return true;
    });

    this.flying = this.flying.filter((q) => {
      q.t += dt;
      const x0 = q.x;
      const y0 = q.y;
      const drag = Math.exp(-dt * 2.2);
      q.vx *= drag;
      q.vy = q.vy * drag + 900 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.t < q.end) {
        const k = 1 + q.near * 9 * (q.t / q.end);
        d.add(x0 - q.vx * 0.006, y0 - q.vy * 0.006, q.x, q.y, q.r * 0.4 * k, q.r * k, 2, 0.8);
        return true;
      }
      if (q.near > 0.25) return false; // flew past the viewer
      const v = Math.hypot(q.vx, q.vy) || 1;
      const l = Math.min(26, v * 0.022);
      m.add(q.x, q.y, q.x + (q.vx / v) * l, q.y + (q.vy / v) * l, q.r, q.r * 0.22, 0, 0.6);
      for (let i = rnd(3) * +(q.r > 1.6); i > 0; i--) {
        const f = rnd(1.1, 2.1);
        const o = rnd(-1, 1) * q.r;
        const px = q.x + (q.vx / v) * l * f - (q.vy / v) * o;
        const py = q.y + (q.vy / v) * l * f + (q.vx / v) * o;
        m.add(px, py, px, py, q.r * rnd(0.15, 0.4), q.r * 0.2, 0, 0.8);
      }
      if (q.r > 2.3 && rnd() < 0.6) this.run(q.x, q.y, q.r * 0.8);
      return false;
    });

    this.sparks = this.sparks.filter((q) => {
      q.t += dt;
      if (q.t > q.end) return false;
      q.vx *= Math.exp(-dt * 2.4);
      q.vy = q.vy * Math.exp(-dt * 2.4) + (260 - 420 * (q.t / q.end)) * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      const k = 1 - q.t / q.end;
      this.lights.add(q.x - q.vx * 0.014, q.y - q.vy * 0.014, q.x, q.y, q.r * 2.2, q.r, 0, k * (0.6 + 0.8 * rnd()));
      return true;
    });
  }

  /** Draws the live liquid as one soft field; the light pass finds its surface. */
  private melt(live: Liquid) {
    const { gl, bits } = this;
    gl.bindVertexArray(bits.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, bits.buf);
    if (bits.size < live.drops.byteLength) {
      bits.size = live.drops.byteLength;
      gl.bufferData(gl.ARRAY_BUFFER, bits.size, gl.DYNAMIC_DRAW);
      for (const [i, size, at] of [[0, 4, 0], [1, 1, 16]]) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, 20, at);
        gl.vertexAttribDivisor(i, 1);
      }
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, live.drops, 0, live.n * 5);
    drawTo(gl, this.pool, true);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.blob.use({ uSize: this.size, uR: live.gap * 2.7 });
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, live.n);
    gl.bindVertexArray(null);
  }

  /** The beast's fur hangs a little way over the top of every cover. */
  private hem(c: Scene) {
    const { gl } = this;
    if (!this.fur) {
      const field = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, field);
      for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.LINEAR);
      for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
      this.fur = { draw: new Fur(gl), locks: new Quads(gl, 1500), field };
    }
    const { draw, locks, field } = this.fur;
    for (const r of c.covers) {
      if (r.w < 60 || !r.r[0]) continue; // too small, or cut off at the top
      const n = Math.round(r.w / 8);
      for (let i = 0; i < n; i++) {
        const f = (s: number) => ((Math.sin((i + 1) * 91.7 * s + r.w * 1.7 + Math.round(r.x)) * 43758.5453) % 1 + 1) % 1;
        const u = (i + 0.2 + 0.6 * f(1)) / n;
        const x = r.x + u * r.w;
        locks.add(x, topAt(r, x) - 13 - 7 * f(2), 30 + 17 * f(3), 15 + 7 * f(4), (0.5 - u) * 0.35 + (f(5) - 0.5) * 0.5, f(6), 0.35 + 0.65 * f(7), 0.95);
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, field);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, sheet.nx, sheet.ny, 0, gl.RGBA, gl.FLOAT, sheet.data);
    draw.draw(locks, {
      uLong: c.on.hem, uField: { tex: field }, uQuiet: { tex: field }, uEyes: NOBODY, uSize: this.size, uRes: [this.canvas.width, this.canvas.height], uT: c.t % 3600, uStand: 0, uShiver: beat.hat, uQuietly: 0, uUnder: 0, uRoot: 0.4, uMask: this.mask!, uBelow: 1,
      uTint: c.worlds.beast.light, uHot: c.worlds.beast.hot, uAlbum: c.album, uLow: beat.low, uKick: beat.glow, uDrop: 0, uPower: c.power,
    });
  }

  /** False once there's nothing left to see, so the loop can rest. */
  frame(c: Scene, live: Liquid | null) {
    const { gl, px } = this;
    const { look, on } = c;
    const H = this.canvas.height;
    this.want = c.want;
    this.step(c);

    // the mask follows the page
    const key = [c.covers, c.text, [c.dock], c.floats].map((l) => l.map((r) => `${r.x | 0},${r.y | 0},${r.w | 0},${r.h | 0}`).join()).join("|");
    if (key !== this.masked) {
      this.masked = key;
      drawTo(gl, this.mask, true);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      for (const r of c.text) this.boxes.add(r.x, r.y, r.x + r.w, r.y + r.h, ...r.r);
      this.box.use({ uSize: this.size, uInto: [0, 1, 0, 0], uSoft: 7 });
      this.boxes.draw();
      for (const r of c.covers) this.boxes.add(r.x, r.y, r.x + r.w, r.y + r.h, ...r.r);
      this.box.use({ uSize: this.size, uInto: [1, 0, 0, 0], uSoft: 0.6 });
      this.boxes.draw();
      this.boxes.add(c.dock.x, c.dock.y, c.dock.x + c.dock.w, c.dock.y + c.dock.h, ...c.dock.r);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // what's under it doesn't count there
      this.box.use({ uSize: this.size, uInto: [0, 0, 1, 1], uSoft: 0.6 });
      this.boxes.draw();
      for (const r of c.floats) this.boxes.add(r.x, r.y, r.x + r.w, r.y + r.h, ...r.r);
      this.box.use({ uSize: this.size, uInto: [1, 0, 1, 1], uSoft: 0.6 });
      this.boxes.draw();
    }

    // take along what lies on something that was scrolled
    gl.disable(gl.BLEND);
    const flow = (box: Rect, dx: number, dy: number, more: Record<string, number>) => {
      const [a, b] = this.film!;
      drawTo(gl, b);
      this.flow.use({ uFilm: a, uBox: [box.x * px, H - (box.y + box.h) * px, (box.x + box.w) * px, H - box.y * px], uShift: [dx, -dy], uDt: 0, uDry: 0, uHeal: 0, uWipe: 1, uSag: 0, ...more });
      fullscreen(gl);
      this.film = [b, a];
    };
    for (const s of this.slides) {
      const [dx, dy] = [Math.round(s.dx * px), Math.round(s.dy * px)];
      if (!dx && !dy) continue;
      flow(s.box, dx, dy, {});
      s.dx -= dx / px;
      s.dy -= dy / px;
    }
    // sag and dry; what was just switched off doesn't stay around for long
    const gone = (...parts: Part[]) => +parts.some((p) => on[p] > 0 && !c.want(p));
    flow(c.main, 0, 0, { uDt: c.dt, uDry: (c.playing ? 0.13 : 0.3) + 5 * gone("runs", "drips", "splatter"), uHeal: (0.32 + 14 * gone("cracks", "claws")) * px, uWipe: this.wipe, uSag: (c.dt * 0.55) / px });
    this.wipe = 1;
    const [film] = this.film!;

    // add what is new
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    this.stroke.use({ uSize: this.size });
    const busy = this.marks.n + this.drops.n + this.lights.n > 0 || !!live;
    this.marks.draw();
    drawTo(gl, this.wetNow, true);
    this.drops.draw();

    if (live?.n) this.melt(live);

    // light it
    this.flash *= Math.exp(-c.dt / 0.07);
    gl.disable(gl.BLEND);
    drawTo(gl, null, true);
    this.light.use({
      uFilm: film, uDrops: this.wetNow!, uMask: this.mask!, uPool: this.pool!, uLive: live?.n ? 1 : 0, uRes: [this.canvas.width, H], uSize: this.size, uPx: px, uT: c.t % 97,
      uDeep: look.deep, uThin: look.thin, uTint: look.light, uMetal: look.metal, uLow: beat.low, uKick: beat.glow,
      uFlash: this.flash * on.glow, uGrain: look.grain * on.grain, uVig: look.vignette * on.edges, uPower: c.power,
    });
    fullscreen(gl);
    this.crowns.draw(c, this.mask!, [this.canvas.width, H], this.size);
    if (on.hem > 0.02) this.hem(c);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.glow.use({ uSize: this.size, uTint: look.light, uHot: look.hot });
    this.lights.draw();

    this.quiet = busy ? 0 : this.quiet + c.dt;
    return this.quiet < 22;
  }

  destroy() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

const NOBODY = new Float32Array(36);
/** The same cover in a newer measurement, if it's still there. */
const same = (r: Rect, list: Rect[]) => list.find((q) => Math.abs(q.x - r.x) < 3 && Math.abs(q.w - r.w) < 3 && Math.abs(q.y - r.y) < 30) ?? null;
const inside = (r: Rect, x: number, y: number) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
