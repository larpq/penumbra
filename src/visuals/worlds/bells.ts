import { fullscreen, NOISE, Program, Quads, type GL, type Value } from "../gl";
import type { Hit } from "../beat";
import { rnd, type Scene } from "../scene";
import { COMMON, type World } from "./common";

/** bells: chrome bells hang behind the app in an acid storm. Every hit rings one of them. */

const SKY = `${COMMON}
uniform vec4 uWave[8], uRope[5]; uniform vec3 uBolt; uniform float uFlash;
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
  vec3 grey = vec3(.62, .70, .60);
  vec3 c = grey * (.004 + .034 * cloud * cloud + .060 * roll * cloud) * (1. - .4 * low);
  c += uTint * low * low * (.05 + .16 * cloud) * (.35 + .9 * uLow + .8 * uKick);
  c += uTint * roll * cloud * .10 * (.3 + uLow + uKick);
  c += uAlbum * cloud * .02;
  // lightning inside the clouds
  float near = exp(-length((p - uBolt.xy) * vec2(1., 1.5)) * 3.2); c += mix(grey, uTint, .35) * near * cloud * uFlash * (.35 + .9 * roll);
  if (uBolt.z > .01) {
    float x = p.x - uBolt.x + .10 * (fbm(vec2(p.y * 3.1, uBolt.x * 40.)) - .5) + .035 * (noise(vec2(p.y * 23., uBolt.x * 70.)) - .5), e = smoothstep(.95, .3, p.y);
    c += mix(vec3(.9, 1., .85), uTint, .3) * (exp(-abs(x) * 420.) * 3. + exp(-abs(x) * 40.) * .18) * uBolt.z * e;
  }
  c += uTint * line * .55;
  // the ropes they hang from
  for (int i = 0; i < 5; i++) {
    vec4 r = uRope[i]; vec2 d = r.zw - r.xy, m = p - r.xy; float t = clamp(dot(m, d) / dot(d, d), 0., 1.), x = length(m - d * t), k = .0022 + .0012 * float(i == 0);
    float side = x / k; if (side < 1.) c = mix(vec3(.02), vec3(.55, .62, .55), pow(1. - side, 2.) * (.4 + .6 * noise(vec2(t * 260., 0.)))) * (.35 + .65 * t);
  }
  c *= 1. - .45 * smoothstep(.35, 1., length((u - .5) * vec2(1.2, 1.)));
  o = done(c, u);
}`;

