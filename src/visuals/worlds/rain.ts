import { drawTo, free, fullscreen, Program, Quads, target, type GL, type Target, type Value } from "../gl";
import { beat, type Hit } from "../beat";
import { heartagram } from "../heart";
import { clamp, pick, rnd, wob, type Scene } from "../scene";
import { dice } from "../sigil";
import { COMMON, type World } from "./common";

/** heartache: a window at night. Rain runs down it, the city is a blur behind, and a finger draws a heartagram into the fog on the glass. */

const HALF = 0.046; // half of the finger's width, in heart units
const WIDE = 2.4; // the picture of it: how many heart units across, and pixels
const PAPER = 1024;

// ---- the city, small and out of focus ----------------------------------------

const SKY = `
uniform vec2 uRes; uniform vec3 uTint, uHot; uniform float uFar, uLow; out vec4 o;
void main() {
  vec2 u = gl_FragCoord.xy / uRes; float y = 1. - u.y;
  // the glow of the streets hangs over the roofs
  float glow = exp(-pow((y - .66) * 3.4, 2.)) * (.7 + .3 * sin(u.x * 5. + 1.));
  vec3 c = uTint * (.006 + .055 * glow * (.7 + .6 * uLow)) + uHot * .012 * exp(-pow((y - .8) * 4., 2.)) * smoothstep(.2, 1., u.x);
  c += (uTint * .5 + .5) * uFar * exp(-pow((y - .36) * 3., 2.)) * (.35 + .65 * exp(-pow((u.x - .7) * 2.4, 2.)));   // far lightning
  o = vec4(c, 0);
}`;
/** a: where (part of the window), how big (part of its height), how hard its edge is. b: its light. */
const LAMP = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; uniform float uSoft; out vec2 vC; flat out vec4 vB; flat out float vE;
void main() {
  vC = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * 1.04; vB = b; vE = a.w; float r = a.z;
  if (uSoft > 0.) { r = a.z * 1.8 + uSoft; vB.rgb *= a.z * a.z / (r * r) * 5.; }      // the same light, spread further
  gl_Position = vec4(((a.xy + vC * r * vec2(uSize.y / uSize.x, 1.)) * 2. - 1.) * vec2(1, -1), 0, 1);
}`;
const LAMP_F = `
in vec2 vC; flat in vec4 vB; flat in float vE; uniform float uSoft; out vec4 o;
void main() { float r = length(vC), k = max(1. - r * r, 0.); o = vec4(vB.rgb * (uSoft > 0. ? k * k : smoothstep(1., 1. - vE, r) * (.62 + .55 * r * r * r)), 0); }`;

// ---- the glass: fog (red) and beads that stay where they are (green) -----------

const GLASS = `
uniform sampler2D uGlass; uniform float uDt, uFog, uDry; out vec4 o;
void main() { vec4 g = texelFetch(uGlass, ivec2(gl_FragCoord.xy), 0); o = vec4(g.r + (1. - g.r) * (1. - exp(-uDt * uFog)), max(0., g.g - uDt * uDry), 0, 0); }`;
/** A stroke from a.xy to a.zw, b.x to b.y wide, b.z strong. */
const STROKE = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vP; flat out vec4 vA, vB;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1., d = a.zw - a.xy; float l = length(d), r = max(b.x, b.y) + 2.;
  vec2 x = l > 1e-4 ? d / l : vec2(1, 0), y = vec2(-x.y, x.x);
  vP = mix(a.xy, a.zw, c.x * .5 + .5) + (x * c.x + y * c.y) * r; vA = a; vB = b;
  gl_Position = vec4((vP / uSize * 2. - 1.) * vec2(1, -1), 0, 1);
}`;
const REACH = `
in vec2 vP; flat in vec4 vA, vB; out vec4 o;
float reach() { vec2 d = vA.zw - vA.xy, q = vP - vA.xy; float t = clamp(dot(q, d) / max(dot(d, d), 1e-6), 0., 1.); return length(q - d * t) / max(mix(vB.x, vB.y, t), 1e-3); }`;
const WIPE = `${REACH} void main() { float e = reach(); if (e >= 1.) discard; o = vec4(smoothstep(1., .45, e) * vB.z, smoothstep(1., .9, e) * vB.w, 0, 0); }`;
const DROP = `${REACH} void main() { float e = reach(); if (e >= 1.) discard; o = vec4(0, sqrt(1. - e * e) * vB.z, 0, 0); }`;
/** The finger's line: 1 in the middle, 0 at its edge. */
const LINE = `${REACH} void main() { float e = reach(); if (e >= 1.) discard; o = vec4((1. - e) * vB.z, 0, 0, 0); }`;

