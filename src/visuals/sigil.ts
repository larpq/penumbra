/**
 * Every song gets its own seal around a star on its head. The marks come from
 * the song's name, and the name itself is written around the edge in runes
 * nobody can read. Drawn once per song into two small pictures (the rings turn,
 * the star stands still). Red is the line, green is when the pen gets there,
 * which lets the shader burn it in stroke by stroke. Blue marks the symbols.
 */

const TAU = Math.PI * 2;
type P = [number, number];

/** The same words always give the same numbers. */
export function dice(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stem and a few marks, one shape per letter. */
function rune(letter: string): P[][] {
  const r = dice("rune " + letter);
  const out: P[][] = r() < 0.72 ? [[[0, -1], [0, 1]]] : [[[-0.35, -1], [-0.35, 1]], [[0.35, -1], [0.35, 1]]];
  const marks = 1 + Math.floor(r() * 3);
  for (let m = 0; m < marks; m++) {
    const y = [-0.6, -0.2, 0.25, 0.62][Math.floor(r() * 4)];
    const s = r() < 0.5 ? -1 : 1;
    switch (Math.floor(r() * 7)) {
      case 0: out.push([[-0.45, y], [0.45, y]]); break;
      case 1: out.push(Array.from({ length: 11 }, (_, i): P => [0.3 * Math.cos((i / 10) * TAU), y + 0.3 * Math.sin((i / 10) * TAU)])); break;
      case 2: out.push([[0, y], [0.5, y - 0.42]]); break;
      case 3: out.push([[0, y], [-0.5, y + 0.42]]); break;
      case 4: out.push(Array.from({ length: 8 }, (_, i): P => { const a = (i / 7 - 0.5) * Math.PI; return [s * 0.5 * Math.cos(a), y + 0.38 * Math.sin(a)]; })); break;
      case 5: out.push([[-0.42, y + 0.3], [0, y - 0.15], [0.42, y + 0.3]]); break;
      default: out.push([[-0.36, y - 0.28], [0.36, y + 0.28]], [[0.36, y - 0.28], [-0.36, y + 0.28]]);
    }
  }
  return out;
}

class Pen {
  readonly canvas = document.createElement("canvas");
  private c: CanvasRenderingContext2D;
  /** what's drawn now is a symbol, not one of the big lines */
  symbols = false;
  constructor(private size: number, private rand: () => number) {
    this.canvas.width = this.canvas.height = size;
    this.c = this.canvas.getContext("2d")!;
    this.c.fillStyle = "#000";
    this.c.fillRect(0, 0, size, size);
    this.c.globalCompositeOperation = "lighten";
    this.c.lineCap = "round";
  }
  /** A line through the points, drawn between two moments, a little uneven like a cut. */
  line(pts: P[], w: number, t0: number, t1: number) {
    const { c, size } = this;
    const k = size / (2 * REACH);
    const n = pts.length - 1;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.05));
      for (let j = 0; j < steps; j++) {
        const t = t0 + ((t1 - t0) * (i + (j + 0.5) / steps)) / n;
        c.strokeStyle = `rgb(255,${Math.round(t * 255)},${this.symbols ? 255 : 0})`;
        c.lineWidth = Math.max(1, w * k * (0.78 + this.rand() * 0.44));
        c.beginPath();
        c.moveTo((x0 + ((x1 - x0) * j) / steps + REACH) * k, (y0 + ((y1 - y0) * j) / steps + REACH) * k);
        c.lineTo((x0 + ((x1 - x0) * (j + 1)) / steps + REACH) * k, (y0 + ((y1 - y0) * (j + 1)) / steps + REACH) * k);
        c.stroke();
      }
    }
  }
  arc(x: number, y: number, r: number, w: number, t0: number, t1: number, a0 = -Math.PI / 2, a1 = a0 + TAU) {
    const n = Math.max(12, Math.ceil(Math.abs(a1 - a0) * r * 22));
    this.line(Array.from({ length: n + 1 }, (_, i): P => { const a = a0 + ((a1 - a0) * i) / n; return [x + r * Math.cos(a), y + r * Math.sin(a)]; }), w, t0, t1);
  }
}

/** The pictures reach this far from the middle, in outer rings. */
export const REACH = 1.2;