/** One bell in its own box: a.xy place, a.z size, a.w swing; b.x tip towards you, b.y ringing, b.z clapper, b.w how far away. */
const BOX = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vP; out vec2 vU; flat out vec4 vA, vB;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vP = c * 1.02; vA = a; vB = b;
  vec2 p = a.xy + c * 1.02 * a.z; vec2 k = p / uSize * 2. - 1.; vU = vec2(k.x, -k.y) * .5 + .5; gl_Position = vec4(k * vec2(1, -1), 0, 1);
}`;
const BELL = `
in vec2 vP, vU; flat in vec4 vA, vB; uniform sampler2D uShape, uQuiet;
${NOISE} uniform vec3 uTint, uAlbum; uniform float uT, uLow, uKick, uFlash, uPower; out vec4 o;
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
/** the turned shape is looked up, the loop on top and the clapper are worked out */
float shape(vec2 q) { vec2 u = vec2(q.x / .8, (q.y + .25) / 1.4); return texture(uShape, u).r + max(0., length(max(vec2(q.x - .8, abs(q.y - .45) - .7), 0.))); }
float body(vec3 p) { return shape(vec2(length(p.xz), p.y)); }
float loop_(vec3 p) { p.y -= 1.08; vec2 q = vec2(length(p.xy) - .085, p.z); return length(q) - .030; }
float clap(vec3 p) { p.y -= .92; p.xy = turn(vB.z) * p.xy; float rod = max(length(p.xz) - .016, max(p.y, -p.y - .92)); p.y += .93; return min(rod, length(p * vec3(1., .9, 1.)) - .082); }
float map(vec3 p) { return min(min(body(p), loop_(p)), clap(p)); }
vec3 sky(vec3 r) {
  float y = r.y + .06 * sin(r.x * 5. + 1.);
  vec3 c = mix(vec3(.012, .016, .012), uTint * 1.1, smoothstep(-.12, -.85, y) * (.55 + .45 * uLow + .8 * uKick));
  c = mix(c, vec3(.62, .68, .62) * (.55 + .35 * noise(r.xy * vec2(3., 9.) + 4.)), smoothstep(-.02, .05, y));
  c = mix(c, vec3(.022, .028, .022), smoothstep(.12, .42, y));
  c += vec3(1., 1.02, 1.) * 3.4 * smoothstep(.17, .12, abs(r.x + .40)) * smoothstep(-.16, -.04, y) * smoothstep(.86, .7, y);
  c += vec3(1., 1.02, 1.) * 2. * smoothstep(.045, .02, abs(r.x + .16)) * smoothstep(-.10, 0., y) * smoothstep(.8, .7, y);
  c += vec3(.9, 1., .9) * 2.6 * smoothstep(.09, .05, abs(r.x - .74)) * smoothstep(-.3, 0., y);
  c += uAlbum * .7 * smoothstep(.3, .9, r.x) * smoothstep(.0, .3, y);
  return c * (1. + 1.6 * uFlash);
}
void main() {
  vec3 ro = vec3(vP.x, -vP.y, 3.), rd = normalize(vec3(vP.x * .16, -vP.y * .16, -1.));
  mat2 A = turn(-vA.w), B = turn(vB.x);
  // into the bell's own space: hung at the loop, swung sideways, tipped towards you
  ro.xy = A * ro.xy; rd.xy = A * rd.xy; ro.yz = B * ro.yz; rd.yz = B * rd.yz; ro.y += .52;
  float t = 2.1, d = 1., low = 9.; int i = 0;
  for (; i < 60; i++) { d = map(ro + rd * t); low = min(low, d); if (d < .0012 || t > 4.1) break; t += d * .92; }
  float px = 1.6 / vA.z, dim = 1. - .55 * vB.w;
  // a rim of acid light around it, brighter while it rings
  float halo = exp(-max(low, 0.) * 34.) * (.10 + .55 * vB.y) + exp(-max(low, 0.) * 160.) * (.25 + .9 * vB.y);
  vec3 c = uTint * halo; float a = 0.;
  if (d < .004) {
    vec3 p = ro + rd * t; vec2 e = vec2(.004, 0);
    vec3 n = normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx)));
    // while it rings the metal shivers
    n = normalize(n + vB.y * vec3(.05 * sin(p.y * 46. - uT * 70.), .06 * sin(p.y * 38. + atan(p.z, p.x) * 6. - uT * 90.), 0.));
    float in_ = smoothstep(.0, -.35, dot(n.xz, p.xz) / max(length(p.xz), .02)) * step(p.y, .93);
    vec3 r = reflect(rd, n); r.yz = r.yz * B; r.xy = r.xy * A;
    float f = .62 + .38 * pow(1. - max(dot(-rd, n), 0.), 4.);
    c = sky(r) * f * mix(vec3(1.), vec3(.9, 1., .88), .6);
    c = mix(c, uTint * (.16 + .5 * smoothstep(.95, .0, p.y)) * (.55 + .7 * uLow + 1.2 * vB.y), in_ * .85);     // lit green from inside
    c *= .55 + .45 * smoothstep(-.02, .10, abs(p.y - .29) + in_);
    c += uTint * pow(1. - max(dot(-rd, n), 0.), 3.) * (.25 + .9 * vB.y);
    a = 1.;
  }
  a = max(a, smoothstep(px, 0., low));
  c *= dim * (1. - .88 * texture(uQuiet, vU).r) * (.35 + .65 * uPower);
  float m = max(max(c.r, c.g), c.b); c = pow(c * (m / (m + .012)) / (1. + m * .5), vec3(1. / 2.2));
  o = vec4(c, a * .96);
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

/** place on screen (0..1 of the window, or of the main area for the big one), size, how fast it swings, how far away */
const HUNG = [
  { x: 0.5, y: 0.5, size: 0.6, w: 3.1, far: 0 },
  { x: 0.055, y: 0.52, size: 0.27, w: 4.6, far: 0.15 },
  { x: 0.66, y: 0.7, size: 0.24, w: 4.9, far: 0.2 },
  { x: 0.24, y: 0.17, size: 0.125, w: 6.6, far: 0.5 },
  { x: 0.56, y: 0.13, size: 0.14, w: 6.2, far: 0.45 },
];

export class BellWorld implements World {
  private sky: Program;
  private bell: Program;
  private box: Quads;
  private shape: WebGLTexture;
  private bells = HUNG.map(() => ({ a: rnd(-0.05, 0.05), v: 0, c: 0, cv: 0, tip: 0, ring: 0, way: 1 }));
  private waves: { x: number; y: number; r: number; s: number }[] = [];
  private bolt = [0.5, 0.2, 0];
  private flash = 0;
  private turn = 0;
  private lastBolt = -9;

