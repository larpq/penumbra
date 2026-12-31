import type { Rect, Scene } from "./scene";

/** Finds room between the covers and the writing, so nothing hangs behind something it should be seen next to. */
export type Block = { x: number; y: number; w: number; h: number; k: number };

export const blocks = (c: Scene): Block[] => [
  ...c.covers.map((r) => ({ ...r, k: 1 })),
  ...c.text.map((r) => ({ x: r.x - 6, y: r.y - 4, w: r.w + 12, h: r.h + 8, k: 1.4 })),
  ...[c.stage, c.dock].filter((r) => r.w).map((r) => ({ ...r, k: 0.55 })),
];

/** How much of a box is hidden, or in the way of writing. */
export function hidden(x: number, y: number, w: number, h: number, list: Block[]) {
  let sum = 0;
  for (const b of list) {
    const ox = Math.min(x + w, b.x + b.w) - Math.max(x, b.x);
    if (ox <= 0) continue;
    const oy = Math.min(y + h, b.y + b.h) - Math.max(y, b.y);
    if (oy > 0) sum += ox * oy * b.k;
  }
  return sum / (w * h);
}

/** The best of a few tries: the one whose spots, each `r` big, get in the way the least. */
export function clearest<P>(list: Block[], r: number, any: () => P, spots: (p: P) => { x: number; y: number }[], tries = 7) {
  let best = any();
  let least = Infinity;
  for (let i = 0, p = best; i < tries && least > 0.02; i++, p = any()) {
    const m = spots(p).reduce((s, q) => s + hidden(q.x - r, q.y - r, r * 2, r * 2, list), 0);
    if (m < least) (least = m), (best = p);
  }
  return best;
}

/** Changes when the page does, not while it scrolls. */
export const pageKey = (c: Scene) => `${c.w}x${c.h},${c.main.w | 0},${c.stage.x | 0},${c.covers.length},${c.text.length},${c.panels.length},${firstRow(c.covers)}`;
const firstRow = (l: Rect[]) => (l.length ? `${l[0].x | 0},${l[0].w | 0}` : "");
