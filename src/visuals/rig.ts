import type { Hit } from "./beat";
import { rnd, type Rect, type Scene } from "./scene";

/** A value that gets knocked and swings back. `hz`: how fast, `give`: 1 = no swinging. */
export class Spring {
  x = 0;
  v = 0;
  constructor(private hz: number, private give: number) {}
  /** `to`: where it comes to rest. */
  step(dt: number, to = 0) {
    const w = this.hz * Math.PI * 2;
    for (let i = 0; i < 4; i++) {
      this.v += (w * w * (to - this.x) - 2 * this.give * w * this.v) * (dt / 4);
      this.x += this.v * (dt / 4);
    }
  }
  /** Knock it so that it swings out about this far. */
  hit(to: number) {
    this.v += to * this.hz * Math.PI * 2 * 1.5;
  }
  get still() {
    return Math.abs(this.x) < 1e-3 && Math.abs(this.v) < 1e-2;
  }
}

/**
 * Hits move the whole app like a camera getting punched. Every part swings at
 * its own speed, so one move is still settling when the next begins.
 */
export class Rig {
  private s = {
    x: new Spring(8.5, 0.34), y: new Spring(8, 0.36), z: new Spring(9, 0.42), roll: new Spring(6.5, 0.32), tip: new Spring(5.5, 0.4), turn: new Spring(5, 0.4),
    artY: new Spring(4.6, 0.3), artR: new Spring(3.8, 0.26), artZ: new Spring(5.6, 0.36), headX: new Spring(3.6, 0.3), headY: new Spring(4.4, 0.34), dockY: new Spring(3.4, 0.28), dockR: new Spring(2.8, 0.26),
  };
  private rough = 0;
  private tear = 0;
  private copy = 0; // seconds left of the negative
  private rest_ = 0; // until the next one may come
  private parts: { art: HTMLElement | null; dock: HTMLElement | null; heads: HTMLElement[] } = { art: null, dock: null, heads: [] };
  /** where the cover and the dock are when nothing pushes them, so what lies on them can go along */
  private homes: { r: Rect; y: number; x: number; w: number; h: number }[] = [];
  private resting = true;
  private filter: { shift: SVGElement[]; slice: SVGElement; map: SVGElement };

  constructor(private el: HTMLElement, defs: HTMLElement) {
    // red and blue pulled apart, and the picture torn into strips
    defs.insertAdjacentHTML("beforeend", `<svg width="0" height="0" aria-hidden="true"><filter id="fx-tear" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0 .028" numOctaves="2" seed="1" result="n"/><feColorMatrix in="n" type="matrix" values="2.6 0 0 0 -.8  0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 1" result="wave"/>
      <feComponentTransfer in="wave" result="strips"><feFuncR type="discrete" tableValues="0 .25 .44 .5 .5 .5 .56 .75 1"/></feComponentTransfer>
      <feDisplacementMap in="SourceGraphic" in2="strips" scale="0" xChannelSelector="R" yChannelSelector="G" result="torn"/>
      <feColorMatrix in="torn" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r"/><feOffset in="r" dx="0" result="r2"/>
      <feColorMatrix in="torn" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" result="gb"/><feOffset in="gb" dx="0" result="gb2"/>
      <feBlend in="r2" in2="gb2" mode="screen"/></filter></svg>`);
    const f = defs.querySelector("#fx-tear")!;
    this.filter = { shift: [...f.querySelectorAll("feOffset")] as SVGElement[], slice: f.querySelector("feTurbulence")!, map: f.querySelector("feDisplacementMap")! };
  }

  /** The page changed: look up the parts that swing on their own. */
  find(c: Scene) {
    this.homes = [c.art, c.dock].map((r) => (r ? { r, x: r.x, y: r.y, w: r.w, h: r.h } : null!));
    this.parts = {
      art: this.el.querySelector(".stage-art"),
      dock: this.el.querySelector(".dock-anchor"),
      heads: [...this.el.querySelectorAll<HTMLElement>(".main h1, .main .page-head .sub, .brand, .stage-title")],
    };
  }