const WINDOW = `${COMMON}
uniform sampler2D uCity, uMist, uGlass, uDrops, uHeart; uniform float uShow[4], uOld, uBeam[2];
float water(vec2 u) { return max(texture(uGlass, u).g, texture(uDrops, u).g); }
void main() {
  vec2 u = gl_FragCoord.xy / uRes, p = vec2(u.x, 1. - u.y) * uSize, e = 1.1 / uRes, lean = uEye * vec2(-.004, .004);
  vec4 s = texture(uSmoke, u);
  vec3 pale = uTint * .45 + .55;
  float fine = noise(p * 1.9) * .6 + noise(p * 4.3 + 7.) * .4;

  float h = 0.; vec3 n = vec3(0, 0, 1);
  if (uShow[1] > 0.) {
    h = water(u); vec2 d = vec2(water(u + vec2(e.x, 0.)) - water(u - vec2(e.x, 0.)), water(u + vec2(0., e.y)) - water(u - vec2(0., e.y)));
    n = normalize(vec3(-d * 1.15 * uPx, .55));
  }
  float wet = smoothstep(.10, .45, h) * uShow[1];

  // what the finger drew: 1 in the middle of the line, 0 at its edge
  vec2 hu = (p - uC) / uR * vec2(1, -1) / ${WIDE} / .95 + .5, rim = vec2(0); float line = 0., halo = 0.;
  if (uShow[3] > 0. && all(lessThan(abs(hu - .5), vec2(.5)))) {
    vec2 k = vec2(1.6 / ${WIDE} / uR, 0.);
    line = texture(uHeart, hu).r; rim = vec2(texture(uHeart, hu + k.xy).r - texture(uHeart, hu - k.xy).r, texture(uHeart, hu + k.yx).r - texture(uHeart, hu - k.yx).r);
    halo = textureLod(uHeart, hu, 4.6).r * .8 + textureLod(uHeart, hu, 6.).r * .7 + textureLod(uHeart, hu, 7.).r * .8;
  }
  float rag = line + (fine - .5) * .10, drawn = smoothstep(.03, .16, rag) * step(.001, line) * uOld * uShow[3], show = uOld * uShow[3];

  float fog = texture(uGlass, u).r * uShow[2] * (.70 + .22 * s.y) * (1. - drawn * (.97 - .10 * smoothstep(.62, .8, noise(p * .8 + 3.))));
  vec3 clear = texture(uCity, u + lean).rgb * uShow[0];
  // the fog takes the light of everything behind it and spreads it
  vec3 mist = (texture(uMist, u + lean).rgb * (.8 + .4 * s.x) + (uTint * .7 + .12) * (.010 + .018 * s.x)) * (.88 + .24 * fine);
  float beam = exp(-pow((u.x - uBeam[0]) * (uRes.x / uRes.y) * 1.5, 2.) - pow((u.y - .30) * 1.2, 2.)) * uBeam[1];
  mist += pale * beam * (.05 + .07 * s.x); clear += pale * beam * .04;

  // its light gets caught in the fog around it: cold while it rests, warm when the bass hits
  float hot = .5 * uLow + 1.2 * uKick + 1.2 * uDrop; vec3 ink = mix(uTint * .7 + .22, uHot, clamp(.7 * uKick + .6 * uDrop, 0., .85));
  mist += ink * halo * halo * (.035 + .13 * hot) * show;
  vec3 c = mix(clear, mist, clamp(fog, 0., 1.));
  c += clear * drawn * .7 + ink * drawn * (exp(-line * 4.5) * (.30 + .55 * hot) + .030 + .18 * hot) * (.75 + .5 * fine);

  // the water it pushed aside stands along the edge, and has run together below
  float ridge = smoothstep(.0, .07, rag) * smoothstep(.30, .10, rag) * show; vec2 out_ = -rim / max(length(rim), 1e-4);
  float knots = smoothstep(.40, .72, noise(p * .42 + 11.)) * max(-out_.y, 0.);
  c += pale * ridge * (.09 + .30 * pow(max(dot(out_, vec2(-.5, .86)), 0.), 2.) + .55 * knots + .25 * beam) * (.6 + .5 * hot);

  if (wet > .002) {
    // a drop is a lens: it shows the city upside down, dark at the top and bright below
    vec2 v = clamp(u + n.xy * vec2(-.10, -.26) * smoothstep(0., 3., h), .01, .99); float f = 1. - n.z;
    vec3 far = texture(uMist, v).rgb, in_ = texture(uCity, v).rgb * 1.3 * uShow[0] + far * 1.6 + uTint * .02 * max(-n.y, 0.);
    in_ *= 1. - .85 * smoothstep(.2, .7, f) * step(0., n.y);
    vec3 lit = pale * (.55 + 6. * far + 1.4 * beam + 1.2 * ink * halo * hot);
    in_ += lit * (1.1 * pow(max(dot(n, normalize(vec3(-.45, .62, .64))), 0.), 34.) + .30 * pow(max(dot(n.xy, vec2(.30, -.95)), 0.), 2.5) * (.6 + .6 * uHigh));
    c = mix(c, in_, wet);
  }
  c += uAlbum * .012 * s.x * fog;
  c *= 1. - .5 * smoothstep(.4, 1.05, length((u - .5) * vec2(1.25, 1.05)));
  o = done(c, max(max(.45 * uShow[0], .5 * fog), max(wet * .9, drawn * .6)), u);
}`;

