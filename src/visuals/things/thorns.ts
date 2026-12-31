import { beat, type Hit } from "../beat";
import { NOISE, Program, Quads, type GL } from "../gl";
import { clamp, wob, type Rect, type Scene } from "../scene";
import { LINE, PUT, SPOT, type Sheet, type Thing } from "./common";

/** Vines with thorns that creep along the edges of the covers. Their roses are black until a drop opens them. */

const VINE = `
in vec2 vP; flat in vec4 vA, vB; uniform vec3 uTint, uHot; uniform float uKick, uShade; out vec4 o;
${NOISE}${PUT}
void main() {
  vec2 d = vA.zw - vA.xy, q = vP - vA.xy; float l = length(d); vec2 x = l > 1e-4 ? d / l : vec2(1, 0), y = vec2(-x.y, x.x);
  float t = clamp(dot(q, x) / max(l, 1e-4), 0., 1.), r = mix(vB.x, vB.y, t), e = dot(q, y) / max(r, .05), dist = length(q - d * t);
  if (uShade > 0.) { o = vec4(0, 0, 0, uShade * (1. - smoothstep(r * .4, r + 2.2, dist))); return; }
  float a = clamp((r - dist) / fwidth(dist) + .5, 0., 1.); if (a <= 0.) discard;
  e = clamp(e, -1., 1.); vec2 f = y * e * vec2(1, -1); vec3 n = vec3(f, sqrt(max(1. - e * e, 0.)));
  float bark = noise(vec2(dot(vP, x) * .55, e * 2. + vB.w * 9.)), key = max(dot(n, vec3(-.46, .70, .54)), 0.);
  vec3 c = vec3(.010, .008, .013) + uTint * .006 + (uTint * .35 + .30) * (key * key * .085 * (.5 + bark) + pow(key, 22.) * .55);
  c += mix(uTint, uHot, .5) * pow(1. - n.z, 2.) * (.05 + .5 * uKick) * max(-n.y + .3, 0.);
  if (vB.z > .5) c += (uTint * .4 + .4) * t * t * .10;                          // thorns get paler towards the point
  o = put(c, a);
}`;

const LEAF = `
in vec2 vC; flat in vec4 vA, vB; uniform vec3 uTint, uHot; uniform float uKick, uShade; out vec4 o;
${NOISE}${PUT}
void main() {
  // from the stem at the bottom to the point at the top
  float t = vC.y * .5 + .5, w = .46 * pow(max(sin(3.1416 * pow(t, .8)), 0.), .85) * (1. + .10 * sin(t * 46.)), e = vC.x / max(w, .02), px = fwidth(vC.x);
  float a = clamp((w - abs(vC.x)) / px + .5, 0., 1.) * step(0., t) * step(t, 1.);
  if (uShade > 0.) { o = vec4(0, 0, 0, uShade * a); return; }
  if (a <= 0.) discard;
  float vein = smoothstep(.10, .0, abs(vC.x)) + .5 * smoothstep(.12, .0, abs(fract(t * 5. - abs(e) * .8) - .5) * (1. - .4 * abs(e))), fold = vC.x > 0. ? 1. : .45;
  vec3 c = (vec3(.006, .012, .012) + uTint * .010) * (.6 + fold) + (uTint * .4 + .25) * (.035 * fold * smoothstep(1., .2, abs(e)) + .030 * vein) + uHot * uKick * .03 * abs(e);
  o = put(c, a);
}`;

/** b: how far it's open, which one, how much light. */
const ROSE = `
in vec2 vC; flat in vec4 vA, vB; uniform vec3 uTint, uHot; uniform float uKick, uShade; out vec4 o;
${NOISE}${PUT}
const float N = 4.;
void main() {
  float r = length(vC) * 1.04, th = atan(vC.y, vC.x), open = vB.x, px = fwidth(r);
  if (uShade > 0.) { o = vec4(0, 0, 0, uShade * smoothstep(1., .55, r)); return; }
  if (r > 1.) discard;
  vec3 dark = uHot * vec3(.075, .05, .06) + .0015, lit = uHot * vec3(.62, .55, .6) + .012; vec3 c = vec3(0); float a = 0., under = 0.;
  // petals lie in rings; the inner ones are on top
  for (float k = N; k >= 0.; k--) {
    float full = 1. - k * .19, R = mix(.44 - .05 * k, full, smoothstep(k * .02, .55 + k * .07, open)), m = k > 2. ? 3. : 5.;
    float f = (th + vB.y * 6.28 + k * 2.4) * m / 6.2832, i = floor(f); f -= i;
    float edge = R * (1. - .17 * pow(abs(f - .5) * 2., 2.6) + .035 * sin(f * 9. + i * 5. + k)), in_ = clamp((edge - r) / px + .5, 0., 1.) * (1. - a);
    if (in_ <= 0.) { under = max(under, smoothstep(edge + .16, edge, r)); continue; }
    float h = clamp((r - R * .55) / (edge - R * .55), 0., 1.), key = .62 + .55 * dot(vec2(cos(th), sin(th)), vec2(-.55, .75)) * (.4 + .6 * h);
    float lap = smoothstep(.0, .16, f) * (.8 + .2 * smoothstep(1., .9, f));                        // each petal lies half under the next
    vec3 p = mix(dark, lit * .50, pow(h, 1.5) * key) * lap + lit * smoothstep(.78, .98, h) * (.10 + .60 * max(key - .35, 0.)) * lap;
    if (k >= N) p = mix(dark, lit * .42, smoothstep(.2, 1., abs(fract(th / 6.2832 + r * 5.5) - .5) * 2.));   // the heart of it is rolled up
    c += p * (1. - .82 * under) * in_; a += in_; under = max(under, smoothstep(edge + .16, edge, r));
  }
  c *= (.45 + .75 * open + 1.1 * uKick) * vB.z; c += uTint * .02 * a * max(vC.y, 0.);
  o = put(c / max(a, .01), a);
}`;

