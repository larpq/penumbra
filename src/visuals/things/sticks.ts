import { beat, type Hit } from "../beat";
import { Program, Quads, type GL } from "../gl";
import { clamp, pick, rnd, topAt, type Rect, type Scene } from "../scene";
import { PUT, type Sheet, type Thing } from "./common";

/** Glow sticks the crowd throws. They come up from behind the covers, bounce off what they hit and stay lying on it, until a kick sends them up again. */

/** a: where, how long, turned by. b: how much of it there is, its colour. */
const TOSS = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vP; flat out vec4 vA, vB;
void main() {
  vA = a; vB = b; vP = (vec2(gl_VertexID & 1, gl_VertexID >> 1) - .5) * (vec2(0., a.z) + 34.); float s = sin(a.w), c = cos(a.w);
  gl_Position = vec4(((a.xy + mat2(c, s, -s, c) * vP) / uSize * 2. - 1.) * vec2(1, -1), 0, 1);
}`;
const GLOW = `
in vec2 vP; flat in vec4 vA, vB; uniform sampler2D uMask; uniform vec2 uRes; uniform vec3 uTint, uHot; uniform float uKick; out vec4 o;
${PUT}
void main() {
  float half_ = vA.z * .5, w = vA.z * .055, d = length(vec2(vP.x, max(abs(vP.y) - half_ + w, 0.))), px = fwidth(vP.x);
  vec3 ink = vB.y < .5 ? uTint : vB.y < 1.5 ? uHot : uTint * .25 + .75, m = texture(uMask, gl_FragCoord.xy / uRes).rgb;
  // the lowest part is its dark handle
  float grip = smoothstep(half_ * .52, half_ * .52 + px, vP.y), body = smoothstep(w + px * .5, w - px * .5, d), core = smoothstep(w, w * .2, d);
  vec3 c = mix(ink * .9 + (.25 + .5 * core), vec3(.02, .018, .03) + .10 * smoothstep(-w, w, -vP.x), grip);
  float glow = exp(-max(d - w, 0.) / 5.5) * (1. - grip) * (.30 + .28 * uKick) * smoothstep(17., 9., d);
  vec4 s = put(c, body); o = vec4(s.rgb + pow(ink * glow, vec3(1. / 2.2)) * .62 * (1. - body) * smoothstep(0., .04, glow), body) * vB.x * (1. - m.r) * (1. - m.b) * (1. - .75 * m.g);
}`;

type Toss = { x: number; y: number; vx: number; vy: number; a: number; va: number; long: number; on: Rect | null; dx: number; since: number; stay: number; fade: number; ink: number };
const PULL = 1150; // how fast they fall, pixels per second, every second

export class Sticks implements Thing {
  private glow: Program;
  private quads: Quads;
  private list: Toss[] = [];

  constructor(gl: GL) {
    this.glow = new Program(gl, GLOW, TOSS);
    this.quads = new Quads(gl, 24);
  }

  /** One flies so that it comes down on a cover, more or less. */
  private toss(c: Scene, late = 0) {
    if (this.list.length > 14) return;
    const goal = pick(c.covers.filter((r) => r.w > 88)) ?? c.main;
    const to = goal.x + goal.w * rnd(0.25, 0.75);
    const from = to + rnd(-0.3, 0.3) * c.w;
    const high = Math.max(30, goal.y - rnd(50, 170));
    const y = c.h + 60 + late;
    const vy = -Math.sqrt(2 * PULL * (y - high));
    const time = -vy / PULL + Math.sqrt((2 * Math.max(goal.y - high, 1)) / PULL);
    this.list.push({ x: from, y, vx: (to - from) / time, vy, a: rnd(6.3), va: rnd(4, 11) * (rnd() < 0.5 ? -1 : 1), long: rnd(52, 70) * clamp(c.h / 760, 0.9, 1.4), ink: pick([0, 0, 1, 1, 2]), on: null, dx: 0, since: 0, stay: rnd(5, 12), fade: 1 });
  }

  hit(what: Hit, s: number, c: Scene) {
    if (what === "clap" && s > 0.3 && rnd() < 0.35 + 0.5 * s) this.toss(c);
    if (what === "drop") for (let i = 0; i < 9; i++) this.toss(c, i * 26);
    if (what === "kick" && s > 0.5) {
      for (const p of this.list) if (p.on && p.since > 0.5 && rnd() < 0.5 * s) (p.on = null), (p.vy = -rnd(210, 430) * s), (p.vx = rnd(-110, 110)), (p.va = rnd(5, 12) * Math.sign(rnd() - 0.5));
    }
  }

  draw(c: Scene, on: number, to: Sheet) {
    const { dt } = c;
    const rest = [...c.covers.filter((r) => r.w > 60 && r.r[0]), ...(c.dock.w ? [c.dock] : [])];
    this.list = this.list.filter((p) => {
      p.since += dt;
      const thick = p.long * 0.055;
      if (p.on) {
        const r = p.on === c.dock ? p.on : rest.find((q) => q.id !== undefined && q.id === p.on!.id) ?? null;
        if (!r) (p.on = null), (p.vy = 20), (p.va = rnd(-2, 2));
        else {
          p.on = r;
          p.x = r.x + p.dx;
          p.y = topAt(r, p.x) - thick;
          const flat = Math.round((p.a - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
          p.a += (flat - p.a) * (1 - Math.exp(-dt * 16));
        }
        if (p.since > p.stay) p.fade -= dt * 2.2;
      } else {
        const y = p.y;
        p.vy += PULL * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.a += p.va * dt;
        // how far its lower end reaches down
        const down = Math.max(thick, Math.abs(Math.cos(p.a)) * p.long * 0.48);
        if (p.vy > 0) {
          const floor = rest.find((r) => p.x > r.x && p.x < r.x + r.w && y + down <= topAt(r, p.x) + p.vy * dt + 14 && p.y + down >= topAt(r, p.x));
          if (floor) {
            const half = p.long * 0.45;
            const room = p.x > floor.x + half && p.x < floor.x + floor.w - half;
            p.y = topAt(floor, p.x) - down;
            if (p.vy < 260 && room) (p.on = floor), (p.dx = p.x - floor.x), (p.since = 0);
            else {
              p.vy *= -rnd(0.34, 0.5);
              p.vx = p.vx * 0.55 + (room ? 0 : p.x < floor.x + floor.w / 2 ? -70 : 70);
              p.va = -p.va * rnd(0.3, 0.8) + rnd(-2, 2);
            }
          }
        }
      }
      if (!c.want("sticks")) p.fade -= dt * 2;
      if ((p.vy > 0 && p.y > c.h + 90) || p.fade <= 0) return false;
      this.quads.add(p.x, p.y, p.long, p.a, clamp(p.fade) * on, p.ink, 0, 0);
      return true;
    });
    const look = c.worlds.concert;
    this.glow.use({ uSize: to.size, uRes: to.res, uMask: to.mask, uTint: look.light, uHot: look.hot, uKick: beat.glow * c.power });
    this.quads.draw();
  }
}
