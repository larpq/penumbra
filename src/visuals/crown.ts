import facing from "./splash-light.webp";
import shape from "./splash-shape.webp";
import { beat } from "./beat";
import { Program, Quads, type GL, type Target } from "./gl";
import { clamp, rnd, type Scene } from "./scene";
import { WET } from "./wet";

/**
 * Splashes that open towards the viewer. They were simulated and rendered once,
 * as pictures of their shape and of which way the surface faces, so here they
 * only have to be lit. Three splashes, one per row; the last one goes sideways.
 */

const FRAMES = 13;
/** How far each frame reaches. The pictures fill their cells, so two neighbours blend without ghosts. */
const REACH = [
  [0.241, 0.5, 0.629, 0.715, 0.778, 0.827, 0.866, 0.898, 0.924, 0.947, 0.967, 0.984, 1],
  [0.227, 0.46, 0.58, 0.664, 0.727, 0.779, 0.822, 0.859, 0.893, 0.922, 0.95, 0.976, 1],
  [0.232, 0.507, 0.625, 0.696, 0.746, 0.784, 0.817, 0.846, 0.875, 0.904, 0.934, 0.966, 1],
];
export const SIDEWAYS = 2;

/** a: centre, half size turned by its angle. b: which one, frame, strength, mirrored or not. */
const PLACE = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vC; flat out vec4 vB; flat out vec2 vR;
void main() {
  vC = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; vB = b; vR = normalize(a.zw);
  vec2 p = a.xy + vec2(vC.x * a.z - vC.y * a.w, vC.x * a.w + vC.y * a.z);
  gl_Position = vec4((p / uSize * 2. - 1.) * vec2(1, -1), 0, 1);
}`;

const LIT = `
in vec2 vC; flat in vec4 vB; flat in vec2 vR; out vec4 o;
uniform sampler2D uShape, uFacing, uMask; uniform vec2 uRes; uniform vec3 uDeep, uThin, uTint; uniform float uMetal, uKick;
${WET}
vec2 cell(vec2 c, float i) { return (vec2(min(i, ${FRAMES - 1}.), vB.x) + clamp(c * .5 + .5, .006, .994)) / vec2(${FRAMES}., ${REACH.length}.); }
void main() {
  vec2 c = vec2(vC.x * vB.w, vC.y);
  float i = floor(vB.y), k = vB.y - i;
  vec2 u = cell(c, i), v = cell(c, i + 1.);
  // its shadow on the app, further away the more it has risen
  vec2 d = vec2(.035, .075) * (.5 + vB.y * .12); d = vec2(d.x * vR.x + d.y * vR.y, d.y * vR.x - d.x * vR.y); d.x *= vB.w;
  float drop = textureLod(uShape, cell(c - d, i), 2.2 + .12 * vB.y).r;
  o = vec4(0, 0, 0, drop * .5 * vB.z);
  float s = mix(texture(uShape, u).r, texture(uShape, v).r, k), a = smoothstep(.24, .58, s);
  if (a > .004) {
    vec3 f = mix(texture(uFacing, u).rgb, texture(uFacing, v).rgb, k) * 2. - 1.;
    vec2 g = vec2(dFdx(s), dFdy(s)), n = vec2(f.x * vB.w, f.y) * 1.3; n = vec2(n.x * vR.x + n.y * vR.y, n.y * vR.x - n.x * vR.y);
    n -= g / (length(g) + .05) * .55 * (1. - smoothstep(.45, 1., s));      // the rim of the sheet is round
    float l = length(n); if (l > .96) n *= .96 / l;
    float t = f.z * .5 + .5; t = .45 + t * t * 13.;
    float sh = mix(.22, 1.15, smoothstep(.12, .85, length(c)));              // the inside of the crown is dark
    vec4 b = wet(vec3(n, sqrt(1. - dot(n, n))), t, sh, .010, uDeep, uThin, uMetal, uTint, uKick * .8);
    a *= mix(b.a, 1., .35) * vB.z;
    o = vec4(b.rgb * a, a) + o * (1. - a);
  }
  vec3 m = texture(uMask, gl_FragCoord.xy / uRes).rgb; o *= (1. - max(m.r, m.b)) * (1. - .3 * m.g);
  o.rgb = pow(max(o.rgb, 0.), vec3(1. / 2.2)) * pow(max(o.a, 1e-4), .545);
}`;

type Crown = { x: number; y: number; vy: number; size: number; a: number; row: number; flip: number; t: number; time: number };

export class Crowns {
  private lit: Program;
  private quads: Quads;
  private shape: { tex: WebGLTexture };
  private facing: { tex: WebGLTexture };
  private loaded = 0;
  private list: Crown[] = [];

  constructor(private gl: GL) {
    this.lit = new Program(gl, LIT, PLACE);
    this.quads = new Quads(gl, 24);
    this.shape = { tex: this.load(shape, true) };
    this.facing = { tex: this.load(facing, false) };
  }

  private load(src: string, mips: boolean) {
    const { gl } = this;
    const tex = gl.createTexture()!;
    const img = new Image();
    img.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, img);
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.loaded++;
    };
    img.src = src;
    return tex;
  }

  /** size: how far it reaches in the end, css pixels. With a direction it goes that way, without one it opens straight at you. */
  add(x: number, y: number, size: number, dir?: number) {
    if (this.list.length > 8) return;
    const sideways = dir !== undefined;
    this.list.push({ x, y, vy: 0, size, a: sideways ? dir + rnd(-0.35, 0.35) : rnd(Math.PI * 2), row: sideways ? SIDEWAYS : +(rnd() < 0.5), flip: rnd() < 0.5 ? -1 : 1, t: 0, time: 0.34 + 0.4 * clamp(size / 420) + rnd(0.06) });
  }

  get busy() {
    return this.list.length > 0;
  }

  /** On top of what's already drawn. */
  draw(c: Scene, mask: Target, res: [number, number], size: [number, number]) {
    const { gl } = this;
    this.list = this.list.filter((q) => {
      q.t += c.dt / q.time;
      if (q.t >= 1) return false;
      q.vy += 620 * c.dt;
      q.y += q.vy * c.dt;
      // it bursts out and then hangs in the air for a moment
      const f = Math.min(FRAMES - 1.001, 0.4 + (FRAMES - 1.4) * q.t ** 0.72);
      const i = Math.floor(f);
      const reach = REACH[q.row][i] + (REACH[q.row][i + 1] - REACH[q.row][i]) * (f - i);
      const r = q.size * reach * (1 + 0.16 * q.t);
      const a = q.flip < 0 && q.row === SIDEWAYS ? q.a + Math.PI : q.a;
      this.quads.add(q.x, q.y, Math.cos(a) * r, Math.sin(a) * r, q.row, f, 1 - clamp((q.t - 0.82) / 0.18), q.flip);
      return true;
    });
    if (this.loaded < 2) return void (this.quads.n = 0);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.lit.use({ uShape: this.shape, uFacing: this.facing, uMask: mask, uRes: res, uSize: size, uDeep: c.look.deep, uThin: c.look.thin, uTint: c.look.light, uMetal: c.look.metal, uKick: beat.glow });
    this.quads.draw();
  }
}
