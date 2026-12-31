import { beat, type Hit } from "../beat";
import { NOISE, Program, Quads, type GL } from "../gl";
import { clamp, rnd, topAt, type Rect, type Scene } from "../scene";
import { CANDY, PUT, type Sheet, type Thing } from "./common";

/** Sprinkles that rain down. They bounce off the covers, some stay lying there until a kick throws them up. */

/** a: where, how long, turned by. b: which colour, how much of it there is. */
const FALL = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vP; flat out vec4 vA, vB;
void main() {
  vA = a; vB = b; vP = (vec2(gl_VertexID & 1, gl_VertexID >> 1) - .5) * vec2(a.z * .42 + 2., a.z + 2.); float s = sin(a.w), c = cos(a.w);
  gl_Position = vec4(((a.xy + mat2(c, s, -s, c) * vP) / uSize * 2. - 1.) * vec2(1, -1), 0, 1);
}`;
const ROD = `
in vec2 vP; flat in vec4 vA, vB; uniform sampler2D uMask; uniform vec2 uRes; uniform float uNight; out vec4 o;
${NOISE}${PUT}${CANDY}
void main() {
  float w = vA.z * .19, half_ = vA.z * .5; vec2 d = vec2(vP.x, vP.y - clamp(vP.y, w - half_, half_ - w)); float l = length(d) / w, px = fwidth(vP.x) / w, a = smoothstep(1. + px * .5, 1. - px * .5, l); if (a < .01) discard;
  float s = sin(vA.w), c = cos(vA.w); vec2 q = mat2(c, s, -s, c) * d / w; vec3 n = vec3(q.x, -q.y, sqrt(max(1. - l * l, 0.))), m = texture(uMask, gl_FragCoord.xy / uRes).rgb;
  o = put(sweet(sugar(vB.x), n) * uNight, a) * vB.y * (1. - m.r) * (1. - m.b) * (1. - .8 * m.g);
}`;

type Rod = { x: number; y: number; vx: number; vy: number; a: number; va: number; long: number; ink: number; on: Rect | null; dx: number; since: number; stay: number; fade: number };
const MOST = 170;

export class Sprinkles implements Thing {
  private rod: Program;
  private quads: Quads;
  private list: Rod[] = [];

  constructor(gl: GL) {
    this.rod = new Program(gl, ROD, FALL);
    this.quads = new Quads(gl, MOST);
  }

  private rain(c: Scene, n: number, x = rnd(c.w), wide = c.w) {
    for (let i = 0; i < n && this.list.length < MOST; i++) {
      this.list.push({ x: x + rnd(-0.5, 0.5) * wide, y: -10 - rnd(90), vx: rnd(-40, 40), vy: rnd(40, 260), a: rnd(6.3), va: rnd(-9, 9), long: rnd(8, 11.5) * clamp(c.h / 760, 0.9, 1.35), ink: Math.floor(rnd(6)), on: null, dx: 0, since: 0, stay: rnd(6, 20), fade: 1 });
    }
  }

  hit(what: Hit, s: number, c: Scene) {
    if (what === "clap" && s > 0.25) this.rain(c, 5 + 12 * s, rnd(c.w), 260);
    if (what === "drop") this.rain(c, 90, c.w / 2);
    if (what === "kick" && s > 0.4) {
      for (const p of this.list) if (p.on && rnd() < 0.35 * s) (p.on = null), (p.vy = -rnd(90, 330) * s), (p.vx = rnd(-90, 90)), (p.va = rnd(-14, 14)), (p.since = 0);
    }
  }

  draw(c: Scene, on: number, to: Sheet) {
    const { dt } = c;
    if (c.want("sprinkles") && rnd() < dt * (0.5 + 5 * beat.energy * beat.low)) this.rain(c, 1);
    const rest = [...c.covers.filter((r) => r.w > 60 && r.r[0]), ...(c.dock.w ? [c.dock] : [])];
    const coat = 3.2 * c.on.icing; // they sit on the icing
    this.list = this.list.filter((p) => {
      p.since += dt;
      const thick = p.long * 0.19;
      if (p.on) {
        const r = p.on === c.dock ? p.on : rest.find((q) => q.id !== undefined && q.id === p.on!.id) ?? null;
        if (!r) (p.on = null), (p.vy = 20);
        else {
          p.on = r;
          p.x = r.x + p.dx;
          p.y = topAt(r, p.x) - thick - (r === c.dock ? 0 : coat);
          const flat = Math.round((p.a - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2 + 0.25 * Math.sin(p.dx);
          p.a += (flat - p.a) * (1 - Math.exp(-dt * 18));
        }
        if (p.since > p.stay) p.fade -= dt * 2;
      } else {
        const y = p.y;
        p.vy += 900 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.a += p.va * dt;
        if (p.vy > 0) {
          const floor = rest.find((r) => p.x > r.x + 3 && p.x < r.x + r.w - 3 && y <= topAt(r, p.x) && p.y + thick >= topAt(r, p.x) - (r === c.dock ? 0 : coat));
          if (floor) {
            p.y = topAt(floor, p.x) - thick - coat;
            if (p.vy < 170) (p.on = floor), (p.dx = p.x - floor.x), (p.since = 0);
            else (p.vy *= -rnd(0.2, 0.42)), (p.vx = p.vx * 0.6 + rnd(-40, 40)), (p.va = rnd(-12, 12));
          }
        }
      }
      if (!c.want("sprinkles")) p.fade -= dt * 1.5;
      if (p.y > c.h + 20 || p.fade <= 0) return false;
      this.quads.add(p.x, p.y, p.long, p.a, p.ink, clamp(p.fade) * on, 0, 0);
      return true;
    });
    this.rod.use({ uSize: to.size, uRes: to.res, uMask: to.mask, uNight: 0.62 + 0.38 * c.day });
    this.quads.draw();
  }
}
