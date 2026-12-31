import { drawTo, free, fullscreen, NOISE, Program, target, type GL, type Target, type Value } from "../gl";
import { beat, type Hit } from "../beat";
import { clamp, rnd, type Scene } from "../scene";
import { WET } from "../wet";
import { COMMON, type World } from "./common";

/** blood: a room of crumpled foil, lit by the cover and by lasers, with blood coming down the walls. */

/** The folds, drawn once: which way every bit of foil faces, and how deep the creases are. */
const FOLDS = `
uniform vec2 uRes; out vec4 o;
${NOISE}
/** the shard under p: how it's tilted, how far its edge is */
vec4 shard(vec2 p, float seed) {
  vec2 i = floor(p), f = p - i, c = vec2(0), id = vec2(0); float a = 9., b = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), q = g + hash2(i + g + seed) - f; float d = max(abs(q.x) * 1.15 + abs(q.y) * .45, abs(q.y) * 1.1);
    if (d < a) { b = a; a = d; c = q; id = i + g; } else if (d < b) b = d;
  }
  return vec4((hash2(id + seed + 31.7) * 2. - 1.) + c * .8, b - a, hash(id + seed + 9.1));
}
void main() {
  vec2 p = gl_FragCoord.xy / uRes.y * 3.4;
  p += .5 * (vec2(fbm(p * .8), fbm(p * .8 + 9.)) - .5);
  vec4 a = shard(p, 1.), b = shard(p * 1.9 + a.xy * .4, 5.), c = shard(p * 4.1 + b.xy * .35, 11.), d = shard(p * 10. + c.xy * .3, 17.);
  vec2 n = a.xy * .6 + b.xy * .55 + c.xy * .32 + d.xy * .13;
  float edge = min(min(a.z, b.z * .7), c.z * .5);
  o = vec4(n * .3 + .5, smoothstep(0., .07, edge) * (.55 + .45 * a.w), b.w);
}`;

const ROOM = `${COMMON}${WET}
uniform sampler2D uFolds; uniform vec3 uDeep, uThin; uniform float uFlow, uLaser, uLamp, uFan[10], uShow[3]; uniform vec2 uFrom[2];

/** blood on the wall in lanes w wide: each one runs, dries and runs again */
float lanes(vec2 p, float w, float seed) {
  float best = 0.;
  for (int k = -1; k <= 1; k++) {
    float i = floor(p.x / w) + float(k), h1 = hash(vec2(i, seed)), cyc = uFlow * (.5 + h1) + hash(vec2(i, seed + 3.3)) * 7., f = fract(cyc);
    float h = hash(vec2(i + floor(cyc) * 13., seed + 1.7));
    if (h < .3) continue;
    float cx = (i + .5 + (h - .5) * .7) * w + .010 * sin(p.y * 8. + h * 40.) + .004 * sin(p.y * 27. + h * 70.);
    float len = 1.4 * smoothstep(0., .62, f), r = w * (.03 + .13 * h * h), y = p.y;
    float body = r * (.5 + .3 * noise(vec2(y * 13., i + seed))) + w * .16 * exp(-y * 16.);
    vec2 q = vec2(p.x - cx, y - len + r * .5);
    float a = y < len - r * .4 ? body * sqrt(max(0., 1. - q.x * q.x / (body * body))) : 0., b = r * 1.3 * sqrt(max(0., 1. - dot(q, q) / (r * r)));
    best = max(best, max(a, b) * smoothstep(1., .74, f));
  }
  return best;
}
float wall(vec2 p) { return max(lanes(p, .21, 3.), lanes(p + .07, .075, 8.) * .9); }

vec3 beams(vec2 p, float haze) {
  vec3 c = vec3(0);
  for (int j = 0; j < 10; j++) {
    vec2 q = p - uFrom[j / 5], d = vec2(cos(uFan[j]), sin(uFan[j])); float z = dot(q, d), x = abs(d.x * q.y - d.y * q.x);
    if (z < 0.) continue;
    float core = exp(-x * 620.), glow = exp(-x * 95.) * .22 + exp(-x * 17.) * .035;
    c += (mix(uTint, mix(uHot, vec3(1.), .3), .5) * core * 1.7 + uTint * glow * (.4 + 2. * haze)) * (.7 + .5 * noise(vec2(z * 9. - uT * 3., float(j))));
  }
  return c * uLaser;
}

void main() {
  vec2 u = gl_FragCoord.xy / uRes, p = vec2(u.x * uSize.x / uSize.y, 1. - u.y), q = (u - .5) * vec2(uSize.x / uSize.y, 1.);
  vec4 s = texture(uSmoke, u);
  float key = .10 + .50 * uLow + 1.3 * uKick + 1.2 * uDrop, solid = uShow[0]; vec3 c = vec3(0);
  if (uShow[0] > 0.) {
    // the wall leans with the cursor a little and shakes when it's hit
    vec2 w = u + uEye * vec2(-.006, .006) + (s.gb - .5) * .006 * uDrop;
    float blur = .7 + 1.9 * smoothstep(.15, .7, length(q - uEye * vec2(.3, .2)));
    vec4 f = textureLod(uFolds, w * .96 + .02, blur);
    vec3 n = normalize(vec3((f.xy - .5) * 3.6, 1.)), r = reflect(-normalize(vec3(-q * .9, 1.7)), n);

    float t = uT * .16;
    vec3 a = normalize(vec3(cos(t) * .8, .55, .6)), b = normalize(vec3(-.75, -.35 + .3 * sin(t * 1.7), .55)), up = normalize(vec3(.1 * sin(t), .9, .35));
    float ka = max(dot(r, a), 0.), kb = max(dot(r, b), 0.), ku = max(dot(r, up), 0.);
    c = uTint * (pow(ka, 11.) * .42 + pow(ka, 60.) * 1.7) * key + uTint * pow(kb, 14.) * (.06 + .8 * uKick);
    c += uAlbum * (pow(ku, 4.) * .07 + pow(kb, 7.) * .14 + pow(ku, 40.) * .7) * (.5 + .9 * uMid);
    c += vec3(1., .93, .9) * pow(ka, 90.) * (.10 + .5 * uHigh) + vec3(1., .95, .93) * pow(ku, 14.) * uLamp;
    c *= (.12 + .88 * f.z * f.z) * uShow[0];
  }
  c += uTint * (.012 + .05 * uDrop) * s.r * uShow[2];                    // red haze in the room

  // what runs down it
  vec2 e = vec2(1.5 / uSize.y, 0);
  float h = uShow[1] > 0. ? wall(p) : 0.;
  if (h > .0002) {
    vec2 g = vec2(wall(p + e.xy) - wall(p - e.xy), wall(p + e.yx) - wall(p - e.yx)) / (2. * e.x);
    vec3 m = normalize(vec3(-g.x * 1.1, g.y * 1.1, 1.));
    vec4 l = wet(m, h * 130., 1., .02, uDeep, uThin, vec3(0), uTint, uKick * .6 + uLow * .3);
    float k = smoothstep(.0002, .0022, h) * l.a * uShow[1]; c = mix(c, l.rgb * (.30 + .5 * key), k); solid = max(solid, k);
  }
  if (uLaser > .001) c += beams(p, s.r * s.r * uShow[2]);
  c *= 1. - .55 * smoothstep(.35, .95, length(q * vec2(.75, 1.)));
  o = done(c, solid, u);
}`;

