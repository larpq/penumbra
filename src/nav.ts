import { createStore } from "./store";

export type Route =
  | { page: "home" }
  | { page: "search" }
  | { page: "library"; tab?: LibTab }
  | { page: "queue" }
  | { page: "settings"; tab?: string }
  | { page: "album"; id: string }
  | { page: "playlist"; id: string }
  | { page: "artist"; id: string; songs?: boolean } // songs: every single one
  | { page: "files"; path?: string; tab?: "playlists" } // no path: the picked folder
  | { page: "mix"; id: string }; // a playlist of files
export type LibTab = "playlists" | "albums" | "songs" | "artists";

export const nav = createStore<{ route: Route; back: Route[] }>({ route: { page: "home" }, back: [] });

export function go(r: Route) {
  const { route, back } = nav.get();
  if (JSON.stringify(r) === JSON.stringify(route)) return;
  nav.set({ route: r, back: [...back.slice(-30), route] });
}
export function goBack() {
  const { back } = nav.get();
  if (!back.length) return;
  nav.set({ route: back[back.length - 1], back: back.slice(0, -1) });
}
/** Jump to a top-level page from the dock (resets history). */
export function goTop(r: Route) {
  nav.set({ route: r, back: [] });
}
