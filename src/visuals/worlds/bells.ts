import { fullscreen, NOISE, Program, Quads, type GL, type Value } from "../gl";
import type { Hit } from "../beat";
import { blocks, hidden, type Block } from "../place";
import { rnd, type Scene } from "../scene";
import { COMMON, type World } from "./common";

/** bells: chrome bells hang on cords behind the app, in an acid storm. Every hit rings one of them, and the cursor can too. */

const SKY = `${COMMON}
uniform vec4 uWave[8]; uniform vec3 uBolt; uniform float uFlash, uClouds;
float ridge(vec2 p) { return 1. - abs(2. * noise(p) - 1.); }
void main() {
  vec2 u = gl_FragCoord.xy / uRes; float wide = uSize.x / uSize.y; vec2 p = vec2(u.x * wide, 1. - u.y);
  // sound: every ring bends the sky as it goes by
  float line = 0.;
  for (int i = 0; i < 8; i++) {
    vec4 w = uWave[i]; if (w.w < .004) continue;
    vec2 d = p - w.xy; float l = length(d), x = (l - w.z) * 26., k = exp(-x * x) * w.w;
    p += d / max(l, 1e-3) * k * .035 * sin(x * 2.4); line += (exp(-abs(l - w.z) * 230.) + .5 * exp(-abs(l - w.z + .022) * 200.) + .25 * exp(-abs(l - w.z + .044) * 200.)) * w.w;
  }
  vec4 s = texture(uSmoke, vec2(p.x / wide, 1. - p.y));
  vec2 q = p * vec2(1.5, 2.6) + vec2(uT * .035, 0.);
  float a = fbm(q + s.xw * 1.3), b = fbm(q * 2.3 + vec2(uT * .05, a * 2.));
  float cloud = smoothstep(.25, .85, a * .7 + b * .45), roll = pow(ridge(q * 1.4 + a * 1.7), 3.);
  float low = smoothstep(.15, 1.15, p.y);                               // acid light comes from the ground
  vec3 grey = mix(vec3(.66), uTint / max(max(uTint.r, uTint.g), uTint.b), .06);
  vec3 c = grey * (.004 + .034 * cloud * cloud + .060 * roll * cloud) * (1. - .4 * low);
  c += uTint * low * low * (.05 + .16 * cloud) * (.35 + .9 * uLow + .8 * uKick);
  c += uTint * roll * cloud * .10 * (.3 + uLow + uKick);
  c += uAlbum * cloud * .02;
  c *= uClouds;
  // lightning inside the clouds
  float near = exp(-length((p - uBolt.xy) * vec2(1., 1.5)) * 3.2); c += mix(grey, uTint, .35) * near * mix(.25, 1., uClouds) * cloud * uFlash * (.35 + .9 * roll);
  if (uBolt.z > .01) {
    float x = p.x - uBolt.x + .10 * (fbm(vec2(p.y * 3.1, uBolt.x * 40.)) - .5) + .035 * (noise(vec2(p.y * 23., uBolt.x * 70.)) - .5), e = smoothstep(.95, .3, p.y);
    c += mix(vec3(.9, 1., .85), uTint, .3) * (exp(-abs(x) * 420.) * 3. + exp(-abs(x) * 40.) * .18) * uBolt.z * e;
  }
  c += uTint * line * .55;
  c *= 1. - .45 * smoothstep(.35, 1., length((u - .5) * vec2(1.2, 1.)));
  o = done(c, uClouds * min(.95, .35 + .8 * cloud * cloud + .5 * low * low), u);
}`;

