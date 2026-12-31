import { useLayoutEffect, useRef } from "react";
import { settings } from "../settings";

const SMALLER = [1, 0.86, 0.74, 0.64];

/** The big name on top of a page. Long ones get smaller until they fit on two lines, and only then a "…". */
export function BigName({ text }: { text: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const letters = settings.use((s) => `${s.look} ${s.eco}`); // every look brings its own lettering

  useLayoutEffect(() => {
    const el = ref.current!;
    let wide = 0;
    const fits = () => {
      const s = getComputedStyle(el);
      return el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) < parseFloat(s.lineHeight) * 2.5;
    };
    const fit = () => {
      wide = el.clientWidth;
      el.textContent = text;
      el.style.fontSize = "";
      const full = parseFloat(getComputedStyle(el).fontSize);
      for (const k of SMALLER) {
        el.style.fontSize = k < 1 ? `${full * k}px` : "";
        if (fits()) return;
      }
      let [some, all] = [1, text.length];
      while (some < all) {
        const n = (some + all + 1) >> 1;
        el.textContent = `${text.slice(0, n).trimEnd()}…`;
        if (fits()) some = n;
        else all = n - 1;
      }
      el.textContent = `${text.slice(0, some).trimEnd()}…`;
    };
    fit();
    const watch = new ResizeObserver(() => el.clientWidth !== wide && fit());
    watch.observe(el);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      watch.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [text, letters]);

  return <h1 className="hero-title" ref={ref} title={text} />;
}
