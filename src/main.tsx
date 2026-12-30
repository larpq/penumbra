import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import { installPointerFx } from "./fx";
import { installShortcuts } from "./keys";
import { applySettingsClasses } from "./settings";
import { installUpdates } from "./update";
import { installWindowSettings } from "./window";

applySettingsClasses();
installPointerFx();
installShortcuts();
installWindowSettings();
installUpdates();

// No browser context menu or reload shortcuts in the app window.
window.addEventListener("contextmenu", (e) => {
  if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r")) e.preventDefault();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
