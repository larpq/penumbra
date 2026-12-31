import { NOISE, type GL, type Value } from "../gl";
import type { Hit } from "../beat";
import type { Scene } from "../scene";

/** One place behind the app. Every look has its own. */
export type World = {
  /** another song plays */
  name?(text: string, seed: string, t: number): void;
  hit?(what: Hit, s: number, c: Scene): void;
  /** `u` holds everything in COMMON; the world adds its own and fills the screen. */
  frame(c: Scene, u: Record<string, Value>): void;
};
export type MakeWorld = new (gl: GL) => World;

export const COMMON = `
uniform sampler2D uSmoke, uQuiet; uniform vec2 uRes, uSize, uC, uEye; uniform vec3 uTint, uHot, uAlbum;
/** uKick lights things up (kept to three times a second), uHit moves them */
uniform float uT, uR, uLow, uMid, uHigh, uKick, uHit, uClap, uDrop, uEnergy, uPower, uPx; out vec4 o;
${NOISE}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
/** the end of every world: light to screen colours, quieter behind writing, see-through at the middle */
vec4 done(vec3 c, vec2 u);
/** to screen colours: blacks stay black, bright light keeps its colour */
vec3 screen(vec3 c) { c = max(c, 0.); float m = max(max(c.r, c.g), c.b); return pow(c * (m / (m + .022)) / (1. + m * .55), vec3(1. / 2.2)); }
vec4 done(vec3 c, vec2 u) {
  c *= (1. - .8 * texture(uQuiet, u).r) * (.35 + .65 * uPower);
  return vec4(screen(c), mix(.86, .97, smoothstep(.2, .9, length((u - .5) * vec2(1.1, 1.)))) * (.5 + .5 * uPower));
}
`;
