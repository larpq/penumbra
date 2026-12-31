/**
 * A real liquid, solved in two dimensions the way films do it (FLIP): thousands
 * of drops carry the motion, a grid makes sure none of them squeeze together.
 * Covers and the dock are solid, round corners and all, the window is the glass
 * it sloshes in.
 * No page or worker code in here, so it can be tested on its own.
 */

/** The last four: how round the corners are, from the top left clockwise. */
export type Box = [x: number, y: number, w: number, h: number, tl: number, tr: number, br: number, bl: number];
export type Push = { x: number; y: number; r: number; vx: number; vy: number };

const AIR = 0;
const LIQUID = 1;
const SOLID = 2;

export class Flip {
  n = 0;
  readonly x: Float32Array;
  readonly y: Float32Array;
  /** a number of its own for every drop, so they can differ in size */
  readonly seed: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  private nx: number;
  private ny: number;
  private u: Float32Array;
  private v: Float32Array;
  private pu: Float32Array;
  private pv: Float32Array;
  private wu: Float32Array;
  private wv: Float32Array;
  private kind: Uint8Array;
  private wall: Uint8Array;
  /** how much of every cell's left and top edge is open: 1 = all of it, 0 = wall */
  private au: Float32Array;
  private av: Float32Array;
  private far: Float32Array;
  private dens: Float32Array;
  private start: Int32Array;
  private sorted: Int32Array;
  private boxes: Box[] = [];
  /** distance drops keep from each other */
  readonly gap: number;

  /** w and h in pixels; cell: size of the grid's squares; max: most drops at once */
  constructor(readonly w: number, readonly h: number, readonly cell: number, readonly max: number) {
    this.nx = Math.ceil(w / cell) + 2;
    this.ny = Math.ceil(h / cell) + 2;
    this.gap = cell * 0.52;
    const c = this.nx * this.ny;
    const f = () => new Float32Array(c);
    this.x = new Float32Array(max);
    this.y = new Float32Array(max);
    this.seed = new Float32Array(max);
    this.vx = new Float32Array(max);
    this.vy = new Float32Array(max);
    this.au = f(); this.av = f(); this.far = new Float32Array((this.nx + 1) * (this.ny + 1));
    this.u = f(); this.v = f(); this.pu = f(); this.pv = f(); this.wu = f(); this.wv = f(); this.dens = f();
    this.kind = new Uint8Array(c);
    this.wall = new Uint8Array(c);
    this.start = new Int32Array(c + 1);
    this.sorted = new Int32Array(max);
    this.solids([]);
  }