  hit(what: Hit, k: number, may: { shake: boolean; tear: boolean; negative: boolean }) {
    const { s } = this;
    const way = Math.random() < 0.5 ? -1 : 1;
    if (may.tear && what === "clap" && k > 0.42) this.tear = Math.max(this.tear, 0.5 * k);
    if (may.tear && what === "drop") this.tear = 1.3 * k;
    if (may.negative && this.rest_ <= 0 && (what === "drop" || (what === "clap" && k > 0.5))) (this.copy = what === "drop" ? 0.085 : 0.035), (this.rest_ = 0.5);
    if (!may.shake) return;
    if (what === "kick") {
      s.y.hit(7 * k); s.z.hit(0.013 * k); s.x.hit(rnd(-4, 4) * k); s.roll.hit(rnd(0.12, 0.4) * way * k); s.tip.hit(-0.9 * k);
      s.artY.hit(6 * k); s.artZ.hit(0.03 * k); s.headY.hit(7 * k); s.dockY.hit(9 * k); s.dockR.hit(1.1 * way * k);
      this.rough = Math.max(this.rough, k);
    } else if (what === "clap") {
      s.x.hit(10 * way * k); s.roll.hit(-0.42 * way * k); s.turn.hit(1.3 * way * k); s.z.hit(0.006 * k);
      s.artR.hit(1.9 * way * k); s.headX.hit(14 * way * k); s.dockR.hit(-1.3 * way * k);
      this.rough = Math.max(this.rough, k * 0.8);
    } else if (what === "drop") {
      s.z.hit(0.075 * k); s.y.hit(20 * k); s.roll.hit(1.5 * way * k); s.tip.hit(-2.6 * k); s.turn.hit(2 * way * k);
      s.artZ.hit(0.1 * k); s.artR.hit(3.6 * way * k); s.headY.hit(18 * k); s.dockY.hit(22 * k);
      this.rough = 1.9 * k;
    }
  }

  step(dt: number) {
    const { s, parts } = this;
    this.rough *= Math.exp(-dt / 0.06);
    this.tear = Math.max(0, this.tear * Math.exp(-dt / 0.055) - dt * 0.4);
    this.rest_ -= dt;
    let still = this.rough < 0.02 && this.tear < 0.05 && this.copy <= 0;
    for (const q of Object.values(s)) {
      q.step(dt);
      still &&= q.still;
    }
    if (still) return this.resting || this.rest();
    this.resting = false;
    const j = () => (Math.random() - 0.5) * 5 * this.rough;
    const n = (v: number, d = 2) => v.toFixed(d);
    this.el.style.transform = `perspective(1400px) translate3d(${n(s.x.x + j())}px,${n(s.y.x + j())}px,0) rotateX(${n(s.tip.x, 3)}deg) rotateY(${n(s.turn.x, 3)}deg) rotate(${n(s.roll.x + j() * 0.05, 3)}deg) scale(${n(1 + s.z.x, 4)})`;
    if (parts.art) {
      parts.art.style.translate = `0 ${n(s.artY.x)}px`;
      parts.art.style.rotate = `${n(s.artR.x, 3)}deg`;
      parts.art.style.scale = n(1 + s.artZ.x, 4);
    }
    if (parts.dock) {
      parts.dock.style.translate = `0 ${n(s.dockY.x)}px`;
      parts.dock.style.rotate = `${n(s.dockR.x, 3)}deg`;
    }
    const [art, dock] = this.homes;
    if (art) Object.assign(art.r, { x: art.x - (art.w * s.artZ.x) / 2, y: art.y + s.artY.x - (art.h * s.artZ.x) / 2, w: art.w * (1 + s.artZ.x), h: art.h * (1 + s.artZ.x) });
    if (dock) dock.r.y = dock.y + s.dockY.x;
    parts.heads.forEach((h, i) => (h.style.translate = `${n(s.headX.x * (1 - i * 0.18))}px ${n(s.headY.x * (1 - i * 0.18))}px`));

    const app = this.el.firstElementChild as HTMLElement;
    if (this.copy > 0) {
      this.copy -= dt;
      app.style.filter = "grayscale(1) contrast(2.4) invert(1)";
    } else if (this.tear > 0.05) {
      const { shift, slice, map } = this.filter;
      const d = this.tear;
      slice.setAttribute("seed", String(Math.floor(rnd(999))));
      map.setAttribute("scale", n(90 * d * d));
      shift[0].setAttribute("dx", n(-13 * d));
      shift[1].setAttribute("dx", n(9 * d));
      app.style.filter = "url(#fx-tear)";
    } else if (app.style.filter) app.style.filter = "";
  }

  /** Back to exactly where everything belongs, so text is sharp again. */
  rest() {
    this.resting = true;
    const { art, dock, heads } = this.parts;
    this.el.style.transform = "";
    (this.el.firstElementChild as HTMLElement).style.filter = "";
    for (const e of [art, dock, ...heads]) if (e) e.style.translate = e.style.rotate = e.style.scale = "";
    for (const h of this.homes) if (h) Object.assign(h.r, { x: h.x, y: h.y, w: h.w, h: h.h });
  }
}