export function seal(name: string, seed = name, size = 1024) {
  const r = dice(seed);
  const from = Math.floor(r() * 5); // the point the pen starts at, and which way round it goes
  const way = r() < 0.6 ? 1 : -1;
  const ring = new Pen(size, dice(seed + " ring"));
  const star = new Pen(size, dice(seed + " star"));

  // rings
  ring.arc(0, 0, 1, 0.0105, 0, 0.42);
  ring.arc(0, 0, 0.975, 0.004, 0.02, 0.44, Math.PI / 2);
  ring.arc(0, 0, 0.8, 0.0075, 0.12, 0.5, Math.PI / 2, Math.PI / 2 - TAU);

  // the name, over and over, with a star between
  const letters = (name.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "") || "penumbra").slice(0, 34);
  const word = [...letters, "*"];
  ring.symbols = true;
  const slots = Math.max(1, Math.round(46 / word.length)) * word.length;
  for (let i = 0; i < slots; i++) {
    const a = (TAU * (i + 0.5)) / slots - Math.PI / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const h = Math.min(0.056, (TAU * 0.89) / slots / 1.25);
    const t = 0.1 + (0.62 * i) / slots;
    const put = ([x, y]: P): P => [c * (0.888 - y * h) - s * x * h, s * (0.888 - y * h) + c * x * h];
    const ch = word[i % word.length];
    if (ch === "*") for (const q of starLines(5, 2, 0.75, -Math.PI / 2)) ring.line(q.map(put), 0.006, t, t + 0.04);
    else for (const q of rune(ch)) ring.line(q.map(put), 0.0068, t, t + 0.04);
  }

  // thorns or ticks around the outside
  ring.symbols = false;
  const thorns = [0, 24, 36, 48, 72][Math.floor(r() * 5)];
  for (let i = 0; i < thorns; i++) {
    const a = (TAU * i) / thorns;
    const l = i % (thorns / 12) === 0 ? 0.085 : 0.035;
    ring.line([[1.012 * Math.cos(a), 1.012 * Math.sin(a)], [(1.012 + l) * Math.cos(a + 0.012), (1.012 + l) * Math.sin(a + 0.012)]], 0.007, 0.3 + (0.3 * i) / thorns, 0.34 + (0.3 * i) / thorns);
  }

  // the star on its head, drawn in one go like it should be
  const a0 = Math.PI / 2;
  const R = 0.8;
  const n = 5;
  const lines = starLines(n, 2, R, a0 + (TAU * from) / n).map((q) => q.map(([x, y]): P => [x * way, y]));
  lines.forEach((q, i) => star.line(q, 0.026, 0.3 + (0.5 * i) / n, 0.3 + (0.5 * (i + 1)) / n));
  lines.forEach((q) => star.line(q.map(([x, y]): P => [x * 0.9, y * 0.9]), 0.0045, 0.45, 0.85));
  r();
  const hole = R * Math.cos((Math.PI * 2) / n); // the ring that just fits inside
  star.arc(0, 0, hole, 0.007, 0.5, 0.8);

  // a small mark at every point
  star.symbols = true;
  const mark = Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const a = a0 + (TAU * i) / n + (mark === 3 ? Math.PI / n : 0);
    const x = Math.cos(a);
    const y = Math.sin(a);
    const t = 0.5 + (0.3 * i) / n;
    if (mark === 0) star.arc(x * R, y * R, 0.052, 0.008, t, t + 0.08);
    if (mark === 1) { star.arc(x * 0.62, y * 0.62, 0.04, 0.007, t, t + 0.08); star.line([[x * 0.58, y * 0.58], [x * 0.66, y * 0.66]], 0.006, t, t + 0.05); }
    if (mark === 2) for (const q of starLines(5, 2, 0.05, a)) star.line(q.map(([u, v]): P => [u + x * (R - 0.09), v + y * (R - 0.09)]), 0.005, t, t + 0.06);
    if (mark === 3) for (const q of rune(letters[i % letters.length])) star.line(q.map(([u, v]): P => [x * 0.66 - y * u * 0.06 - x * v * 0.06, y * 0.66 + x * u * 0.06 - y * v * 0.06]), 0.009, t, t + 0.06);
  }

  // the middle: the name's letters joined up on a wheel, from a circle to a bar
  const wheel = [...new Set(letters)].slice(0, 9).map((ch): P => {
    const a = TAU * ((ch.charCodeAt(0) * 0.381966) % 1);
    const d = Math.min(0.3, hole * 0.72) * (0.55 + 0.45 * ((ch.charCodeAt(0) * 0.7548) % 1));
    return [d * Math.cos(a), d * Math.sin(a)];
  });
  if (wheel.length > 1) {
    star.line(wheel, 0.012, 0.74, 1);
    star.arc(...wheel[0], 0.024, 0.008, 0.72, 0.78);
    const [p, q] = wheel.slice(-2);
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const u = [(-(q[1] - p[1]) / l) * 0.045, ((q[0] - p[0]) / l) * 0.045];
    star.line([[q[0] - u[0], q[1] - u[1]], [q[0] + u[0], q[1] + u[1]]], 0.011, 0.97, 1);
  }
  return { ring: ring.canvas, star: star.canvas };
}

function starLines(n: number, step: number, r: number, a0: number): P[][] {
  const at = (i: number): P => [r * Math.cos(a0 + (TAU * i) / n), r * Math.sin(a0 + (TAU * i) / n)];
  const out: P[][] = [];
  const seen = new Set<number>();
  for (let s = 0; s < n; s++) {
    for (let i = s; !seen.has(i); i = (i + step) % n) {
      seen.add(i);
      out.push([at(i), at((i + step) % n)]);
    }
  }
  return out;
}