/** The cords, in short pieces: a from, to; b half as thick, how far along, light, how far away. */
const PIECE = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec3 vP; out vec2 vU; flat out vec4 vB;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1), d = a.zw - a.xy; float l = max(length(d), 1e-3); d /= l;
  float r = b.x + 1.2, y = c.y * 2. - 1.; vec2 p = mix(a.xy - d * .6, a.zw + d * .6, c.x) + vec2(-d.y, d.x) * y * r;
  vP = vec3(y * r / b.x, b.y + c.x * l, d.y); vB = b; vec2 k = p / uSize * 2. - 1.; vU = vec2(k.x, -k.y) * .5 + .5; gl_Position = vec4(k * vec2(1, -1), 0, 1);
}`;
/** Three strands twisted around each other. x: -1..1 across, s: how far along, in widths */
const TWIST = `
vec3 cord(float x, float s, vec3 tint, float glow, float flash) {
  float a = asin(clamp(x, -1., 1.)), h = fract(s * .42 + a * .38), v = h * 2. - 1.;
  vec3 n = normalize(vec3(x * .85 + v * .30, -v * .55, sqrt(max(0., 1. - x * x)) + .25));
  float key = max(dot(n, normalize(vec3(-.55, .45, .70))), 0.), low = max(dot(n, normalize(vec3(.35, -.75, .35))), 0.), hair = .82 + .18 * sin(h * 38. + s * 2.);
  float gap = smoothstep(1., .72, abs(v));
  return (vec3(.80, .77, .70) * (.05 + .62 * key * key + .9 * flash) * hair + tint * low * (.30 + 1.3 * glow)) * mix(.16, 1., gap);
}`;
const CORD = `
in vec3 vP; in vec2 vU; flat in vec4 vB; uniform sampler2D uQuiet; uniform vec3 uTint; uniform float uFlash, uPower, uLow, uKick; out vec4 o;
${TWIST}
void main() {
  float k = clamp((1. - abs(vP.x)) * vB.x + .6, 0., 1.); if (k <= 0.) discard;
  vec3 c = cord(vP.x, vP.y / (vB.x * 2.), uTint, .15 + .5 * uLow + .6 * uKick + vB.z, uFlash) * (1. - .55 * vB.w);
  c *= (1. - .85 * texture(uQuiet, vU).r) * (.35 + .65 * uPower);
  float m = max(max(c.r, c.g), c.b); c = pow(c * (m / (m + .012)) / (1. + m * .5), vec3(1. / 2.2));
  o = vec4(c, .97) * k;
}`;

/** One bell in its own box: a.xy middle of the box, a.z pixels per unit, a.w swing; b.x tip towards you, b.y ringing, b.z clapper, b.w how far away. */
const HALF = 1.14;
/** Where the knot sits, and the middle of the box, in the bell's own units: its lip is at 0. */
const KNOT = 1.3;
const MID = 0.56;
const BOX = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vP; out vec2 vU; flat out vec4 vA, vB;
void main() {
  vec2 c = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * vec2(${(HALF * 0.9).toFixed(3)}, ${HALF}); float s = sin(a.w), k0 = cos(a.w);
  c = vec2(c.x * k0 - c.y * s, c.x * s + c.y * k0); vP = c; vA = a; vB = b;  // it turns with the bell
  vec2 k = (a.xy + c * a.z) / uSize * 2. - 1.; vU = vec2(k.x, -k.y) * .5 + .5; gl_Position = vec4(k * vec2(1, -1), 0, 1);
}`;
const BELL = `
in vec2 vP, vU; flat in vec4 vA, vB; uniform sampler2D uShape, uQuiet;
${NOISE}${TWIST} uniform vec3 uTint, uAlbum; uniform float uT, uLow, uKick, uFlash, uPower; out vec4 o;
float K;                                                                     // half as thick as the cord
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
/** the turned shape is looked up, the ring on top, the cord and the clapper are worked out */
float shape(vec2 q) { vec2 u = vec2(q.x / .8, (q.y + .25) / 1.4); return texture(uShape, u).r + max(0., length(max(vec2(q.x - .8, abs(q.y - .45) - .7), 0.))); }
float body(vec3 p) { return shape(vec2(length(p.xz), p.y)); }
float ring(vec3 p) { p.y -= 1.095; return length(vec2(length(p.xy) - .092, p.z)) - .027; }
float clap(vec3 p) { p.y -= .92; p.xy = turn(vB.z) * p.xy; float rod = max(length(p.xz) - .016, max(p.y, -p.y - .92)); p.y += .93; return min(rod, length(p * vec3(1., .9, 1.)) - .082); }
float line(vec3 p, vec3 a, vec3 b, float r) { vec3 d = b - a, q = p - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)) - r; }
/** the cord: once through the ring, a knot, and two loose ends */
float tie(vec3 p) {
  if (p.y < .98) return 1.;
  float d = length(vec2(length(vec2(p.y - 1.200 - K * .5, p.z)) - .031 - K, p.x)) - K;
  vec3 q = p - vec3(0., ${KNOT.toFixed(2)}, 0.); float w = atan(q.x, q.z);
  d = min(d, length(q * vec3(1., .86, 1.)) - K * (2.25 + .28 * sin(w * 2. + q.y / K * 1.9)));
  d = min(d, line(q, vec3(.0, .0, K), vec3(.045 + K * 2.2, -.050 - K * 2.4, K * 2.4), K * .82));
  return min(d, line(q, vec3(.0, .0, K), vec3(-.030 - K * 2.6, -.020 - K * 1.2, K * 2.2), K * .78));
}
float metal(vec3 p) { return min(min(body(p), ring(p)), clap(p)); }
float map(vec3 p) { return min(metal(p), tie(p)); }
vec3 sky(vec3 r) {
  float y = r.y + .06 * sin(r.x * 5. + 1.);
  vec3 pale = mix(vec3(.62), uTint, .10), c = mix(vec3(.013), uTint * 1.1, smoothstep(-.12, -.85, y) * (.55 + .45 * uLow + .8 * uKick));
  c = mix(c, pale * (.55 + .35 * noise(r.xy * vec2(3., 9.) + 4.)), smoothstep(-.02, .05, y));
  c = mix(c, vec3(.024), smoothstep(.12, .42, y));
  c += vec3(1.) * 3.4 * smoothstep(.17, .12, abs(r.x + .40)) * smoothstep(-.16, -.04, y) * smoothstep(.86, .7, y);
  c += vec3(1.) * 2. * smoothstep(.045, .02, abs(r.x + .16)) * smoothstep(-.10, 0., y) * smoothstep(.8, .7, y);
  c += vec3(.96) * 2.6 * smoothstep(.09, .05, abs(r.x - .74)) * smoothstep(-.3, 0., y);
  c += uAlbum * .7 * smoothstep(.3, .9, r.x) * smoothstep(.0, .3, y);
  return c * (1. + 1.6 * uFlash);
}
void main() {
  K = max(.020, 1.7 / vA.z);
  vec3 rd = normalize(vec3(vP.x * .11, -vP.y * .11, -1.)), ro = vec3(vP.x, -vP.y, 0.) + rd / rd.z * 3.;
  mat2 A = turn(vA.w), B = turn(vB.x);
  // into the bell's own space: swung around the knot sideways, tipped towards you
  ro.xy = A * (ro.xy - ${(KNOT - MID).toFixed(2)} * vec2(sin(vA.w), cos(vA.w))); rd.xy = A * rd.xy; ro.yz = B * ro.yz; rd.yz = B * rd.yz; ro.y += ${KNOT.toFixed(2)};
  float t = 1.9, d = 1., low = 9.; int i = 0;
  for (; i < 70; i++) { d = map(ro + rd * t); low = min(low, d); if (d < .0012 || t > 4.3) break; t += d * .9; }
  float px = 1.1 / vA.z, dim = 1. - .55 * vB.w;
  // a rim of light around it, brighter while it rings
  float halo = exp(-max(low, 0.) * 34.) * (.05 + .55 * vB.y) + exp(-max(low, 0.) * 160.) * (.12 + .9 * vB.y);
  vec3 c = uTint * halo; float a = 0.;
  if (d < .004) {
    vec3 p = ro + rd * t; vec2 e = vec2(.003, 0);
    vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx)));
    if (tie(p) < metal(p)) {
      vec3 q = p - vec3(0., ${KNOT.toFixed(2)}, 0.); float s = (q.y * 1.1 + q.x * .8 - q.z * .6) / K, v = fract(s * .32) * 2. - 1.;
      float key = max(dot(n, normalize(vec3(-.55, .45, .70))), 0.), under = max(dot(n, normalize(vec3(.35, -.75, .35))), 0.);
      c = (vec3(.80, .77, .70) * (.05 + .62 * key * key + .9 * uFlash) + uTint * under * (.30 + .5 * uLow + .6 * uKick + vB.y)) * mix(.2, 1., smoothstep(1., .7, abs(v))) * (.85 + .15 * sin(s * 14.));
    } else {
      // while it rings the metal shivers
      n = normalize(n + vB.y * vec3(.05 * sin(p.y * 46. - uT * 70.), .06 * sin(p.y * 38. + atan(p.z, p.x) * 6. - uT * 90.), 0.));
      float in_ = smoothstep(.0, -.35, dot(n.xz, p.xz) / max(length(p.xz), .02)) * step(p.y, .93);
      vec3 r = reflect(rd, n); r.yz = r.yz * B; r.xy = r.xy * A;
      float f = .62 + .38 * pow(1. - max(dot(-rd, n), 0.), 4.);
      c = sky(r) * f;
      c = mix(c, uTint * (.16 + .5 * smoothstep(.95, .0, p.y)) * (.55 + .7 * uLow + 1.2 * vB.y), in_ * .7);     // lit from inside
      c *= .55 + .45 * smoothstep(-.02, .10, abs(p.y - .29) + in_);
      c *= 1. - .6 * smoothstep(.05, .0, tie(p));                               // the cord's shadow on it
      c += uTint * pow(1. - max(dot(-rd, n), 0.), 3.) * (.25 + .9 * vB.y);
    }
    a = 1.;
  }
  a = max(a, smoothstep(px, 0., low));
  c *= dim * (1. - .92 * texture(uQuiet, vU).r) * (.35 + .65 * uPower);
  float m = max(max(c.r, c.g), c.b); c = pow(c * (m / (m + .012)) / (1. + m * .5), vec3(1. / 2.2));
  o = vec4(c, a * .97);
}`;

