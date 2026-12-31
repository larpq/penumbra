import { drawTo, fullscreen, HUSH, NOISE, Program, Quads, target, type GL, type Target, type Value } from "./gl";

/**
 * Fur, lock by lock. Every lock is a strip that hangs from its root and bends
 * with a field of pushes; what a lock looks like is painted once, hair by hair.
 */

/** Four locks side by side. r: how bright a hair is, g: where there is hair, b: where it shines (all times g). */
const PAINT = `
uniform vec2 uRes; out vec4 o;
${NOISE}
void main() {
  vec2 p = gl_FragCoord.xy / uRes; float k = floor(p.x * 4.), y = p.y, x = fract(p.x * 4.) * 2. - 1.; vec4 c = vec4(0);
  for (int i = 0; i < 26; i++) {
    vec2 h = hash2(vec2(float(i) + 3., k * 7. + 1.)), g = hash2(vec2(float(i) + 31., k * 7. + 5.));
    float from = h.x * 2. - 1., len = mix(.55, .985, pow(1. - abs(from), .6)) * mix(.74, 1., g.x), t = y / len;
    if (t > 1.) continue;
    // spread out at the root, drawn together into a point
    float at = .80 * from * (1. - .93 * pow(t, 1.5)) + (h.y - .5) * .20 * sin(t * 3.4 + g.y * 6.) * t, w = mix(.050, .105, g.y * g.y) * (1. - .80 * t * t), d = abs(x - at) / w;
    if (d > 1.) continue;
    float a = smoothstep(1., .5, d) * smoothstep(1., .96, t), b = mix(.38, 1., fract(g.x * 7.3 + h.y)) * (1. - .5 * d * d) * mix(.82, 1.12, noise(vec2(y * 40., float(i))));
    c = mix(c, vec4(b, 1., g.x, 1.), a);
  }
  o = vec4(c.rgb * smoothstep(0., .02, y), 1.);
}`;

const LINKS = 8;
export const CORNERS = (LINKS + 1) * 2;