  constructor(private gl: GL) {
    this.sky = new Program(gl, SKY);
    this.bell = new Program(gl, BELL, BOX);
    this.box = new Quads(gl, 8);
    this.shape = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.shape);
    // half floats can be filtered everywhere, full ones can't
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 160, 280, 0, gl.RED, gl.FLOAT, cut(160, 280));
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  }

  private strike(i: number, s: number) {
    const b = this.bells[i];
    b.way = -b.way;
    b.v += b.way * s * (i ? 2.6 : 1.5);
    b.ring = Math.max(b.ring, Math.min(1, 0.35 + s * 0.75));
    this.struck.push(i);
  }
  private struck: number[] = [];

  hit(what: Hit, s: number, c: Scene) {
    if (what === "kick") this.strike(0, s);
    if (what === "clap") this.strike(1 + (this.turn++ % 2), s);
    if (what === "hat" && s > 0.35) this.strike(3 + (this.turn++ % 2), s * 0.8);
    if (what === "drop") for (const i of [0, 1, 2, 3, 4]) this.strike(i, 1.6);
    if ((what === "drop" || (what === "clap" && s > 0.7)) && c.t - this.lastBolt > 0.4) {
      this.lastBolt = c.t;
      this.flash = what === "drop" ? 1 : 0.4 * s;
      this.bolt = [rnd(0.08, 0.92) * (c.w / c.h), rnd(0.08, 0.4), what === "drop" || (c.flashes && rnd() < 0.4) ? 1 : 0];
    }
  }

  frame(c: Scene, u: Record<string, Value>) {
    const { gl } = this;
    const { dt, main, w, h } = c;
    const ropes: number[] = [];
    this.flash *= Math.exp(-dt / 0.13);
    this.bolt[2] *= Math.exp(-dt / 0.11);

    const at = HUNG.map((k, i) => {
      const b = this.bells[i];
      // a pendulum, with the clapper swinging a little behind
      for (let n = 0; n < 3; n++) {
        b.v += (-k.w * k.w * Math.sin(b.a) - 0.55 * b.v + 0.12 * Math.sin(c.t * 0.7 + i * 2)) * (dt / 3);
        b.a += b.v * (dt / 3);
        b.cv += (-46 * (b.c + b.a * 1.5) - 2.2 * b.cv) * (dt / 3);
        b.c = Math.max(-0.42, Math.min(0.42, b.c + b.cv * (dt / 3)));
      }
      b.tip += (0.2 + 0.1 * Math.sin(c.t * 0.5 + i) + 0.12 * b.ring - b.tip) * (1 - Math.exp(-dt * 5));
      b.ring *= Math.exp(-dt / (i ? 0.5 : 0.75));
      const size = k.size * h * (i ? 1 : Math.min(1, main.w / h));
      const x0 = i ? k.x * w : main.x + main.w * k.x;
      const y0 = i ? k.y * h : main.y + main.h * k.y;
      const rope = y0 + size * 0.4 + h * 0.3;
      const x = x0 - Math.sin(b.a) * rope * 0.5;
      const y = y0 - (1 - Math.cos(b.a)) * rope * 0.5;
      const top = 0.55 * size;
      ropes.push(x0 / h, -0.05, (x + Math.sin(b.a) * top) / h, (y - Math.cos(b.a) * top) / h);
      if (this.struck.includes(i)) this.waves.unshift({ x: x / h, y: (y + size * 0.45) / h, r: size / h * 0.3, s: (i ? 0.45 : 0.9) * b.ring });
      return { x, y, size, i };
    });
    this.struck = [];
    this.waves = this.waves.slice(0, 8).filter((v) => ((v.r += dt * 0.95), (v.s *= Math.exp(-dt / 0.42)), v.s > 0.004));
    const waves = this.waves.flatMap((v) => [v.x, v.y, v.r, v.s]);
    while (waves.length < 32) waves.push(0);

    this.sky.use({ ...u, uWave: waves, uRope: ropes, uBolt: this.bolt, uFlash: this.flash });
    fullscreen(gl);

    for (const { x, y, size, i } of at.sort((a, b) => HUNG[b.i].far - HUNG[a.i].far)) {
      const b = this.bells[i];
      this.box.add(x, y, size, b.a, b.tip, b.ring, b.c, HUNG[i].far);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.bell.use({ ...u, uShape: { tex: this.shape }, uFlash: this.flash });
    this.box.draw();
    gl.disable(gl.BLEND);
  }
}
