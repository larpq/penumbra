import { beat, type Hit } from "../beat";
import { fullscreen, Program, Quads, type GL, type Value } from "../gl";
import { blocks, hidden } from "../place";
import { Spring } from "../rig";
import { clamp, rnd, type Scene } from "../scene";
import { COMMON, type World } from "./common";

/** A pastel sky: a sea of soft clouds that rises with the bass, cinnamon rolls that float over it, a rainbow after a drop. Bright by day, or a starry night. */

/** Colours in here are screen colours, that's how pastels are mixed. */
const PASTEL = `${COMMON}
uniform float uDay;
vec3 lin(vec3 c) { return pow(max(c, 0.), vec3(2.2)); }
vec3 pure(vec3 c) { return pow(c / max(max(c.r, c.g), max(c.b, 1e-3)), vec3(1. / 2.2)); }
/** the same colour, but deep: for the night */
vec3 rich(vec3 c) { return c * c * c; }
/** by day colours go to the screen as they are, and it gets paler behind writing */
vec4 bright(vec3 c, float a, vec2 u) {
  if (uSeveral > .5) return vec4(lin(c), a);
  vec4 night = finish(lin(c), u); float q = texture(uQuiet, u).r; vec3 day = mix(c, mix(vec3(1), pure(uTint), .10), .62 * q);
  float k = .30 + .70 * uPower; return mix(night, vec4(day * k, k), uDay);
}`;

