import { drawTo, fullscreen, Program, Quads, type GL, type Value } from "../gl";
import { beat, type Hit } from "../beat";
import { Guest } from "../guest";
import { guests } from "../guests";
import { blocks, hidden } from "../place";
import { Spring } from "../rig";
import { clamp, pick, rnd, wob, type Scene } from "../scene";
import { FEET, Singer, type Box, type Figure } from "../singer";
import { COMMON, type World } from "./common";

/** A concert: a wall of leds that plays the song as notes, spotlights, a crowd with glow sticks, and the singer as a hologram. */

const BEAMS = 6;
const EDGE = 0.75; // where the stage ends and the crowd begins, part of the window

/** The leds. Red is the look's light, green its second one, blue is white. */
const STAGE = `${COMMON}
uniform sampler2D uWall; uniform vec4 uGrid, uBeams[${BEAMS}]; uniform float uShow[2];
vec3 inks(vec3 k) { k *= k; return uTint * k.r * 1.3 + uHot * k.g * 1.1 + (uTint * .5 + .5) * k.b; }
void main() {
  vec2 u = gl_FragCoord.xy / uRes, p = vec2(u.x, 1. - u.y) * uSize; vec4 s = texture(uSmoke, u);
  // the wall bends around the stage
  float side = (u.x - .5) * 2., edge = uGrid.y + 20. * side * side, below = p.y - edge;
  vec2 q = vec2(p.x / uSize.x * uGrid.z, p.y / edge * uGrid.w); vec3 c = uTint * .0035 * (.4 + s.x);
  if (below < 0.) {
    vec2 f = fract(q) - .5; float led = smoothstep(.47, .27, length(f));
    vec3 lit = inks(texelFetch(uWall, ivec2(q), 0).rgb), near = inks(textureLod(uWall, q / uGrid.zw, 1.6).rgb), far = inks(textureLod(uWall, q / uGrid.zw, 3.6).rgb);
    c += (lit * led * 1.25 + near * .22 + far * .45 + uTint * .010 * led) * uShow[0];
    c *= 1. - .55 * smoothstep(-90., 0., below) * (1. - .5 * uLow);
  } else {
    // the floor shines: it shows the wall upside down, smeared
    vec2 m = vec2(q.x + (noise(vec2(p.x * .03, p.y * .4)) - .5) * 5., (edge - below * 1.15) / edge * uGrid.w) / uGrid.zw; float gone = exp(-below / (uSize.y * .10));
    c += (inks(textureLod(uWall, m, 1.5).rgb) * .55 + inks(textureLod(uWall, m, 3.5).rgb) * .8) * gone * uShow[0] + uTint * .02 * gone * (.4 + uLow);
  }
  c += (uTint * .8 + .2) * exp(-abs(below) / 1.4) * (.10 + .45 * uLow + .5 * uKick) * uShow[0];
  // spotlights, seen in the haze
  for (int i = 0; i < ${BEAMS}; i++) {
    vec4 b = uBeams[i]; vec2 d = p - b.xy, a = vec2(sin(b.z), cos(b.z)); float l = dot(d, a), w = 5. + max(l, 0.) * .075, x = dot(d, vec2(a.y, -a.x)) / w;
    float k = exp(-x * x * 1.6) * step(0., l) / (1. + l * .0042) * b.w, core = exp(-x * x * 9.) * .5; vec3 ink = i % 2 == 0 ? uTint * .85 + .10 : uHot * .8 + .08;
    c += ink * k * (.35 + core) * (.25 + 1.1 * s.x * s.x + .35 * s.y) * uShow[1] * (below < 0. ? 1. : exp(-below / 60.));
  }
  c *= 1. - .45 * smoothstep(.45, 1.1, length((u - .5) * vec2(1.2, 1.)));
  o = done(c, .75 * uShow[0], u);
}`;

