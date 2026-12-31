import { createStore } from "../store";
import { read } from "./reel";

/** Pictures of your own that take somebody's place: the singer's on the stage, or the puppy's on the covers. They stay on this computer. */
export type Seat = "singer" | "puppy";
export type Visitor = { blob: Blob; url: string };
export const guests = createStore<Partial<Record<Seat, Visitor>>>({});

async function store<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const done = <R,>(r: IDBRequest<R>) => new Promise<R>((ok, no) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => no(r.error))));
  const open = indexedDB.open("penumbra.guests", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("pictures");
  const db = await done(open);
  try {
    return await done(ask(db.transaction("pictures", mode).objectStore("pictures")));
  } finally {
    db.close();
  }
}

function seat(at: Seat, blob?: Blob) {
  const was = guests.get()[at];
  guests.set({ [at]: blob && { blob, url: URL.createObjectURL(blob) } });
  if (was) URL.revokeObjectURL(was.url);
}

/** Throws if it isn't a picture that can be shown. */
export async function invite(at: Seat, file: Blob) {
  await read(file);
  await store("readwrite", (s) => s.put(file, at));
  seat(at, file);
}
export async function goodbye(at: Seat) {
  await store("readwrite", (s) => s.delete(at));
  seat(at);
}

for (const at of ["singer", "puppy"] as const) store<Blob | undefined>("readonly", (s) => s.get(at)).then((b) => b && seat(at, b)).catch(() => {});
