/** Three small hard lamps and a red line from below, mirrored in the wet surface. */
export const WET = `
float lamp(vec3 r, vec3 c, vec3 up, vec2 size, float soft) {
  c = normalize(c); float z = dot(r, c); if (z < .05) return 0.;
  vec3 x = normalize(cross(up, c)), y = cross(c, x);
  vec2 s = 1. / (1. + exp(clamp((abs(vec2(dot(r, x), dot(r, y)) / z) - size) / soft, -20., 20.)));
  return s.x * s.y * size.x * size.y / ((size.x + soft) * (size.y + soft));
}
vec3 room(vec3 r, float soft, vec3 tint, float hot) {
  vec3 e = vec3(.07, .045, .05) * .5 * pow(clamp(r.y * .5 + .5, 0., 1.), 4.);
  e += vec3(.96, .98, 1.) * 62. * (1. + hot) * lamp(r, vec3(-.42, .58, .70), vec3(0, 1, 0), vec2(.06, .15), .008 + soft);
  e += vec3(.93, .96, 1.) * 26. * lamp(r, vec3(-.62, .44, .65), vec3(0, 1, 0), vec2(.016, .15), .006 + soft);
  e += vec3(1., .95, .97) * 17. * lamp(r, vec3(.78, .30, .55), vec3(0, 1, 0), vec2(.014, .62), .006 + soft);
  e += vec3(.95, .97, 1.) * 9. * lamp(r, vec3(.12, .80, .58), vec3(0, 0, 1), vec2(.62, .035), .008 + soft);
  e += tint * (7. + 16. * hot) * lamp(r, vec3(.05, -.84, .54), vec3(0, 0, 1), vec2(.55, .014), .008 + soft);
  return e * smoothstep(-.8, -.3, r.z);
}
float band(float y, float a, float b, float s) { return smoothstep(a - s, a, y) * (1. - smoothstep(b, b + s, y)); }
/** n: the surface, t: how deep, shade: how open to the light, metal: 0 blood, 1 chrome, 2 choppy chrome. Returns light and how much of the app it hides. */
vec4 wet(vec3 n, float t, float shade, float soft, vec3 deep, vec3 thin, float metal, vec3 tint, float hot) {
  vec3 r = vec3(2. * n.z * n.xy, 2. * n.z * n.z - 1.);
  vec3 e = room(r, soft, tint, hot);
  float o = 1. - n.z, f = .04 + .96 * o * o * o * o * o;
  float li = .30 + .95 * pow(max((dot(n, vec3(-.46, .60, .65)) + .35) / 1.35, 0.), 2.) + 1.5 * pow(max(dot(n.xy, vec2(.55, -.70)), 0.), 2.);
  vec3 body = (deep + thin * exp(-t * .8)) * li * shade;
  if (metal > 0.) {
    float ruff = max(metal - 1., 0.); metal = min(metal, 1.);
    // mostly dark, with bands of pale sky and coloured ground that bend over every bump
    float y = r.y + .28 * r.x + .10 * sin(r.x * 6. + r.y * 3.), w = soft * 3.;   // ruffled parts reflect softer
    vec3 sky = vec3(.010, .013, .011) + vec3(.10, .13, .11) * smoothstep(-.1, .9, y);
    sky += vec3(.80, .92, .85) * (band(y, .14, .32, .07 + w) + .8 * band(y, .64, .69, .05 + w));
    sky += tint * (1.3 * band(y, -.24, -.10, .06 + w) + .9 * band(y, -.70, -.62, .08 + w));
    // choppy liquid would turn into camouflage: there it is dark mercury, and only the lamps are sharp
    vec3 calm = vec3(.022, .032, .026) + vec3(.17, .22, .19) * pow(smoothstep(-.3, 1., y), 2.) + tint * .08 * smoothstep(.05, -.9, y);
    body = mix(body, mix(sky, calm, ruff) * thin * shade, metal); f = mix(f, .85, metal);
  }
  return vec4(body + e * f, 1. - exp(-t * mix(2.6, 9., metal)));
}`;
