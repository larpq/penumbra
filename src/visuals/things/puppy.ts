import { beat, type Hit } from "../beat";
import { Crumb, CRUMB, type Mood } from "../crumb";
import { Program, type GL } from "../gl";
import { Puppet } from "../guest";
import { guests } from "../guests";
import { blocks, hidden } from "../place";
import { Spring } from "../rig";
import { clamp, pick, rnd, topAt, type Rect, type Scene } from "../scene";
import type { Sheet, Thing } from "./common";

/** Somebody who lives on the covers: crumb, or a picture of your own. Hops from one to the next, bounces on kicks, falls asleep when it's quiet, and likes to be petted. */

const PLACE = `
uniform vec4 uBox; uniform vec2 uSize; out vec2 vC;
void main() { vC = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(((uBox.xy + vC * uBox.zw) / uSize * 2. - 1.) * vec2(1, -1), 0, 1); }`;
const SHOW = `
in vec2 vC; uniform sampler2D uPic, uMask; uniform vec2 uRes; uniform float uOn, uGlow; uniform vec3 uTint; out vec4 o;
void main() {
  vec2 u = vec2(vC.x, 1. - vC.y); vec3 m = texture(uMask, gl_FragCoord.xy / uRes).rgb; vec4 c = texture(uPic, u);
  // a faint shadow where it sits, and it glows a little when it's happy
  float low = exp(-pow((vC.x - .5) * 4.6, 2.) - pow((vC.y - .955) * 26., 2.)) * .22, halo = textureLod(uPic, u, 4.5).a * uGlow * (1. - c.a);
  o = (c + vec4(0, 0, 0, low * (1. - c.a)) + vec4(pow(uTint, vec3(1. / 2.2)) * halo, 0.) * .5) * uOn * (1. - m.b) * (1. - .85 * m.g);
}`;

/** `k`: how big it is there, so it also fits where there is less room. */
type Spot = { r: Rect; dx: number; k: number };
const PULL = 1500; // how fast it falls, pixels per second, every second

export class Puppy implements Thing {
  private show: Program;
  private crumb: Crumb | null = null;
  private own: Puppet | null = null;
  private s = {
    squash: new Spring(3.1, 0.3), lean: new Spring(2.2, 0.4), ears: new Spring(2.6, 0.2), yaw: new Spring(1.4, 0.7), pitch: new Spring(1.4, 0.7), tilt: new Spring(1.5, 0.45), hop: new Spring(3, 0.45), turn: new Spring(1.1, 0.8),
  };
  private on: Spot | null = null;
  private goal: Spot | null = null;
  private at = { x: 0, y: 9999, vx: 0, vy: 0 };
  private big = 1;
  private wait = 0.4; // until it hops on, or appears
  private crouch = 0;
  private side = 1;
  private spin = 0;
  private quiet = 0;
  private asleep = 0;
  private happy = 0;
  private blink = { at: 2, t: 1 };
  private check = 0; // seconds until it looks whether it's in the way
  private gone = true; // not in the window right now

  constructor(private gl: GL) {
    this.show = new Program(gl, SHOW, PLACE);
  }

  /** How big it is, css pixels. */
  private size(c: Scene, k: number) {
    const h = 104 * clamp(c.h / 760, 0.86, 1.4) * k;
    const wide = this.own ? this.own.shape : 0.85;
    return wide > 1.5 ? [h * 1.5, (h * 1.5) / wide] : [h * wide, h];
  }

  /** Where it could sit: on a cover, a panel or the dock, with room above and nothing to read behind it. */
  private spots(c: Scene) {
    const all = [...c.covers.filter((r) => r.w > 80 && r.r[0]), ...c.panels.filter((r) => r.w > 240 && r.y > 90), ...(c.dock.w ? [c.dock] : [])];
    return [1, 0.72].flatMap((k) => {
      const w = this.size(c, k)[0] * 0.42;
      return all.flatMap((r) => [0.16, 0.38, 0.62, 0.84].map((q) => ({ r, k, dx: clamp(r.w * q, w, Math.max(w, r.w - w)) })));
    }).map((s) => ({ ...s, cost: this.cost(c, s) }));
  }
  /** How much it would be in the way there. */
  private cost(c: Scene, s: Spot) {
    const [wide, h] = this.size(c, s.k);
    const w = this.own ? wide : h * 1.08; // with its ears
    const top = topAt(s.r, s.r.x + s.dx) - h;
    const x = s.r.x + s.dx - w / 2;
    const list = blocks(c).filter((b) => !c.taken.includes(b));
    const words = c.text.map((r) => ({ x: r.x - 9, y: r.y - 6, w: r.w + 18, h: r.h + 12, k: 24 }));
    const out = top < 6 || x < 2 || x + w > c.w - 2 || s.r.y > c.h - 12 || c.floats.some((f) => f.x < x + w && f.x + f.w > x && f.y < top + h && f.y + f.h > top);
    return hidden(x, top, w, h * 0.97, list) + hidden(x, top, w, h * 0.97, words) + 9 * +out + (s.k < 1 ? 0.12 : 0) + (s.r === c.dock ? 0.1 : 0) + (c.covers.includes(s.r) ? 0 : 0.05);
  }