/** One of the crowd. a: where, how big, how far the arm leans. b: colour of the stick, how bright, how high the arm is, its own number. */
const FAN = `
layout(location=0) in vec4 a; layout(location=1) in vec4 b; uniform vec2 uSize; out vec2 vP; flat out vec4 vA, vB;
void main() { vA = a; vB = b; vP = mix(vec2(-46., -92.), vec2(46., 60.), vec2(gl_VertexID & 1, gl_VertexID >> 1)); gl_Position = vec4(((a.xy + vP * a.z) / uSize * 2. - 1.) * vec2(1, -1), 0, 1); }`;
const FAN_F = `${COMMON}
in vec2 vP; flat in vec4 vA, vB; uniform float uShown;
float line(vec2 p, vec2 a, vec2 b) { p -= a; b -= a; return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)); }
void main() {
  vec2 p = vP, d = vec2(sin(vA.w), -cos(vA.w)), hold = vec2(6. + 4. * vB.w, -6.), hand = hold + d * (20. + 14. * vB.z), tip = hand + d * 27.;
  float w = 9.5 + 2. * vB.w, body = min(length(p * vec2(1., .88) - vec2(0., -19.)) - 8.4, max(length(vec2(p.x, max(p.y - 6., 0.) * .0 + min(p.y - 6., 0.))) - w - 3., -p.y - 12.));
  body = min(body, line(p, hold, hand) - 2.6);
  float px = 1. / (vA.z * uPx), in_ = smoothstep(px, -px, body), stick = line(p, hand, tip);
  vec3 ink = vB.x < .5 ? uTint : vB.x < 1.5 ? uHot : uTint * .3 + .7;
  // dark against the stage, with light on the hair and shoulders
  vec3 c = (uTint * .7 + .3) * (.002 + .10 * (.35 + uLow) * smoothstep(-3., 0., body) * smoothstep(-15., -29., p.y - abs(p.x) * .35)) * in_;
  float core = smoothstep(2.4 + px, 1.5 - px * .5, stick), glow = exp(-stick * stick / 60.) * .20 + exp(-stick / 9.) * .10;
  c = mix(c, ink * 1.1 + .42 * smoothstep(1.9, 0., stick), core) + ink * glow * (1. - core); c *= mix(1., vB.y, max(core, 1. - in_));
  float q = texture(uQuiet, gl_FragCoord.xy / uRes).r, al = max(in_, core);
  o = vec4(screen(hush(c * (.35 + .65 * uPower), q)), al) * uShown;
}`;

/** The hologram: her picture made of light. vC: 0..1 across it. */
const HOLO = `
uniform vec4 uBox; uniform vec2 uSize; out vec2 vC;
void main() { vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1); vC = mix(vec2(-.02), vec2(1.02, 1.12), k); gl_Position = vec4(((uBox.xy + vC * uBox.zw) / uSize * 2. - 1.) * vec2(1, -1), 0, 1); }`;
const HOLO_F = `${COMMON}
in vec2 vC; uniform sampler2D uPic; uniform vec4 uBox; uniform float uBreak, uThere, uShown; uniform vec2 uFeet;
vec4 pic(vec2 u) { return texture(uPic, vec2(u.x, 1. - u.y)); }
void main() {
  vec2 u = vC, px = u * uBox.zw; float beat_ = floor(uT * 16.), row = floor(px.y / 5.);
  // torn lines when she breaks up, and a bit on hard hits
  float broken = clamp(uBreak + .10 * uKick * step(.8, hash(vec2(beat_, 9.))), 0., 1.);
  u.x += step(1. - broken * .75, hash(vec2(row, beat_))) * (hash(vec2(row, beat_ + 3.)) - .5) * .16 * broken + .0012 * sin(px.y * .09 + uT * 3.);
  vec2 split = vec2(.0016 + .014 * broken, 0.); vec4 c = pic(u); vec2 r = pic(u + split).ra, b = pic(u - split).ba; c = vec4(r.x, c.g, b.x, max(c.a, max(r.y, b.y) * .55));
  // she is put together out of blocks, from her feet up
  vec2 cell = floor(px / 7.); float when = (1. - cell.y * 7. / uBox.w) * .62 + hash(cell) * .38, on = smoothstep(when - .001, when + .001, uThere * 1.02), fresh = on * smoothstep(when + .16, when, uThere) * step(uThere, .999);
  c *= on; float halo = (textureLod(uPic, vec2(u.x, 1. - u.y), 5.).a * .55 + textureLod(uPic, vec2(u.x, 1. - u.y), 6.5).a * .6) * smoothstep(.1, .9, uThere);
  float scan = .90 + .10 * sin((px.y - uT * 22.) * 2.1), sweep = exp(-pow((fract(uT * .23) * 1.5 - .2 - vC.y) * 26., 2.));
  c.rgb = c.rgb * scan * (1.02 + .18 * uKick) + c.a * (uTint * .5 + .5) * (.05 + .16 * sweep) + c.a * fresh * .5;
  // light around her, and where she stands
  vec3 air = screen((uTint * .75 + .06) * halo * halo * (.16 + .34 * uKick + .2 * uLow));
  vec2 f = (vC - uFeet) * uBox.zw / (uBox.w * .125); float e = length(f * vec2(1., 4.6)), up = -f.y;
  float ring = exp(-pow((e - 1.) * 9., 2.)) + .55 * exp(-pow((e - .72) * 14., 2.)) + .30 * smoothstep(1., .0, e);
  float rays = smoothstep(1.05, .7, abs(f.x)) * exp(-max(up, 0.) * 1.15) * step(-.05, up) * (.35 + .65 * noise(vec2(f.x * 9., uT * .8)));
  air += screen((uTint * .8 + .1) * (ring * (.22 + .5 * uKick + .25 * uLow) + rays * .10 * (.6 + uLow)) * smoothstep(0., .4, uThere));
  air *= smoothstep(-.02, .08, vC.x) * smoothstep(1.02, .92, vC.x) * smoothstep(-.02, .05, vC.y) * smoothstep(1.12, 1.03, vC.y);
  float q = texture(uQuiet, gl_FragCoord.xy / uRes).r, a = c.a * .97 * (1. - .62 * q); vec3 l = c.rgb * (1. - .62 * q) + air * (1. - .75 * q) * (1. - c.a);
  o = vec4(l, a) * uShown * (.4 + .6 * uPower);
}`;

