import { beat } from "../beat";
import { NOISE, Program, Quads, type GL } from "../gl";
import { Spring } from "../rig";
import { clamp, type Scene } from "../scene";
import { WET } from "../wet";
import { CANDY, PUT, type Sheet, type Thing } from "./common";

/** Icing that lies on top of every cover and runs down over its edge. The bass makes it sag. */

/** a: the cover. b: how round its upper corners are, its own number, how far the icing has come. */
const COAT = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vP; flat out vec4 vA, vB;
void main() { vA = a; vB = b; vP = mix(vec2(-12.), vec2(a.z + 12., min(a.w, 34. + a.z * .34)), vec2(gl_VertexID & 1, gl_VertexID >> 1)); gl_Position = vec4(((a.xy + vP) / uSize * 2. - 1.) * vec2(1, -1), 0, 1); }`;
const ICE = `
in vec2 vP; flat in vec4 vA, vB; uniform sampler2D uMask; uniform vec2 uRes; uniform vec3 uTint, uHot, uDeep, uThin; uniform float uSag, uKick, uCandy, uNight; out vec4 o;
${NOISE}${WET}${PUT}${CANDY}
float more(float a, float b, float k) { float h = clamp(.5 + .5 * (a - b) / k, 0., 1.); return mix(b, a, h) + k * h * (1. - h); }
/** how far inside the icing we are, pixels */
float deep(vec2 p) {
  float r = p.x < vA.z * .5 ? vB.x : vB.y, size = clamp(vA.z / 170., .55, 1.5); vec2 c = vec2(clamp(p.x, vB.x, vA.z - vB.y), max(p.y, r)); float in_ = p.y < r ? r - length(p - c) : min(p.x, vA.z - p.x);
  // a coat along the top edge that gets thin around the corners
  float f = min(in_ + 4.6 * size, 8.5 * size - in_), grow = vB.w; f = min(f, (r * .72 - p.y) * .8 + 4.);
  f = mix(-4., f, smoothstep(0., .35, grow));
  float w = 21. * size, i = floor(p.x / w);
  for (float k = -1.; k <= 1.; k++) {
    float n = i + k; vec2 h = hash2(vec2(n, vB.z)); float x = clamp((n + .5 + (h.x - .5) * .5) * w, vB.x * .62, vA.z - vB.y * .62); if ((n + .5) * w < 0. || (n + .5) * w > vA.z) continue;
    float long_ = (4. + 44. * h.y * h.y * h.y + 9. * h.x) * size * smoothstep(.15 + .3 * h.x, 1., grow) * (1. + uSag * (.25 + .5 * h.x)), t = clamp((p.y - 3.) / long_, 0., 1.);
    f = more(f, mix(5.6, 4.1 + 1.9 * h.y, smoothstep(0., .55, t)) * size * (.8 + .4 * h.x) - length(p - vec2(x, 3. + long_ * t)), 6. * size);
  }
  return f;
}
float high(vec2 p) { float f = deep(p), r = 6.5; return f <= 0. ? 0. : r * sqrt(1. - pow(1. - min(f / r, 1.), 2.)) * .95; }
void main() {
  vec2 p = vP; float f = deep(p), px = 1. / fwidth(vP.x), in_ = clamp(f * px + .5, 0., 1.), under = smoothstep(-3.5, 3., deep(p - vec2(1., 3.6))) * step(.5, p.y) * .20;
  vec3 m = texture(uMask, gl_FragCoord.xy / uRes).rgb; if (in_ + under < .003) discard;
  float e = .8; vec3 n = normalize(vec3(high(p - vec2(e, 0)) - high(p + vec2(e, 0)), high(p + vec2(0, e)) - high(p - vec2(0, e)), 2. * e));
  // some have strawberry in them
  float berry = step(.66, fract(vB.z * 7.31)); vec3 thin = mix(uThin, mix(uThin, uHot, .34), berry), low = mix(uDeep, mix(uDeep, uHot, .30), berry);
  vec3 c = wet(n, 8., .55 + .45 * smoothstep(0., 5., f), .012, low, thin, vec3(0, 0, 1), uTint, uKick * .4).rgb;
  if (uCandy > 0.) { vec4 s = candy(p, 10.5, vB.z, n); c = mix(c, s.rgb, s.a * uCandy * step(2.6, f)); }
  c *= uNight; float al = in_; o = put(c, al); o = o + vec4(0, 0, 0, under) * (1. - al); o *= (1. - m.b) * (1. - .5 * m.g) * smoothstep(0., .1, vB.w);
}`;

export class Icing implements Thing {
  private ice: Program;
  private quads: Quads;
  private sag = new Spring(1.4, 0.3);
  private grown = new Map<unknown, number>(); // how long every cover has had it

  constructor(gl: GL) {
    this.ice = new Program(gl, ICE, COAT);
    this.quads = new Quads(gl, 160);
  }

  hit(what: string, s: number) {
    if (what === "kick" || what === "drop") this.sag.hit(what === "drop" ? 0.5 : 0.16 * s);
  }

  draw(c: Scene, on: number, to: Sheet) {
    this.sag.step(c.dt, 0.25 * beat.low);
    const was = this.grown;
    this.grown = new Map();
    for (const r of c.covers) {
      if (r.w < 60 || !r.r[0]) continue; // too small, or cut off at the top
      const id = r.id ?? `${r.x | 0} ${r.w | 0}`;
      const t = (was.get(id) ?? 0) + c.dt / 1.5;
      this.grown.set(id, t);
      const k = clamp(t);
      this.quads.add(r.x, r.y, r.w, r.h, r.r[0], r.r[1], (Math.round(r.w * 3) + Number(r.id ?? r.x) * 13.7) % 97, k * (2 - k));
    }
    const look = c.worlds.sky;
    // they're white here, whatever else runs over the app
    this.ice.use({ uSize: to.size, uRes: to.res, uMask: to.mask, uTint: look.light, uHot: look.hot, uDeep: [0.5, 0.52, 0.72], uThin: [0.97, 0.96, 0.95], uSag: this.sag.x, uKick: beat.glow * c.power, uCandy: c.on.sprinkles, uNight: (0.62 + 0.38 * c.day) * on });
    this.quads.draw();
  }
}
