// Turns the accent setting and the current cover into --tint (vivid, for
// glows and the active dock tile) and --tint-deep (dark, for the dock body).
import type { Art } from "./art";
import { settings, type Accent } from "./settings";
import { createStore } from "./store";
import { css, light, type Ink } from "./visuals/dye";
import { plain, type LookId } from "./visuals/looks";

const FIXED: Record<Exclude<Accent, "album" | "mono">, number> = { ice: 200, violet: 258, rose: 340, mint: 155, amber: 38 };
export const SWATCHES: [Accent, string][] = [
  ["album", "conic-gradient(#ff6b6b, #ffd36b, #6bffb0, #6bb5ff, #c46bff, #ff6b6b)"],
  ["mono", "#f2f2f2"],
  ...Object.entries(FIXED).map(([k, h]) => [k as Accent, `hsl(${h} 85% 68%)`] as [Accent, string]),
];

let lastArt: Art | null = null;
/** The cover's colour for the visuals, whatever the accent is set to. Known, but no ink: a cover without colour. */
export const cover = createStore<{ ink: Ink | null; known: boolean }>({ ink: null, known: false });

/** The colour that replaces a look's own one, if any. */
export function lookInk(look: LookId = settings.get().look): Ink | null {
  const { look_dye, look_ink, look_parts } = settings.get();
  if (look === "off") return null;
  const by = look_dye[look] ?? "own";
  if (by === "pick") return look_ink[look] ?? { h: plain(look, look_parts).hue, tone: 0 };
  const { ink, known } = cover.get();
  return by === "cover" && known ? ink ?? { h: 0, tone: 0.8 } : null;
}

export function applyColours(art?: Art | null) {
  if (art !== undefined) {
    lastArt = art;
    const was = cover.get();
    const ink = art?.ink ?? null;
    if (was.ink?.h !== ink?.h || was.ink?.tone !== ink?.tone || was.known !== !!art?.read) cover.set({ ink, known: !!art?.read });
  }
  const { accent, strength: k, eco, look, look_parts } = settings.get();
  const on = eco || look === "off" ? null : plain(look, look_parts); // a look brings its colour along unless an accent is picked
  const ink = on && (lookInk() ?? { h: on.hue, tone: 0 });
  const root = document.documentElement.style;
  if (on) root.setProperty("--look", css(lookInk() ? light(ink!) : on.light));
  let hue: number | null = null;
  let deep: { h: number; s: number } | null = null;
  let sat = 85;
  if (accent === "album") {
    hue = ink ? ink.h : lastArt?.hue ?? null;
    deep = ink ? { h: ink.h, s: 0.5 * (1 - Math.max(0, ink.tone)) } : lastArt?.deep ?? null;
    if (ink) sat *= 1 - Math.max(0, ink.tone);
  } else if (accent !== "mono") {
    hue = FIXED[accent];
    deep = { h: hue, s: 0.45 };
  }
  if (hue === null || k <= 0) root.removeProperty("--tint");
  // Strength fades saturation toward umbra's white.
  else root.setProperty("--tint", `hsl(${hue} ${Math.round(sat * k)}% ${Math.round(68 + (1 - k) * 22)}%)`);
  if (!deep || k <= 0 || eco) root.removeProperty("--tint-deep");
  else root.setProperty("--tint-deep", `hsl(${deep.h} ${Math.round(deep.s * k * 100)}% 11%)`);
}

settings.sub(() => applyColours());
