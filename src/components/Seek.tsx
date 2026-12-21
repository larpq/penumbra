import { useEffect, useRef } from "react";
import { fmt } from "../api";
import { livePosition, player, seek } from "../player";
import { Slider, type SliderHandle } from "./Slider";

export function Seek() {
  const duration = player.use((s) => s.duration);
  const paused = player.use((s) => s.paused);
  const position = player.use((s) => s.position);
  const stamp = player.use((s) => s.stamp);
  const bar = useRef<SliderHandle>(null);
  const cur = useRef<HTMLSpanElement>(null);
  const preview = useRef<number | null>(null);

  // Whenever playback state changes: jump to the live position, then let CSS
  // glide the bar to the end of the track. One transition per track/seek.
  useEffect(() => {
    if (!bar.current || bar.current.dragging()) return;
    const now = livePosition();
    const v = duration ? now / duration : 0;
    if (paused || !duration) bar.current.place(v);
    else bar.current.place(v, 1, duration - now);
  }, [duration, paused, position, stamp]);

  // The clock text: one timer per second, aligned to the second boundary.
  useEffect(() => {
    let t = 0;
    const tick = () => {
      const ms = preview.current ?? livePosition();
      if (cur.current) cur.current.textContent = fmt(ms);
      if (!paused || preview.current !== null) t = window.setTimeout(tick, 1000 - (ms % 1000) + 8);
    };
    tick();
    return () => clearTimeout(t);
  }, [paused, position, stamp]);

  return (
    <div className="seek">
      <Slider
        ref={bar}
        label="seek"
        className="seek-bar"
        onInput={(v) => {
          preview.current = v * duration;
          if (cur.current) cur.current.textContent = fmt(v * duration);
        }}
        onCommit={(v) => {
          preview.current = null;
          seek(v * duration);
        }}
      />
      <div className="seek-times">
        <span ref={cur}>0:00</span>
        <span>{fmt(duration)}</span>
      </div>
    </div>
  );
}
