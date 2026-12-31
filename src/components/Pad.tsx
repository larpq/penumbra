import { useEffect, useRef } from "react";
import { light, rgb, type Ink } from "../visuals/dye";

const W = 73, H = 33;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Every colour at once: hues from left to right, white at the top, black ink at the bottom. */
export function Pad({ value, onChange }: { value: Ink; onChange: (v: Ink) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<DOMRect | null>(null); // measured once, so shaking visuals can't push the colour around

  // painted with the very lights the looks will use
  useEffect(() => {
    const c = canvas.current!.getContext("2d")!;
    const img = c.createImageData(W, H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const [r, g, b] = rgb(light({ h: (x / (W - 1)) * 360, tone: 1 - (y / (H - 1)) * 2 }));
        img.data.set([r, g, b, 255], (y * W + x) * 4);
      }
    c.putImageData(img, 0, 0);
  }, []);

  const at = (e: React.PointerEvent) => {
    const r = drag.current!;
    const tone = clamp(1 - ((e.clientY - r.top) / r.height) * 2, -1, 1);
    onChange({ h: Math.round(clamp((e.clientX - r.left) / r.width, 0, 1) * 360), tone: Math.abs(tone) < 0.07 ? 0 : Math.round(tone * 100) / 100 });
  };
  const key = (e: React.KeyboardEvent) => {
    const by = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
    if (!by || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation(); // the arrows would also seek
    onChange({ h: (value.h + by[0] + 360) % 360, tone: clamp(Math.round((value.tone + by[1]) * 100) / 100, -1, 1) });
  };

  const { h, tone } = value;
  const shade = tone === 0 ? "full colour" : `${Math.round(Math.abs(tone) * 100)}% ${tone > 0 ? "white" : "black"}`;
  return (
    <div className="pad" tabIndex={0} role="slider" aria-label="colour" aria-valuemin={0} aria-valuemax={360} aria-valuenow={h} aria-valuetext={`hue ${h}, ${shade}`} onKeyDown={key}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = canvas.current!.getBoundingClientRect(); at(e); }}
      onPointerMove={(e) => drag.current && at(e)}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}>
      <canvas ref={canvas} width={W} height={H} />
      <span className="pad-puck" style={{ left: `${(h / 360) * 100}%`, top: `${(1 - tone) * 50}%`, background: `rgb(${rgb(light(value)).join(" ")})` }} />
    </div>
  );
}