type Note = { x: number; lane: number; len: number; left: number; ink: 0 | 1; age: number };
type Fan = { x: number; y: number; row: number; k: number; lag: number; ink: number; seed: number; up: number };
const INK = ["rgb(255 0 0)", "rgb(0 255 0)", "rgb(0 0 255)"];
const LANE = 3; // leds
const SIGNS = ["♥", "★", "☾", "♪"];

export class ConcertWorld implements World {
  private stage: Program;
  private fan: Program;
  private holo: Program;
  private crowd: Quads;
  private wall: { tex: WebGLTexture };
  private pen: CanvasRenderingContext2D;
  private grid = { cell: 8, w: 0, h: 0 };
  private size = [0, 0];

  // what the wall shows
  private notes: Note[] = [];
  private curve: number[] = [];
  private scroll = 0;
  private lane = 8;
  private pitch = 24;
  private title = "";
  private titleAt = -1e9;
  private burst = { at: -99, sign: SIGNS[0] };

  private lamps = Array.from({ length: BEAMS }, () => new Spring(1.1, 0.55));
  private plan = 0;

  private fans: Fan[] = [];
  private sway = new Spring(1.5, 0.45);
  private hop = new Spring(2.6, 0.5);
  private side = 1;
  private past: number[][] = []; // how the crowd swayed and jumped just now

  private singer: Figure | null = null;
  private invited: Blob | undefined; // whose picture stands there instead of her
  /** where she stands: her feet, and how many pixels a unit of the drawing is */
  private at = { x: 0, y: 0, k: 0 };
  private next: { x: number; y: number; k: number } | null = null;
  private there = 0;
  private broken = 0;
  private page = -1;

  constructor(private gl: GL) {
    this.stage = new Program(gl, STAGE);
    this.fan = new Program(gl, FAN_F, FAN);
    this.holo = new Program(gl, HOLO_F, HOLO);
    this.crowd = new Quads(gl, 700);
    this.wall = { tex: gl.createTexture()! };
    this.pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  }

  name(text: string, _: string, t: number) {
    this.title = text;
    this.titleAt = t + 1.2;
  }

