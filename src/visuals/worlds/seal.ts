import { fullscreen, Program, type GL, type Value } from "../gl";
import { beat, type Hit } from "../beat";
import { clamp, rnd, type Scene } from "../scene";
import { REACH, seal } from "../sigil";
import { COMMON, type World } from "./common";

/** hexxed: a star on its head in a seal that burns the song's name in runes, and the eye that opens in it. */

const SEAL = `${COMMON}
uniform sampler2D uRing, uStar, uRing0, uStar0; uniform float uTurn[2], uTurn0[2], uReveal, uOld, uOpen, uPupil, uShow[4], uWave;

/** x: the line itself, y: its glow, z: the burning tip of the pen. much: how much of the lines and of the symbols shows */
vec3 burn(sampler2D s, vec2 p, float a, float upto, vec2 much) {
  vec2 u = turn(a) * p / ${(REACH * 2).toFixed(2)} + .5;
  if (any(greaterThan(abs(u - .5), vec2(.52)))) return vec3(0);
  vec3 c = texture(s, u).rgb;
  float t = c.g / max(c.r, .02), on = smoothstep(upto + .012, upto - .004, t), g = 0., k = .30, m = mix(much.x, much.y, min(c.b / max(c.r, .02), 1.));
  vec2 j = (hash2(gl_FragCoord.xy) - .5) * .004;
  for (int i = 0; i < 5; i++) { vec3 q = textureLod(s, u + j * float(1 << i) * .5, float(i) + 2.).rgb; g += k * mix(q.r * much.x, q.r * much.y, min(q.b / max(q.r, .004), 1.)) * smoothstep(upto + .03, upto - .03, q.g / max(q.r, .004)); k *= .86; }
  float near = exp(-abs(t - upto) * 70.) * step(upto, .999);
  return vec3(c.r * on * m, g, near * m * (c.r + 1.5 * textureLod(s, u, 3.).r));
}

vec4 eye(vec2 q, float n) {
  q.y -= .10 * abs(q.x) - .03;                                     // corners pulled up
  float k = max(0., 1. - q.x * q.x), up = .46 * pow(k, .82) * uOpen, lo = -.33 * pow(k, 1.15) * uOpen;
  float in_ = min(up - q.y, q.y - lo);
  float rim = exp(-abs(in_) * 46.) * step(abs(q.x), 1.);
  // lashes like thorns
  float a = atan(q.y, q.x), row = abs(fract(a * 5.4 + .5) - .5), len = q.y > 0. ? .20 : .11, out_ = -in_;
  float lash = smoothstep(.10, .0, row * (1. + out_ * 9.) - .03 * (1. - out_ / len)) * smoothstep(len, 0., out_) * step(0., out_) * step(abs(q.x), .99) * uOpen;
  vec3 c = uTint * (rim * (1.1 + 2. * uKick) + lash * .75);
  float m = smoothstep(-.004, .012, in_);
  if (m > 0.) {
    vec2 d = q - uEye * vec2(.30, .13) * uOpen; float r = length(d) / .30, t = atan(d.y, d.x);
    float fib = noise(vec2(t * 11., r * 2.2)) * .6 + noise(vec2(t * 29. + 3., r * 5.)) * .4;
    float vein = pow(1. - abs(2. * noise(q * 5.5 + n * 1.3) - 1.), 14.) + .5 * pow(1. - abs(2. * noise(q * 12. + n * 2.) - 1.), 18.);
    vec3 white = uTint * (.035 + .40 * vein * smoothstep(.9, 2.4, r));
    vec3 iris = uTint * (.10 + 1.25 * pow(fib, 1.7)) * (.45 + .9 * uLow + 1.2 * uKick) * mix(1.5, .35, smoothstep(.2, 1., r)) + mix(uHot, vec3(1.), .4) * .30 * exp(-abs(r - .33) * 9.) * fib;
    c = mix(white, iris, smoothstep(1.02, .97, r)) * (1. - .85 * exp(-abs(r - 1.) * 16.));
    float slit = length(d / vec2(uPupil * (1. - .55 * pow(abs(d.y) / .25, 2.)), .25));
    c *= smoothstep(.86, 1.12, slit);
    c *= smoothstep(-.02, .20, up - q.y) * .75 + .25;                // the lid's shadow
    vec2 h = d - vec2(-.085, .095); c += vec3(1., .93, .9) * (1.6 * smoothstep(.030, .020, length(h * vec2(1., .62))) + .5 * smoothstep(.014, .006, length(d - vec2(.10, -.10))));
    c += vec3(.4, .3, .3) * .05 * smoothstep(.12, 0., abs(q.y - lo - .05));
  }
  return vec4(c, max(m, max(rim, lash) * .9));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes * uSize, u = gl_FragCoord.xy / uRes;
  vec4 s = texture(uSmoke, u);
  vec2 q = (p - uC) / uR; float r = length(q);
  // the heat bends what is behind it, a drop sends a wave outwards
  q += (vec2(s.g, s.b) - .5) * (.012 + .03 * uClap);
  float wave = exp(-pow((r - (1. - uWave) * 3.2) * 5., 2.)) * uWave; if (uSeveral < .5) q *= 1. - .10 * wave;

  vec2 rings = vec2(uShow[1], uShow[2]), star = vec2(uShow[0], uShow[2]);
  vec3 b = vec3(0);
  if (rings.x + rings.y > 0.) b += burn(uRing, q, uTurn[0], uReveal, rings);
  if (star.x + star.y > 0.) b += burn(uStar, q, uTurn[1], uReveal, star);
  if (uOld > .01) b += (burn(uRing0, q, uTurn0[0], 2., rings) + burn(uStar0, q, uTurn0[1], 2., star)) * uOld * vec3(1, 1, 0) * smoothstep(1. - uOld, 1.15 - uOld, s.g + .25);
  float ember = .35 + 1.1 * smoothstep(.30, .72, s.g) + .35 * (s.b - .5);
  float hot = .55 + 1.1 * uLow + 1.9 * uKick + 1.2 * uDrop;

  float vis = 1. - .75 * uOpen * smoothstep(1.05, .55, length(q * vec2(1., 1.7)));
  // smoke stays deep and dark, the seal lights it from inside
  vec3 deep = pow(uTint, vec3(1.4)); float thick = s.r * s.r * uShow[3];
  vec3 c = deep * thick * (.004 + .020 * uLow + .020 * uKick);
  c += deep * thick * exp(-abs(r - .88) * 4.2) * (.02 + .11 * uLow + .13 * uKick + .2 * uDrop);
  c += uAlbum * thick * .035 * smoothstep(.6, 1.7, r);
  c += mix(deep, uTint, .35) * b.y * b.y * (.10 + .42 * hot) * (.35 + s.r) * vis;
  c += mix(uTint, uHot, .25 + .35 * uKick) * b.x * ember * hot * .85 * vis;
  c += mix(uHot, vec3(1.), .6) * b.z * 5.;
  c += deep * wave * .22;
  // in front of other worlds it needs some dark to stand out from
  float a = max(max(max(uShow[0], uShow[1]), uShow[2]) * .62 * smoothstep(1.3, .75, r), .45 * thick);
  if (uOpen > .01) { vec4 e = eye(vec2(q.x, -q.y) / .92, s.w * 6.); e.a *= smoothstep(0., .15, uOpen); c = mix(c, e.rgb, e.a); a = max(a, e.a); }
  o = done(c, a, u);
}`;