export class FoilWorld implements World {
  private folds: Program;
  private room: Program;
  private foil: Target | null = null;
  private flow = rnd(50);
  private laser = 0;
  private lamp = 0;
  private lastLamp = -9;
  /** both fans of beams: where they point, and where they're headed */
  private aim = [0.9, 2.24];
  private to = [0.9, 2.24];
  private wide = [0.1, 0.1];
  private far = [0.12, 0.12];

  constructor(private gl: GL) {
    this.folds = new Program(gl, FOLDS);
    this.room = new Program(gl, ROOM);
  }

  /** The folds, once for every window size. */
  private crumple() {
    const { gl } = this;
    const { width, height } = gl.canvas;
    const k = Math.min(1, 1700 / width);
    const w = Math.round(width * k);
    const h = Math.round(height * k);
    if (this.foil?.w === w && this.foil.h === h) return;
    if (this.foil) free(gl, this.foil);
    this.foil = target(gl, w, h, gl.RGBA8, true, true);
    drawTo(gl, this.foil);
    this.folds.use({ uRes: [w, h] });
    fullscreen(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.foil.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  hit(what: Hit, s: number, c: Scene) {
    if (what === "kick") this.laser = Math.max(this.laser, 0.6 * beat.glow);
    if (what === "clap" || what === "drop") {
      this.laser = Math.max(this.laser, what === "drop" ? 2 : 0.35 * s + 0.75 * beat.glow);
      this.to = [rnd(0.35, 1.25), Math.PI - rnd(0.35, 1.25)];
      this.far = [rnd(0.03, 0.2), rnd(0.03, 0.2)];
      if (c.flashes && c.t - this.lastLamp > 0.4) (this.lamp = what === "drop" ? 2.2 : 1.1 * s), (this.lastLamp = c.t);
    }
  }

  step({ dt, playing }: Scene) {
    this.crumple();
    this.flow += dt * (0.02 + 0.075 * beat.low * beat.energy + 0.1 * beat.kick) * +playing;
    this.laser = Math.max(0.3 * clamp((beat.energy - 0.5) * 2) * beat.low, this.laser * Math.exp(-dt / (this.laser > 1 ? 0.55 : 0.2)));
    this.lamp *= Math.exp(-dt / 0.06);
    for (const i of [0, 1]) {
      this.aim[i] += (this.to[i] - this.aim[i]) * (1 - Math.exp(-dt * 14));
      this.wide[i] += (this.far[i] - this.wide[i]) * (1 - Math.exp(-dt * 7));
    }
  }

  under(c: Scene, u: Record<string, Value>) {
    const { on, worlds: { foil: look } } = c;
    const fan = [0, 1].flatMap((i) => [-2, -1, 0, 1, 2].map((j) => this.aim[i] + j * this.wide[i] + 0.05 * Math.sin(c.t * 0.5 + i * 2 + j)));
    this.room.use({
      ...u, uFolds: this.foil!, uDeep: look.deep, uThin: look.thin, uFlow: this.flow, uLaser: this.laser * (0.4 + 0.6 * c.power) * on.lasers, uLamp: this.lamp,
      uFan: fan, uFrom: [-0.04, -0.05, c.w / c.h + 0.04, -0.05], uShow: [on.foil, on.bleed, on.haze],
    });
    fullscreen(this.gl);
  }
}
