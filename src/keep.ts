// Answers from spotify that are kept for a while, also after a restart. Some of its
// questions may only be asked a few dozen times a day (an artist's list of releases
// is the strictest), and those answers hardly ever change.
type Kept = { at: number; v: unknown };

let opening: Promise<IDBDatabase> | null = null;
const db = () =>
  (opening ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("penumbra", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kept");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }));
async function store<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const r = ask((await db()).transaction("kept", mode).objectStore("kept"));
    return await new Promise((ok, no) => ((r.onsuccess = () => ok(r.result)), (r.onerror = () => no(r.error))));
  } catch {
    return undefined; // without a place to keep things it's just asked again
  }
}

const now = new Map<string, Promise<unknown>>();

/** The kept answer if it's younger than `ttl`, else a new one. An old one is better than none when spotify won't answer. */
export function kept<T>(key: string, ttl: number, ask: () => Promise<T>): Promise<T> {
  let p = now.get(key) as Promise<T> | undefined;
  if (!p) {
    p = (async () => {
      const old = (await store("readonly", (s) => s.get(key))) as Kept | undefined;
      if (old && Date.now() - old.at < ttl) return old.v as T;
      try {
        const v = await ask();
        store("readwrite", (s) => s.put({ at: Date.now(), v } satisfies Kept, key));
        return v;
      } catch (e) {
        if (old) return old.v as T;
        throw e;
      }
    })();
    now.set(key, p);
    p.catch(() => {}).finally(() => setTimeout(() => now.delete(key), 600_000));
    p.catch(() => now.delete(key));
  }
  return p;
}

export function forget() {
  now.clear();
  return store("readwrite", (s) => s.clear());
}

/** Clears out what nobody looked at for a month. */
export async function sweep() {
  const keys = (await store("readonly", (s) => s.getAllKeys())) ?? [];
  for (const k of keys) {
    const old = (await store("readonly", (s) => s.get(k))) as Kept | undefined;
    if (old && Date.now() - old.at > 30 * 86_400_000) store("readwrite", (s) => s.delete(k));
  }
}
