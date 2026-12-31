import { useEffect, type ReactNode } from "react";
import { createStore } from "../store";

const dialog = createStore<{ show: ReactNode }>({ show: null });
export const openDialog = (show: ReactNode) => dialog.set({ show });
export const closeDialog = () => dialog.set({ show: null });

/** The one dialog there is, in front of everything. */
export function DialogHost() {
  const show = dialog.use((s) => s.show);
  useEffect(() => {
    if (!show) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDialog();
      else if (e.target instanceof HTMLInputElement || e.key === "Enter" || e.key === " " || e.key === "Tab") return;
      e.stopPropagation(); // the shortcuts of the app wait
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [show]);
  if (!show) return null;
  return (
    <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && closeDialog()}>
      <div className="modal" role="dialog">{show}</div>
    </div>
  );
}