const SKY = `${PASTEL}
uniform float uShow[3], uBow, uBowAt, uSwell; uniform vec3 uSun;
const vec3 KEY = vec3(-.42, .72, .55);
/** Balls melted into a row. d: from the middle of one, r: how big it is. n collects which way it all faces. */
void ball(vec2 d, float r, float soft, inout vec4 n, inout float f) {
  float k = r - length(d), w = exp(clamp(k / soft, -30., 30.)), z = sqrt(max(1. - dot(d, d) / (r * r), 0.));
  n += vec4(d / r, z, 1.) * w; f += w;
}
/** One row of clouds; q: from its left end, up from its base. Gives which way it faces and how far inside of it we are, pixels. */
vec4 row(vec2 q, float s, float id) {
  float step_ = s * 1.05, c = floor(q.x / step_), f = 0., soft = s * .11; vec4 n = vec4(0);
  for (float i = -1.; i <= 1.; i++) {
    float g = c + i; vec2 h = hash2(vec2(g, id)), e = hash2(vec2(g + 41., id * 3.));
    float up = 1. + uSwell * .13 * sin(uT * 2.1 + g * 1.9 + id * 2.);
    ball(q - vec2((g + .5 + (h.x - .5) * .5) * step_, s * (.10 + .75 * h.y * h.y) * up), s * (.50 + .30 * e.x) * up, soft, n, f);
    ball(q - vec2((g + (e.x - .5) * .4) * step_, -s * (.35 + .1 * e.y)), s * (.72 + .16 * h.x), soft, n, f);
  }
  return vec4(normalize(n.xyz / n.w + vec3(0, 0, 1e-3)), max(soft * log(f), -q.y - s * .55));
}
vec3 cloud(vec3 n, float far, float deep, vec3 T, vec3 H) {
  float l = clamp(dot(n, normalize(KEY)) * .62 + .42, 0., 1.), under = clamp(-n.y * .8 + .25, 0., 1.), rim = pow(1. - n.z, 2.5) * max(n.y * .7 + .3, 0.);
  vec3 day = mix(mix(vec3(.80, .84, .93), mix(vec3(1), T, .60) * .90, .55), vec3(1., .995, .985), smoothstep(.05, .85, l));
  day = mix(day, mix(vec3(1), H, .48), .50 * under * (1. - .5 * l)) + .06 * rim;
  vec3 night = mix(rich(T) * .26 + rich(H) * .15 + .05, mix(vec3(.82, .82, 1.), T, .45) * .80, pow(l, 1.35)) + rich(H) * .24 * under * (1. - .6 * l) + (T * .4 + H * .5) * rim * .36;
  night *= .45 + .55 * uPower;
  return mix(mix(night, rich(T) * .26 + rich(H) * .16 + .03, far * .55), mix(day, mix(vec3(1), T, .34), far * .62), uDay) * (1. - .10 * deep * (1. - uDay));
}
void main() {
  vec2 u = gl_FragCoord.xy / uRes, p = vec2(u.x, 1. - u.y) * uSize; float h = uSize.y, y = p.y / h;
  vec3 T = pure(uTint), H = pure(uHot), day, night, c; vec4 s = texture(uSmoke, u);

  // colours that are bright on their own, like yellow and green, get paler: a sky is never neon
  float neon = smoothstep(.62, .95, dot(T, vec3(.30, .59, .11))) * uDay; T = mix(T, vec3(1), .42 * neon); H = mix(H, vec3(1), .2 * neon);

  // the sky, paler and warmer towards the clouds
  day = mix(mix(vec3(1), T, .66) * .97, mix(vec3(1), T, .30), smoothstep(0., .52, y)); day = mix(day, mix(vec3(1), H, .30), smoothstep(.34, .84, y) * .8);
  day = mix(day, vec3(1), .22 * smoothstep(.45, .95, s.x) * (1. - y));
  night = mix(rich(T) * .11 + vec3(.05, .03, .12), rich(T) * .27 + rich(H) * .07 + vec3(.03, .02, .10), smoothstep(0., .6, y)) + rich(H) * .24 * smoothstep(.36, .92, y) + (rich(T) * .10 + rich(H) * .10) * s.x * smoothstep(.3, .9, s.x);
  vec2 d = p - uSun.xy; float l = length(d) / uSun.z, sun = exp(-l * l * .20) * .55 + .30 * exp(-l * .55);
  day = mix(day, vec3(1., .985, .93), clamp(sun * (.9 + .25 * uLow), 0., 1.) * .85); night += (T * .35 + .25) * sun * (.42 + .35 * uLow);
  // small stars that twinkle, more of them at night
  for (float i = 0.; i < 2.; i++) {
    float g = mix(74., 128., i); vec2 cell = floor(p / g), r = hash2(cell + i * 57.), q = p - (cell + .2 + .6 * r) * g; float k = hash(cell + 9. + i);
    float tw = pow(.5 + .5 * sin(uT * (1. + 2. * k) + k * 40.), 3.) * (.55 + .6 * uHigh), size = mix(1.6, 3.4, i) * (.5 + k), star = exp(-length(q) / size) + .75 * exp(-(abs(q.x * q.y) * 1.4 + dot(q, q) * .035) / size);
    float on = step(mix(.72, .45, 1. - uDay), k) * smoothstep(.86, .3, y) * star * tw; night += (T * .3 + .7) * on * .9; day = mix(day, vec3(1), clamp(on, 0., 1.) * .95);
  }
  c = mix(night, day, uDay) * uShow[0]; float a = uShow[0];

  // the rainbow grows from the left, stays for a moment and fades
  vec2 b = vec2(p.x - uSize.x * uBowAt, h * .98 - p.y); float R = h * .74, w = h * .15, k = (R - length(b)) / w, way = 1. - atan(b.y, b.x) / PI_;
  float on = smoothstep(0., .10, k) * smoothstep(1., .88, k) * smoothstep(uBow, uBow - .16, way) * clamp((3.2 - uBow) / 1.4, 0., 1.) * step(.001, uBow) * uShow[2];
  if (on > .002) {
    vec3 hue = clamp(abs(fract(vec3(.0, .667, .333) + .02 + .80 * k) * 6. - 3.) - 1., 0., 1.); hue = mix(hue, vec3(1), .42);
    float tip = exp(-pow((way - uBow) * 22., 2.)) * step(uBow, 1.1);
    c = mix(c, hue + tip * .4, on * mix(.42, .60, uDay)); a = max(a, on * .5);
  }

  // four rows of clouds, the far ones small and pale
  if (uShow[1] > 0.) for (float i = 0.; i < 4.; i++) {
    float z = i / 3., size = h * mix(.060, .155, z * z * .8 + z * .2), base = h * mix(.735, 1.02, z) - uSwell * size * .16 + 3. * sin(uT * .5 + i * 2.);
    vec2 q = vec2(p.x + uT * mix(3.5, 15., z) - uEye.x * mix(3., 26., z) + 900., base - p.y - uEye.y * mix(1., 8., z)); if (q.y > size * 2.1) continue;
    // cotton has no hard edge
    q += (vec2(noise(q / size * 7. + i * 31.), noise(q / size * 7. + 80. + i * 13.)) - .5) * size * .10 + (vec2(noise(q / size * 19.), noise(q / size * 19. + 40.)) - .5) * size * .035;
    vec4 r = row(q, size, i + 3.); float in_ = smoothstep(-1.2, size * .05 + 1., r.w) * uShow[1];
    if (in_ > .001) { vec3 lit = cloud(r.xyz, 1. - z, smoothstep(0., size * 1.5, -q.y), T, H); lit += mix(T * .4 + .2, vec3(1), uDay) * uKick * .10 * max(r.y, 0.); c = mix(c, lit, in_); a = mix(a, 1., in_); }
  }
  o = bright(c, a, u);
}`.replace(/PI_/g, "3.14159");