/** Half of a bell cut open, from the crown down and back up inside. */
const CUT = [[0, 1.02], [0.12, 1.015], [0.2, 0.99], [0.255, 0.94], [0.28, 0.86], [0.295, 0.74], [0.315, 0.58], [0.35, 0.42], [0.405, 0.28], [0.485, 0.155], [0.575, 0.055], [0.61, 0], [0.6, -0.022], [0.565, -0.02], [0.52, 0.03], [0.44, 0.12], [0.365, 0.24], [0.31, 0.38], [0.275, 0.55], [0.255, 0.74], [0.235, 0.86], [0.16, 0.92], [0, 0.94]];
const BANDS = [[0.262, 0.925, 0.016], [0.288, 0.8, 0.012], [0.345, 0.44, 0.013], [0.41, 0.275, 0.016], [0.495, 0.145, 0.015]];
function cut(w: number, h: number) {
  const out = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = ((i + 0.5) / w) * 0.8;
      const y = ((j + 0.5) / h) * 1.4 - 0.25;
      let best = 9;
      let inside = false;
      for (let k = 0; k < CUT.length; k++) {
        const [ax, ay] = CUT[k];
        const [bx, by] = CUT[(k + 1) % CUT.length];
        const dx = bx - ax;
        const dy = by - ay;
        if (k < CUT.length - 1) {
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
          best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
        }
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      }
      let d = inside ? -best : best;
      for (const [r, at, thick] of BANDS) {
        const b = Math.hypot(x - r, y - at) - thick;
        const m = Math.max(0.018 - Math.abs(d - b), 0) / 0.018;
        d = Math.min(d, b) - m * m * 0.0045;
      }
      out[j * w + i] = d - 0.004;
    }
  }
  return out;
}