// ---------------------------------------------------------------------------------

type Lamp = { x: number; y: number; r: number; hard: number; c: number; k: number; band: 0 | 1 | 2; seed: number; drive: number };
type Bead = { x: number; y: number; r: number; v: number; seed: number; since: number; loose: number };

const PATH = heartagram();
const LINES = [PATH.heart, PATH.circle];

export class RainWorld implements World {
  private sky: Program;
  private lamp: Program;
  private glass: Program;
  private wipe: Program;
  private drop: Program;
  private line: Program;
  private window: Program;
  private city: Target | null = null;
  private mist: Target | null = null;
  private pane: [Target, Target] | null = null;
  private wet: Target | null = null;
  private heart: Target;
  private lamps: Quads;
  private wipes: Quads;
  private beads: Quads;
  private strokes: Quads;
  private lights: Lamp[];
  private drops: Bead[] = [];
  private size: [number, number] = [0, 0];
  private pen = 0; // how far the finger got
  private inked = 0; // how much of that is on the glass already
  private there = 0; // 0: fogged over, 1: all there
  private again = false; // another song: fog over what's there, then draw
  private far = 0;
  private beam = { x: -1, v: 0, k: 0 };
  private mouse = { x: 0, y: 0 };

  constructor(private gl: GL) {
    this.sky = new Program(gl, SKY);
    this.lamp = new Program(gl, LAMP_F, LAMP);
    this.glass = new Program(gl, GLASS);
    this.wipe = new Program(gl, WIPE, STROKE);
    this.drop = new Program(gl, DROP, STROKE);
    this.line = new Program(gl, LINE, STROKE);
    this.window = new Program(gl, WINDOW);
    this.lamps = new Quads(gl, 260);
    this.wipes = new Quads(gl, 900);
    this.beads = new Quads(gl, 1400);
    this.strokes = new Quads(gl, 900);
    this.heart = target(gl, PAPER, PAPER, gl.R16F, true, true);
    this.lights = skyline();
  }

  name() {
    this.again = true;
  }

