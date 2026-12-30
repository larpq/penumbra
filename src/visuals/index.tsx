import { useEffect, useRef, type ReactNode } from "react";
import { settings } from "../settings";

/** Wraps the app. The visuals load only while a look is on, so nobody else pays for them. */
export function Visuals({ children }: { children: ReactNode }) {
  const on = settings.use((s) => s.look !== "off" && !s.eco);
  const rig = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLDivElement>(null);
  const over = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!on) return;
    let live = true;
    let stop = () => {};
    import("./engine")
      .then((m) => live && (stop = m.start(rig.current!, under.current!, over.current!)))
      .catch((e) => console.warn("visuals can't run here:", e));
    return () => {
      live = false;
      stop();
    };
  }, [on]);

  return (
    <>
      <div className="fx-under" ref={under} aria-hidden />
      <div className="rig" ref={rig}>
        {children}
        <div className="fx-over" ref={over} aria-hidden />
      </div>
    </>
  );
}