/** How big (pixels per unit, of the window's height), where it would like to hang (0..1), how fast it swings, how far away, and how much of it has to be in the open. */
const HUNG = [
  { size: 0.4, x: 0.37, y: 0.1, w: 3.1, far: 0, need: 0.3 },
  { size: 0.13, x: 0.62, y: 0.14, w: 5, far: 0.05, need: 1 },
  { size: 0.115, x: 0.2, y: 0.42, w: 5.4, far: 0.12, need: 1 },
  { size: 0.088, x: 0.72, y: 0.44, w: 6.4, far: 0.25, need: 1 },
  { size: 0.072, x: 0.08, y: 0.2, w: 7.2, far: 0.4, need: 1 },
];
const LINKS = 11;
/** The cords go on above the window. */
const above = (len: number) => Math.max(260, 60 - len);

/** A bell on its cord. The cord is a chain of points; the last one is the knot, and heavy. */
class Hung {
  x = 0; // where it's tied up above, and how far down it hangs
  len = 0;
  goal = { x: 0, len: 0 };
  px = new Float32Array(LINKS + 1);
  py = new Float32Array(LINKS + 1);
  private ox = new Float32Array(LINKS + 1);
  private oy = new Float32Array(LINKS + 1);
  a = rnd(-0.05, 0.05);
  v = 0;
  c = 0;
  private cv = 0;
  tip = 0.2;
  ring = 0;
  way = 1;
  private pull = 0;
  constructor(readonly k: (typeof HUNG)[number]) {}

