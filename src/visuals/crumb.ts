import { drawTo, NOISE, Program, target, type GL, type Target } from "./gl";
import { CANDY } from "./things/common";

/** Crumb, a puppy made of dough: cinnamon buns for ears and a cap of icing. Modelled right in the shader, so it can really turn its head. */

/** The part of its world in the picture: x from -W to W, y from 0 up. */
export const CRUMB = { wide: 0.72, low: -0.06, high: 1.2 };
const SIZE = 300;

const DOUGH = `
uniform vec2 uRes; uniform vec4 uBody, uHead, uFace; uniform vec3 uTint; uniform float uT, uNight, uKick; out vec4 o;
${NOISE}${CANDY}
// uBody: squash, lean, tail, breath. uHead: yaw, pitch, tilt, ears. uFace: eyes shut, happy, mouth open, asleep
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float egg(vec3 p, vec3 r) { float k = length(p / r); return (k - 1.) * min(min(r.x, r.y), r.z) * mix(1., length(p / r) / max(length(p / (r * r)) * min(min(r.x, r.y), r.z), 1e-3), .8); }
float melt(float a, float b, float k) { float h = clamp(.5 + .5 * (b - a) / k, 0., 1.); return mix(b, a, h) - k * h * (1. - h); }
float bar(vec3 p, vec3 a, vec3 b, float r) { p -= a; b -= a; return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)) - r; }
/** from the world into its head */
const float BIG = 1.16;
vec3 head(vec3 p) { p -= vec3(0, .345, .01); p.xy *= rot(uHead.z); p.yz *= rot(uHead.y); p.xz *= rot(uHead.x); return p / BIG; }
/** one ear's own space: xy is the face of the bun. They hang at the sides and flop */
vec3 ear(vec3 q, float side) { q -= vec3(side * .235, .275, -.005); q.xy *= rot(side * (.18 + uHead.w)); q -= vec3(side * .075, -.035, 0.); q.xz *= rot(side * -.42); return q; }
float wind(vec2 p) { return length(p) * 17. - atan(p.y, p.x) / 6.28318; }
float bun(vec3 e) {
  float r = length(e.xy), g = abs(fract(wind(e.xy)) - .5) * 2., puff = .040 * sqrt(max(1. - pow(r / .15, 3.), 0.)) + .011 * sqrt(max(1. - g * g * .96, 0.)) * smoothstep(.15, .12, r);
  vec2 d = vec2(r - .128, abs(e.z) - .022 - puff * .6); return (length(max(d, 0.)) + min(max(d.x, d.y), 0.) - .020) * .72;
}
/** where the icing on its head ends */
float brim(vec3 q) { float a = atan(q.x, q.z); return .312 + .026 * sin(a * 5. + .5) + .015 * sin(a * 9. + 2.4) - .012 * cos(a); }
float skull(vec3 q) { return egg(q - vec3(0, .225, .015), vec3(.268, .222, .232)); }
/** distance, and what it is: 0 dough, 1 bun, 2 icing, 3 eyes and nose */
vec2 map(vec3 p) {
  float s = uBody.x; p.y /= 1. - s; p.xz *= 1. + s * .55; p.x -= uBody.y * p.y; vec3 m = vec3(abs(p.x), p.yz);
  float up = uBody.w; float d = egg(p - vec3(0, .205, -.02), vec3(.200 + up, .205, .186 + up));
  d = melt(d, length(m - vec3(.145, .115, .045)) - .102, .05); d = melt(d, egg(m - vec3(.158, .034, .165), vec3(.062, .038, .088)), .022);
  d = melt(d, bar(m, vec3(.082, .22, .130), vec3(.080, .045, .205), .047), .030);
  vec3 t = p - vec3(.10, .13, -.15); t.xy *= rot(uBody.z); d = melt(d, bar(t, vec3(0), vec3(.13, .07, -.01), .042), .04); d = melt(d, length(t - vec3(.165, .125, 0.)) - .056, .035);
  vec3 q = head(p), w = vec3(abs(q.x), q.yz); float h = skull(q); h = melt(h, length(w - vec3(.125, .150, .125)) - .098, .07); h = melt(h, egg(q - vec3(0, .140, .222), vec3(.078, .054, .060)), .030); d = melt(d, h * BIG, .035);
  vec2 r = vec2(d, 0.);
  float e = min(bun(ear(q, 1.)), bun(ear(q, -1.))); e *= BIG; if (e < r.x) r = vec2(e, 1.);
  float cap = -BIG * melt(-(skull(q) - .021), -(brim(q) - q.y), .022); if (cap < r.x) r = vec2(cap, 2.);
  float eye = egg(w - vec3(.103, .206, .224), vec3(.031, .042 * (1. - .75 * uFace.x), .020)) + step(.9, uFace.x) * .3; eye = BIG * min(eye, egg(q - vec3(0, .176, .284), vec3(.030, .020, .018))); if (eye < r.x) r = vec2(eye, 3.);
  return r;
}
vec3 facing(vec3 p) { vec2 e = vec2(.0022, -.0022); return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x); }
void main() {
  vec2 u = gl_FragCoord.xy / uRes; vec3 a = vec3(mix(-${CRUMB.wide}, ${CRUMB.wide}, u.x), mix(${CRUMB.low}, ${CRUMB.high}, u.y), 0.);
  // seen from a little above, almost without perspective
  vec3 eye = vec3(0., .85, 4.2), dir = normalize(vec3(a.x, a.y, 0.) - eye); float t = 3.3, near = 1., px = ${(2 * CRUMB.wide).toFixed(2)} / uRes.x; vec2 h; bool on = false;
  for (int i = 0; i < 56; i++) { h = map(eye + dir * t); if (h.x < near) near = h.x; if (h.x < .0012) { on = true; break; } t += h.x * .86; if (t > 5.2) break; }
  float al = on ? 1. : smoothstep(px * 1.3, 0., near); if (al < .01) { o = vec4(0); return; }
  if (!on) { t = 3.3; float best = 1., at = t; for (int i = 0; i < 44; i++) { float d = map(eye + dir * t).x; if (d < best) { best = d; at = t; } t += max(d * .8, .004); if (t > 5.2) break; } t = at; h = map(eye + dir * t); }
  vec3 p = eye + dir * t, n = facing(p), L = normalize(vec3(-.45, .75, .62)), V = -dir;
  vec3 b = p; b.y /= 1. - uBody.x; b.xz *= 1. + uBody.x * .55; b.x -= uBody.y * b.y; vec3 q = head(b), w = vec3(abs(q.x), q.yz);
  float shut = 1.; { float k = 0., s = .025; for (int i = 0; i < 9; i++) { float d = map(p + n * .012 + L * s).x; k = max(k, 1. - d * 9. / s * .25); s += .035; } shut = 1. - .55 * clamp(k, 0., 1.); }
  float ao = clamp(.35 + .65 * map(p + n * .07).x / .07, 0., 1.), l = clamp(dot(n, L) * .60 + .40, 0., 1.) * mix(.62, 1., shut), rim = pow(1. - max(dot(n, V), 0.), 3.), gloss;
  vec3 c; vec3 R = reflect(-L, n); float spec = max(dot(R, V), 0.);
  if (h.y < .5) {
    // dough: golden, paler at the muzzle and the belly, toasted on top
    float pale = max(smoothstep(.17, .05, length((q - vec3(0, .115, .24)) * vec3(.9, 1.1, 1.))), smoothstep(.17, .06, length((b - vec3(0, .25, .17)) * vec3(1., .75, 1.))) * step(b.y, .45));
    c = mix(vec3(.80, .39, .135), vec3(.97, .70, .40), pale * .85); c *= .90 + .16 * noise(b.xy * 34. + b.z * 21.); c = mix(c, c * vec3(.72, .52, .40), smoothstep(.12, 0., b.y) * .35);
    c = mix(c, vec3(1., .30, .24), .62 * smoothstep(.062, .010, length((w - vec3(.172, .130, .190)) * vec3(1., 1.25, 1.))));
    // eyes that are shut are just a line, and so is the mouth
    vec2 f = w.xy - vec2(.103, .206); float smile = uFace.y > .5 ? 1. : -1.; f.y -= smile * (.016 - f.x * f.x * 22.); float line = smoothstep(.0085, .004, abs(f.y)) * smoothstep(.040, .032, abs(f.x)) * smoothstep(.75, .95, uFace.x) * step(0., q.z);
    vec2 g = vec2(w.x - .022, q.y - .122); g.y += .012 - g.x * g.x * 26.; line = max(line, smoothstep(.0075, .003, abs(g.y)) * smoothstep(.026, .020, abs(g.x)) * step(0., q.z)); c = mix(c, vec3(.12, .035, .015), line);
    float yap = smoothstep(1., .85, length((q.xy - vec2(0, .098 - .008 * uFace.z)) / vec2(.024, .004 + .026 * uFace.z))) * step(.1, uFace.z) * step(0., q.z); c = mix(c, mix(vec3(.22, .03, .03), vec3(.95, .25, .28), smoothstep(.095, .08, q.y)), yap);
    gloss = .10 * pow(spec, 12.);
  } else if (h.y < 1.5) {
    vec3 e = ear(q, sign(q.x)); float g = abs(fract(wind(e.xy)) - .5) * 2., r = length(e.xy); c = mix(vec3(.86, .47, .17), vec3(.62, .25, .075), smoothstep(.07, .15, r)); c = mix(c, vec3(.20, .055, .018), smoothstep(.66, .92, g) * smoothstep(.150, .136, r)); c *= .88 + .2 * noise(e.xy * 60.);
    gloss = .30 * pow(spec, 26.);
  } else if (h.y < 2.5) {
    c = vec3(.94, .92, .93); vec4 s = candy(vec2(q.x, (q.y - q.z) * .72) * 200., 10.5, 5., n); c = mix(c, s.rgb / (.34 + .72 * l), s.a * smoothstep(.0, .03, q.y - brim(q) - .012)); gloss = .55 * pow(spec, 60.);
    l = mix(l, 1., .25);
  } else { c = vec3(.020, .010, .008); gloss = 1.1 * pow(max(dot(n, normalize(vec3(-.32, .62, .72))), 0.), 90.) + .25 * pow(max(dot(n, normalize(vec3(.45, -.35, .8))), 0.), 40.); }
  vec3 low = mix(vec3(.55, .42, .62), uTint * .5 + .35, .35);
  c = c * (mix(low * .42, vec3(1.06, 1.0, .93), l) * mix(.55, 1., ao)) + gloss * shut + c * rim * .35 + (uTint * .5 + .5) * rim * .07;
  c *= uNight * (1. + .12 * uKick); o = vec4(pow(max(c, 0.), vec3(1. / 2.2)) * al, al);
}`;

export type Mood = { squash: number; lean: number; tail: number; breath: number; yaw: number; pitch: number; tilt: number; ears: number; shut: number; happy: number; mouth: number; asleep: number };

export class Crumb {
  readonly picture: Target;
  private dough: Program;

  constructor(private gl: GL) {
    this.dough = new Program(gl, DOUGH);
    this.picture = target(gl, SIZE, Math.round((SIZE * (CRUMB.high - CRUMB.low)) / (2 * CRUMB.wide)), gl.RGBA8, true, true);
  }

  draw(m: Mood, tint: ArrayLike<number>, t: number, night: number, kick: number) {
    const { gl, picture } = this;
    gl.disable(gl.BLEND);
    drawTo(gl, picture, true);
    this.dough.use({ uRes: [picture.w, picture.h], uBody: [m.squash, m.lean, m.tail, m.breath], uHead: [m.yaw, m.pitch, m.tilt, m.ears], uFace: [m.shut, m.happy, m.mouth, m.asleep], uTint: tint, uT: t, uNight: night, uKick: kick });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, picture.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
}