  private leap(c: Scene, far = false) {
    const all = this.spots(c);
    const least = Math.min(...all.map((s) => s.cost));
    // no room on this page: it comes back on another one
    if (!all.length || least > 0.5) return void ((this.goal = null), (this.wait = 1.5), this.on && ((this.on = null), Object.assign(this.at, { vx: 0, vy: -420 })));
    const good = all.filter((s) => s.cost < Math.max(0.08, least + 0.04) && !(this.on && s.r.id === this.on.r.id && s.r === this.on.r));
    if (!good.length) return void (this.wait = rnd(3, 6));
    // mostly to somewhere near
    good.sort((a, b) => Math.hypot(a.r.x + a.dx - this.at.x, a.r.y - this.at.y) - Math.hypot(b.r.x + b.dx - this.at.x, b.r.y - this.at.y));
    this.goal = this.on && !far ? pick(good.slice(0, 5)) : pick(good);
    this.crouch = this.on ? 0.16 : 0;
    if (this.on) return;
    // it drops in from above, or jumps again in mid-air
    if (this.at.y < -100 || this.at.y > c.h + 100) (this.big = this.goal.k), Object.assign(this.at, { x: this.goal.r.x + this.goal.dx, y: -40, vx: 0, vy: 0 });
    this.off(c);
  }

  /** Up and away, so that it comes down right where it wants to. */
  private off(c: Scene) {
    const { at, goal } = this;
    if (!goal) return;
    const [x, y] = [goal.r.x + goal.dx, topAt(goal.r, goal.r.x + goal.dx)];
    const high = Math.max(Math.min(at.y, y) - (at.y < 0 ? 0 : rnd(46, 92)), -40);
    at.vy = -Math.sqrt(2 * PULL * Math.max(at.y - high, 0));
    const time = -at.vy / PULL + Math.sqrt((2 * Math.max(y - high, 1)) / PULL);
    at.vx = (x - at.x) / time;
    if (this.on && Math.abs(at.vx) > 40 && beat.energy > 0.45 && rnd() < 0.4) this.spin += Math.sign(at.vx) * 2 * Math.PI;
    this.on = null;
    this.s.squash.hit(-0.2);
    this.s.ears.hit(-0.5);
    this.wait = rnd(5, 11) * (c.playing ? 1 : 2);
  }

  hit(what: Hit, k: number, c: Scene) {
    const { s } = this;
    if (what === "kick" && k > 0.2 && this.on) {
      this.side = -this.side;
      s.squash.hit(0.13 * k);
      s.hop.hit(-7 * k);
      s.ears.hit(0.28 * k);
    }
    if (what === "clap") s.tilt.hit(0.16 * k * this.side), s.ears.hit(-0.3 * k);
    if (what === "drop" && this.on && !this.goal) this.leap(c, true);
  }

  private move(c: Scene) {
    const { at, dt } = { at: this.at, dt: c.dt };
    const here = [...c.covers, ...c.panels, c.dock];
    const find = (s: Spot | null) => {
      const r = s && (s.r.id !== undefined ? here.find((q) => q.id === s.r.id) : here.includes(s.r) ? s.r : here.find((q) => q.w === s.r.w && Math.abs(q.x - s.r.x) < 4 && Math.abs(q.y - s.r.y) < 60));
      return r ? { ...s!, r } : null;
    };
    // nobody should sit in front of a title, also when that turns up later
    if ((this.check -= dt) < 0) {
      this.check = 0.25;
      const now = find(this.on);
      if (now && this.cost(c, now) > 0.2) this.wait = Math.min(this.wait, 0.15);
    }
    if (this.on) {
      const now = find(this.on);
      // its cover is gone: a startled hop, and off to somewhere else
      if (!now) (this.on = null), (this.goal = null), (at.vx = 0), (at.vy = -430), (this.wait = 0.16);
      else {
        this.on = now;
        at.x = now.r.x + now.dx;
        at.y = topAt(now.r, at.x) - (c.covers.includes(now.r) ? 2.5 * c.on.icing : 0);
      }
    }
    if (this.goal && this.on) {
      this.goal = find(this.goal);
      if (this.goal && (this.crouch -= dt) <= 0) this.off(c);
    } else if (!this.on) {
      const y = at.y;
      at.vy += PULL * dt;
      at.x += at.vx * dt;
      at.y += at.vy * dt;
      if (this.goal && !find(this.goal)) this.wait = 0;
      const goal = (this.goal = find(this.goal));
      if (goal && at.vy > 0) {
        const floor = topAt(goal.r, goal.r.x + goal.dx);
        if (at.y >= floor && y <= floor + 30) {
          (this.on = goal), (this.goal = null), (at.x = goal.r.x + goal.dx), (at.y = floor);
          this.s.squash.hit(clamp(at.vy / 2600, 0.1, 0.34));
          this.s.ears.hit(0.9);
          at.vx = at.vy = 0;
        }
      }
      // nowhere to land: it waits below the window
      if (at.y > c.h + 160) (this.goal = null), (at.vy = 0), (at.vx = 0), (at.y = c.h + 170), (this.wait = Math.min(this.wait, 1.5));
    }
    if (!this.goal && (this.wait -= dt * +!(this.on && this.asleep > 0.5)) <= 0) this.leap(c);
  }