  private fit(w: number, h: number) {
    const { gl } = this;
    const { width, height } = gl.canvas;
    if (this.wet?.w === width && this.wet.h === height) return;
    for (const t of [this.city, this.mist, this.wet, ...(this.pane ?? [])]) free(gl, t!);
    const ch = 330;
    this.city = target(gl, Math.round((ch * w) / h), ch, gl.RGBA16F);
    this.mist = target(gl, Math.round((ch * w) / h / 3), ch / 3, gl.RGBA16F);
    this.wet = target(gl, width, height, gl.RG16F);
    const k = Math.min(1, 1400 / width);
    const pane = () => target(gl, Math.round(width * k), Math.round(height * k), gl.RG16F);
    this.pane = [pane(), pane()];
    this.size = [w, h];
    // it has been raining for a while
    drawTo(gl, this.pane[0]);
    gl.clearColor(1, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.drops = [];
    const many = Math.round((w * h) / 1500);
    for (let i = 0; i < many; i++) this.beads.add(rnd(w), rnd(h), 0, 0, 0, 0, 0, 0), this.bead(this.beads.n - 1, 0.8 + 3 * rnd() ** 3);
    for (let i = 0; i < (w * h) / 9000; i++) this.drops.push({ x: rnd(w), y: rnd(h), r: rnd(2.6, 6), v: 0, seed: rnd(1e3), since: 0, loose: 0 });
  }
  /** Turns the entry just added into a round bead. */
  private bead(i: number, r: number) {
    const q = this.beads.data;
    const o = i * 8;
    q[o + 2] = q[o] + rnd(-0.3, 0.3);
    q[o + 3] = q[o + 1] + r * 0.2;
    q[o + 4] = q[o + 5] = r;
    q[o + 6] = Math.min(3, r * 0.9);
  }

  hit(what: Hit, s: number, c: Scene) {
    if (what === "kick" && s > 0.35) for (let i = 0; i < 1 + 4 * s; i++) (pick(this.drops) ?? { loose: 0 }).loose = rnd(0.3, 0.9);
    if ((what === "clap" && s > 0.4 && this.beam.k < 0.15) || what === "drop") {
      const right = rnd() < 0.5;
      this.beam = { x: right ? -0.25 : 1.25, v: (right ? 1 : -1) * rnd(0.8, 1.25), k: 0.55 + 0.75 * s };
    }
    if (what === "drop") {
      this.far = c.flashes ? 1.1 : 0.32;
      for (const d of this.drops) if (rnd() < 0.5) d.loose = rnd(0.5, 1.6);
      this.pour(c, 90);
    }
  }

  private pour(c: Scene, n: number) {
    for (let i = 0; i < n; i++) {
      const r = 0.7 + 5.2 * rnd() ** 4;
      const [x, y] = [rnd(c.w), rnd(-20, c.h)];
      if (r < 2.3) this.beads.add(x, y, 0, 0, 0, 0, 0, 0), this.bead(this.beads.n - 1, r);
      else if (this.drops.length < 340) this.drops.push({ x, y, r, v: 0, seed: rnd(1e3), since: 0, loose: 0 });
    }
  }

  step(c: Scene) {
    this.fit(c.w, c.h);
    const { dt } = c;
    this.far *= Math.exp(-dt / 0.16);
    this.beam.x += this.beam.v * dt;
    if (Math.abs(this.beam.x - 0.5) > 1) this.beam.k *= Math.exp(-dt / 0.2);
    if (c.want("rain")) this.fall(c);
    else this.drops = [];

    // your cursor
    const { mouse } = c;
    const far = Math.hypot(mouse.x - this.mouse.x, mouse.y - this.mouse.y);
    if (far > 1 && far < 600) {
      this.wipes.add(this.mouse.x, this.mouse.y, mouse.x, mouse.y, 24, 24, 0.95, 1);
      if (rnd() < far * 0.006 && this.drops.length < 340) this.drops.push({ x: mouse.x + rnd(-20, 20), y: mouse.y + 22, r: rnd(2.6, 5), v: 0, seed: rnd(1e3), since: 0, loose: rnd(0.5) });
    }
    this.mouse = { ...mouse };

    // the finger: first the old one fogs over, then it draws
    if (this.again) {
      this.there -= dt / 0.9;
      if (this.there <= 0 || !this.inked) {
        this.again = false;
        this.pen = this.inked = 0;
        this.there = 1;
        drawTo(this.gl, this.heart, true);
      }
    } else this.pen = Math.min(1, this.pen + dt / 3.4);
  }

  /** Every drop hangs until it's heavy enough, then runs, leaves a clear trail with beads in it, and swallows what's in its way. */
  private fall(c: Scene) {
    const { dt } = c;
    this.pour(c, Math.floor(dt * (14 + 70 * beat.energy * beat.low + 40 * beat.energy) + rnd()));
    const gone = new Set<Bead>();
    for (const d of this.drops) {
      if (gone.has(d)) continue;
      d.r += dt * 0.05;
      d.loose -= dt;
      const heavy = Math.max(0, d.r - 4.4) + (d.loose > 0 ? 1.6 : 0);
      const goal = heavy > 0 ? (26 + 70 * heavy) * clamp(0.55 + 0.9 * wob(d.y * 0.024 + d.seed) + 0.4 * beat.low, 0.02, 1.9) : 0;
      d.v += (goal - d.v) * (1 - Math.exp(-dt * 7));
      if (d.v < 1.5) continue;
      const [x0, y0] = [d.x, d.y];
      const go = d.v * dt;
      d.y += go;
      d.x += go * 0.28 * wob(d.y * 0.02 + d.seed * 3);
      d.r -= go * 0.0011 * d.r;
      const wide = d.r * (0.62 + 0.2 * wob(d.y * 0.09 + d.seed));
      this.wipes.add(x0, y0 - d.r * 0.4, d.x, d.y, wide, wide, 0.55 + 0.25 * wob(d.y * 0.03 + d.seed * 2), 1);
      if ((d.since += go) > 5 + 3 * d.r + rnd(9)) {
        d.since = 0;
        const r = d.r * rnd(0.16, 0.42);
        this.beads.add(x0 + rnd(-0.35, 0.35) * d.r, y0 - d.r * 1.5, 0, 0, 0, 0, 0, 0);
        this.bead(this.beads.n - 1, r);
        d.r -= r * 0.05;
      }
      for (const o of this.drops) {
        if (o === d || gone.has(o) || Math.abs(o.x - d.x) > d.r + o.r || Math.abs(o.y - d.y) > d.r + o.r) continue;
        if (Math.hypot(o.x - d.x, o.y - d.y) > (d.r + o.r) * 0.85) continue;
        gone.add(o);
        d.r = Math.min(9.5, Math.cbrt(d.r ** 3 + o.r ** 3));
        d.x += (o.x - d.x) * 0.3;
      }
      if (d.r < 1.4 || d.y > c.h + 20) gone.add(d);
    }
    if (gone.size) this.drops = this.drops.filter((d) => !gone.has(d));
  }

  /** What the finger drew since the last frame, and water that runs out of the line behind it. */
  private draw(c: Scene, cx: number, cy: number, R: number) {
    const total = LINES[0].length + LINES[1].length - 2;
    const to = Math.floor(this.pen * total);
    for (; this.inked < to; this.inked++) {
      const [l, i] = this.inked < LINES[0].length - 1 ? [0, this.inked] : [1, this.inked - LINES[0].length + 1];
      const [a, b] = [LINES[l][i], LINES[l][i + 1]];
      const w = HALF * (l ? 0.72 : 1) * (1 + 0.13 * wob(this.inked * 0.11));
      const j = (q: number, s: number) => (0.5 + (s * (q + 0.007 * wob(q * 9 + l * 5))) / WIDE) * PAPER;
      this.strokes.add(j(a[0], 1), j(a[1], -1), j(b[0], 1), j(b[1], -1), (w / WIDE) * PAPER, (w / WIDE) * PAPER, 1, 0);
      if (c.want("rain") && rnd() < 0.05 && this.drops.length < 340) this.drops.push({ x: cx + b[0] * R, y: cy - b[1] * R + w * R, r: rnd(3.4, 5.6), v: 0, seed: rnd(1e3), since: 0, loose: rnd(1.4) });
    }
    if (!this.strokes.n) return;
    const { gl } = this;
    drawTo(gl, this.heart);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);
    this.line.use({ uSize: [PAPER, PAPER] });
    this.strokes.draw();
    gl.bindTexture(gl.TEXTURE_2D, this.heart.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  under(c: Scene, u: Record<string, Value>) {
    const { gl, lamps } = this;
    const { on, worlds: { rain: look } } = c;
    const back = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const view = gl.getParameter(gl.VIEWPORT) as Int32Array;
    const blend = gl.isEnabled(gl.BLEND);

    // the city, with the music in its lights
    gl.disable(gl.BLEND);
    for (const t of [this.city!, this.mist!]) {
      drawTo(gl, t);
      this.sky.use({ uRes: [t.w, t.h], uTint: look.light, uHot: look.hot, uFar: this.far, uLow: beat.low });
      fullscreen(gl);
    }
    const bands = [beat.low, beat.mid, beat.high];
    for (const l of this.lights) {
      const flicker = 0.8 + 0.2 * Math.sin(c.t * (0.7 + (l.seed % 1.9)) + l.seed);
      const k = l.k * flicker * (1.5 + 2.4 * bands[l.band] + 1.2 * beat.glow);
      const white = l.c < 0.4 ? 0.5 : 0.06;
      const ink = l.c < 0.76 ? look.light : look.hot;
      let { x, y, r } = l;
      if (l.drive) {
        // cars: they come down the street, or go up it
        const t = (((l.seed + c.t * 0.05 * Math.abs(l.drive)) % 1) + 1) % 1;
        const d = l.drive > 0 ? t : 1 - t;
        const near = d * d;
        x = 0.56 - 0.5 * near + (l.drive > 0 ? 0 : 0.05 + 0.1 * near);
        y = 0.66 + 0.42 * near;
        r = 0.004 + 0.022 * near;
      }
      lamps.add(x, y, r, l.hard, ...(ink.map((v) => (v * (1 - white) + white) * k) as [number, number, number]), 0);
    }
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    drawTo(gl, this.city);
    this.lamp.use({ uSize: this.size, uSoft: 0 });
    lamps.draw(true);
    drawTo(gl, this.mist);
    this.lamp.use({ uSize: this.size, uSoft: 0.06 });
    lamps.draw();

    // the glass fogs up again and dries; then come wipes and new beads
    const [a, b] = this.pane!;
    gl.disable(gl.BLEND);
    drawTo(gl, b);
    this.glass.use({ uGlass: a, uDt: c.dt, uFog: 0.05, uDry: 0.012 });
    fullscreen(gl);
    this.pane = [b, a];
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_COLOR);
    this.wipe.use({ uSize: this.size });
    this.wipes.draw();
    gl.blendEquation(gl.MAX);
    this.drop.use({ uSize: this.size });
    this.beads.draw();
    drawTo(gl, this.wet, true);
    for (const d of this.drops) {
      const tail = Math.min(26, d.r * 0.5 + d.v * 0.05);
      this.beads.add(d.x, d.y - tail, d.x, d.y, d.r * (d.v > 8 ? 0.62 : 0.94), d.r, Math.min(3.4, d.r * 0.62), 0);
    }
    this.beads.draw();

    const [cx, cy] = u.uC as number[];
    this.draw(c, cx, cy, u.uR as number);

    gl.bindFramebuffer(gl.FRAMEBUFFER, back);
    gl.viewport(view[0], view[1], view[2], view[3]);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    blend ? gl.enable(gl.BLEND) : gl.disable(gl.BLEND);
    this.window.use({ ...u, uCity: this.city!, uMist: this.mist!, uGlass: this.pane[0], uDrops: this.wet!, uHeart: this.heart, uShow: [on.city, on.rain, on.fog, on.heart], uOld: clamp(this.there), uBeam: [this.beam.x, this.beam.k * on.headlights] });
    fullscreen(gl);
  }
}

/** Where the lights are: the same city every time. */
function skyline(): Lamp[] {
  const r = dice("the same city every night");
  const out: Lamp[] = [];
  const band = () => Math.floor(r() * 3) as 0 | 1 | 2;
  const add = (x: number, y: number, size: number, k: number, hard = 0.18, drive = 0) => out.push({ x, y, r: size, hard, c: r(), k, band: band(), seed: r() * 40, drive });
  for (let i = 0; i < 84; i++) add(r() * 1.04 - 0.02, 0.6 + 0.16 * r() ** 1.6, 0.004 + 0.007 * r(), 0.12 + 0.75 * r() ** 4, 0.3);
  // towers: windows on top of each other
  for (const [x, top, wide] of [[0.07, 0.3, 2], [0.2, 0.42, 3], [0.64, 0.24, 2], [0.79, 0.36, 3], [0.93, 0.28, 2]]) {
    for (let y = top; y < 0.64; y += 0.026) for (let i = 0; i < wide; i++) if (r() < 0.42) add(x + i * 0.013, y + 0.004 * r(), 0.0052, 0.1 + 0.28 * r() ** 2, 0.35);
  }
  for (let i = 0; i < 34; i++) add(r() * 1.1 - 0.05, 0.68 + 0.26 * r(), 0.013 + 0.022 * r(), 0.05 + 0.2 * r() ** 2);
  for (let i = 0; i < 11; i++) add(r() * 1.1 - 0.05, 0.74 + 0.3 * r(), 0.045 + 0.05 * r(), 0.02 + 0.05 * r(), 0.12);
  for (let i = 0; i < 16; i++) add(0, 0, 0, 0.25 + 0.35 * r(), 0.25, (i % 2 ? 1 : -1) * (0.8 + 0.5 * r()));
  return out;
}