  private fit(c: Scene) {
    if (this.size[0] === c.w && this.size[1] === c.h) return;
    this.size = [c.w, c.h];
    const cell = clamp(c.h / 98, 6.5, 12);
    this.grid = { cell, w: Math.ceil(c.w / cell), h: Math.round((c.h * EDGE) / cell) };
    this.pen.canvas.width = this.grid.w;
    this.pen.canvas.height = this.grid.h;
    this.page = -1;
    // rows of people, small ones far away
    this.fans = [];
    for (const [row, [y, k]] of [[0.772, 0.27], [0.805, 0.4], [0.865, 0.64], [0.965, 1]].entries()) {
      const size = k * (c.h / 760);
      const step = 31 * size;
      for (let x = rnd(-step); x < c.w + step; x += step * rnd(0.8, 1.35)) {
        this.fans.push({ x, row, y: c.h * y + rnd(-5, 5) * size, k: size * rnd(0.88, 1.1), lag: rnd(0.16) + 0.07 * Math.abs(x / c.w - 0.5), ink: rnd() < 0.66 ? 0 : rnd() < 0.72 ? 1 : 2, seed: rnd(), up: rnd() });
      }
    }
    if (this.fans.length > 700) this.fans = this.fans.slice(-700);
  }

  hit(what: Hit, s: number, c: Scene) {
    this.singer?.hit(what, s);
    const lanes = Math.floor(this.grid.h / LANE);
    const note = (lane: number, len: number, ink: 0 | 1) => this.notes.length < 120 && this.notes.push({ x: this.grid.w * 0.8, lane, len, left: len, ink, age: 0 });
    if (what === "kick" && s > 0.2) {
      note(lanes - 3 - Math.floor(rnd(3)), 3 + 6 * s, 0);
      this.side = -this.side;
      this.hop.hit(-7 * s);
    }
    if (what === "clap") {
      // the tune goes up and down in steps
      this.lane = clamp(this.lane + Math.round(rnd(-5, 5)), 3, lanes - 9);
      note(this.lane, 6 + 9 * s, 1);
      if (s > 0.35) this.plan = (this.plan + 1 + Math.floor(rnd(3))) % 5;
    }
    if (what === "hat") note(2 + Math.floor(rnd(lanes * 0.4)), 1.5 + rnd(2), 0);
    if (what === "drop") {
      this.burst = { at: c.t, sign: pick(SIGNS) };
      this.hop.hit(-26);
      this.broken = Math.max(this.broken, 0.7);
      this.plan = 0;
    }
  }

  /** The best place for her: as big as there's room for, with her face free. */
  private find(c: Scene, who: Figure) {
    const list = blocks(c);
    const { main } = c;
    const most = (c.h * 0.86) / 1080;
    const floor = c.h * (EDGE + 0.055);
    let best = { x: main.x + main.w / 2, y: floor, k: most };
    let least = Infinity;
    for (const size of [1, 0.88, 0.76, 0.64, 0.54, 0.46]) {
      const k = most * size;
      for (let i = 0; i <= 16; i++) {
        const x = main.x + main.w * (0.07 + (0.86 * i) / 16);
        // on the stage, or nearer to us so that only the top of her can be seen
        for (const down of [0, 0.12, 0.24, 0.4, -0.16, -0.3]) {
          const y = floor + down * c.h;
          const box = (f: Box) => hidden(x + (f.x - 600) * k, y + (f.y - FEET) * k, f.w * k, f.h * k, list);
          const top = y + (who.face.y - 20 - FEET) * k;
          if (top < 8 || y + (who.face.y + who.face.h - FEET) * k > c.h * 0.8) continue;
          const cost = 5 * box(who.face) + 1.1 * box(who.body) + 0.9 * box(who.hair) + 1.15 * (1 - size) + 0.5 * Math.abs(down) + 0.16 * Math.abs(i / 8 - 1);
          if (cost < least) (least = cost), (best = { x, y, k });
        }
      }
    }
    return best;
  }