  before(c: Scene) {
    const { gl, s, at } = this;
    const { dt, t } = c;
    const mine = guests.get().puppy?.blob;
    if (mine !== this.own?.blob) {
      this.own?.destroy();
      this.own = mine ? new Puppet(gl, mine) : null;
    }
    this.move(c);
    this.big += ((this.on ?? this.goal)?.k ?? this.big) === this.big ? 0 : ((this.on ?? this.goal)!.k - this.big) * (1 - Math.exp(-dt * 7));
    const [w, h] = this.size(c, this.big);
    const [dx, dy] = [c.mouse.x - at.x, at.y - h * 0.6 - c.mouse.y];
    const petted = Math.abs(dx) < w * 0.6 && Math.abs(dy) < h * 0.55 && !!this.on;
    this.quiet = c.playing || petted ? 0 : this.quiet + dt;
    this.asleep += (+(this.quiet > 9) - this.asleep) * (1 - Math.exp(-dt * 2.5));
    this.happy = clamp(this.happy + (petted ? dt / 0.15 : -dt / 0.5), 0, 1.6);
    const wild = clamp(beat.energy * 1.3 - 0.2) * +c.playing;
    const air = !this.on && at.vy !== 0;
    s.squash.step(dt, this.crouch > 0 && this.goal ? 0.24 : air ? clamp(-Math.abs(at.vy) / 5200, -0.16, 0) : 0.012 * Math.sin(t * 2.2) + (petted ? 0.05 * Math.sin(t * 16) : 0));
    s.lean.step(dt, air ? clamp(at.vx / 2600, -0.22, 0.22) : this.side * 0.07 * wild);
    s.ears.step(dt, air ? clamp(-at.vy / 1500, -0.7, 0.6) : 0.05 * Math.sin(t * 1.3) + 0.16 * this.asleep);
    s.yaw.step(dt, this.asleep > 0.5 ? 0.1 : clamp(dx / 300, -0.95, 0.95) * 0.85);
    s.pitch.step(dt, this.asleep > 0.5 ? 0.34 : -clamp(dy / 340, -0.7, 0.9) * 0.4);
    s.tilt.step(dt, this.side * -0.09 * wild + (petted ? 0.12 * Math.sin(t * 9) : 0) + 0.1 * this.asleep);
    s.hop.step(dt);
    s.turn.step(dt, this.spin);
    const b = this.blink;
    b.t += dt / 0.15;
    if ((b.at -= dt) < 0) (b.at = rnd(1.8, 5.5)), (b.t = 0);
    this.gone = at.y > c.h + 150;
    if (this.own) return this.own.step(dt);
    if (this.gone) return;
    const happy = clamp(this.happy);
    const mood: Mood = {
      squash: clamp(s.squash.x, -0.2, 0.3), lean: s.lean.x, tail: 0.35 * Math.sin(t * (petted ? 21 : 7 + 6 * wild)) * (1 - this.asleep), breath: 0.004 * Math.sin(t * (2.4 - this.asleep)),
      yaw: s.yaw.x + s.turn.x, pitch: s.pitch.x, tilt: s.tilt.x, ears: s.ears.x, shut: Math.max(this.asleep, happy, Math.max(0, 1 - Math.abs(b.t * 2 - 1))), happy, mouth: air ? 0.8 : happy, asleep: this.asleep,
    };
    (this.crumb ??= new Crumb(gl)).draw(mood, c.worlds.sky.light, t % 3600, 0.66 + 0.34 * c.day, beat.glow * c.power);
  }

  draw(c: Scene, on: number, to: Sheet) {
    if (this.gone) return;
    const { gl, s, at } = this;
    const [w, h] = this.size(c, this.big);
    const y = at.y + Math.min(0, s.hop.x);
    if (this.own) return this.own.draw({ x: at.x, y, w, h, lean: s.lean.x + 0.12 * s.tilt.x, wave: s.ears.x * 0.1 + s.tilt.x * 0.6, squash: clamp(s.squash.x, -0.22, 0.3), turn: s.turn.x, yaw: s.yaw.x }, [0, 0, ...to.size], to, on);
    if (!this.crumb) return;
    const k = h / 0.92;
    const [wide, high] = [2 * CRUMB.wide * k, (CRUMB.high - CRUMB.low) * k];
    this.show.use({ uBox: [at.x - wide / 2, y + CRUMB.low * -k - high + 1.5, wide, high], uSize: to.size, uRes: to.res, uPic: this.crumb.picture, uMask: to.mask, uOn: on, uGlow: 0.5 * clamp(this.happy), uTint: c.worlds.sky.light });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