/** a: root, length, width. b: which way it hangs (0 = down), seed, marking, how much light. */
const LOCK = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b;
uniform vec2 uSize; uniform sampler2D uField; uniform vec4 uEyes[9]; uniform float uT, uStand, uShiver, uLong; out vec3 vU; out vec2 vS; flat out vec4 vB; flat out vec3 vE;
void main() {
  float t0 = float(gl_VertexID >> 1) / ${LINKS}., side = float(gl_VertexID & 1) * 2. - 1., L = a.z, seed = b.y; vec2 p = a.xy;
  vec4 f = textureLod(uField, p / uSize, 0.);
  float ang = b.x + .10 * sin(uT * 1.1 + p.x * .011 + p.y * .007 + seed * 2.) + uShiver * .16 * sin(uT * 95. + seed * 60.) + uStand * (seed - .5) * 1.3;
  vec2 d = vec2(-sin(ang), cos(ang)); vec3 lit = vec3(0); float cut = 1.;
  // it parts around the eyes, and they shine on it
  for (int i = 0; i < 9; i++) {
    vec4 e = uEyes[i]; if (e.z < 1.) continue;
    vec2 v = p - e.xy, q = v / (e.z * vec2(1.05, .72)); float r = dot(q, q), near = exp(-r * .8) * e.w;
    d += normalize(v + vec2(.01)) * near * 1.9; p += normalize(v + vec2(.01)) * near * e.z * .16;
    cut *= mix(1., smoothstep(.18, .85, r), .92 * e.w);
    lit.x += e.w * exp(-r * 1.0);
  }
  d = normalize(d); cut *= uLong; L *= cut * (1. + .10 * f.z - .22 * uStand);
  vec2 q = p, dir = d, curl = vec2(-d.y, d.x) * (seed * 2. - 1.) * .55;
  for (int i = 0; i < ${LINKS}; i++) { float t = (float(i) + .5) / ${LINKS}.; if (t > t0) break; dir = normalize(d + f.xy * (.25 + 1.5 * t) + curl * t * t + vec2(0, .5 * t)); q += dir * L / ${LINKS}.; }
  q += vec2(-dir.y, dir.x) * side * a.w * mix(.5, 1., cut) * .5;
  vU = vec3(side, t0, smoothstep(.12, .6, cut)); vS = dir; vB = b; vE = lit; vec2 c = q / uSize * 2. - 1.; gl_Position = vec4(c * vec2(1, -1), 0, 1);
}`;
const HAIR = `
in vec3 vU; in vec2 vS; flat in vec4 vB; flat in vec3 vE;
uniform sampler2D uLock, uQuiet, uMask; uniform vec2 uRes; uniform vec3 uTint, uHot, uAlbum; uniform float uLow, uKick, uDrop, uPower, uQuietly, uUnder, uRoot, uBelow; out vec4 o;
${HUSH}
void main() {
  float k = floor(vB.y * 3.999), t = vU.y; vec2 u = vec2((k + .5 + vU.x * .48 * (fract(vB.y * 57.) < .5 ? 1. : -1.)) / 4., t);
  vec4 s = texture(uLock, u); float a = s.g, hair = s.r / max(a, .02), shine = s.b / max(a, .02), in_ = vU.z * smoothstep(0., uRoot, t); a *= in_;
  // its shadow on the ones below
  float dark = textureLod(uLock, u - vec2(0, .035), 3.4).g * .62 * smoothstep(0., .25, t) * in_;
  vec2 T = normalize(vS), S = vec2(-T.y, T.x); float round = 1. - vU.x * vU.x * .55, face = .5 + .5 * dot(S * vU.x, normalize(vec2(-.55, -.83)));
  float beat = .62 + .70 * uLow + .75 * uKick + .8 * uDrop;
  vec3 fur = pow(uTint, vec3(1.1)), tip = mix(uTint, vec3(1.), .24);
  vec3 c = mix(fur * .035, mix(fur * .62, tip * 1.05, smoothstep(.45, 1., t)), smoothstep(.02 - uRoot * 1.3, .75 - uRoot * .6, t)) * hair * hair * mix(.24, 1.3, face) * round;
  c *= mix(.16, 1., vB.z);                                                      // darker stripes
  // where it bends towards the lamp it shines, every hair a little higher or lower
  float band = t - .40 - .16 * (shine - .5); c += (mix(tip, vec3(1.), .45) * exp(-band * band * 60.) * .22 + tip * exp(-pow(band - .16, 2.) * 30.) * .16) * hair * face * abs(S.x) * mix(.35, 1., vB.z);
  c *= beat * vB.w;
  c += uAlbum * .10 * hair * smoothstep(.3, 1., t) * max(0., vU.x * S.x) * (.4 + uLow);
  c += uHot * pow(1. - t, 3.) * hair * (.004 + .09 * uKick + .22 * uDrop) * uUnder;      // light from under the fur
  c += uHot * vE.x * hair * hair * hair * (.008 + .02 * uLow + .09 * uKick) * smoothstep(.2, .8, t) * mix(.3, 1., vB.z);
  c = hush(c * (.4 + .6 * uPower), uQuietly * textureLod(uQuiet, gl_FragCoord.xy / uRes, 0.).r);
  float m = max(max(c.r, c.g), c.b); c = pow(c * (m / (m + .010)) / (1. + m * .55), vec3(1. / 2.2));
  o = vec4(c * a, a + dark * (1. - a));
  if (uBelow > 0.) o *= 1. - textureLod(uMask, gl_FragCoord.xy / uRes, 0.).b;      // the dock floats above it
}`;

/** Draws locks; one for each layer, because they don't share pictures. */
export class Fur {
  private lock: Target;
  private hair: Program;

  constructor(private gl: GL) {
    const paint = new Program(gl, PAINT);
    this.lock = target(gl, 512, 384, gl.RGBA8, true, true);
    drawTo(gl, this.lock);
    paint.use({ uRes: [512, 384] });
    fullscreen(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.lock.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    drawTo(gl, null);
    this.hair = new Program(gl, HAIR, LOCK);
  }

  /** The last ones drawn lie on top. */
  draw(locks: Quads, u: Record<string, Value>, keep = false) {
    const { gl } = this;
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.hair.use({ ...u, uLock: this.lock });
    locks.draw(keep, CORNERS);
    gl.disable(gl.BLEND);
  }
}
