import { forwardRef, useImperativeHandle, useRef } from "react";

export type SliderHandle = {
  /** Jump to v (0..1), then optionally glide linearly to `to` over `ms`. */
  place: (v: number, to?: number, ms?: number) => void;
  dragging: () => boolean;
};

/**
 * Pointer-driven slider. Its position lives in a CSS variable, not React
 * state, and a playing seek bar is a single CSS transition the compositor
 * runs, so nothing in JS ticks per frame.
 */
export const Slider = forwardRef<SliderHandle, {
  value?: number; // initial / controlled-on-render value 0..1
  onInput?: (v: number) => void;
  onCommit: (v: number) => void;
  className?: string;
  label: string;
}>(function Slider({ value, onInput, onCommit, className = "", label }, fwd) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  // Measured once per drag: visuals shake the app, and the value shouldn't shake along.
  const box = useRef<DOMRect | null>(null);

  const place = (v: number, to?: number, ms = 0) => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--t", "0ms");
    el.style.setProperty("--v", String(clamp(v)));
    if (to !== undefined && ms > 0) {
      void el.offsetWidth; // commit the jump before starting the glide
      el.style.setProperty("--t", `${Math.round(ms)}ms`);
      el.style.setProperty("--v", String(clamp(to)));
    }
  };
  useImperativeHandle(fwd, () => ({ place, dragging: () => drag.current !== null }));

  const at = (e: React.PointerEvent) => {
    const r = (box.current ??= ref.current!.getBoundingClientRect());
    return clamp((e.clientX - r.left) / r.width);
  };
  const set = (v: number) => {
    drag.current = v;
    place(v);
    onInput?.(v);
  };
  const end = () => {
    drag.current = box.current = null;
    ref.current?.classList.remove("drag");
  };

  return (
    <div
      ref={(el) => {
        ref.current = el;
        // Uncontrolled sliders (volume) follow `value` on render while idle.
        if (el && value !== undefined && drag.current === null) {
          el.style.setProperty("--t", "0ms");
          el.style.setProperty("--v", String(clamp(value)));
        }
      }}
      className={"slider " + className}
      role="slider"
      aria-label={label}
      tabIndex={-1}
      onPointerDown={(e) => {
        (e.target as Element).setPointerCapture(e.pointerId);
        ref.current?.classList.add("drag");
        set(at(e));
      }}
      onPointerMove={(e) => {
        if (drag.current !== null) set(at(e));
      }}
      onPointerUp={(e) => {
        if (drag.current === null) return;
        const v = at(e);
        end();
        onCommit(v);
      }}
      onPointerCancel={end}
    >
      <div className="slider-track"><i /></div>
      <div className="slider-rail"><span className="slider-knob" /></div>
    </div>
  );
});

const clamp = (v: number) => Math.max(0, Math.min(1, v));
