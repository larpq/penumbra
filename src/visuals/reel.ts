/** Makes a picture ready to dance: every frame of it, cut out and next to each other on one sheet. */
export type Reel = {
  sheet: HTMLCanvasElement;
  /** one frame, pixels */
  w: number;
  h: number;
  cols: number;
  /** when each frame is over, seconds */
  ends: number[];
};

const MOST = 40; // frames; longer ones skip some
const BIG = 960; // pixels, for a picture that doesn't move
const SMALL = 460; // for each frame of one that does
export const GAP = 4; // around every frame on the sheet

type Shot = { img: CanvasImageSource; w: number; h: number; time: number; done?: () => void };

async function* shots(blob: Blob): AsyncGenerator<Shot & { of: number }> {
  if ("ImageDecoder" in window && (await ImageDecoder.isTypeSupported(blob.type))) {
    const film = new ImageDecoder({ data: await blob.arrayBuffer(), type: blob.type });
    try {
      await film.tracks.ready;
      const n = film.tracks.selectedTrack?.frameCount ?? 1;
      const each = Math.ceil(n / MOST);
      for (let i = 0; i < n; i += each) {
        const { image } = await film.decode({ frameIndex: i });
        yield { img: image, w: image.displayWidth, h: image.displayHeight, time: Math.max(0.02, (image.duration ?? 100_000) / 1e6) * each, of: Math.ceil(n / each) };
        image.close();
      }
    } finally {
      film.close();
    }
    return;
  }
  const img = await createImageBitmap(blob);
  yield { img, w: img.width, h: img.height, time: 1, of: 1 };
  img.close();
}

type Colour = [number, number, number];
/** The colour of a plain background. None: it's cut out already, or there's something to see all the way to the edge. */
function plain({ data, width: w, height: h }: ImageData): Colour | null {
  const rim: Colour[] = [];
  const take = (x: number, y: number) => {
    const i = 4 * (y * w + x);
    if (data[i + 3] > 200) rim.push([data[i], data[i + 1], data[i + 2]]);
  };
  for (let x = 0; x < w; x++) (take(x, 0), take(x, h - 1));
  for (let y = 0; y < h; y++) (take(0, y), take(w - 1, y));
  if (rim.length < 1.6 * (w + h)) return null;
  const mid = [0, 1, 2].map((k) => rim.map((c) => c[k]).sort((a, b) => a - b)[rim.length >> 1]) as Colour;
  return rim.filter((c) => far(c, 0, mid) < 26).length > 0.7 * rim.length ? mid : null;
}
const far = (p: ArrayLike<number>, i: number, c: Colour) => Math.hypot(p[i] - c[0], p[i + 1] - c[1], p[i + 2] - c[2]);

/** Takes the background away, from the edges inwards: the same colour inside the figure stays. */
function cut({ data: p, width: w, height: h }: ImageData, back: Colour) {
  const gone = new Uint8Array(w * h);
  const next: number[] = [];
  const see = (i: number) => {
    if (!gone[i] && (p[4 * i + 3] < 20 || far(p, 4 * i, back) < 30)) (gone[i] = 1), next.push(i);
  };
  for (let x = 0; x < w; x++) (see(x), see(x + w * (h - 1)));
  for (let y = 0; y < h; y++) (see(y * w), see(y * w + w - 1));
  while (next.length) {
    const i = next.pop()!;
    const x = i % w;
    if (x) see(i - 1);
    if (x < w - 1) see(i + 1);
    if (i >= w) see(i - w);
    if (i < w * (h - 1)) see(i + w);
  }
  for (let i = 0; i < w * h; i++) {
    const at = 4 * i;
    if (gone[i]) {
      p[at + 3] = 0;
      continue;
    }
    // along the edge there's still some background mixed in
    const x = i % w;
    if (!((x && gone[i - 1]) || (x < w - 1 && gone[i + 1]) || gone[i - w] || gone[i + w])) continue;
    const a = Math.min(1, Math.max(0.12, (far(p, at, back) - 12) / 110));
    for (let k = 0; k < 3; k++) p[at + k] = back[k] + (p[at + k] - back[k]) / a;
    p[at + 3] *= a;
  }
}

/** Nothing to cut away, a photo for example: round corners, like a sticker. */
function round({ data: p, width: w, height: h }: ImageData) {
  const r = Math.min(w, h) * 0.09;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = Math.max(r - x - 0.5, x + 0.5 - (w - r), 0);
      const dy = Math.max(r - y - 0.5, y + 0.5 - (h - r), 0);
      if (dx && dy) p[4 * (y * w + x) + 3] *= Math.min(1, Math.max(0, r - Math.hypot(dx, dy) + 0.5));
    }
  }
}

export async function read(blob: Blob): Promise<Reel> {
  const pen = (w: number, h: number) => {
    const c = document.createElement("canvas");
    (c.width = w), (c.height = h);
    return c.getContext("2d", { willReadFrequently: true })!;
  };
  const all: ImageData[] = [];
  const ends: number[] = [];
  let desk: CanvasRenderingContext2D | null = null;
  let back: Colour | null = null;
  let whole = false;
  for await (const { img, w, h, time, of } of shots(blob)) {
    if (!desk) {
      const k = Math.min(1, (of > 1 ? SMALL : BIG) / Math.max(w, h));
      desk = pen(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
      desk.imageSmoothingQuality = "high";
    }
    const { width, height } = desk.canvas;
    desk.clearRect(0, 0, width, height);
    desk.drawImage(img, 0, 0, width, height);
    const d = desk.getImageData(0, 0, width, height);
    if (!all.length) {
      back = plain(d);
      whole = !back && [3, 4 * width - 1, d.data.length - 4 * width + 3, d.data.length - 1].every((i) => d.data[i] > 200);
    }
    if (back) cut(d, back);
    if (whole) round(d);
    all.push(d);
    ends.push((ends.at(-1) ?? 0) + time);
  }
  if (!all.length) throw new Error("there's no picture in it");

  // what all frames together need
  const { width, height } = all[0];
  let [x0, y0, x1, y1] = [width, height, 0, 0];
  for (const { data } of all) {
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 24) continue;
      const x = (i >> 2) % width;
      const y = ((i >> 2) / width) | 0;
      (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x + 1)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y + 1));
    }
  }
  if (x1 <= x0) throw new Error("it's empty");
  const [w, h] = [x1 - x0, y1 - y0];
  const cols = Math.ceil(Math.sqrt((all.length * h) / w));
  const g = pen(cols * (w + 2 * GAP), Math.ceil(all.length / cols) * (h + 2 * GAP));
  all.forEach((d, i) => g.putImageData(d, (i % cols) * (w + 2 * GAP) + GAP - x0, Math.floor(i / cols) * (h + 2 * GAP) + GAP - y0, x0, y0, w, h));
  return { sheet: g.canvas, w, h, cols, ends };
}
