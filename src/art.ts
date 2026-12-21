// One pass per track over the cover art: a tiny pre-blurred canvas for the
// ambient backdrop (stretched by the compositor, so no live CSS blur), and
// a tint colour for glows. Both are cached by url.

/** hue: the cover's vivid accent (null for a greyscale cover). deep: its overall tone. */
export type Tone = { h: number; s: number };
export type Art = { canvas: HTMLCanvasElement; hue: number | null; deep: Tone | null; read: boolean };
const cache = new Map<string, Promise<Art>>();

function load(url: string, cors: boolean) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image();
    if (cors) img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = url;
  });
}

export function analyse(url: string): Promise<Art> {
  let p = cache.get(url);
  if (!p) {
    p = (async () => {
      // CORS lets us read pixels for the tint; without it we still get the backdrop.
      const img = await load(url, true).catch(() => load(url, false));
      const canvas = document.createElement("canvas");
      canvas.width = 72;
      canvas.height = 48;
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      if ("filter" in ctx) ctx.filter = "blur(4px) saturate(1.7)";
      // Overdraw so the blur doesn't fade at the edges.
      ctx.drawImage(img, -10, -10, 92, 68);
      try {
        return { canvas, ...pickColours(img), read: true };
      } catch {
        return { canvas, hue: null, deep: null, read: false }; // tainted canvas: no colours
      }
    })();
    cache.set(url, p);
    if (cache.size > 40) cache.delete(cache.keys().next().value!);
    p.catch(() => cache.delete(url));
  }
  return p;
}

/** The most vivid colour in the cover (lifted so it glows on black) and its overall tone (darkened). */
function pickColours(img: HTMLImageElement): { hue: number | null; deep: Tone | null } {
  const c = document.createElement("canvas");
  c.width = c.height = 12;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, 12, 12);
  const d = ctx.getImageData(0, 0, 12, 12).data;
  let best = -1;
  let hue = 0;
  let sum = 0;
  let wx = 0;
  let wy = 0;
  let ar = 0, ag = 0, ab = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    ar += r;
    ag += g;
    ab += b;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
    if (max === min) continue;
    let h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
    h = (h * 60 + 360) % 360;
    // Vivid, mid-light pixels count most; near-black and near-white barely.
    const w = s * s * (1 - Math.abs(l - 0.5) * 1.6);
    if (w <= 0) continue;
    // Average hue on the circle so reds near 0/360 don't cancel out.
    wx += Math.cos((h * Math.PI) / 180) * w;
    wy += Math.sin((h * Math.PI) / 180) * w;
    sum += w;
    if (w > best) {
      best = w;
      hue = h;
    }
  }
  const n = d.length / 4;
  const deep = deepTone(ar / n, ag / n, ab / n);
  if (sum < 0.6) return { hue: null, deep }; // greyscale cover: stay monochrome
  const avg = (Math.atan2(wy, wx) * 180) / Math.PI;
  return { hue: Math.round(((Number.isFinite(avg) ? avg : hue) + 360) % 360), deep };
}

/** The cover's average colour as a dark, moderately saturated base. */
function deepTone(r: number, g: number, b: number): Tone | null {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 0.04) return null;
  const l = (max + min) / 2;
  const s = (max - min) / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  h = Math.round((h * 60 + 360) % 360);
  return { h, s: Math.min(0.62, s * 1.1) };
}