  hang(len: number) {
    this.x = this.goal.x;
    this.len = len;
    for (let i = 0; i <= LINKS; i++) {
      this.px[i] = this.ox[i] = this.x;
      this.py[i] = this.oy[i] = -above(len) + ((len + above(len)) * i) / LINKS;
    }
  }

  strike(s: number, unit: number) {
    const { w, need } = this.k;
    this.way = -this.way;
    this.v += this.way * s * (need < 1 ? 0.95 : 2.8);
    const most = Math.sqrt(Math.max(0, ((need < 1 ? 0.3 : 0.6) * w) ** 2 - (this.a * w) ** 2)); // it swings, it doesn't loop the loop
    this.v = Math.max(-most, Math.min(most, this.v));
    this.ring = Math.max(this.ring, Math.min(1, 0.35 + s * 0.75));
    // the cord gets a jolt too, and it runs up and down it
    for (let i = 1; i <= LINKS; i++) this.ox[i] += this.way * s * unit * (i === LINKS ? 0.004 : 0.012 * Math.sin(i * 1.9));
  }

  /** Something brushes past at x, y. */
  brush(x: number, y: number, vx: number, vy: number, r: number, unit: number) {
    for (let i = 1; i <= LINKS; i++) {
      const d = Math.hypot(this.px[i] - x, this.py[i] - y);
      if (d > r) continue;
      const f = (1 - d / r) * (i === LINKS ? 0.0012 : 0.004);
      this.ox[i] -= vx * f;
      this.oy[i] -= vy * f * 0.3;
    }
    // or against the bell itself
    const bx = this.px[LINKS] - Math.sin(this.a) * unit * 0.8;
    const by = this.py[LINKS] + Math.cos(this.a) * unit * 0.8;
    if (Math.abs(x - bx) < unit * 0.55 && Math.abs(y - by) < unit * 0.6 && Math.abs(vx) > 120) {
      this.v -= Math.max(-1, Math.min(1, vx / 2600)) * 0.9;
      this.ring = Math.max(this.ring, Math.min(0.8, Math.abs(vx) / 2400));
    }
  }