  step(c: Scene) {
    this.fit(c);
    const { t, dt } = c;
    this.sway.step(dt, this.side * (0.16 + 0.3 * beat.energy));
    this.hop.step(dt);
    this.past.unshift([this.sway.x, this.hop.x]);
    this.past.length = Math.min(this.past.length, 60);
    if (!c.want("singer") && !c.on.singer) return;

    const own = guests.get().singer?.blob;
    if (!this.singer || own !== this.invited) {
      this.singer?.destroy();
      this.singer = own ? new Guest(this.gl, own) : new Singer(this.gl);
      this.invited = own;
      this.page = -1;
      this.there = 0;
    }
    const s = this.singer;
    const { at } = this;
    if (c.page !== this.page && s.ready) {
      this.page = c.page;
      const to = this.find(c, s);
      if (!at.k || !this.there) Object.assign(at, to);
      else if (Math.hypot(to.x - at.x, to.y - at.y) > 30 || Math.abs(to.k / at.k - 1) > 0.05) this.next = to;
    }
    // going somewhere else she falls to pieces here, and is put together there
    this.there = clamp(this.there + (this.next ? -dt / 0.3 : s.ready ? dt / 0.75 : 0));
    if (this.next && this.there <= 0) (Object.assign(at, this.next), (this.next = null));
    this.broken = this.next ? 1 : this.broken * Math.exp(-dt / 0.22);
    if (at.k) s.size(at.k * (this.gl.canvas.width / c.w));
    const face = [at.x, at.y + (420 - FEET) * at.k];
    s.step(dt, t, [clamp((c.mouse.x - face[0]) / (c.w * 0.4), -1, 1), clamp((face[1] - c.mouse.y) / (c.h * 0.4), -1, 1)]);
    for (const [f, k] of [[s.face, 1], [s.body, 0.6]] as const) c.taken.push({ x: at.x + (f.x - 600) * at.k, y: at.y + (f.y - FEET) * at.k, w: f.w * at.k, h: f.h * at.k, k });
  }