type Bit = { kind: 0 | 1 | 2 | 3; at: number; n: [number, number, number, number, number, number, number] };
type Vine = { w: number; h: number; bits: Bit[]; long: number; age: number; open: number; seen: number };

/** A point on the outline of a cover, `s` pixels from the start of its top edge going right, and the way out. */
function along(w: number, h: number, r: number, s: number): [number, number, number, number] {
  const arc = (Math.PI / 2) * r;
  const sides = [w - 2 * r, arc, h - 2 * r, arc, w - 2 * r, arc, h - 2 * r, arc];
  const around = sides.reduce((a, b) => a + b);
  s = ((s % around) + around) % around;
  let i = 0;
  while (s > sides[i]) s -= sides[i++];
  const turn = (cx: number, cy: number, from: number): [number, number, number, number] => {
    const a = from + s / r;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)];
  };
  const P = Math.PI;
  switch (i) {
    case 0: return [r + s, 0, 0, -1];
    case 1: return turn(w - r, r, -P / 2);
    case 2: return [w, r + s, 1, 0];
    case 3: return turn(w - r, h - r, 0);
    case 4: return [w - r - s, h, 0, 1];
    case 5: return turn(r, h - r, P / 2);
    case 6: return [0, h - r - s, -1, 0];
    default: return turn(r, r, P);
  }
}

/** The vines of one cover, measured from its top left corner. */
function grow(r: Rect, seed: number): Vine {
  const { w, h } = r;
  const bits: Bit[] = [];
  const f = (i: number) => (((Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453) % 1) + 1) % 1;
  const k = clamp(0.62 + w / 420, 0.8, 1.5);
  const round = Math.max(1, Math.max(...r.r));
  const start = -(h - 2 * round) - Math.PI * round * 0.5; // the bottom of its left side
  let long = 0;
  const vine = (from: number, length: number, way: 1 | -1, thick: number, id: number, late: number) => {
    let last: [number, number] | null = null;
    let side = 1;
    let next = 9;
    const [f1, f2] = [f(id * 7) * 9, f(id * 7 + 1) * 9];
    for (let s = 0; s <= length; s += 4) {
      const [x, y, nx, ny] = along(w, h, round, from + way * s);
      const off = (2.6 * Math.sin(s * 0.052 + f1) + 2.2 * wob(s * 0.05 + f2) + 1) * k;
      const p: [number, number] = [x + nx * off, y + ny * off];
      const at = late + s;
      const r1 = thick * k * (1 - 0.72 * (s / length) ** 1.6);
      if (last) {
        bits.push({ kind: 0, at, n: [last[0], last[1], p[0], p[1], r1, r1 * 0.985, f1] });
        if (s > next) {
          const a = Math.atan2(p[1] - last[1], p[0] - last[0]) + side * (1.05 + 0.35 * f(s + id));
          const l = (4.6 + 3.8 * f(s * 3 + id)) * k * (0.55 + 0.45 * thick / 2);
          bits.push({ kind: 1, at: at + 4, n: [p[0], p[1], p[0] + Math.cos(a) * (r1 + l), p[1] + Math.sin(a) * (r1 + l), r1 * 0.95, 0.12, f2] });
          side = -side;
          next = s + (9 + 11 * f(s + id * 5)) * k;
        }
      }
      last = p;
      long = Math.max(long, at);
    }
    return last!;
  };
  const leaf = (s: number, size: number, tilt: number, at: number) => {
    const [x, y, nx, ny] = along(w, h, round, s);
    bits.push({ kind: 2, at, n: [x + nx * size * 0.7, y + ny * size * 0.7, size * k, Math.atan2(ny, nx) - Math.PI / 2 + tilt, 0, 0, 0] });
  };
  const rose = (s: number, size: number, at: number, id: number) => {
    const [x, y, nx, ny] = along(w, h, round, s);
    leaf(s - 9 * k, 9.5, -0.95, at - 6);
    leaf(s + 9 * k, 8.5, 0.9, at - 4);
    bits.push({ kind: 3, at, n: [x + nx * 1.5 * k, y + ny * 1.5 * k, size * k, f(id) * 6, f(id + 1), 0, 0] });
  };
  // the strong one climbs the left side and lies down on the top, a thin one winds around it; the opposite corner has its own
  const reach = h - 2 * round + Math.PI * round * 0.5 + (w - 2 * round) * (0.42 + 0.4 * f(3));
  const base = start - round * 0.3;
  vine(base, reach, 1, 2, 1, 0);
  vine(base + 6, reach * (0.72 + 0.2 * f(4)), 1, 1.15, 2, 14);
  const far = w - 2 * round + Math.PI * round * 0.5 + h * 0.62;
  vine(far, h * (0.42 + 0.22 * f(5)), 1, 1.5, 3, 30);
  rose(-Math.PI * round * 0.25 + (f(6) - 0.5) * 8, 11.5, h * 0.9, 20);
  if (f(7) > 0.45) rose(w * (0.34 + 0.22 * f(8)), 7.5, h * 0.9 + w * 0.4, 30);
  rose(far + h * 0.32, 8, 30 + h * 0.3, 40);
  bits.sort((a, b) => a.kind - b.kind);
  return { w, h, bits, long, age: 0, open: 0, seen: 0 };
}