  step(dt: number, t: number, i0: number) {
    const { k, px, py, ox, oy, goal } = this;
    if (!Number.isFinite(this.a + px[LINKS])) (this.a = this.v = this.c = this.cv = this.pull = 0), this.hang(goal.len);
    const move = 1 - Math.exp(-dt * 2.6);
    this.x += Math.max(-900 * dt, Math.min(900 * dt, (goal.x - this.x) * move));
    this.len += Math.max((goal.len < 0 ? -2600 : -700) * dt, Math.min(700 * dt, (goal.len - this.len) * move));
    const top = -above(this.len);
    const n = 3;
    const h = dt / n;
    const link = (this.len - top) / LINKS;
    for (let s = 0; s < n; s++) {
      const kx = px[LINKS] - ox[LINKS];
      for (let i = 1; i <= LINKS; i++) {
        const keep = Math.exp(-h * (i === LINKS ? 0.5 : 1.6));
        const vx = (px[i] - ox[i]) * keep;
        const vy = (py[i] - oy[i]) * keep;
        ox[i] = px[i];
        oy[i] = py[i];
        px[i] += vx + 70 * Math.sin(t * 0.8 + i0 * 2.1 + i * 0.25) * h * h;
        py[i] += vy + 2600 * h * h;
      }
      for (let it = 0; it < 14; it++) {
        px[0] = this.x;
        py[0] = top;
        for (let i = 0; i < LINKS; i++) {
          const dx = px[i + 1] - px[i];
          const dy = py[i + 1] - py[i];
          const d = Math.hypot(dx, dy) || 1;
          const wa = i === 0 ? 0 : 1;
          const wb = i + 1 === LINKS ? 0.06 : 1;
          const f = (d - link) / d / (wa + wb);
          px[i] += dx * f * wa;
          py[i] += dy * f * wa;
          px[i + 1] -= dx * f * wb;
          py[i + 1] -= dy * f * wb;
        }
      }
      // the bell swings from the knot, and gets dragged along when that moves
      const ax = (px[LINKS] - ox[LINKS] - kx) / (h * h);
      this.pull += (Math.max(-6000, Math.min(6000, ax)) - this.pull) * 0.3;
      this.v += (-k.w * k.w * Math.sin(this.a) + (this.pull * k.w * k.w) / 2600 - 0.6 * this.v) * h;
      this.a += this.v * h;
      this.cv += (-46 * (this.c + this.a * 1.5) - 2.2 * this.cv) * h;
      this.c = Math.max(-0.42, Math.min(0.42, this.c + this.cv * h));
    }
    this.tip += (0.16 + 0.08 * Math.sin(t * 0.5 + i0) + 0.12 * this.ring - this.tip) * (1 - Math.exp(-dt * 5));
    this.ring *= Math.exp(-dt / (k.need < 1 ? 0.75 : 0.5));
  }
}

export class BellWorld implements World {
  private sky: Program;
  private bell: Program;
  private cord: Program;
  private box: Quads;
  private pieces: Quads;
  private shape: WebGLTexture;
  private bells = HUNG.map((k) => new Hung(k));
  private waves: { x: number; y: number; r: number; s: number }[] = [];
  private bolt = [0.5, 0.2, 0];
  private flash = 0;
  private turn = 0;
  private lastBolt = -9;
  private page = -1;
  private hung = false;
  /** what the bells and their cords cover */
  private spots: Block[] = [];
  private mouse = { x: 0, y: 0 };
  private struck: number[] = [];

