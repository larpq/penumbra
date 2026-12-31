import { HUSH, NOISE, type GL, type Value } from "../gl";
import type { Hit } from "../beat";
import type { Scene } from "../scene";

/** One place behind the app. Every look has its own, custom can have several at once. */
export type World = {
  /** another song plays */
  name?(text: string, seed: string, t: number): void;
  hit?(what: Hit, s: number, c: Scene): void;
  /** moves everything on, before anything is drawn */
  step?(c: Scene): void;
  /** Fills the screen. `u` holds everything in COMMON; the world adds its own. */
  under?(c: Scene, u: Record<string, Value>): void;
  /** Stands in front of all the backdrops, and in front of what other worlds have there. */
  over?(c: Scene, u: Record<string, Value>): void;
  top?(c: Scene, u: Record<string, Value>): void;
};
export type MakeWorld = new (gl: GL) => World;

export const COMMON = `
uniform sampler2D uSmoke, uQuiet; uniform vec2 uRes, uSize, uC, uEye; uniform vec3 uTint, uHot, uAlbum;
/** uKick lights things up (kept to three times a second), uHit moves them */
uniform float uT, uR, uLow, uMid, uHigh, uKick, uHit, uClap, uDrop, uEnergy, uPower, uPx, uSeveral; out vec4 o;
${NOISE}${HUSH}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
/** to screen colours: blacks stay black, bright light keeps its colour */
vec3 screen(vec3 c) { c = max(c, 0.); float m = max(max(c.r, c.g), c.b); return pow(c * (m / (m + .022)) / (1. + m * .55), vec3(1. / 2.2)); }
/** light to screen colours, quieter behind writing, see-through at the middle */
vec4 finish(vec3 c, vec2 u) {
  c = hush(c * (.35 + .65 * uPower), texture(uQuiet, u).r);
  return vec4(screen(c), mix(.86, .97, smoothstep(.2, .9, length((u - .5) * vec2(1.1, 1.)))) * (.5 + .5 * uPower));
}
/** The end of every world. a: how much it hides of the worlds behind it, if there are any. */
vec4 done(vec3 c, float a, vec2 u) { return uSeveral > .5 ? vec4(c, a) : finish(c, u); }
`;