export class Thorns implements Thing {
  private vine: Program;
  private leaf: Program;
  private rose: Program;
  private lines: Quads;
  private leaves: Quads;
  private roses: Quads;
  private vines = new Map<number, Vine>();

  constructor(gl: GL) {
    this.vine = new Program(gl, VINE, LINE);
    this.leaf = new Program(gl, LEAF, SPOT);
    this.rose = new Program(gl, ROSE, SPOT);
    this.lines = new Quads(gl, 5200);
    this.leaves = new Quads(gl, 260);
    this.roses = new Quads(gl, 130);
  }

  hit(what: Hit, s: number) {
    for (const v of this.vines.values()) {
      if (what === "drop") v.open = 1.6;
      else if (what === "kick") v.open = Math.max(v.open, 0.34 * s + 0.1);
    }
  }

  draw(c: Scene, on: number, to: Sheet) {
    const { lines, leaves, roses } = this;
    c.covers.forEach((r, i) => {
      if (r.w < 88 || r.h < 88 || r.r.some((q) => !q)) return; // too small, or part of it is cut off
      const id = r.id ?? -i;
      let v = this.vines.get(id);
      if (!v || Math.abs(v.w - r.w) > 1.5 || Math.abs(v.h - r.h) > 1.5) {
        const age = v?.age ?? 0;
        this.vines.set(id, (v = grow(r, id * 0.618)));
        v.age = age;
      }
      v.seen = c.t;
      v.age += c.dt;
      v.open = Math.max(0, v.open - c.dt * (v.open > 1 ? 0.16 : 0.22));
      const tip = v.long * (1 - (1 - clamp(v.age / 2.6)) ** 2) * on + 2;
      const open = clamp(0.30 + v.open);
      for (const { kind, at, n } of v.bits) {
        const g = clamp((tip - at) / 16);
        if (g <= 0) continue;
        if (kind < 2) {
          // the end of it is thinner while it grows
          const thin = kind ? g : 0.35 + 0.65 * g;
          lines.add(r.x + n[0], r.y + n[1], r.x + (kind ? n[0] + (n[2] - n[0]) * g : n[2]), r.y + (kind ? n[1] + (n[3] - n[1]) * g : n[3]), n[4] * thin, n[5] * thin, kind, n[6]);
        } else if (kind === 2) leaves.add(r.x + n[0], r.y + n[1], n[2] * g, n[3] + 0.06 * Math.sin(c.t * 1.3 + n[0]) + 0.10 * beat.kick, 0, 0, 0, 0);
        else roses.add(r.x + n[0], r.y + n[1], n[2] * g * (0.72 + 0.34 * open + 0.05 * beat.kick), n[3], open, n[4], 1, 0);
      }
    });
    for (const [id, v] of this.vines) if (c.t - v.seen > 20) this.vines.delete(id);

    const look = c.worlds.rain;
    const u = { uSize: to.size, uTint: look.light, uHot: look.hot, uKick: beat.glow * c.power };
    for (const [draw, quads, dark] of [[this.vine, lines, 0.3], [this.leaf, leaves, 0.25], [this.rose, roses, 0.3]] as const) {
      draw.use({ ...u, uOff: [0.8, 1.8], uShade: dark });
      quads.draw(true);
      draw.use({ uOff: [0, 0], uShade: 0 });
      quads.draw();
    }
  }
}
