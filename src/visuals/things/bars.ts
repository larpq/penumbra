import { beat } from "../beat";
import { NOISE, Program, Quads, type GL } from "../gl";
import { clamp, wob, type Scene } from "../scene";
import { PUT, type Sheet, type Thing } from "./common";

/** An equalizer made of leds along the bottom of every cover: low notes on the left, high ones on the right. */

const BANDS = 24;

/** a: the cover. b: how round its lower corners are, how big one led is, which cover it is. */
const FOOT = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vP; flat out vec4 vA, vB;
void main() { vA = a; vB = b; vP = vec2(gl_VertexID & 1, gl_VertexID >> 1) * vec2(a.z, a.w * .3) + vec2(0., a.w * .7); gl_Position = vec4(((a.xy + vP) / uSize * 2. - 1.) * vec2(1, -1), 0, 1); }`;
const LEDS = `
in vec2 vP; flat in vec4 vA, vB; uniform vec3 uTint, uHot; uniform float uBand[${BANDS}], uTop[${BANDS}], uOn, uKick; out vec4 o;
${NOISE}${PUT}
void main() {
  float led = vB.z, n = floor(vA.z / (led * 1.9)), x = vP.x / vA.z * n, i = floor(x), up = (vA.w - vP.y) / led, rows = floor(min(vA.w * .2 / led, 9.));
  float at = clamp((i + .5) / n, 0., 1.) * ${BANDS - 1}., own = .72 + .5 * hash(vec2(i, vB.w)); int j = int(at); float f = fract(at);
  float level = mix(uBand[j], uBand[min(j + 1, ${BANDS - 1})], f) * own * rows, top = floor(mix(uTop[j], uTop[min(j + 1, ${BANDS - 1})], f) * own * rows);
  float row = floor(up); vec2 q = abs(vec2(fract(x) - .5, fract(up) - .5)); float px = 1. / (led * 1.9);
  float shape = smoothstep(.40, .40 - px, q.x) * smoothstep(.36, .36 - px * 1.9, q.y), lit = step(row + .5, level) + step(abs(row - top), .1) * step(.5, top);
  vec2 c = vec2(vP.x < vA.z * .5 ? vP.x : vA.z - vP.x, vA.w - vP.y); float r = vP.x < vA.z * .5 ? vB.y : vB.x, out_ = c.x < r && c.y < r ? length(c - r) - r : -1.;
  float k = row / max(rows - 1., 1.), a = shape * clamp(lit, 0., 1.) * step(row, rows - .5);
  vec3 ink = mix(uTint * 1.1 + .02, uHot, smoothstep(.45, 1., k)) * (1. + .5 * uKick) + .06;
  float dark = .42 * exp(-up / rows * 1.6);   // so they can be seen on a bright cover
  vec4 l = put(ink, .95 * a); o = (l + vec4(0., 0., 0., dark) * (1. - l.a)) * uOn * smoothstep(.5, -.5, out_);
}`;

export class Bars implements Thing {
  private leds: Program;
  private quads: Quads;
  private band = new Float32Array(BANDS);
  private top = new Float32Array(BANDS);

  constructor(gl: GL) {
    this.leds = new Program(gl, LEDS, FOOT);
    this.quads = new Quads(gl, 60);
  }

  draw(c: Scene, on: number, to: Sheet) {
    const { dt, t } = c;
    const hill = (x: number, at: number, wide: number) => Math.exp(-(((x - at) / wide) ** 2));
    for (let i = 0; i < BANDS; i++) {
      const x = i / (BANDS - 1);
      const sound = beat.low * hill(x, 0.02, 0.24) + 0.5 * beat.kick * hill(x, 0, 0.16) + beat.mid * hill(x, 0.42, 0.24) + 0.4 * beat.clap * hill(x, 0.6, 0.2) + beat.high * hill(x, 0.85, 0.24) + 0.5 * beat.hat * hill(x, 1, 0.2);
      const goal = clamp(sound * (0.75 + 0.5 * wob(t * 9 + i * 13)));
      this.band[i] += (goal - this.band[i]) * (1 - Math.exp(-dt * (goal > this.band[i] ? 38 : 9)));
      this.top[i] = Math.max(this.band[i], this.top[i] - dt * 0.55);
    }
    // a cover that's cut off below has no lower edge
    for (const r of c.covers) if (r.w > 60 && r.r[2] && r.h > r.w * 0.6) this.quads.add(r.x, r.y, r.w, r.h, r.r[2], r.r[3], clamp(r.w / 42, 3.2, 6.5), (r.id ?? 0) % 97);
    const look = c.worlds.concert;
    this.leds.use({ uSize: to.size, uTint: look.light, uHot: look.hot, uBand: this.band, uTop: this.top, uOn: on, uKick: beat.glow * c.power });
    this.quads.draw();
  }
}