  constructor(private gl: GL) {
    this.sky = new Program(gl, SKY);
    this.bell = new Program(gl, BELL, BOX);
    this.cord = new Program(gl, CORD, PIECE);
    this.box = new Quads(gl, 8);
    this.pieces = new Quads(gl, 400);
    this.shape = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.shape);
    // half floats can be filtered everywhere, full ones can't
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 160, 280, 0, gl.RED, gl.FLOAT, cut(160, 280));
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  }

  private unit = (i: number, c: Scene) => HUNG[i].size * c.h * (i ? 1 : Math.min(1, (c.main.w || c.w) / c.h));

  /** Finds every bell a place where it and its cord can be seen. */
  private place(c: Scene) {
    const list = blocks(c);
    const taken: Block[] = (this.spots = []);
    HUNG.forEach((k, i) => {
      const u = this.unit(i, c);
      const big = k.need < 1;
      const wide = u * (big ? 1.24 : 1.5);
      const tall = u * 1.42;
      let best = 1e9;
      const goal = this.bells[i].goal;
      const was = this.hung ? { ...goal } : null;
      for (let a = 0; a <= 40; a++) {
        for (let b = 0; b <= 24; b++) {
          const x = c.w * (0.02 + (0.96 * a) / 40);
          const y = c.h * (0.055 + (0.6 * b) / 24);
          if (x < wide * 0.4 || x > c.w - wide * 0.4 || y + tall * k.need > c.h - 20) continue;
          const w = big ? wide * 0.62 : wide;
          const cost =
            hidden(x - w / 2, y - u * 0.1, w, tall * k.need, list) * 1.6 + hidden(x - 4, 0, 8, y, list) * 0.9 + (big ? hidden(x - wide / 2, y + tall * k.need, wide, tall * (1 - k.need), list) * 1.2 : 0) +
            hidden(x - wide / 2, y - u * 0.1, wide, tall, taken) * 3 + hidden(x - 4, 0, 8, y, taken) * 1.5 +
            // where it would like to be; one that hangs well stays there
            Math.abs(x / c.w - k.x) * 0.5 + Math.abs(y / c.h - k.y) * 0.7 + (was ? Math.min(0.12, Math.hypot(x - was.x, y - was.len) / c.h) : 0);
          if (cost < best) (best = cost), (goal.x = x), (goal.len = y);
        }
      }
      // no room for it on this page: it's pulled up out of sight
      if (!big && best > 0.75) goal.len = -u * 1.6;
      else taken.push({ x: goal.x - wide / 2, y: goal.len - u * 0.1, w: wide, h: tall, k: 1 }, { x: goal.x - 6, y: 0, w: 12, h: goal.len, k: 0.8 });
    });
  }

  private strike(i: number, s: number, c: Scene) {
    this.bells[i].strike(s, this.unit(i, c));
    this.struck.push(i);
  }

  hit(what: Hit, s: number, c: Scene) {
    if (what === "kick") this.strike(0, s, c);
    if (what === "clap") this.strike(1 + (this.turn++ % 2), s, c);
    if (what === "hat" && s > 0.35) this.strike(3 + (this.turn++ % (HUNG.length - 3)), s * 0.8, c);
    if (what === "drop") HUNG.forEach((_, i) => this.strike(i, 1.6, c));
    if ((what === "drop" || (what === "clap" && s > 0.7)) && c.t - this.lastBolt > 0.4) {
      this.lastBolt = c.t;
      this.flash = what === "drop" ? 1 : 0.4 * s;
      this.bolt = [rnd(0.08, 0.92) * (c.w / c.h), rnd(0.08, 0.4), what === "drop" || (c.flashes && rnd() < 0.4) ? 1 : 0];
    }
  }

  step(c: Scene) {
    const { bells, mouse } = this;
    const { dt, h } = c;
    const show = c.want("bells");
    if (c.page !== this.page || show !== this.hung) {
      const up = (i: number) => -this.unit(i, c) * 1.7;
      if (show) this.place(c);
      // they're let down into the window, and pulled up out of it when they're switched off
      if (show && !this.hung) bells.forEach((b, i) => b.hang(up(i)));
      if (!show) bells.forEach((b, i) => (b.goal.len = up(i)));
      this.page = c.page;
      this.hung = show;
    }
    if (show) c.taken.push(...this.spots);
    this.flash *= Math.exp(-dt / 0.13);
    this.bolt[2] *= Math.exp(-dt / 0.11);

    // the cursor pushes the cords aside as it goes past
    const vx = (c.mouse.x - mouse.x) / Math.max(dt, 0.004);
    const vy = (c.mouse.y - mouse.y) / Math.max(dt, 0.004);
    Object.assign(mouse, c.mouse);
    const pushed = Math.abs(vx) + Math.abs(vy) > 30 && Math.abs(vx) < 9000;

    for (const [i, b] of bells.entries()) {
      const unit = this.unit(i, c);
      if (pushed) b.brush(c.mouse.x, c.mouse.y, vx, vy, 34, unit);
      b.step(dt, c.t, i);
      const [x, y] = show ? [b.px[LINKS], b.py[LINKS]] : [HUNG[i].x * c.w, HUNG[i].y * h];
      if (this.struck.includes(i)) this.waves.unshift({ x: (x - Math.sin(b.a) * unit * 1.2) / h, y: (y + Math.cos(b.a) * unit * 1.2) / h, r: (unit / h) * 0.45, s: (i ? 0.45 : 0.9) * b.ring });
    }
    this.struck = [];
    this.waves = this.waves.slice(0, 8).filter((v) => ((v.r += dt * 0.95), (v.s *= Math.exp(-dt / 0.42)), v.s > 0.004));
  }

  under({ on }: Scene, u: Record<string, Value>) {
    const waves = this.waves.flatMap((v) => [v.x, v.y, v.r, v.s * on.waves]);
    while (waves.length < 32) waves.push(0);
    const [x, y, bolt] = this.bolt;
    this.sky.use({ ...u, uWave: waves, uBolt: [x, y, bolt * on.lightning], uFlash: this.flash * on.lightning, uClouds: on.storm });
    fullscreen(this.gl);
  }

  over(c: Scene, u: Record<string, Value>) {
    const { gl } = this;
    const flash = this.flash * c.on.lightning;
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const [i, b] of [...this.bells.entries()].sort(([a], [b]) => HUNG[b].far - HUNG[a].far)) {
      const unit = this.unit(i, c);
      this.rope(b, Math.max(1.7, 0.02 * unit), b.ring * 0.5, HUNG[i].far);
      this.cord.use({ ...u, uFlash: flash });
      this.pieces.draw();
      this.box.add(b.px[LINKS] - Math.sin(b.a) * unit * (KNOT - MID), b.py[LINKS] + Math.cos(b.a) * unit * (KNOT - MID), unit, b.a, b.tip, b.ring, b.c, HUNG[i].far);
      this.bell.use({ ...u, uShape: { tex: this.shape }, uFlash: flash });
      this.box.draw();
    }
    gl.disable(gl.BLEND);
  }

  /** The cord as a smooth line through its points. */
  private rope(b: Hung, thick: number, light: number, far: number) {
    const { px, py } = b;
    const at = (p: Float32Array, i: number) => p[Math.max(0, Math.min(LINKS, i))];
    let x0 = px[0];
    let y0 = py[0];
    let s = 0;
    for (let i = 0; i < LINKS; i++) {
      for (let j = 1; j <= 4; j++) {
        const t = j / 4;
        const f = (p: Float32Array) => 0.5 * (2 * at(p, i) + (at(p, i + 1) - at(p, i - 1)) * t + (2 * at(p, i - 1) - 5 * at(p, i) + 4 * at(p, i + 1) - at(p, i + 2)) * t * t + (3 * at(p, i) - at(p, i - 1) - 3 * at(p, i + 1) + at(p, i + 2)) * t ** 3);
        const x = f(px);
        const y = f(py);
        this.pieces.add(x0, y0, x, y, thick, s, light, far);
        s += Math.hypot(x - x0, y - y0);
        x0 = x;
        y0 = y;
      }
    }
  }
}
