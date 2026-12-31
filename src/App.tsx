import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { account, cached } from "./api";
import { auth } from "./auth";
import { Dock } from "./dock";
import { Ambient } from "./components/Ambient";
import { Catch } from "./components/Catch";
import { DialogHost } from "./components/Dialog";
import { MenuHost } from "./components/Menu";
import { Stage } from "./components/Stage";
import { Toasts } from "./components/Toasts";
import { goTop, nav, type Route } from "./nav";
import { startPolling, startSdk } from "./player";
import { installEffects } from "./effects";
import { sweep } from "./keep";
import { settings } from "./settings";
import type { Me } from "./types";
import { greet } from "./update";
import { Icon } from "./ui";
import { full, mini, toggleFull, toggleMini } from "./window";
import { Visuals } from "./visuals";
import { Album } from "./pages/Album";
import { Artist } from "./pages/Artist";
import { AllSongs } from "./pages/AllSongs";
import { Connect } from "./pages/Connect";
import { Files, lastFolder } from "./pages/Files";
import { Home } from "./pages/Home";
import { Library } from "./pages/Library";
import { Mix } from "./pages/Mix";
import { Playlist } from "./pages/Playlist";
import { Queue } from "./pages/Queue";
import { Search } from "./pages/Search";
import { SettingsPage } from "./pages/Settings";

const NAV = [
  { id: "home", label: "home", icon: "home" },
  { id: "search", label: "search", icon: "search" },
  { id: "library", label: "library", icon: "library" },
  { id: "files", label: "files", icon: "folder" },
  { id: "queue", label: "queue", icon: "queue" },
  { id: "settings", label: "settings", icon: "gear" },
];
/** What there is without spotify. */
const NAV_GUEST = NAV.filter((n) => ["files", "queue", "settings"].includes(n.id));
const GUEST: Route["page"][] = ["files", "mix", "queue", "settings"];

export default function App() {
  const signedIn = auth.use((s) => !!s.tokens);
  const guest = auth.use((s) => s.guest);
  return (
    <>
      <Ambient />
      <Visuals>
        <div className="app">
          <Titlebar />
          {signedIn || guest ? <Player key={String(signedIn)} guest={!signedIn} /> : <Connect />}
        </div>
      </Visuals>
      <DialogHost />
      <MenuHost />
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

let greeted = false;

function Player({ guest }: { guest: boolean }) {
  const asked = nav.use((s) => s.route);
  const route: Route = guest && !GUEST.includes(asked.page) ? { page: "files" } : asked;
  const liquid = settings.use((s) => s.glass && s.dock_magnify && s.animations && !s.eco);

  useEffect(() => {
    if (!greeted) {
      greeted = true;
      installEffects();
      greet();
      sweep();
    }
    if (guest) return;
    // Interface first, then the SDK and the first state poll in the background.
    startPolling();
    const t = setTimeout(startSdk, 50);
    // Extended-quota apps still get `product`; development-mode apps learn it
    // from the SDK's account_error or a PREMIUM_REQUIRED answer instead.
    cached<Me>("/me", 600_000)
      .then((me) => me?.product && account.set({ premium: me.product === "premium" }))
      .catch(() => {});
    return () => clearTimeout(t);
  }, []);

  const top = ["album", "playlist", "artist"].includes(route.page) ? "" : route.page === "mix" ? "files" : route.page;
  const pick = (id: string) => {
    // files opens where you left it, and pressing it again goes to the top
    if (id === "files" && route.page !== "files" && lastFolder()) return goTop({ page: "files", path: lastFolder() });
    goTop({ page: id } as Route);
  };

  return (
    <div className="body">
      <main className="main" key={JSON.stringify(route)}>
        <Catch>
          {route.page === "home" && <Home />}
          {route.page === "search" && <Search />}
          {route.page === "library" && <Library />}
          {route.page === "queue" && <Queue guest={guest} />}
          {route.page === "settings" && <SettingsPage />}
          {route.page === "album" && <Album id={route.id} />}
          {route.page === "playlist" && <Playlist id={route.id} />}
          {route.page === "artist" && (route.songs ? <AllSongs id={route.id} /> : <Artist id={route.id} />)}
          {route.page === "files" && <Files path={route.path} tab={route.tab} />}
          {route.page === "mix" && <Mix id={route.id} />}
        </Catch>
      </main>
      <Catch>
        <Stage />
      </Catch>
      <div className="dock-anchor">
        <Dock items={guest ? NAV_GUEST : NAV} active={top} liquid={liquid} onPick={pick} />
      </div>
    </div>
  );
}
