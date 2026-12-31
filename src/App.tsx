import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { account, cached } from "./api";
import { auth } from "./auth";
import { Dock } from "./dock";
import { Ambient } from "./components/Ambient";
import { Catch } from "./components/Catch";
import { Stage } from "./components/Stage";
import { Toasts } from "./components/Toasts";
import { goTop, nav } from "./nav";
import { startPolling, startSdk } from "./player";
import { installEffects } from "./effects";
import { settings } from "./settings";
import type { Me } from "./types";
import { greet } from "./update";
import { Icon } from "./ui";
import { full, mini, toggleFull, toggleMini } from "./window";
import { Visuals } from "./visuals";
import { Album } from "./pages/Album";
import { Artist } from "./pages/Artist";
import { Connect } from "./pages/Connect";
import { Home } from "./pages/Home";
import { Library } from "./pages/Library";
import { Playlist } from "./pages/Playlist";
import { Queue } from "./pages/Queue";
import { Search } from "./pages/Search";
import { SettingsPage } from "./pages/Settings";

const NAV = [
  { id: "home", label: "home", icon: "home" },
  { id: "search", label: "search", icon: "search" },
  { id: "library", label: "library", icon: "library" },
  { id: "queue", label: "queue", icon: "queue" },
  { id: "settings", label: "settings", icon: "gear" },
] as const;

export default function App() {
  const signedIn = auth.use((s) => !!s.tokens);
  return (
    <>
      <Ambient />
      <Visuals>
        <div className="app">
          <Titlebar />
          {signedIn ? <Player /> : <Connect />}
        </div>
      </Visuals>
      <Toasts />
    </>
  );
}

function Titlebar() {
  const win = getCurrentWindow();
  const isMini = mini.use((s) => s.on);
  const isFull = full.use((s) => s.on);
  const bells = settings.use((s) => s.look === "bells" && !s.eco);
  const drag = { "data-tauri-drag-region": isFull ? "false" : "" }; // a window that fills the screen stays put
  return (
    <header className="titlebar" {...drag}>
      <div className="brand" {...drag}>
        <div className="brand-mark" />
        {bells ? "pënumbra" : "penumbra"}
      </div>
      <div className="drag" {...drag} />
      <div className="winbtns">
        <button className="winbtn" onClick={toggleMini} aria-label={isMini ? "full player" : "mini player"} title={isMini ? "full player (ctrl m)" : "mini player (ctrl m)"}>
          <Icon name={isMini ? "expand" : "shrink"} size={14} />
        </button>
        {!isMini && (
          <button className="winbtn" onClick={() => toggleFull()} aria-label={isFull ? "leave fullscreen" : "fullscreen"} title={isFull ? "leave fullscreen (f11)" : "fullscreen (f11)"}>
            <Icon name={isFull ? "unfull" : "full"} size={14} />
          </button>
        )}
        <button className="winbtn" onClick={() => win.minimize()} aria-label="minimize"><Icon name="min" size={14} /></button>
        {!isMini && !isFull && <button className="winbtn" onClick={() => win.toggleMaximize()} aria-label="maximize"><Icon name="max" size={12} /></button>}
        <button className="winbtn close" onClick={() => win.close()} aria-label="close"><Icon name="x" size={14} /></button>
      </div>
    </header>
  );
}

function Player() {
  const route = nav.use((s) => s.route);
  const liquid = settings.use((s) => s.glass && s.dock_magnify && s.animations && !s.eco);

  useEffect(() => {
    // Interface first, then the SDK and the first state poll in the background.
    startPolling();
    const t = setTimeout(startSdk, 50);
    installEffects();
    greet();
    // Extended-quota apps still get `product`; development-mode apps learn it
    // from the SDK's account_error or a PREMIUM_REQUIRED answer instead.
    cached<Me>("/me", 600_000)
      .then((me) => me?.product && account.set({ premium: me.product === "premium" }))
      .catch(() => {});
    return () => clearTimeout(t);
  }, []);

  const top = ["album", "playlist", "artist"].includes(route.page) ? "" : route.page;

  return (
    <div className="body">
      <main className="main" key={JSON.stringify(route)}>
        <Catch>
          {route.page === "home" && <Home />}
          {route.page === "search" && <Search />}
          {route.page === "library" && <Library />}
          {route.page === "queue" && <Queue />}
          {route.page === "settings" && <SettingsPage />}
          {route.page === "album" && <Album id={route.id} />}
          {route.page === "playlist" && <Playlist id={route.id} />}
          {route.page === "artist" && <Artist id={route.id} />}
        </Catch>
      </main>
      <Catch>
        <Stage />
      </Catch>
      <div className="dock-anchor">
        <Dock items={NAV as unknown as { id: string; label: string; icon: string }[]} active={top} liquid={liquid}
          onPick={(id) => goTop({ page: id } as never)} />
      </div>
    </div>
  );
}
