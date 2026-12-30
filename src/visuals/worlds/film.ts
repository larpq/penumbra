import { fullscreen, Program, Quads, type GL, type Value } from "../gl";
import { beat, type Hit } from "../beat";
import { rnd, wob, type RGB, type Scene } from "../scene";
import { COMMON, type World } from "./common";

/** film: a street at night, far out of focus. Drops pull the focus onto it and let go again. */

const NIGHT = `${COMMON}
uniform vec2 uShake; uniform float uSharp;
void main() {
  vec2 u = gl_FragCoord.xy / uRes, p = vec2(u.x * uSize.x / uSize.y, 1. - u.y) + uShake * .5;
  vec4 s = texture(uSmoke, u);
  vec3 teal = vec3(.0035, .0125, .0150), warm = vec3(.16, .030, .006);
  float street = smoothstep(.45, 1.1, p.y);
  vec3 c = teal * (.35 + .75 * s.r) * (1. - .5 * street);
  c += warm * street * (.02 + .06 * uLow + .06 * uKick) * (.4 + s.r);
  c += uAlbum * (.006 + .035 * smoothstep(1.1, .2, length(p - vec2(uSize.x / uSize.y * .75, .25)))) * (.6 + .7 * uMid);
  c += warm * .06 * exp(-abs(p.y - .62 - .02 * sin(p.x * 2.)) * 7.) * (.5 + s.r + uLow);
  o = done(c, u);
}`;

/** A light out of focus: a.xy place, a.z radius, a.w seed; b.rgb colour, b.w how sharp. */
const DISC = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vC, vU, vP; flat out vec4 vA, vB;
void main() { vC = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vA = a; vB = b; vP = (a.xy + vC * (a.z + 2.)) / uSize; vU = vec2(vP.x, 1. - vP.y); gl_Position = vec4((vP * 2. - 1.) * vec2(1, -1), 0, 1); }`;
const DISC_F = `
in vec2 vC, vU, vP; flat in vec4 vA, vB; uniform sampler2D uQuiet; uniform vec2 uSize; uniform float uPower; out vec4 o;
void main() {
  // the lens cuts discs near the edge of the picture into cat's eyes
  vec2 off = (vA.xy / uSize - .5) * vec2(.9, .7), q = vC * (1. + 2. / vA.z);
  float r = max(length(q), length(q + off) * .98), e = 2.5 / vA.z;
  float k = smoothstep(1., 1. - e, r); if (k <= 0.) discard;
  float ring = .55 + .55 * smoothstep(.62, .97, r) + .06 * sin(r * 40. + vA.w), streak = .92 + .08 * sin(q.x * 9. + vA.w * 7.) * sin(q.y * 7. + vA.w);
  vec3 c = vB.rgb * k * ring * streak * (1. - .8 * texture(uQuiet, vU).r) * (.3 + .7 * uPower);
  o = vec4(pow(c / (1. + c * .5), vec3(1. / 2.2)) * .8, 0);
}`;

const LIGHTS: RGB[] = [[1, 0.42, 0.1], [1, 0.25, 0.05], [1, 0.62, 0.26], [0.95, 0.06, 0.03], [0.12, 0.62, 0.6], [0.95, 0.8, 0.55]];
type Lamp = { x: number; y: number; z: number; colour: number; band: number; seed: number; drift: number };

export class FilmWorld implements World {
  private night: Program;
  private disc: Program;
  private discs: Quads;
  private lamps: Lamp[] = [];
  private focus = 0; // 1: the street is sharp
  private pull = 0;
  private breath = 0;

  constructor(private gl: GL) {
    this.night = new Program(gl, NIGHT);
    this.disc = new Program(gl, DISC_F, DISC);
    this.discs = new Quads(gl, 90);
    // lamps stand in rows along the street, cars come and go below them
    for (let i = 0; i < 64; i++) {
      const z = rnd() ** 1.5;
      this.lamps.push({ x: rnd(-0.1, 1.1), y: i % 3 ? 0.6 + (rnd() - 0.5) * (0.1 + 0.5 * z) : rnd(0.05, 0.5), z, colour: i % 9 === 0 ? -1 : Math.floor(rnd(i % 3 ? 4 : LIGHTS.length)), band: i % 3, seed: rnd(100), drift: i % 5 === 0 ? rnd(-0.03, 0.03) : 0 });
    }
  }

  hit(what: Hit, s: number) {
    if (what === "kick") this.breath += 0.10 * s;
    if (what === "drop") this.pull = 1;
  }

  frame(c: Scene, u: Record<string, Value>) {
    const { gl } = this;
    const { dt, t, w, h } = c;
    this.pull *= Math.exp(-dt / 0.8);
    this.focus += (this.pull - this.focus) * (1 - Math.exp(-dt * 9));
    this.breath *= Math.exp(-dt / 0.14);
    // held by hand, never quite still
    const shake = [0.012 * wob(t * 0.7) + 0.005 * wob(t * 2.3 + 9), 0.010 * wob(t * 0.6 + 40) + 0.004 * wob(t * 2.7 + 60)];
    const eye = u.uEye as number[];
    this.night.use({ ...u, uShake: shake, uSharp: this.focus });
    fullscreen(gl);

    const bands = [beat.low, beat.mid, beat.high];
    const blur = (1 - 0.86 * this.focus) * (1 + this.breath);
    for (const l of this.lamps) {
      l.x += l.drift * dt;
      if (l.x < -0.12) l.x = 1.12;
      if (l.x > 1.12) l.x = -0.12;
      const near = 0.4 + 1.6 * l.z;
      const r = Math.max(2.2, (10 + 62 * l.z) * (h / 740) * blur);
      const x = (l.x + (shake[0] - eye[0] * 0.012) * near) * w;
      const y = (l.y + (shake[1] + eye[1] * 0.012) * near) * h;
      const flick = 0.85 + 0.15 * wob(t * 3 + l.seed);
      const light = ((0.035 + 0.16 * bands[l.band] ** 1.5 + 0.12 * beat.glow * +(l.band === 0)) * flick * (1 + 5 * this.focus)) * (1 - 0.45 * l.z);
      const k = l.colour < 0 ? c.album : LIGHTS[l.colour];
      this.discs.add(x, y, r, l.seed, k[0] * light, k[1] * light, k[2] * light, 0);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.disc.use(u);
    this.discs.draw();
    gl.disable(gl.BLEND);
  }
}
