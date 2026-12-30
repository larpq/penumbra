import type { Rect } from "./scene";

const NONE: Rect = { x: 0, y: 0, w: 0, h: 0, r: 0 };

/** Finds the parts of the app the effects hold on to. `rig` is held still while measuring. */
export function measure(rig: HTMLElement) {
  const was = rig.style.transform;
  rig.style.transform = "none";
  const main = one(rig, ".main");
  const inView = (r: Rect) => r.w > 0 && r.y < innerHeight + 40 && r.y + r.h > -40 && r.x < innerWidth && r.x + r.w > 0;
  /** what scrolls is cut off at the edge of its container */
  const clip = (r: Rect, el: Element): Rect => {
    if (!main.w || !el.closest(".main")) return r;
    const x = Math.max(r.x, main.x);
    const y = Math.max(r.y, main.y);
    return { ...r, x, y, w: Math.min(r.x + r.w, main.x + main.w) - x, h: Math.min(r.y + r.h, main.y + main.h) - y };
  };
  const all = (sel: string, max: number) => {
    const out: Rect[] = [];
    for (const el of rig.querySelectorAll(sel)) {
      const r = clip(box(el), el);
      if (r.h > 0 && inView(r) && out.push(r) >= max) break;
    }
    return out;
  };
  const found = {
    main,
    stage: one(rig, ".stage"),
    dock: one(rig, ".dock-blur"),
    covers: all(".stage-art, .hero-icon, .tile .art, .track-cover", 60),
    panels: all(".hero, .main .panel, .main .toolbar", 10),
    text: all(".main h1, .main .sub, .main h2, .tile .name, .tile .meta, .row .title, .row .hint, .track-album, .track-dur, .stage-title, .stage-artist, .seek-times, .setting .grow > *, .page-head .seg, .transport, .volume, .device", 160),
  };
  rig.style.transform = was;
  return found;
}

function box(el: Element): Rect {
  const b = el.getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height, r: Math.min(b.width / 2, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0) };
}
function one(root: HTMLElement, sel: string) {
  const el = root.querySelector(sel);
  return el ? box(el) : NONE;
}