  /** What the liquid can't go through. The grid has one extra row of wall all around; the top is open. */
  solids(boxes: Box[]) {
    const { nx, ny, cell, wall, au, av, far } = this;
    this.boxes = boxes;
    // how far every crossing of the grid is from the nearest shape, less than zero inside
    far.fill(1e3);
    const row = nx + 1;
    for (const b of boxes) {
      const i0 = Math.max(0, Math.floor(b[0] / cell)), i1 = Math.min(nx, Math.ceil((b[0] + b[2]) / cell) + 2);
      const j0 = Math.max(0, Math.floor(b[1] / cell)), j1 = Math.min(ny, Math.ceil((b[1] + b[3]) / cell) + 2);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) far[j * row + i] = Math.min(far[j * row + i], away(b, (i - 1) * cell, (j - 1) * cell));
    }
    // edges a round corner cuts through stay partly open, so the liquid follows the curve and not a staircase
    const open = (a: number, b: number) => (a >= 0 && b >= 0 ? 1 : a <= 0 && b <= 0 ? 0 : Math.max(a, b) / Math.abs(a - b));
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const o = j * nx + i;
        const n = j * row + i;
        au[o] = i <= 1 || i === nx - 1 || j === ny - 1 ? 0 : open(far[n], far[n + row]);
        av[o] = j === 0 || j === ny - 1 || i === 0 || i === nx - 1 ? 0 : open(far[n], far[n + 1]);
      }
    }
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const o = j * nx + i;
        wall[o] = +(i === 0 || i === nx - 1 || j === ny - 1 || (j > 0 && au[o] + au[o + 1] + av[o] + av[o + nx] === 0));
      }
  }

  add(x: number, y: number, vx: number, vy: number) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.x[i] = x; this.y[i] = y; this.vx[i] = vx; this.vy[i] = vy; this.seed[i] = Math.random();
  }

  private drop(i: number) {
    const l = --this.n;
    this.x[i] = this.x[l]; this.y[i] = this.y[l]; this.vx[i] = this.vx[l]; this.vy[i] = this.vy[l]; this.seed[i] = this.seed[l];
  }

  /** Lets some of it run out through the floor. */
  drain(count: number) {
    const floor = this.h - this.cell * 1.5;
    for (let i = this.n - 1; i >= 0 && count > 0; i--) if (this.y[i] > floor && Math.random() < 0.3) this.drop(i), count--;
    for (let i = this.n - 1; i >= 0; i--) if (!(this.y[i] < this.h * 2 && this.y[i] > -this.h * 2)) this.drop(i);
  }

  /** Throws what is near a point. */
  blow(x: number, y: number, r: number, vx: number, vy: number) {
    for (let i = 0; i < this.n; i++) {
      const dx = (this.x[i] - x) / r;
      const dy = (this.y[i] - y) / r;
      const d = dx * dx + dy * dy;
      if (d > 4) continue;
      const k = Math.exp(-d * 1.6);
      this.vx[i] += vx * k;
      this.vy[i] += vy * k;
    }
  }

  /** The window itself moved: what's inside wants to stay where it was. */
  shove(vx: number, vy: number) {
    for (let i = 0; i < this.n; i++) (this.vx[i] += vx), (this.vy[i] += vy);
  }

  step(dt: number, gx: number, gy: number, push: Push | null) {
    const parts = Math.max(1, Math.ceil(dt / 0.0085));
    for (let s = 0; s < parts; s++) this.part(dt / parts, gx, gy, push);
  }

  private part(dt: number, gx: number, gy: number, push: Push | null) {
    const { n, x, y, vx, vy, cell } = this;
    const fast = (cell * 2.2) / dt;
    for (let i = 0; i < n; i++) {
      let a = vx[i] + gx * dt;
      let b = vy[i] + gy * dt;
      a = a > fast ? fast : a < -fast ? -fast : a;
      b = b > fast ? fast : b < -fast ? -fast : b;
      vx[i] = a; vy[i] = b;
      x[i] += a * dt; y[i] += b * dt;
    }
    this.spread();
    this.collide(push, dt);
    this.toGrid();
    this.solve();
    this.fromGrid();
  }

  /** Drops that got too close move apart, so the volume holds. */
  private spread() {
    const { n, x, y, cell, nx, ny, start, sorted, gap } = this;
    const at = (i: number) => {
      const a = Math.min(nx - 1, Math.max(0, (x[i] / cell + 1) | 0));
      const b = Math.min(ny - 1, Math.max(0, (y[i] / cell + 1) | 0));
      return b * nx + a;
    };
    start.fill(0);
    for (let i = 0; i < n; i++) start[at(i)]++;
    let sum = 0;
    const c = nx * ny;
    for (let i = 0; i < c; i++) (sum += start[i]), (start[i] = sum);
    start[c] = sum;
    for (let i = n - 1; i >= 0; i--) sorted[--start[at(i)]] = i;
    const g2 = gap * gap;
    for (let i = 0; i < n; i++) {
      let px = x[i];
      let py = y[i];
      const ci = (px / cell + 1) | 0;
      const cj = (py / cell + 1) | 0;
      const i0 = Math.max(ci - 1, 0), i1 = Math.min(ci + 1, nx - 1), j0 = Math.max(cj - 1, 0), j1 = Math.min(cj + 1, ny - 1);
      for (let j = j0; j <= j1; j++) {
        if (i1 < i0) break;
        const from = start[j * nx + i0];
        const to = start[j * nx + i1 + 1];
        for (let k = from; k < to; k++) {
          const q = sorted[k];
          if (q <= i) continue;
          const dx = x[q] - px;
          const dy = y[q] - py;
          const d2 = dx * dx + dy * dy;
          if (d2 > g2 || d2 === 0) continue;
          const d = Math.sqrt(d2);
          const s = (0.5 * (gap - d)) / d;
          px -= dx * s; py -= dy * s;
          x[q] += dx * s; y[q] += dy * s;
        }
      }
      x[i] = px; y[i] = py;
    }
  }

  private collide(push: Push | null, dt: number) {
    const { n, x, y, vx, vy, w, h, boxes, gap } = this;
    const e = gap * 0.5;
    const near = gap * 1.6;
    const cling = 1000 * dt; // it sticks to what it runs over a little, so it goes around corners and down the side
    for (let i = 0; i < n; i++) {
      let px = x[i];
      let py = y[i];
      for (let k = 0; k < boxes.length; k++) {
        const b = boxes[k];
        const hx = b[2] / 2;
        const hy = b[3] / 2;
        const dx = px - b[0] - hx;
        const dy = py - b[1] - hy;
        const ax = dx < 0 ? -dx : dx;
        const ay = dy < 0 ? -dy : dy;
        if (ax >= hx + near || ay >= hy + near) continue;
        const r = dy < 0 ? (dx < 0 ? b[4] : b[5]) : dx < 0 ? b[7] : b[6];
        const qx = ax - hx + r;
        const qy = ay - hy + r;
        // the way out, and how far it is
        let ux = 0;
        let uy = 0;
        let d: number;
        if (qx > 0 && qy > 0) {
          const l = Math.sqrt(qx * qx + qy * qy);
          d = l - r;
          ux = qx / l;
          uy = qy / l;
        } else if (qx > qy) (d = ax - hx), (ux = 1);
        else (d = ay - hy), (uy = 1);
        if (d >= near) continue;
        if (dx < 0) ux = -ux;
        if (dy < 0) uy = -uy;
        if (d >= e) {
          vx[i] -= ux * cling;
          vy[i] -= uy * cling;
          continue;
        }
        px += ux * (e - d);
        py += uy * (e - d);
        const into = vx[i] * ux + vy[i] * uy;
        if (into < 0) (vx[i] -= into * ux), (vy[i] -= into * uy);
      }
      if (push) {
        const dx = px - push.x;
        const dy = py - push.y;
        const d = Math.hypot(dx, dy);
        if (d < push.r && d > 0) {
          px = push.x + (dx / d) * push.r;
          py = push.y + (dy / d) * push.r;
          vx[i] = push.vx; vy[i] = push.vy;
        }
      }
      if (px < e) (px = e), vx[i] < 0 && (vx[i] = 0);
      if (px > w - e) (px = w - e), vx[i] > 0 && (vx[i] = 0);
      if (py > h - e) (py = h - e), vy[i] > 0 && (vy[i] = 0);
      x[i] = px; y[i] = py;
    }
  }

  // u sits on the left edge of a cell, v on its top edge

  private toGrid() {
    const { n, x, y, vx, vy, cell, nx, ny, u, v, wu, wv, kind, wall, dens, pu, pv, au, av } = this;
    u.fill(0); v.fill(0); wu.fill(0); wv.fill(0); dens.fill(0);
    const c = nx * ny;
    for (let i = 0; i < c; i++) kind[i] = wall[i] ? SOLID : AIR;
    const inv = 1 / cell;
    const mx = nx - 1.001;
    const my = ny - 1.001;
    for (let i = 0; i < n; i++) {
      const px = Math.min(mx, Math.max(0.5, x[i] * inv + 1));
      const py = Math.min(my, Math.max(0.5, y[i] * inv + 1));
      const cc = (py | 0) * nx + (px | 0);
      if (kind[cc] === AIR) kind[cc] = LIQUID;
      // sideways speed
      let a = px | 0;
      let q = py - 0.5;
      let b = q | 0;
      let fx = px - a;
      let fy = q - b;
      let o = b * nx + a;
      let w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
      const s = vx[i];
      u[o] += s * w0; u[o + 1] += s * w1; u[o + nx] += s * w2; u[o + nx + 1] += s * w3;
      wu[o] += w0; wu[o + 1] += w1; wu[o + nx] += w2; wu[o + nx + 1] += w3;
      // up and down
      q = px - 0.5;
      a = q | 0;
      b = py | 0;
      fx = q - a;
      fy = py - b;
      o = b * nx + a;
      w0 = (1 - fx) * (1 - fy); w1 = fx * (1 - fy); w2 = (1 - fx) * fy; w3 = fx * fy;
      const t = vy[i];
      v[o] += t * w0; v[o + 1] += t * w1; v[o + nx] += t * w2; v[o + nx + 1] += t * w3;
      wv[o] += w0; wv[o + 1] += w1; wv[o + nx] += w2; wv[o + nx + 1] += w3;
      // how crowded it is
      const qy = py - 0.5;
      b = qy | 0;
      fy = qy - b;
      o = b * nx + a;
      dens[o] += (1 - fx) * (1 - fy); dens[o + 1] += fx * (1 - fy); dens[o + nx] += (1 - fx) * fy; dens[o + nx + 1] += fx * fy;
    }
    for (let i = 0; i < c; i++) {
      u[i] = wu[i] > 0 && au[i] > 0 ? u[i] / wu[i] : 0;
      v[i] = wv[i] > 0 && av[i] > 0 ? v[i] / wv[i] : 0;
    }
    pu.set(u);
    pv.set(v);
  }

  /** Nothing may flow in faster than it flows out. */
  private solve() {
    const { nx, ny, u, v, kind, au, av, dens } = this;
    const rest = 3.6; // drops per full cell
    for (let it = 0; it < 26; it++) {
      for (let j = 1; j < ny - 1; j++) {
        for (let o = j * nx + 1, e = o + nx - 2; o < e; o++) {
          if (kind[o] !== LIQUID) continue;
          const l = au[o], r = au[o + 1], t = av[o], b = av[o + nx];
          const s = l + r + t + b;
          if (s < 0.02) continue;
          let d = u[o + 1] * r - u[o] * l + v[o + nx] * b - v[o] * t;
          const crowd = dens[o] - rest;
          if (crowd > 0) d -= crowd * 38;
          const p = (-d / s) * 1.88;
          if (l > 0) u[o] -= p;
          if (r > 0) u[o + 1] += p;
          if (t > 0) v[o] -= p;
          if (b > 0) v[o + nx] += p;
        }
      }
    }
  }

  private fromGrid() {
    const { n, x, y, vx, vy, cell, nx, ny, u, v, pu, pv, kind } = this;
    const inv = 1 / cell;
    const mx = nx - 1.001;
    const my = ny - 1.001;
    const keep = 0.95; // how lively: 1 never calms down
    for (let i = 0; i < n; i++) {
      const px = Math.min(mx, Math.max(0.5, x[i] * inv + 1));
      const py = Math.min(my, Math.max(0.5, y[i] * inv + 1));
      let a = px | 0;
      let q = py - 0.5;
      let b = q | 0;
      let fx = px - a;
      let fy = q - b;
      let o = b * nx + a;
      // only edges that touch liquid know anything
      let k0 = +(kind[o] !== AIR || kind[o - 1] !== AIR) * (1 - fx) * (1 - fy), k1 = +(kind[o + 1] !== AIR || kind[o] !== AIR) * fx * (1 - fy);
      let k2 = +(kind[o + nx] !== AIR || kind[o + nx - 1] !== AIR) * (1 - fx) * fy, k3 = +(kind[o + nx + 1] !== AIR || kind[o + nx] !== AIR) * fx * fy;
      let k = k0 + k1 + k2 + k3;
      if (k > 0) {
        const now = (u[o] * k0 + u[o + 1] * k1 + u[o + nx] * k2 + u[o + nx + 1] * k3) / k;
        const was = (pu[o] * k0 + pu[o + 1] * k1 + pu[o + nx] * k2 + pu[o + nx + 1] * k3) / k;
        vx[i] = now + (vx[i] - was) * keep;
      }
      q = px - 0.5;
      a = q | 0;
      b = py | 0;
      fx = q - a;
      fy = py - b;
      o = b * nx + a;
      const up = o - nx < 0 ? 0 : nx;
      k0 = +(kind[o] !== AIR || kind[o - up] !== AIR) * (1 - fx) * (1 - fy); k1 = +(kind[o + 1] !== AIR || kind[o + 1 - up] !== AIR) * fx * (1 - fy);
      k2 = +(kind[o + nx] !== AIR || kind[o] !== AIR) * (1 - fx) * fy; k3 = +(kind[o + nx + 1] !== AIR || kind[o + 1] !== AIR) * fx * fy;
      k = k0 + k1 + k2 + k3;
      if (k > 0) {
        const now = (v[o] * k0 + v[o + 1] * k1 + v[o + nx] * k2 + v[o + nx + 1] * k3) / k;
        const was = (pv[o] * k0 + pv[o + 1] * k1 + pv[o + nx] * k2 + pv[o + nx + 1] * k3) / k;
        vy[i] = now + (vy[i] - was) * keep;
      }
    }
  }
}

/** How far a point is from a shape with round corners; less than zero inside. */
function away(b: Box, x: number, y: number) {
  const dx = x - b[0] - b[2] / 2;
  const dy = y - b[1] - b[3] / 2;
  const r = dy < 0 ? (dx < 0 ? b[4] : b[5]) : dx < 0 ? b[7] : b[6];
  const qx = Math.abs(dx) - b[2] / 2 + r;
  const qy = Math.abs(dy) - b[3] / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
