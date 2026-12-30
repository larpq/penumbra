// Turns the accent setting and the current cover into --tint (vivid, for
// glows and the active dock tile) and --tint-deep (dark, for the dock body).
import type { Art } from "./art";
import { settings, type Accent } from "./settings";
import { createStore } from "./store";
import { LOOK_HUE } from "./visuals/looks";

const FIXED: Record<Exclude<Accent, "album" | "mono">, number> = { ice: 200, violet: 258, rose: 340, mint: 155, amber: 38 };
export const SWATCHES: [Accent, string][] = [
  ["album", "conic-gradient(#ff6b6b, #ffd36b, #6bffb0, #6bb5ff, #c46bff, #ff6b6b)"],
  ["mono", "#f2f2f2"],
  ...Object.entries(FIXED).map(([k, h]) => [k as Accent, `hsl(${h} 85% 68%)`] as [Accent, string]),
];

let lastArt: Art | null = null;
/** The cover's vivid colour for the visuals, whatever the accent is set to. */
export const cover = createStore<{ hue: number | null }>({ hue: null });

export function applyColours(art?: Art | null) {
  if (art !== undefined) {
    lastArt = art;
    if (cover.get().hue !== (art?.hue ?? null)) cover.set({ hue: art?.hue ?? null });
  }
  const { accent, strength: k, eco, look } = settings.get();
  const own = eco ? undefined : LOOK_HUE[look]; // a look brings its own colour unless one is picked
  const root = document.documentElement.style;
  let hue: number | null = null;
  let deep: { h: number; s: number } | null = null;
  if (accent === "album") {
    hue = own ?? lastArt?.hue ?? null;
    deep = own === undefined ? lastArt?.deep ?? null : { h: own, s: 0.5 };
  } else if (accent !== "mono") {
    hue = FIXED[accent];
    deep = { h: hue, s: 0.45 };
  }
  if (hue === null || k <= 0) root.removeProperty("--tint");
  // Strength fades saturation toward umbra's white.
  else root.setProperty("--tint", `hsl(${hue} ${Math.round(85 * k)}% ${Math.round(68 + (1 - k) * 22)}%)`);
  if (!deep || k <= 0 || eco) root.removeProperty("--tint-deep");
  else root.setProperty("--tint-deep", `hsl(${deep.h} ${Math.round(deep.s * k * 100)}% 11%)`);
}

settings.sub(() => applyColours());
