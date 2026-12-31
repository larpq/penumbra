import type { Hit } from "../beat";
import type { GL, Target } from "../gl";
import type { Scene } from "../scene";

/** What every single thing on the app draws into. `mask`: covers (red), writing (green), dock and menus (blue). */
export type Sheet = { mask: Target; res: [number, number]; size: [number, number]; px: number };

/** Something that sits on the app, besides liquid and cracks: made when it's first switched on. */
export type Thing = {
  hit?(what: Hit, s: number, c: Scene): void;
  /** Its turn to draw into pictures of its own, before anything goes on the app. */
  before?(c: Scene): void;
  /** `on`: 0..1, it fades when it's switched on or off. Blending is set up for premultiplied colour. */
  draw(c: Scene, on: number, to: Sheet): void;
};
export type MakeThing = new (gl: GL) => Thing;

/** A quad around a line from a.xy to a.zw, b.x to b.y thick. */
export const LINE = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize, uOff; out vec2 vP; flat out vec4 vA, vB;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1., d = a.zw - a.xy; float l = length(d), r = max(b.x, b.y) + 1.5;
  vec2 x = l > 1e-4 ? d / l : vec2(1, 0), y = vec2(-x.y, x.x);
  vP = mix(a.xy, a.zw, c.x * .5 + .5) + (x * c.x + y * c.y) * r; vA = a; vB = b;
  gl_Position = vec4(((vP + uOff) / uSize * 2. - 1.) * vec2(1, -1), 0, 1);
}`;
/** A turned square around a.xy, a.z big, turned by a.w. vC goes from -1 to 1. */
export const SPOT = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize, uOff; out vec2 vC; flat out vec4 vA, vB;
void main() {
  vC = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vA = a; vB = b; float s = sin(a.w), c = cos(a.w);
  gl_Position = vec4(((a.xy + mat2(c, s, -s, c) * vC * a.z + uOff) / uSize * 2. - 1.) * vec2(1, -1), 0, 1);
}`;
/** Linear light with how much it covers, as a premultiplied screen colour. */
export const PUT = `vec4 put(vec3 c, float a) { return vec4(pow(max(c, 0.), vec3(1. / 2.2)) * a, a); }`;
/** Sprinkles: their six colours, how they catch the light, and a layer of them that sticks in something. Needs NOISE. */
export const CANDY = `
vec3 sugar(float i) { return i < 1. ? vec3(1., .22, .40) : i < 2. ? vec3(1., .66, .16) : i < 3. ? vec3(.22, .82, .52) : i < 4. ? vec3(.20, .58, 1.) : i < 5. ? vec3(.60, .32, .95) : vec3(.96); }
vec3 sweet(vec3 c, vec3 n) { float l = clamp(dot(n, normalize(vec3(-.42, .72, .55))) * .6 + .42, 0., 1.); return c * (.34 + .72 * l) + pow(max(n.y * .75 + n.z * .55 - .1, 0.), 14.) * .28; }
vec4 candy(vec2 p, float size, float seed, vec3 n) {
  vec4 o = vec4(0); vec2 g = floor(p / size);
  for (int k = 0; k < 9; k++) {
    vec2 c = g + vec2(k % 3 - 1, k / 3 - 1), h = hash2(c + seed); if (h.x > .46) continue;
    float t = h.y * 6.28; vec2 d = p - (c + .3 + .4 * h) * size, a = vec2(cos(t), sin(t)); d -= a * clamp(dot(d, a), -2.7, 2.7); float l = length(d) / 1.75;
    if (l < 1.) o = vec4(sweet(sugar(floor(hash(c + seed + 7.) * 6.)), normalize(n * .5 + vec3(d.x, -d.y, 1.75 * sqrt(1. - l * l)) / 1.75)), smoothstep(1., .7, l));
  }
  return o;
}`;
