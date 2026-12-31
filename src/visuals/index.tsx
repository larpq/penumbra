import { useEffect, useRef, type ReactNode } from "react";
import { settings } from "../settings";
import { toast } from "../toast";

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
    let losses = 0;
    let began = 0;
    const go = () =>
      import("./engine")
        .then((m) => {
          if (!live) return;
          began = Date.now();
          stop = m.start(rig.current!, under.current!, over.current!, () => {
            // the graphics driver restarted, or the computer slept: start over, but don't insist
            if (Date.now() - began > 60_000) losses = 0;
            if (losses++ < 5) setTimeout(go, 1500);
          });
        })
        .catch((e) => {
          console.warn("visuals can't run here:", e);
          under.current?.replaceChildren();
          over.current?.replaceChildren();
          toast("visuals can't run on this computer's graphics", "bad");
        });
    go();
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
