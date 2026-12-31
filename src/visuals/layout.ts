import type { Corners, Rect } from "./scene";

export const NONE: Rect = { x: 0, y: 0, w: 0, h: 0, r: [0, 0, 0, 0] };

/** Finds the parts of the app the effects hold on to. `rig` is held still while measuring. */
export function measure(rig: HTMLElement) {
  const was = rig.style.transform;
  rig.style.transform = "none";
  const main = one(rig, ".main, .connect");
  const inView = (r: Rect) => r.w > 0 && r.y < innerHeight + 40 && r.y + r.h > -40 && r.x < innerWidth && r.x + r.w > 0;
  /** what scrolls is cut off at the edge of its container */
  const clip = (r: Rect, el: Element): Rect => {
    if (!main.w || !el.closest(".main")) return r;
    const x = Math.max(r.x, main.x);
    const y = Math.max(r.y, main.y);
    const w = Math.min(r.x + r.w, main.x + main.w) - x;
    const h = Math.min(r.y + r.h, main.y + main.h) - y;
    // a cut goes straight through, so the corners it takes away aren't round any more
    const [left, top, right, bottom] = [x - r.x, y - r.y, r.x + r.w - x - w, r.y + r.h - y - h];
    const cut = [Math.max(left, top), Math.max(right, top), Math.max(right, bottom), Math.max(left, bottom)];
    return { x, y, w, h, r: r.r.map((v, i) => Math.max(0, v - cut[i])) as Corners };
  };
  let art: Rect | null = null;
  const all = (sel: string, max: number, size = box) => {
    const out: Rect[] = [];
    for (const el of rig.querySelectorAll(sel)) {
      const r = clip(size(el), el);
      if (r.w <= 0 || r.h <= 0 || !inView(r)) continue;
      if (el.classList.contains("stage-art")) art = r;
      if (out.push(r) >= max) break;
    }
    return out;
  };
  const found = {
    main,
    stage: one(rig, ".stage"),
    dock: one(rig, ".dock-blur"),
    covers: all(".stage-art, .hero-icon, .tile .art, .track-cover, .look, .connect-card", 60),
    panels: all(".hero, .main .panel, .main .toolbar", 10),
    // writing, and what is there to press
    text: all(".brand, .winbtns, .main h1, .main .sub, .main h2, .tile .name, .tile .meta, .row .title, .row .hint, .track-album, .track-dur, .top-name, .stage-title, .stage-artist, .seek-times, .setting > .grow > *, .setting > :not(.grow), .main .btn, .main .input, .seg, .look > span, .pad, .search, .empty, .chip, .band-val, .band-hz, kbd, .transport, .volume, .device, .notice, .upnext-head, .upnext-row .grow > *, .connect-card > *", 200, words),
  };
  rig.style.transform = was;
  return { ...found, art };
}

function box(el: Element): Rect {
  const b = el.getBoundingClientRect();
  const s = getComputedStyle(el);
  // what the page is zoomed by (the interface size setting) counts for the corners too
  const k = (el as HTMLElement).offsetWidth ? b.width / (el as HTMLElement).offsetWidth : 1;
  const r = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map((v) => {
    const n = parseFloat(v) || 0;
    return Math.min(v.includes("%") ? (n / 100) * b.width : n * k, b.width / 2, b.height / 2);
  }) as Corners;
  return { x: b.x, y: b.y, w: b.width, h: b.height, r };
}
/** Just around the words: a heading is as wide as the page, its writing isn't. */
const span = document.createRange();
function words(el: Element): Rect {
  const b = box(el);
  span.selectNodeContents(el);
  const t = span.getBoundingClientRect();
  if (!t.width) return b;
  const x = Math.max(b.x, t.x);
  const y = Math.max(b.y, t.y);
  return { ...b, x, y, w: Math.min(b.x + b.w, t.right) - x, h: Math.min(b.y + b.h, t.bottom) - y };
}
function one(root: HTMLElement, sel: string) {
  const el = root.querySelector(sel);
  return el ? box(el) : { ...NONE };
}
