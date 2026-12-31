// Pointer effects shared by the whole UI (from umbra, made cheaper):
// - a soft spotlight that follows the cursor across glass surfaces
// - buttons that lean ("magnet") toward the cursor and spring back
// - a liquid lens that glides to whichever item in a group is hovered
// - covers that tilt toward the cursor with a moving glare
// All work happens at most once per frame, from the latest pointer event,
// and the lens only re-measures when the hovered item changes.

const SPOT = ".panel, .stage, .connect-card, .btn, .input, .seg, .chip, .menu, .modal";
// .play-btn is the big transport button in the now-playing panel.
const MAGNET = ".play-btn, .btn, .play-fab, .icon-btn, .chip";
const PULL = 0.22; // how far a button follows the cursor
const MAX = 7; // px
const LENS_GROUP = ".rows, .toolbar, .seg, .chips, .transport";
const LENS_ITEM = ".row, .btn, .seg > *, .chip, .transport > .ctl";
const TILT = ".tilt";
const TILT_DEG = 9;

let spotEl: HTMLElement | null = null;
let lensGroup: HTMLElement | null = null;
let lensItem: HTMLElement | null = null;
let magEl: HTMLElement | null = null;
let tiltEl: HTMLElement | null = null;
let pending: PointerEvent | null = null;
let raf = 0;

export function installPointerFx() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  window.addEventListener(
    "pointermove",
    (e) => {
      pending = e;
      if (!raf) raf = requestAnimationFrame(frame);
    },
    { passive: true },
  );
  // Scrolling moves items under a still cursor: let the lens catch up.
  window.addEventListener(
    "scroll",
    () => {
      lensItem = null;
    },
    { passive: true, capture: true },
  );
  document.addEventListener("pointerleave", reset);
  window.addEventListener("blur", reset);
}

function reset() {
  if (magEl) magEl.style.translate = "";
  magEl = null;
  if (lensGroup) hideLens(lensGroup);
  lensGroup = lensItem = null;
  untilt();
}

function frame() {
  raf = 0;
  const e = pending;
  pending = null;
  if (!e) return;
  const t = e.target as Element | null;
  if (!t || !t.closest) return;
  const cls = document.documentElement.classList;
  const still = cls.contains("no-motion");

  const s = cls.contains("no-spot") ? null : t.closest<HTMLElement>(SPOT);
  if (spotEl && spotEl !== s) {
    spotEl.style.removeProperty("--mx");
    spotEl.style.removeProperty("--my");
  }
  spotEl = s;
  if (s) {
    const r = s.getBoundingClientRect();
    s.style.setProperty("--mx", `${(e.clientX - r.left) | 0}px`);
    s.style.setProperty("--my", `${(e.clientY - r.top) | 0}px`);
  }

  const g = still ? null : t.closest<HTMLElement>(LENS_GROUP);
  const item = g ? t.closest<HTMLElement>(LENS_ITEM) : null;
  if (lensGroup && lensGroup !== g) hideLens(lensGroup);
  if (g && item && g.contains(item)) {
    if (item !== lensItem || g !== lensGroup) moveLens(g, item);
  } else if (g) hideLens(g);
  lensGroup = g;
  lensItem = g && item && g.contains(item) ? item : null;

  const m = cls.contains("no-magnet") || still ? null : t.closest<HTMLElement>(MAGNET);
  if (magEl && magEl !== m) magEl.style.translate = "";
  magEl = m;
  if (m && !(m as HTMLButtonElement).disabled) {
    const r = m.getBoundingClientRect();
    const dx = Math.max(-MAX, Math.min(MAX, (e.clientX - (r.left + r.width / 2)) * PULL));
    const dy = Math.max(-MAX, Math.min(MAX, (e.clientY - (r.top + r.height / 2)) * PULL));
    m.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
  }

  const tl = still ? null : t.closest<HTMLElement>(TILT);
  if (tiltEl && tiltEl !== tl) untilt();
  if (tl) {
    tiltEl = tl;
    const r = tl.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    tl.classList.add("tilting");
    tl.style.setProperty("--ry", `${((x - 0.5) * 2 * TILT_DEG).toFixed(2)}deg`);
    tl.style.setProperty("--rx", `${((0.5 - y) * 2 * TILT_DEG).toFixed(2)}deg`);
    tl.style.setProperty("--gx", `${(x * 100).toFixed(1)}%`);
    tl.style.setProperty("--gy", `${(y * 100).toFixed(1)}%`);
  }
}

function untilt() {
  if (!tiltEl) return;
  tiltEl.classList.remove("tilting");
  tiltEl.style.removeProperty("--rx");
  tiltEl.style.removeProperty("--ry");
  tiltEl = null;
}

function lensOf(g: HTMLElement) {
  let l = g.querySelector<HTMLElement>(":scope > .lens");
  if (!l) {
    l = document.createElement("div");
    l.className = "lens";
    if (getComputedStyle(g).position === "static") g.style.position = "relative";
    g.prepend(l);
  }
  return l;
}

function moveLens(g: HTMLElement, item: HTMLElement) {
  const l = lensOf(g);
  // Where the item belongs, not where it is on screen: visuals may be shaking everything.
  let x = 0;
  let y = 0;
  for (let e: HTMLElement | null = item; e && e !== g; e = e.offsetParent as HTMLElement | null) {
    x += e.offsetLeft;
    y += e.offsetTop;
  }
  const first = !l.classList.contains("on");
  // Appear in place the first time, then flow from item to item.
  if (first) l.style.transition = "none";
  l.style.transform = `translate(${x}px, ${y}px)`;
  l.style.width = `${item.offsetWidth}px`;
  l.style.height = `${item.offsetHeight}px`;
  l.style.borderRadius = getComputedStyle(item).borderRadius;
  if (first) {
    void l.offsetWidth;
    l.style.transition = "";
  }
  l.classList.add("on");
}

function hideLens(g: HTMLElement) {
  g.querySelector(":scope > .lens")?.classList.remove("on");
}
