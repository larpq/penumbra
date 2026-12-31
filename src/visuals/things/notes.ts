import { beat, type Hit } from "../beat";
import { Program, Quads, type GL } from "../gl";
import { clamp, pick, rnd, topAt, type Scene } from "../scene";
import { PUT, SPOT, type Sheet, type Thing } from "./common";

/** Notes, hearts and stars that rise from behind the covers on every hit. */

/** b: which shape, its colour, how much of it there is. */
const SIGN = `
in vec2 vC; flat in vec4 vA, vB; uniform sampler2D uMask; uniform vec2 uRes; uniform vec3 uTint, uHot; uniform float uKick; out vec4 o;
${PUT}
float oval(vec2 p, vec2 r) { float k = length(p / r); return (k - 1.) * min(r.x, r.y); }
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
float heart(vec2 p) { p.x = abs(p.x); p.y = -p.y + .5; p /= 1.05; if (p.x + p.y > 1.) return length(p - vec2(.25, .75)) - .3536; vec2 a = p - vec2(0., 1.), b = p - .5 * max(p.x + p.y, 0.); return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y); }
float star(vec2 p) { float a = mod(atan(p.x, -p.y) + .62832, 1.25664) - .62832; p = length(p) * vec2(cos(a), abs(sin(a))); p -= vec2(.74, 0.); vec2 e = vec2(-.44, .30); return length(p - e * clamp(dot(p, e) / dot(e, e), 0., 1.)) * sign(p.x * e.y - p.y * e.x) - .05; }
mat2 tip = mat2(.94, -.34, .34, .94);
float eighth(vec2 p) { float d = min(oval(tip * (p - vec2(-.18, .46)), vec2(.27, .19)), box(p - vec2(.05, -.08), vec2(.045, .54))); vec2 q = p - vec2(.05, -.58); return min(d, max(length(q - vec2(.02, .42)) - .44, -(length(q - vec2(-.07, .50)) - .42)) + step(q.x, .0) * 9.); }
float pair(vec2 p) { float d = min(oval(tip * (p - vec2(-.44, .48)), vec2(.24, .17)), oval(tip * (p - vec2(.36, .36)), vec2(.24, .17))); d = min(d, min(box(p - vec2(-.24, .02), vec2(.04, .46)), box(p - vec2(.56, -.10), vec2(.04, .46)))); p.y += (p.x - .16) * .15; return min(d, box(p - vec2(.16, -.44), vec2(.44, .10))); }
void main() {
  vec2 p = vC * 1.55; float d = vB.x < .5 ? eighth(p) : vB.x < 1.5 ? pair(p) : vB.x < 2.5 ? heart(p) : star(p), px = 1.55 / vA.z;
  vec3 ink = vB.y < .5 ? uTint * 1.15 + .04 : vB.y < 1.5 ? uHot + .03 : uTint * .25 + .75, m = texture(uMask, gl_FragCoord.xy / uRes).rgb;
  float a = smoothstep(px * .6, -px * .6, d), glow = exp(-max(d, 0.) * 5.) * (.22 + .3 * uKick) * smoothstep(1.55, .9, length(p)), k = vB.z * (1. - m.r) * (1. - m.b) * (1. - .8 * m.g);
  vec4 s = put(ink * (1. + .25 * smoothstep(.2, -.5, p.y)), a); o = vec4(s.rgb + pow(ink * glow, vec3(1. / 2.2)) * .5 * (1. - a) * smoothstep(0., .05, glow), a) * k;
}`;

type Sign = { x: number; y: number; vx: number; vy: number; r: number; kind: number; ink: number; age: number; life: number; seed: number; seen: number };

export class Notes implements Thing {
  private sign: Program;
  private quads: Quads;
  private list: Sign[] = [];

  constructor(gl: GL) {
    this.sign = new Program(gl, SIGN, SPOT);
    this.quads = new Quads(gl, 120);
  }

  hit(what: Hit, s: number, c: Scene) {
    const from = c.covers.filter((r) => r.w > 88);
    if (!from.length) return;
    const n = what === "drop" ? 34 : what === "kick" ? 1 + 3 * s : what === "clap" ? 1 + 2 * s : rnd() < 0.4 ? 1 : 0;
    for (let i = 0; i < Math.round(n) && this.list.length < 110; i++) {
      const r = pick(from);
      const x = r.x + r.w * rnd(0.06, 0.94);
      const kind = what === "clap" ? pick([2, 3]) : what === "hat" ? 3 : pick([0, 1, 1, 2]);
      this.list.push({ x, y: topAt(r, x) + 14, vx: rnd(-34, 34), vy: -rnd(70, 130) * (what === "drop" ? 1.7 : 1), r: rnd(9, 15) * (what === "hat" ? 0.6 : 1), kind, ink: kind === 2 ? 1 : rnd() < 0.7 ? 0 : 2, age: 0, life: rnd(1.3, 2.3), seed: rnd(100), seen: 1 });
    }
  }

  draw(c: Scene, on: number, to: Sheet) {
    const { dt, t } = c;
    this.list = this.list.filter((p) => {
      p.age += dt;
      p.vy += (-26 - p.vy) * (1 - Math.exp(-dt * 1.5));
      p.x += (p.vx + 26 * Math.sin(t * 2.3 + p.seed)) * dt;
      p.y += p.vy * dt;
      if (p.age > p.life) return false;
      const pop = 1 + 0.35 * Math.exp(-p.age * 7) * Math.sin(p.age * 26);
      // nobody gets a heart in the face
      const face = c.taken.some((b) => b.k >= 1 && p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h);
      p.seen += ((face ? 0 : 1) - p.seen) * (1 - Math.exp(-dt * 12));
      this.quads.add(p.x, p.y, p.r * 1.55 * pop * clamp(p.age * 9, 0.3), 0.28 * Math.sin(t * 2.6 + p.seed * 2), p.kind, p.ink, clamp((p.life - p.age) * 2.4) * p.seen * on, 0);
      return true;
    });
    const look = c.worlds.concert;
    this.sign.use({ uSize: to.size, uOff: [0, 0], uRes: to.res, uMask: to.mask, uTint: look.light, uHot: look.hot, uKick: beat.glow * c.power });
    this.quads.draw();
  }
}
