import { beat, type Hit } from "../beat";
import { NOISE, Program, Quads, type GL } from "../gl";
import { clamp, rnd, topAt, type Rect, type Scene } from "../scene";
import { PUT, type Sheet, type Thing } from "./common";

/** Dark petals that fall past the app. Some come to lie on the covers and the dock, until a kick blows them off. */

/** a: where, how big, turned by. b: how it's tipped towards you, how blurred, how much of it there is, which one. */
const FALL = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vC; flat out vec4 vB; flat out vec3 vN;
void main() {
  vC = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * (1. + b.y); vB = b; float s = sin(a.w), c = cos(a.w), f = cos(b.x);
  vN = vec3(s * sin(b.x), c * sin(b.x), f);
  gl_Position = vec4(((a.xy + mat2(c, s, -s, c) * (vC * vec2(1., f)) * a.z) / uSize * 2. - 1.) * vec2(1, -1), 0, 1);
}`;
const PETAL = `
in vec2 vC; flat in vec4 vB; flat in vec3 vN; uniform sampler2D uMask; uniform vec2 uRes; uniform vec3 uTint, uHot; uniform float uKick; out vec4 o;
${NOISE}${PUT}
void main() {
  vec2 p = vC; float y = p.y, soft = max(fwidth(p.x), vB.y), w = .80 * sqrt(max(1. - y * y, 0.)) * (1. - .26 * y);
  float tip = -1. + .20 * exp(-p.x * p.x * 26.), a = smoothstep(-soft, soft, w - abs(p.x)) * smoothstep(-soft, soft, y - tip);
  if (a < .003) discard;
  float back = vN.z < 0. ? .45 : 1., key = .30 + .70 * abs(dot(vN, normalize(vec3(-.4, -.6, .7)))), curl = smoothstep(.55, 1., length(p));
  float vein = noise(vec2(atan(p.x, 1.6 - y) * 26., y * 2. + vB.w * 7.));
  vec3 c = uHot * mix(vec3(.05, .03, .04), vec3(.34, .26, .30), smoothstep(1., -.9, y)) * (.7 + .5 * vein) + (uHot * .5 + .3) * curl * .13;
  c = c * key * back * (.9 + 1.2 * uKick) + uTint * .012;
  vec3 m = texture(uMask, gl_FragCoord.xy / uRes).rgb; float near = step(.05, vB.y);
  a *= vB.z * mix((1. - m.r) * (1. - m.b), 1. - .6 * m.b, near) * (1. - .7 * m.g);
  o = put(c, a);
}`;

type Petal = { x: number; y: number; vx: number; vy: number; r: number; a: number; va: number; tip: number; vt: number; near: number; seed: number; on: Rect | null; dx: number; since: number; fade: number };

export class Petals implements Thing {
  private petal: Program;
  private quads: Quads;
  private list: Petal[] = [];

  constructor(gl: GL) {
    this.petal = new Program(gl, PETAL, FALL);
    this.quads = new Quads(gl, 90);
  }

  private add(x: number, y: number, vx = 0, vy = 30) {
    if (this.list.length > 80) return;
    const near = rnd() < 0.1 ? 1 : 0;
    this.list.push({ x, y, vx, vy, r: near ? rnd(22, 38) : rnd(5, 10.5), a: rnd(6.3), va: rnd(-1.4, 1.4), tip: rnd(6.3), vt: rnd(-2.6, 2.6), near, seed: rnd(100), on: null, dx: 0, since: 0, fade: 1 });
  }

  hit(what: Hit, s: number, c: Scene) {
    if (what === "kick" && s > 0.45) {
      // whatever lies around gets thrown up
      for (const p of this.list) {
        if (p.on && rnd() < 0.4 * s) (p.on = null), (p.vy = -rnd(60, 190) * s), (p.vx = rnd(-90, 90) * s), (p.vt = rnd(-9, 9)), (p.va = rnd(-5, 5)), (p.since = 0);
        else if (!p.on) (p.vy -= rnd(50) * s), (p.vt += rnd(-2, 2) * s);
      }
    }
    if (what === "drop") {
      for (const r of c.covers) if (r.w > 88) for (let i = 0; i < 2; i++) this.add(r.x + rnd(r.w * 0.3), r.y + rnd(-8, 4), rnd(-120, 120), rnd(-220, -60));
      for (let i = 0; i < 12; i++) this.add(rnd(c.w), -20 - rnd(120), rnd(-30, 30), 50);
    }
  }

  draw(c: Scene, on: number, to: Sheet) {
    const { dt, t } = c;
    if (c.want("petals") && rnd() < dt * (0.9 + 2.6 * beat.energy * beat.low + 1.4 * beat.energy)) this.add(rnd(-40, c.w), -20);
    const rest = [...c.covers.filter((r) => r.w > 60 && r.r[0]), ...(c.dock.w ? [c.dock] : [])];
    this.list = this.list.filter((p) => {
      p.since += dt;
      if (p.on) {
        // it lies there, and goes where the cover goes
        const r = p.on === c.dock || rest.includes(p.on) ? p.on : rest.find((q) => q.id !== undefined && q.id === p.on!.id) ?? null;
        if (!r || p.since > 9 + (p.seed % 9)) (p.on = null), (p.vy = 12), (p.vx = rnd(-14, 14)), (p.vt = rnd(-1.5, 1.5));
        else {
          p.on = r;
          p.x = r.x + p.dx;
          p.y = topAt(r, p.x) - p.r * 0.26;
          p.tip += (Math.round((p.tip - 1.22) / Math.PI) * Math.PI + 1.22 - p.tip) * (1 - Math.exp(-dt * 9));
          p.a += (Math.round(p.a / Math.PI) * Math.PI - p.a) * (1 - Math.exp(-dt * 9));
        }
      } else {
        const fall = p.near ? 120 : 34 + p.r * 3.2;
        p.vy += (fall * (1 - 0.35 * Math.cos(p.tip * 2)) - p.vy) * (1 - Math.exp(-dt * 1.9));
        p.vx += (46 * Math.sin(t * 0.8 + p.seed) + 24 * Math.sin(p.tip) - p.vx) * (1 - Math.exp(-dt * 1.4));
        p.va *= Math.exp(-dt * 0.4);
        p.vt += (Math.sin(t * 0.9 + p.seed * 3) * 2.2 - p.vt) * (1 - Math.exp(-dt * 0.8));
        const y = p.y;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.a += p.va * dt;
        p.tip += p.vt * dt;
        if (!p.near && p.vy > 0 && p.since > 0.3) {
          const floor = rest.find((r) => p.x > r.x + 5 && p.x < r.x + r.w - 5 && y <= topAt(r, p.x) && p.y >= topAt(r, p.x) - p.r * 0.3);
          if (floor && rnd() < 0.75) (p.on = floor), (p.dx = p.x - floor.x), (p.since = 0);
        }
      }
      if (!c.want("petals")) p.fade -= dt * 1.5;
      if (p.y > c.h + 60 || p.x < -90 || p.x > c.w + 90 || p.fade <= 0) return false;
      this.quads.add(p.x, p.y, p.r, p.a, p.tip, p.near ? 0.34 : 0, (p.near ? 0.5 : 1) * clamp(p.fade) * on, p.seed);
      return true;
    });
    const look = c.worlds.rain;
    this.petal.use({ uSize: to.size, uRes: to.res, uMask: to.mask, uTint: look.light, uHot: look.hot, uKick: beat.glow * c.power });
    this.quads.draw();
  }
}
