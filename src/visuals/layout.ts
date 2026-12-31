import type { Corners, Rect } from "./scene";

export const NONE: Rect = { x: 0, y: 0, w: 0, h: 0, r: [0, 0, 0, 0] };

const COVERS = ".stage-art, .hero-icon, .tile .art, .track-cover, .folder-art, .look, .connect-card";
const PANELS = ".hero, .main .panel, .main .toolbar";
const WRITING = ".brand, .winbtn, .main h1, .main h2, .main .sub, .main .eyebrow, .main .desc, .main .stats, .main .muted, .main .label, .main .help, .tile .name, .tile .meta, .row .title, .row .hint, .track-album, .track-dur, .track-idx, .folder-name, .crumbs a, .crumbs b, .top-name, .stage-meta, .seek-times, .ctl, .volume .icon-btn, .range-val, .look > span, .part, .empty, .band-val, .band-hz, .notice, .upnext-head, .connect-card > *";
const CONTROLS = ".main .btn, .main .input, .seg, .chip, .pad, .slider-track, .toggle, .swatch, .meter, kbd";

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
  const all = (sel: string, max: number, find: (el: Element) => Rect[] = (el) => [box(el)]) => {
    const out: Rect[] = [];
    for (const el of rig.querySelectorAll(sel)) {
      for (const q of find(el)) {
        const r = clip(q, el);
        if (r.w <= 0 || r.h <= 0 || !inView(r)) continue;
        if (el.classList.contains("stage-art")) art = r;
        if (out.push(r) >= max) return out;
      }
    }
    return out;
  };
  const found = { main, stage: one(rig, ".stage"), dock: one(rig, ".dock-blur"), covers: all(COVERS, 60), panels: all(PANELS, 10), text: [...all(CONTROLS, 120), ...all(WRITING, 380, lines)] };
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

/** The writing in `el`, line by line, and its icons: a heading is as wide as the page, its words aren't. */
const span = document.createRange();
function lines(el: Element) {
  const edge = el.getBoundingClientRect();
  const out: Rect[] = [];
  const add = (q: DOMRect) => {
    const x = Math.max(q.x, edge.x);
    const w = Math.min(q.right, edge.right) - x; // what's too long ends in dots
    if (w < 1 || q.height < 1) return;
    const last = out[out.length - 1];
    if (last && Math.abs(last.y + last.h / 2 - q.y - q.height / 2) < 4 && x >= last.x && x < last.x + last.w + 14) last.w = Math.max(last.w, x + w - last.x);
    else out.push({ x, y: q.y, w, h: q.height, r: [0, 0, 0, 0] });
  };
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n instanceof SVGSVGElement) add(n.getBoundingClientRect());
    else if (n instanceof Text && n.data.trim()) {
      span.selectNodeContents(n);
      for (const q of span.getClientRects()) add(q);
    }
  }
  for (const q of out) q.r = q.r.map(() => Math.min(q.w, q.h) / 2) as Corners;
  return out;
}

function one(root: HTMLElement, sel: string) {
  const el = root.querySelector(sel);
  return el ? box(el) : { ...NONE };
}
