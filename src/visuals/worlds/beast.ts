import { Fur } from "../fur";
import { fullscreen, HUSH, NOISE, Program, Quads, type GL, type Value } from "../gl";
import { beat, type Hit } from "../beat";
import { blocks, hidden, type Block } from "../place";
import type { Part } from "../parts";
import { clamp, pick, rnd, type Scene } from "../scene";
import { COMMON, type World } from "./common";

/**
 * beast: the app lives in its fur. Hits run through it, the cursor combs it,
 * and its eyes open on the beat and watch. In front of other worlds the fur
 * opens around the page like a hood, so they can be seen.
 */
const BACKDROPS: Part[] = ["foil", "bleed", "lasers", "storm", "waves", "star", "rings", "runes", "eye", "smoke"];

/** The skin under the fur. */
const SKIN = `${COMMON}
void main() {
  vec2 u = gl_FragCoord.xy / uRes; vec4 s = texture(uSmoke, u);
  o = done(pow(uTint, vec3(1.3)) * (.004 + .02 * s.r) + uHot * s.r * s.r * (.004 + .05 * uKick + .10 * uDrop), 1., u);
}`;

/** a: middle, half width, how open. b: where it looks, pupil, seed. */
const PLACE = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vP, vU; flat out vec4 vA, vB;
void main() {
  vec2 c = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * vec2(1.35, .95); vP = c; vA = a; vB = b;
  vec2 k = (a.xy + c * a.z) / uSize * 2. - 1.; vU = vec2(k.x, -k.y) * .5 + .5; gl_Position = vec4(k * vec2(1, -1), 0, 1);
}`;
const EYE = `
in vec2 vP, vU; flat in vec4 vA, vB; uniform sampler2D uQuiet; uniform vec3 uTint, uHot; uniform float uLow, uKick, uDrop, uPower; out vec4 o;
${NOISE}${HUSH}
float lamp(vec2 p, vec2 c, vec2 s, float e) { vec2 d = abs(p - c) - s; return smoothstep(e, -e, length(max(d, 0.)) + min(max(d.x, d.y), 0.) - .012); }
void main() {
  vec2 p = vP; float open = vA.w, px = 1.2 / vA.z, seed = vB.w;
  p.y += .10 * p.x * (seed < .5 ? 1. : -1.);                                          // slanted, one way or the other
  float x = clamp(p.x, -1., 1.), arch = 1. - x * x, up = -.56 * pow(arch, .72) * open * (1. - .12 * x), lo = .40 * pow(arch, 1.05) * open;
  float in_ = abs(p.x) < 1. ? min(p.y - up, lo - p.y) : -length(vec2(abs(p.x) - 1., p.y)), rim = -in_;
  // the lids: dark wet skin, then the hollow the eye sits in
  float hollow = exp(-dot(p * vec2(.95, 1.5), p * vec2(.95, 1.5)) * 1.6) * .92 * smoothstep(0., .1, open);
  float skin = smoothstep(.095, .015, rim) * smoothstep(0., .12, open);
  vec3 c = pow(uTint, vec3(1.2)) * .05 * (.6 + noise(p * 26. + seed * 9.)) + vec3(1.) * .20 * exp(-pow((rim - .040) * 46., 2.)) * smoothstep(-.1, .5, p.y) * (.4 + .6 * noise(p * 13.));
  float a = max(hollow, skin); c *= skin;
  float m = smoothstep(-px, px, in_);
  if (m > 0.) {
    // the ball: what's painted on it slides under the clear front
    vec2 g = vB.xy * vec2(.34, .15) * (.4 + .6 * open), d = p - g + vec2(0., .03); float bulge = length(p * vec2(.8, 1.));
    d *= 1. - .10 * dot(d, d); float r = length(d) / .47, t = atan(d.y, d.x);
    float fib = noise(vec2(t * 13. + seed * 40., r * 2.4)) * .55 + noise(vec2(t * 37., r * 5. + seed * 9.)) * .45, crypt = smoothstep(.50, .85, noise(vec2(t * 7.6 + seed * 11., r * 3.4 + 4.)));
    vec3 hot = uHot, dim = pow(uHot, vec3(1.8)) * .5;
    vec3 iris = mix(hot * 1.15, dim, smoothstep(.25, .98, r)) * (.25 + 1.1 * fib * fib) * (1. - .55 * crypt) + mix(hot, vec3(1.), .35) * .55 * exp(-pow((r - .36) * 7., 2.)) * fib;
    iris *= smoothstep(1.02, .84, r) * (.42 + .55 * uLow + 1.0 * uKick + .8 * uDrop);
    float vein = pow(1. - abs(2. * noise(p * 6. + seed * 20.) - 1.), 12.) + .5 * pow(1. - abs(2. * noise(p * 13. + seed * 30.) - 1.), 16.);
    vec3 white = mix(uTint, vec3(.6), .35) * .030 + vec3(.45, .02, .02) * vein * .25;
    vec3 e = mix(white, iris, smoothstep(1.06, .97, r));
    // the slit
    float slit = length(d / vec2(vB.z * (1. - .60 * pow(min(abs(d.y) / .40, 1.), 2.)), .42)); e *= smoothstep(.88, 1.10, slit);
    // round, in the shade of the upper lid, wet along the lower one
    e *= smoothstep(1.35, .35, bulge) * mix(.10, 1., smoothstep(-.02, .26, p.y - up));
    vec2 h = p - g * .35;
    h = mat2(.96, .28, -.28, .96) * h + vec2(0., .5 * h.x * h.x);                 // the lamp bends over the ball
    e += vec3(.96, .98, 1.) * (1.6 * lamp(h, vec2(-.19, -.10), vec2(.018, .050), .022) + .5 * lamp(h, vec2(-.118, -.105), vec2(.002, .046), .010));
    e += vec3(.9) * .22 * exp(-pow((lo - p.y - .022) * 70., 2.)) * (.4 + .6 * noise(vec2(p.x * 22., seed * 9.)));
    c = mix(c, e, m); a = max(a, m);
  }
  c = hush(c * (.4 + .6 * uPower), .8 * texture(uQuiet, vU).r);
  float k = max(max(c.r, c.g), c.b); c = pow(c * (k / (k + .010)) / (1. + k * .55), vec3(1. / 2.2));
  o = vec4(c * max(m, skin), a * smoothstep(1.35, 1.1, abs(p.x)) * smoothstep(.95, .75, abs(p.y)));
}`;

const NOBODY = new Float32Array(36);
/** Half as wide as they are, times the window's height. */
const EYES = [0.118, 0.082, 0.066, 0.056, 0.05, 0.045, 0.04, 0.036, 0.032];

class Eye {
  x = 0;
  y = 0;
  r = 0;
  goal = { x: 0, y: 0, r: 0 };
  open = 0;
  want = 0;
  left = 0; // seconds it stays open
  look = [0, 0];
  private to = [0, 0];
  private jump = 0;
  private blink = rnd(1, 6);
  pupil = 0.08;
  readonly seed = rnd();

  step(c: Scene, idle: number) {
    const { dt, mouse } = c;
    // moving house: it shuts first
    const moved = Math.hypot(this.goal.x - this.x, this.goal.y - this.y) > 4 || Math.abs(this.goal.r - this.r) > 1;
    if (moved && this.open < 0.03) Object.assign(this, this.goal);
    this.left -= dt;
    this.blink -= dt;
    if (this.blink < -0.11) this.blink = rnd() < 0.2 ? 0.12 : rnd(2, 7);
    const wide = moved || this.left <= 0 || this.r < 5 ? 0 : this.want;
    const to = this.blink < 0 ? wide * 0.05 : wide;
    this.open += (to - this.open) * (1 - Math.exp(-dt * (to > this.open ? 17 : this.blink < 0 ? 30 : 9)));
    this.want += (0.82 - this.want) * (1 - Math.exp(-dt * 2));
    // it doesn't glide after the cursor, it jumps
    if ((this.jump -= dt) < 0) {
      this.jump = rnd(0.05, 0.3);
      const dx = mouse.x - this.x;
      const dy = mouse.y - this.y;
      const d = Math.hypot(dx, dy) || 1;
      const far = Math.min(1, d / 260);
      this.to = idle > 5 ? (rnd() < 0.16 ? [rnd(-1, 1), rnd(-0.8, 0.8)] : this.to) : [(dx / d) * far + rnd(-0.04, 0.04), (dy / d) * far + rnd(-0.04, 0.04)];
    }
    for (const i of [0, 1]) this.look[i] += (this.to[i] - this.look[i]) * (1 - Math.exp(-dt * 34));
    this.pupil += (0.05 + 0.10 * beat.low + 0.07 * beat.kick - this.pupil) * (1 - Math.exp(-dt * 14));
  }
}

/** The pushes on the fur, for the locks that hang over the app itself. */
export const sheet = { nx: 1, ny: 1, data: new Float32Array(4) };

export class BeastWorld implements World {
  private fur: Fur;
  private skin: Program;
  private ball: Program;
  private locks: Quads;
  private brows: Quads;
  private balls: Quads;
  private coat = "";
  private page = -1;
  /** how far the fur has grown, 0..1 */
  private long = 0;
  private eyes = EYES.map(() => new Eye());
  /** the pushes: a sheet of springs, a few pixels apart, that pass a knock on to their neighbours */
  private nx = 0;
  private ny = 0;
  private p = new Float32Array(0);
  private v = new Float32Array(0);
  private out = new Float32Array(0);
  private field: WebGLTexture;
  private mouse = { x: 0, y: 0 };
  private idle = 0;
  private stand = 0;
  private gust = { t: 9, way: 1, s: 0 };
  private turn = 0;

  constructor(private gl: GL) {
    this.fur = new Fur(gl);
    this.skin = new Program(gl, SKIN);
    this.ball = new Program(gl, EYE, PLACE);
    this.locks = new Quads(gl, 12000);
    this.brows = new Quads(gl, 60);
    this.balls = new Quads(gl, 1);
    this.field = gl.createTexture()!;
  }

  /** The coat: every lock hangs over the ones it points at. `hood`: with an opening for the page. */
  private grow(c: Scene, hood: boolean) {
    const { gl, locks } = this;
    const k = clamp(Math.sqrt((c.w * c.h) / 873200) ** 0.7, 0.75, 1.7);
    const dx = 13.5 * k;
    const dy = 21 * k;
    const edge = hood ? 60 * k : 30;
    const wave = (x: number, y: number) => Math.sin(x * 0.0061 + 1.3 * Math.sin(y * 0.0043 + 0.6)) + 0.6 * Math.sin(y * 0.0087 + x * 0.0031 + 2) + 0.35 * Math.sin(x * 0.017 - y * 0.011);
    // how far outside the opening, a box with very round corners, and which way is out
    const [cx, cy, hx, hy] = [c.main.x + c.main.w / 2, c.h / 2, c.main.w / 2 - 4 * k, c.h / 2 - 2 * k];
    const round = Math.min(hx, hy) * 0.62;
    const out = (x: number, y: number) => {
      const qx = Math.abs(x - cx) - hx + round;
      const qy = Math.abs(y - cy) - hy + round;
      const l = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const n = l > 0 ? [Math.max(qx, 0) / l, Math.max(qy, 0) / l] : qx > qy ? [1, 0] : [0, 1];
      return { d: l + Math.min(Math.max(qx, qy), 0) - round, nx: n[0] * Math.sign(x - cx), ny: n[1] * Math.sign(y - cy) };
    };
    const all: { at: number; lock: Parameters<Quads["add"]> }[] = [];
    for (let y = c.h + edge; y > -110 * k; y -= dy) {
      for (let x = -edge + rnd(dx); x < c.w + edge; x += dx * rnd(0.75, 1.25)) {
        const w = wave(x, y);
        const stripe = Math.sin((x + 60 * w) * 0.021 + 2.2 * Math.sin(y * 0.0075 + w));
        const y0 = y + rnd(-dy, dy) * 0.6;
        let hang = 0.34 * w + rnd(-0.16, 0.16);
        let at = y0;
        if (hood) {
          const { d, nx, ny } = out(x, y0);
          if (d < -14 * k * (0.5 + 0.5 * w)) continue;
          // along the opening it points inwards, further out it hangs down again
          const in_ = clamp(1 - (d - 20 * k) / (110 * k));
          hang = Math.atan2(nx * in_, -ny * in_ + (1 - in_)) + hang * (1 - 0.3 * in_);
          at = y0 * (1 - in_) + (c.h + edge - d) * in_;
        }
        all.push({ at, lock: [x, y0, rnd(74, 124) * k, rnd(26, 40) * k, hang, rnd(), clamp(0.55 + stripe * 1.6 + rnd(-0.15, 0.15)), rnd(0.7, 1.15)] });
      }
    }
    locks.n = 0;
    for (const { lock } of all.sort((a, b) => b.at - a.at)) locks.add(...lock);
    this.nx = Math.ceil(c.w / 26) + 1;
    this.ny = Math.ceil(c.h / 26) + 1;
    const n = this.nx * this.ny;
    this.p = new Float32Array(n * 2);
    this.v = new Float32Array(n * 2);
    this.out = new Float32Array(n * 4);
    gl.bindTexture(gl.TEXTURE_2D, this.field);
    for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.LINEAR);
    for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
  }

  /** The eyes go where they can see and be seen. One that still can stays. */
  private place(c: Scene) {
    const list = blocks(c);
    const taken: Block[] = [];
    EYES.forEach((size, i) => {
      const r = size * Math.min(c.h, c.w * 0.8);
      const w = r * 2.1;
      const h = r * 1.3;
      let best = 1e9;
      const goal = this.eyes[i].goal;
      const was = { ...goal };
      for (let n = 0; n < 260; n++) {
        const here = !n && was.r > 0;
        const x = here ? Math.min(was.x, c.w - r * 0.8) : rnd(r * 0.8, c.w - r * 0.8);
        const y = here ? Math.min(was.y, c.h - r * 0.5) : rnd(r * 0.55, c.h - r * 0.5);
        const cost = hidden(x - w / 2, y - h / 2, w, h, list) + hidden(x - w * 0.8, y - h * 0.8, w * 1.6, h * 1.6, taken) * 2.5 + (here ? -0.1 : rnd(0.05));
        if (cost < best) (best = cost), (goal.x = x), (goal.y = y);
      }
      goal.r = best < 0.42 ? r : 0;
      if (goal.r) taken.push({ x: goal.x - w / 2, y: goal.y - h / 2, w, h, k: 1 });
    });
  }

  /** Something hits the fur at x, y: it's thrown outwards from there. */
  private knock(x: number, y: number, r: number, s: number) {
    const { nx, ny, v } = this;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const dx = i * 26 - x;
        const dy = j * 26 - y;
        const d = Math.hypot(dx, dy) || 1;
        const k = (s * Math.exp(-((d / r) ** 2))) / d;
        v[(j * nx + i) * 2] += dx * k;
        v[(j * nx + i) * 2 + 1] += dy * k * 0.7;
      }
  }

  private wake(n: number, s: number) {
    if (!this.awake) return;
    const shut = this.eyes.filter((e) => e.goal.r && (e.left <= 0 || e.want < 0.9));
    for (let i = 0; i < n; i++) {
      const e = pick(shut.length ? shut : this.eyes);
      e.left = Math.max(e.left, rnd(2.5, 7) * (0.6 + s));
      e.want = Math.max(e.want, 0.8 + 0.35 * s);
    }
  }

  /** false while the eyes are switched off */
  private awake = true;

  hit(what: Hit, s: number, c: Scene) {
    const at = pick(this.eyes.filter((e) => e.r > 0)) ?? { x: c.w / 2, y: c.h / 2 };
    if (what === "kick") {
      this.knock(this.turn++ % 2 ? at.x : c.main.x + c.main.w * rnd(0.2, 0.8), this.turn % 2 ? c.h * rnd(0.3, 0.8) : at.y, 210 + 160 * s, 26 * s * c.power);
      this.wake(1, s);
      for (const e of this.eyes) e.want = Math.max(e.want, 0.82 + 0.25 * s);
    }
    if (what === "clap") {
      this.gust = { t: 0, way: rnd() < 0.5 ? -1 : 1, s: s * c.power };
      if (rnd() < 0.4) this.wake(1, s * 0.6);
    }
    if (what === "drop") {
      this.stand = 1;
      if (this.awake) for (const e of this.eyes) (e.left = rnd(7, 16)), (e.want = 1.3);
      this.knock(c.w * 0.4, c.h * 0.5, 620, 60 * c.power);
    }
  }

  /** The sheet of springs. */
  private sway(c: Scene, vx: number, vy: number) {
    const { nx, ny, p, v, out, gust } = this;
    const { mouse } = c;
    const n = 2;
    const h = c.dt / n;
    gust.t += c.dt;
    const front = (gust.way > 0 ? 0 : c.w) + gust.way * gust.t * 2600;
    const keep = Math.exp(-h * 5.5);
    const breath = Math.sin(c.t * 1.5);
    const speed = clamp(Math.hypot(vx, vy) / 900);
    for (let s = 0; s < n; s++) {
      for (let j = 0; j < ny; j++) {
        const u = j > 0 ? -nx * 2 : 0;
        const d = j < ny - 1 ? nx * 2 : 0;
        for (let i = 0; i < nx; i++) {
          const o = (j * nx + i) * 2;
          const l = i > 0 ? -2 : 0;
          const r = i < nx - 1 ? 2 : 0;
          for (let k = 0; k < 2; k++) {
            const q = p[o + k];
            v[o + k] += (-95 * q + 340 * (p[o + k + l] + p[o + k + r] + p[o + k + u] + p[o + k + d] - 4 * q)) * h;
          }
          const blow = Math.exp(-(((i * 26 - front) / 130) ** 2)) * gust.s * 90 * h * 10;
          v[o] = (v[o] + gust.way * blow) * keep;
          v[o + 1] *= keep;
          // the cursor combs it
          const mx = i * 26 - mouse.x;
          const my = j * 26 - mouse.y;
          const m = Math.exp(-(mx * mx + my * my) / 5200);
          if (m > 0.02) {
            v[o] += (clamp(vx / 260, -4, 4) + (mx / 72) * 0.8 * speed) * m * h * 60;
            v[o + 1] += (clamp(vy / 260, -4, 4) + (my / 72) * 0.8 * speed) * m * h * 60;
          }
        }
      }
      for (let i = 0; i < p.length; i++) p[i] += v[i] * h;
    }
    for (let i = 0, k = 0; i < p.length; i += 2, k += 4) {
      const l = Math.hypot(p[i], p[i + 1]);
      const m = l > 1.6 ? 1.6 / l : 1;
      out[k] = p[i] * m;
      out[k + 1] = p[i + 1] * m;
      out[k + 2] = breath;
    }
    const { gl } = this;
    Object.assign(sheet, { nx, ny, data: out });
    gl.bindTexture(gl.TEXTURE_2D, this.field);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, nx, ny, 0, gl.RGBA, gl.FLOAT, out);
  }

  step(c: Scene) {
    const { eyes, mouse } = this;
    const { dt } = c;
    const hood = BACKDROPS.some(c.want);
    const coat = `${c.w}x${c.h}` + (hood ? `,${c.main.x | 0},${c.main.w | 0}` : "");
    // it grows in when it's switched on, and has to grow anew where the opening changes
    const other = coat !== this.coat;
    if (other && (this.long < 0.05 || this.coat.split(",").length === coat.split(",").length)) (this.coat = coat), this.grow(c, hood);
    this.long += (+(c.want("fur") && !(other && coat !== this.coat)) - this.long) * (1 - Math.exp(-dt * 6));
    this.awake = c.want("eyes");
    if (c.page !== this.page) {
      this.place(c);
      this.page = c.page;
    }
    const vx = (c.mouse.x - mouse.x) / Math.max(dt, 0.004);
    const vy = (c.mouse.y - mouse.y) / Math.max(dt, 0.004);
    Object.assign(mouse, c.mouse);
    const jumped = Math.hypot(vx, vy) > 12000;
    this.idle = Math.hypot(vx, vy) > 5 ? 0 : this.idle + dt;
    this.sway(c, jumped ? 0 : vx, jumped ? 0 : vy);
    this.stand *= Math.exp(-dt / 0.9);

    // while music plays two of them are always awake; without it they sleep, but now and then one checks on you
    if (!this.awake) for (const e of eyes) e.left = 0;
    else if (!c.playing) {
      for (const e of eyes) e.left = Math.min(e.left, 3.5);
      if (rnd() < dt * 0.14) this.wake(1, 0);
    } else if (eyes.filter((e) => e.left > 0.3).length < 2) this.wake(1, 0.3);
    for (const e of eyes) e.step(c, this.idle);
  }

  under(_: Scene, u: Record<string, Value>) {
    this.skin.use(u);
    fullscreen(this.gl);
  }

  private hair = (u: Record<string, Value>): Record<string, Value> => ({
    ...u, uField: { tex: this.field }, uEyes: this.eyes.flatMap((e) => [e.x, e.y, e.r, Math.min(1, e.open)]), uStand: this.stand * (0.6 + 0.4 * beat.kick), uShiver: beat.hat, uQuietly: 1, uUnder: 1, uRoot: 0.03, uMask: u.uQuiet, uBelow: 0, uLong: this.long,
  });

  over(_: Scene, u: Record<string, Value>) {
    if (this.long > 0.02) this.fur.draw(this.locks, this.hair(u), true);
  }

  top(_: Scene, u: Record<string, Value>) {
    const { gl } = this;
    const all = this.hair(u);
    for (const e of this.eyes) {
      if (e.r < 5 || e.open < 0.02) continue;
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.balls.add(e.x, e.y, e.r, e.open, e.look[0], e.look[1], e.pupil, e.seed);
      this.ball.use(u);
      this.balls.draw();
      this.brow(e);
      this.fur.draw(this.brows, { ...all, uEyes: NOBODY, uUnder: 0, uRoot: 0.42, uLong: 1 });
    }
  }

  /** Short locks along the lids, hanging over the eye from above and away from it below. */
  private brow(e: Eye) {
    const slant = e.seed < 0.5 ? 1 : -1;
    const n = 34;
    for (let i = 0; i < n; i++) {
      const f = (s: number) => ((Math.sin((i + 1) * 127.1 * s + e.seed * 311) * 43758.5453) % 1 + 1) % 1;
      const x = ((i + 0.5) / n) * 2.3 - 1.15;
      const arch = Math.max(0, 1 - x * x);
      const y = -0.56 * arch ** 0.72 * e.open * (1 - 0.12 * x) - 0.10 * x * slant;
      this.brows.add(e.x + x * e.r, e.y + (y - 0.36 - 0.14 * f(1)) * e.r, (0.54 + 0.30 * f(2)) * e.r, (0.22 + 0.1 * f(3)) * e.r, -x * 0.95 + (f(4) - 0.5) * 0.35, f(5), 0.5 + 0.5 * f(6), 1.05);
    }
  }
}