export class SealWorld implements World {
  private main: Program;
  private pages: { ring: WebGLTexture; star: WebGLTexture; turn: number; v: number }[] = [];
  /** how far the star is knocked askew */
  private tilt = { x: 0, v: 0 };
  private born = -99;
  private dropAt = -99;
  private open = 0;
  private lid = 0;
  private blink = 0;
  private pupil = 0.05;

  constructor(private gl: GL) {
    this.main = new Program(gl, SEAL);
  }

  /** Its seal burns in while the last one falls to ash. */
  name(text: string, seed: string, t: number) {
    const { gl } = this;
    const up = (c: HTMLCanvasElement) => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, c);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };
    const s = seal(text, seed, gl.canvas.height > 1100 ? 1536 : 1024);
    this.pages.unshift({ ring: up(s.ring), star: up(s.star), turn: 0, v: 0 });
    for (const p of this.pages.splice(2)) (gl.deleteTexture(p.ring), gl.deleteTexture(p.star));
    this.born = t;
  }

  hit(what: Hit, s: number, c: Scene) {
    const p = this.pages[0];
    if (what === "kick" && p) p.v += 0.9 * s;
    if (what === "kick" || what === "clap") this.tilt.v += (rnd() < 0.5 ? -1 : 1) * s * c.power * (what === "clap" ? 1.6 : 0.8);
    if (what === "drop") {
      this.tilt.v += (rnd() < 0.5 ? -4 : 4) * c.power;
      this.dropAt = c.t;
      this.lid = 1;
    }
  }

  step(c: Scene) {
    const { dt, t } = c;
    // the rings turn slowly and get knocked on by the beat
    for (const p of this.pages) {
      p.turn += (p.v + 0.05) * dt;
      p.v *= Math.exp(-dt * 5.5);
    }
    // the star swings back to standing exactly on its head
    const { tilt } = this;
    for (let i = 0; i < 4; i++) {
      tilt.v += (-900 * tilt.x - 11 * tilt.v) * (dt / 4);
      tilt.x += tilt.v * (dt / 4);
    }

    // the eye opens on a drop, stays while the song is full, and watches the cursor
    if (t - this.dropAt > 7 && beat.energy < 0.6) this.lid = 0;
    if (t - this.dropAt > 26 || !c.playing || !c.want("eye")) this.lid = 0;
    this.blink -= dt;
    if (this.blink < -rnd(3, 7)) this.blink = 0.15;
    this.open += (this.lid * (this.blink > 0 ? 0.06 : 1) - this.open) * (1 - Math.exp(-dt * (this.lid ? 13 : 5)));
    this.pupil += (0.028 + 0.055 * beat.low + 0.05 * beat.kick - this.pupil) * (1 - Math.exp(-dt * 16));
    // nothing big hangs right in front of its middle
    if (c.want("star") || c.want("eye")) {
      const r = Math.min(c.main.w * 0.46, c.main.h * 0.52) * 0.42;
      c.taken.push({ x: c.main.x + c.main.w / 2 - r, y: c.main.y + c.main.h * 0.47 - r, w: r * 2, h: r * 2, k: 0.6 });
    }
  }

  under({ t, on }: Scene, u: Record<string, Value>) {
    const [a, b = a] = this.pages;
    if (!a) return;
    const age = t - this.born;
    const { x } = this.tilt;
    this.main.use({
      ...u, uRing: { tex: a.ring }, uStar: { tex: a.star }, uRing0: { tex: b.ring }, uStar0: { tex: b.star },
      uTurn: [a.turn, x], uTurn0: [b.turn, x], uReveal: 1.06 * (1 - (1 - clamp(age / 2.4)) ** 2.2), uOld: b === a ? 0 : clamp(1 - age / 1.3),
      uShow: [on.star, on.rings, on.runes, on.smoke], uWave: u.uSeveral ? 0 : Math.exp(-(t - this.dropAt) / 0.5) * on.shock, uOpen: this.open * on.eye, uPupil: this.pupil,
    });
    fullscreen(this.gl);
  }
}