/** Cinnamon rolls. a: where, how big, turned by. b: tipped by, its own number, how much of it there is, pushed flat. */
const ROLL = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vC; flat out vec4 vA, vB;
void main() {
  vC = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * 1.3; vA = a; vB = b; float s = sin(b.x), c = cos(b.x); vec2 q = vC * vec2(1. + b.w * .5, 1. - b.w);
  gl_Position = vec4(((a.xy + mat2(c, s, -s, c) * q * a.z) / uSize * 2. - 1.) * vec2(1, -1), 0, 1);
}`;
const ROLL_F = `${PASTEL}
in vec2 vC; flat in vec4 vA, vB;
/** how thick the dough is; the groove winds from the middle outwards */
float wind(vec2 p) { return length(p) * 3.05 - atan(p.y, p.x) / 6.28318; }
float dough(vec2 p) { float r = length(p), g = abs(fract(wind(p)) - .5) * 2.; return .62 * sqrt(max(1. - pow(r, 3.4), 0.)) + .17 * sqrt(max(1. - pow(g, 2.6), 0.)) * smoothstep(1., .9, r); }
float glaze(vec2 p) { float n = noise(p * 2.3 + vB.y * 9.) * .62 + noise(p * 5.1 + vB.y * 4.) * .30, r = length(p); return smoothstep(.40, .62, n + .34 * (1. - r) - .22 * smoothstep(.7, .98, r)); }
float high(vec2 p) { return dough(p) + .13 * glaze(p); }
void main() {
  vec2 p = vC, u = gl_FragCoord.xy / uRes; float r = length(p), px = 1.5 / (vA.z * uPx), in_ = smoothstep(1. + px, 1. - px, r);
  vec3 T = pure(uTint), H = pure(uHot); float s = sin(vA.w), k = cos(vA.w); vec2 q = mat2(k, -s, s, k) * p;
  // it's thick: a second, darker edge below
  vec2 low = p - vec2(.02, .13); float side = smoothstep(1. + px, 1. - px, length(low)) * (1. - in_); if (in_ + side < .002) discard;
  float e = .02; vec2 g = vec2(high(q + vec2(e, 0)) - high(q - vec2(e, 0)), high(q + vec2(0, e)) - high(q - vec2(0, e))) / (2. * e); g = mat2(k, s, -s, k) * g;
  vec3 n = normalize(vec3(-g.x, g.y, 1.05)), L = normalize(vec3(-.42, .72, .62)); float l = clamp(dot(n, L) * .62 + .42, 0., 1.), ice = glaze(q), groove = abs(fract(wind(q)) - .5) * 2.;
  vec3 bun = mix(vec3(.80, .50, .25), vec3(.985, .84, .60), smoothstep(.15, .95, l)); bun = mix(bun, bun * vec3(.80, .62, .46), smoothstep(.62, 1., r) * .55 + .28 * noise(q * 6.));
  bun = mix(bun, vec3(.46, .24, .12) * (.75 + .4 * l), smoothstep(.70, .93, groove) * smoothstep(1., .93, r));
  float spec = pow(max(dot(reflect(-L, n), vec3(0, 0, 1)), 0.), 38.); vec3 white = mix(mix(vec3(.86, .84, .92), T, .10), vec3(1.), smoothstep(.12, .8, l)) + spec * .5;
  vec3 c = mix(bun, white, ice); c = mix(vec3(.62, .37, .19) * (.8 + .3 * p.x), c, in_);
  float al = max(in_, side) * vB.z, quiet = texture(uQuiet, u).r;
  // at night the moon lights it
  vec3 night = lin(c) * mix(vec3(.46), T * .62, .4) + T * T * .03; night = pow(hush(night * (.45 + .55 * uPower), quiet), vec3(1. / 2.2)); al *= 1. - .55 * quiet;
  c = mix(night, c, uDay); o = vec4(c * al, al);
}`;

type Round = { x: number; y: number; r: number };
/** `there`: how much it has faded in, `to`: where it goes next. */
type Roll = Round & { a: number; tip: number; seed: number; there: number; bob: Spring; spin: Spring; to: Round | null };

export class SkyWorld implements World {
  private sky: Program;
  private roll: Program;
  private quads: Quads;
  private rolls: Roll[] = [];
  private swell = new Spring(1.6, 0.5);
  private bow = 9; // how far the rainbow has come, 1 is all the way over
  private bowAt = 0.5;
  private page = -1;
  private check = { in: 0, sum: 0 };
  private size = 0;

  constructor(private gl: GL) {
    this.sky = new Program(gl, SKY);
    this.roll = new Program(gl, ROLL_F, ROLL);
    this.quads = new Quads(gl, 12);
  }

  hit(what: Hit, s: number, c: Scene) {
    if (what === "kick") {
      this.swell.hit(0.5 * s);
      for (const r of this.rolls) r.bob.hit(-0.16 * s * (0.5 + rnd()));
    }
    if (what === "clap") for (const r of this.rolls) if (rnd() < 0.6) r.spin.v += rnd(1.2, 3) * s * (r.seed < 0.5 ? -1 : 1);
    if (what === "drop") {
      this.swell.hit(1.6);
      if (this.bow > 2.2) (this.bow = 0.001), (this.bowAt = clamp((c.main.x + c.main.w * rnd(0.35, 0.65)) / c.w, 0.2, 0.8));
      for (const r of this.rolls) (r.spin.v += (r.seed < 0.5 ? -1 : 1) * rnd(9, 15)), r.bob.hit(-0.5);
    }
  }

  /** Not behind anything to read, and not on top of another one. */
  private clean(c: Scene, q: Round, taken: Round[]) {
    const { x, y, r } = q;
    return taken.every((o) => Math.hypot(o.x - x, o.y - y) > (o.r + r) * 1.12) && !c.text.some((b) => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h)) < r * 0.98 + 5);
  }

  /** Room for one between the covers, the big one high up like a sun. A page without room goes without. */
  private find(c: Scene, i: number, taken: Round[]) {
    const list = blocks(c);
    const unit = clamp(c.h / 760, 0.85, 1.5);
    let best: Round = { x: 0, y: 0, r: 0 };
    let least = 1.4;
    for (let n = 0; n < 160; n++) {
      const r = (i ? rnd(26, 62) : rnd(66, 104)) * unit;
      const x = rnd(r * 0.4, c.w - r * 0.4);
      const y = i ? rnd(c.h * 0.05, c.h * 0.8) : rnd(c.h * 0.03, c.h * 0.42);
      if (!this.clean(c, { x, y, r }, taken)) continue;
      const near = taken.reduce((k, q) => k + clamp(2.4 - Math.hypot(q.x - x, q.y - y) / (q.r + r)), 0);
      const cost = hidden(x - r, y - r, 2 * r, 2 * r, list) * 2 + 0.7 * near - r / (i ? 260 : 200) / unit;
      if (cost < least) (least = cost), (best = { x, y, r });
    }
    return best;
  }

  step(c: Scene) {
    const { dt, t } = c;
    this.swell.step(dt, 0.35 * beat.low);
    this.bow += dt * (this.bow < 1.15 ? 1.05 : 0.6);
    if (this.size !== c.w * c.h) (this.size = c.w * c.h), (this.rolls = []);
    if (!this.rolls.length) this.rolls = Array.from({ length: 6 }, (_, i) => ({ x: 0, y: 0, r: 0, a: rnd(6.3), tip: 0, seed: rnd(), there: 0, bob: new Spring(rnd(1, 1.6), 0.24), spin: new Spring(0.2, 1), to: { x: 0, y: 0, r: i } })), (this.page = -1);
    // writing can turn up later, when a list has loaded
    if ((this.check.in -= dt) < 0) {
      const sum = c.text.reduce((s, r) => s + r.x + 3 * r.y, 0);
      if (sum === this.check.sum && this.rolls.some((r) => !r.to && r.r && !this.clean(c, r, []))) this.page = -1;
      this.check = { in: 0.4, sum };
    }
    if (c.page !== this.page) {
      this.page = c.page;
      const all: Round[] = [];
      this.rolls.forEach((r, i) => {
        // it stays where it is as long as it can be seen there
        if (r.r && this.clean(c, r, all) && hidden(r.x - r.r, r.y - r.r, 2 * r.r, 2 * r.r, blocks(c)) < 0.3) return void ((r.to = null), all.push(r));
        r.to = this.find(c, i, all);
        all.push(r.to);
      });
    }
    for (const r of this.rolls) {
      if (r.to && (r.there -= dt * 3) <= 0) Object.assign(r, r.to, { to: null, there: 0 });
      else if (!r.to) r.there = Math.min(1, r.there + dt * 2);
      r.bob.step(dt);
      r.spin.v *= Math.exp(-dt * 1.1);
      r.a += (r.spin.v + (r.seed < 0.5 ? -1 : 1) * (0.1 + 0.25 * beat.energy)) * dt;
      r.tip = 0.12 * Math.sin(t * 0.7 + r.seed * 20);
    }
  }

  under(c: Scene, u: Record<string, Value>) {
    const sun = this.rolls.find((r) => r.r);
    this.sky.use({ ...u, uDay: c.day, uShow: [c.on.sky, c.on.clouds, c.on.rainbow], uBow: this.bow, uBowAt: this.bowAt, uSwell: this.swell.x, uSun: sun ? [sun.x, sun.y, sun.r] : [c.w * 0.8, c.h * 0.15, 90] });
    fullscreen(this.gl);
  }

  over(c: Scene, u: Record<string, Value>) {
    if (!c.on.rolls) return;
    const { gl } = this;
    for (const [i, r] of this.rolls.entries()) {
      if (!r.r) continue;
      const k = r.there * r.there * (3 - 2 * r.there);
      const depth = 6 + r.r * 0.09;
      this.quads.add(r.x - (u.uEye as number[])[0] * depth, r.y + (r.bob.x * 0.6 + 0.05 * Math.sin(c.t * 0.9 + i * 2)) * r.r + (u.uEye as number[])[1] * depth * 0.6, r.r * (0.4 + 0.6 * k) * 0.94, r.a, r.tip, r.seed, k * c.on.rolls, clamp(r.bob.v * 0.02, -0.12, 0.12));
    }
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.roll.use({ ...u, uDay: c.day });
    this.quads.draw();
  }
}
