import type { Look } from "./scene";

export type WorldId = "seal" | "foil" | "bells" | "film";
export type LookId = "off" | "hexxed" | "blood" | "bells" | "film";

/** The app's accent while a look is on. Film leaves it to the cover. */
export const LOOK_HUE: Partial<Record<LookId, number>> = { hexxed: 357, blood: 352, bells: 96 };

/** Colours are linear light, not hex. */
export const LOOKS: Record<Exclude<LookId, "off">, Look> = {
  hexxed: { world: "seal", light: [0.86, 0.013, 0.01], deep: [0.024, 0.0004, 0.0008], thin: [0.36, 0.0016, 0.004], metal: 0, liquid: 1, damage: 1, sparks: 1, grain: 0.07, vignette: 0.5, leaks: 0 },
  blood: { world: "foil", light: [0.82, 0.01, 0.018], deep: [0.028, 0.0004, 0.0008], thin: [0.4, 0.002, 0.005], metal: 0, liquid: 1, damage: 0.75, sparks: 0.5, grain: 0.06, vignette: 0.42, leaks: 0 },
  bells: { world: "bells", light: [0.16, 0.86, 0.02], deep: [0.02, 0.05, 0.004], thin: [0.75, 1, 0.7], metal: 1, liquid: 0.55, damage: 0.2, sparks: 0.6, grain: 0.05, vignette: 0.4, leaks: 0 },
  film: { world: "film", light: [0.9, 0.34, 0.1], deep: [0, 0, 0], thin: [0, 0, 0], metal: 0, liquid: 0, damage: 0, sparks: 0.25, grain: 0.1, vignette: 0.5, leaks: 1 },
};