  /** The picture on the wall, one pixel for every led. */
  private play(c: Scene) {
    const { pen: g, grid: { w, h } } = this;
    const { t, dt } = c;
    const fill = (ink: number, a: number, x: number, y: number, dx: number, dy: number) => {
      g.fillStyle = INK[ink];
      g.globalAlpha = clamp(a);
      g.fillRect(x, y, dx, dy);
    };
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "lighter";

    // a piano roll: every hit is a note, written where the line is
    const speed = 9 + 15 * beat.energy;
    const now = Math.round(w * 0.8);
    this.scroll += speed * dt;
    for (let l = 0; l * LANE < h; l++) if ([1, 3, 6, 8, 10].includes(l % 12)) fill(0, 0.1, 0, l * LANE, w, LANE - 1);
    for (let x = now - (this.scroll % 16); x > 0; x -= 16) fill(0, 0.17, Math.round(x), 0, 1, h);
    fill(2, 0.22 + 0.3 * beat.low, now, 0, 1, h);
    for (const n of this.notes) {
      n.x -= speed * dt;
      n.age += dt;
      n.left = Math.max(0, n.left - speed * dt);
      const wide = Math.max(1, Math.round(n.len - n.left));
      const x = Math.round(n.x);
      fill(n.ink, 0.42 + 0.16 * n.ink, x, n.lane * LANE, wide, LANE - 1);
      fill(2, 0.75 * Math.exp(-n.age / 0.16), x, n.lane * LANE, wide, LANE - 1);
    }
    this.notes = this.notes.filter((n) => n.x + n.len > 0);
    // her voice as a line over it
    const goal = (this.lane + 0.5) * LANE - 1 + 1.7 * Math.sin(t * 34) * beat.mid;
    this.pitch += (goal - this.pitch) * (1 - Math.exp(-dt * 11));
    while (this.curve.length < this.scroll) this.curve.push(this.pitch);
    if (this.scroll > 4000) (this.curve = this.curve.slice(-w)), (this.scroll = this.curve.length + (this.scroll % 1));
    for (let i = 0; i < now; i++) {
      const y = this.curve[this.curve.length - 1 - i];
      if (y === undefined) break;
      const y0 = this.curve[this.curve.length - 2 - i] ?? y;
      fill(1, 0.6, now - 1 - i, Math.round(Math.min(y, y0)), 1, Math.max(1, Math.round(Math.abs(y - y0))));
    }

    // the song's name runs past
    const size = Math.round(h * 0.36);
    const ran = (t - this.titleAt) * (17 + w * 0.09);
    const b = t - this.burst.at;
    if (ran > 0) {
      g.font = `800 ${size}px system-ui, sans-serif`;
      const long = g.measureText(this.title).width;
      if (ran > long + w + 20) this.titleAt = t + 26;
      g.textBaseline = "middle";
      for (const [ink, a] of [[0, 0.6], [2, 0.42]]) {
        g.fillStyle = INK[ink];
        g.globalAlpha = a * clamp(b - 1.6);
        g.fillText(this.title, Math.round(w - ran), Math.round(h * 0.33));
      }
    }

    // a drop: rings, and a sign in the middle
    if (b < 2.2) {
      const fade = clamp((2.2 - b) / 0.8);
      const [x, y] = [w / 2, h * 0.52];
      g.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const r = b * 74 - i * 13;
        if (r < 0 || r > w) continue;
        g.strokeStyle = INK[i % 2];
        g.globalAlpha = 0.62 * fade * clamp(1.4 - r / w);
        g.beginPath();
        for (let k = 0; k < 4; k++) g.lineTo(x + [r, 0, -r, 0][k], y + [0, r, 0, -r][k]);
        g.closePath();
        g.stroke();
      }
      g.font = `900 ${Math.round(h * (0.62 + 0.3 * Math.exp(-b / 0.09)))}px system-ui, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      for (const [ink, a] of [[1, 0.7], [2, 0.4 + 0.3 * Math.exp(-b / 0.2)]]) {
        g.fillStyle = INK[ink];
        g.globalAlpha = a * fade;
        g.fillText(this.burst.sign, x, y);
      }
      g.textAlign = "start";
    }

    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.wall.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, g.canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  under(c: Scene, u: Record<string, Value>) {
    this.play(c);
    const { at, grid } = this;
    const head = [at.k ? at.x : c.w / 2, at.k ? at.y - 700 * at.k : c.h * 0.4];
    const beams = this.lamps.flatMap((l, i) => {
      const x = c.w * (0.06 + (0.88 * i) / (BEAMS - 1));
      const m = i - (BEAMS - 1) / 2;
      const to = [Math.atan2(head[0] - x, head[1] + 30), m * 0.2, -m * 0.26, -0.34, 0.34][this.plan] + 0.05 * wob(c.t * 0.4 + i * 9);
      l.step(c.dt, to);
      return [x, -24, l.x, (0.16 + 0.34 * beat.energy + 0.62 * beat.glow) * (0.8 + 0.3 * wob(c.t * 0.9 + i * 5))];
    });
    this.stage.use({ ...u, uWall: this.wall, uGrid: [grid.cell, c.h * EDGE, grid.w, grid.h], uBeams: beams, uShow: [c.on.wall, c.on.beams] });
    fullscreen(this.gl);
  }

  over(c: Scene, u: Record<string, Value>) {
    const { gl, singer, at } = this;
    if (!c.on.singer || !singer?.picture || !singer.ready) return;
    singer.draw(c.t);
    drawTo(gl, null);
    this.people(c, u, 0, this.behind(c));
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const { x, y, w, h } = singer.frame;
    const box = [at.x + (x - 600) * at.k, at.y + (y - FEET) * at.k, w * at.k, h * at.k];
    this.holo.use({ ...u, uPic: singer.picture, uBox: box, uBreak: this.broken, uThere: this.there, uShown: c.on.singer, uFeet: [(600 - x) / w, (FEET - y) / h] });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** The crowd is nearest: you're standing in it. */
  top(c: Scene, u: Record<string, Value>) {
    this.people(c, u, c.on.singer && this.singer?.ready ? this.behind(c) : 0, 9);
  }

  /** How many rows of the crowd are behind her: she can stand on the stage, or right in front of you. */
  private behind = (c: Scene) => (this.at.y > c.h * (EDGE + 0.1) ? 3 : 0);

  private people(c: Scene, u: Record<string, Value>, from: number, to: number) {
    if (!c.on.crowd || from >= to) return;
    const { gl, past } = this;
    for (const f of this.fans) {
      if (f.row < from || f.row >= to) continue;
      const [sway, hop] = past[Math.min(past.length - 1, Math.round(f.lag / Math.max(c.dt, 0.004)))] ?? [0, 0];
      const wave = sway * (0.8 + 0.5 * f.seed) + 0.09 * Math.sin(c.t * 1.1 + f.seed * 40);
      this.crowd.add(f.x, f.y + hop * f.k * (0.5 + f.seed), f.k, wave, f.ink, (0.3 + 0.7 * clamp((f.y / c.h - 0.74) * 5)) * (0.6 + 0.35 * beat.energy + 0.35 * beat.glow), f.up, f.seed);
    }
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.fan.use({ ...u, uShown: c.on.crowd });
    this.crowd.draw();
  }
}
