import type { Look } from "./scene";

export type WorldId = "seal" | "foil" | "bells" | "beast";
export type LookId = "off" | "hexxed" | "blood" | "bells" | "beast";

/** Colours are linear light, not hex. These are each look's own; dye.ts makes the others. */
export const LOOKS: Record<Exclude<LookId, "off">, Look> = {
  hexxed: { world: "seal", hue: 357, light: [0.86, 0.013, 0.01], hot: [1, 0.16, 0.03], deep: [0.024, 0.0004, 0.0008], thin: [0.36, 0.0016, 0.004], metal: 0, liquid: 1, damage: 1, sparks: 1, grain: 0.07, vignette: 0.5 },
  blood: { world: "foil", hue: 352, light: [0.82, 0.01, 0.018], hot: [1, 0.16, 0.12], deep: [0.028, 0.0004, 0.0008], thin: [0.4, 0.002, 0.005], metal: 0, liquid: 1, damage: 0.75, sparks: 0.5, grain: 0.06, vignette: 0.42 },
  bells: { world: "bells", hue: 96, light: [0.16, 0.86, 0.02], hot: [0.66, 1, 0.3], deep: [0.02, 0.05, 0.004], thin: [0.75, 1, 0.7], metal: 1, liquid: 0.55, damage: 0.2, sparks: 0.6, grain: 0.05, vignette: 0.4 },
  beast: { world: "beast", hue: 268, eyes: 166, light: [0.2, 0.035, 0.86], hot: [0.8, 1, 0.1], deep: [0.012, 0.03, 0.001], thin: [0.3, 0.62, 0.02], metal: 0, liquid: 0.35, damage: 1, sparks: 0, grain: 0.05, vignette: 0.45 },
};
