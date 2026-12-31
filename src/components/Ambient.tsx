import { useEffect, useRef } from "react";
import { pick } from "../api";
import { analyse } from "../art";
import { player } from "../player";
import { applyColours } from "../colour";
import { settings } from "../settings";

/**
 * The blurred-cover backdrop. Each cover is blurred once into a 72×48 canvas
 * and stretched to the window, so there's no live CSS blur. Covers crossfade
 * and the layer drifts slowly (a compositor-only transform).
 */
export function Ambient() {
  const art = player.use((s) => pick(s.track?.album?.images ?? s.track?.images, 300));
  const on = settings.use((s) => s.ambient && !s.eco);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!art) {
      applyColours(null);
      fadeAll(host.current);
      return;
    }
    let live = true;
    analyse(art).then(
      (a) => {
        if (!live) return;
        applyColours(a);
        const { canvas } = a;
        const h = host.current;
        if (!h) return;
        if (!on) return fadeAll(h);
        if (h.lastElementChild?.getAttribute("data-src") === art) return;
        fadeAll(h);
        // Each layer gets its own copy so the cached canvas stays reusable.
        const layer = document.createElement("canvas");
        layer.width = canvas.width;
        layer.height = canvas.height;
        layer.getContext("2d")!.drawImage(canvas, 0, 0);
        layer.setAttribute("data-src", art);
        h.appendChild(layer);
        requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.toggle("on", !layer.classList.contains("gone"))));
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [art, on]);

  return <div className="ambient" ref={host} aria-hidden />;
}

function fadeAll(h: HTMLElement | null) {
  h?.querySelectorAll("canvas:not(.gone)").forEach((c) => {
    c.className = "gone"; // also one that was about to fade in, or it would stay for good
    c.removeAttribute("data-src"); // the same cover may come back while this one still fades
    setTimeout(() => c.remove(), 1400);
  });
}
