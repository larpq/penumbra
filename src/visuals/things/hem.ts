import { beat } from "../beat";
import { Fur } from "../fur";
import { Quads, type GL } from "../gl";
import { topAt, type Scene } from "../scene";
import { sheet } from "../worlds/beast";
import type { Sheet, Thing } from "./common";

const NOBODY = new Float32Array(36);

/** The beast's fur hangs a little way over the top of every cover. */
export class Hem implements Thing {
  private fur: Fur;
  private locks: Quads;
  private field: { tex: WebGLTexture };

  constructor(private gl: GL) {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.LINEAR);
    for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
    this.fur = new Fur(gl);
    this.locks = new Quads(gl, 1500);
    this.field = { tex };
  }

  draw(c: Scene, on: number, to: Sheet) {
    const { gl, field, locks } = this;
    for (const r of c.covers) {
      if (r.w < 60 || !r.r[0]) continue; // too small, or cut off at the top
      const n = Math.round(r.w / 8);
      for (let i = 0; i < n; i++) {
        const f = (s: number) => ((Math.sin((i + 1) * 91.7 * s + r.w * 1.7 + Math.round(r.x)) * 43758.5453) % 1 + 1) % 1;
        const u = (i + 0.2 + 0.6 * f(1)) / n;
        const x = r.x + u * r.w;
        locks.add(x, topAt(r, x) - 13 - 7 * f(2), 30 + 17 * f(3), 15 + 7 * f(4), (0.5 - u) * 0.35 + (f(5) - 0.5) * 0.5, f(6), 0.35 + 0.65 * f(7), 0.95);
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, field.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, sheet.nx, sheet.ny, 0, gl.RGBA, gl.FLOAT, sheet.data);
    const { light, hot } = c.worlds.beast;
    this.fur.draw(locks, {
      uLong: on, uField: field, uQuiet: field, uEyes: NOBODY, uSize: to.size, uRes: to.res, uT: c.t % 3600, uStand: 0, uShiver: beat.hat, uQuietly: 0, uUnder: 0, uRoot: 0.4, uMask: to.mask, uBelow: 1,
      uTint: light, uHot: hot, uAlbum: c.album, uLow: beat.low, uKick: beat.glow, uDrop: 0, uPower: c.power,
    });
  }
}
