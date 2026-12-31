import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "../ui";
import { coverUrl } from "./files";

const good = new Set<string>();
const bad = new Set<string>();
/** Files without a cover may have got one since. */
export const lookAgain = () => bad.clear();

/** The cover of a song or a folder. Rows that only fly by never ask for theirs. */
export function Cover({ path, px, none = <div className="art-blank"><Icon name="note" size={px > 100 ? 28 : 15} /></div> }: { path: string; px: number; none?: ReactNode }) {
  const src = coverUrl(path, px);
  const [settled, setSettled] = useState("");
  const [, redraw] = useState(0);
  useEffect(() => {
    if (good.has(src) || bad.has(src)) return;
    const t = setTimeout(() => setSettled(src), 110);
    return () => clearTimeout(t);
  }, [src]);
  if (bad.has(src)) return none;
  if (settled !== src && !good.has(src)) return null;
  return <img key={src} src={src} alt="" decoding="async" draggable={false} onLoad={() => good.add(src)} onError={() => (bad.add(src), redraw((n) => n + 1))} />;
}

/** The first of these songs that has a cover, for the places that need a plain address. */
export function useCover(paths: string[], px: number) {
  const [src, setSrc] = useState<string>();
  const key = paths.join("\n");
  useEffect(() => {
    let live = true;
    (async () => {
      for (const p of paths) {
        const img = new Image();
        img.src = coverUrl(p, px);
        const fine = await img.decode().then(() => true, () => false);
        if (!live) return;
        if (fine) return setSrc(img.src);
      }
      setSrc(undefined);
    })();
    return () => {
      live = false;
    };
  }, [key, px]); // eslint-disable-line react-hooks/exhaustive-deps
  return src;
}

/** A playlist's cover: four songs next to each other, or just the first. */
export function Collage({ paths }: { paths: string[] }) {
  if (!paths.length) return <div className="art-blank"><Icon name="note" size={28} /></div>;
  if (paths.length < 4) return <Cover path={paths[0]} px={300} />;
  return <div className="collage">{paths.slice(0, 4).map((p, i) => <div key={p + i}><Cover path={p} px={300} /></div>)}</div>;
}
