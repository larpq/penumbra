import { useSyncExternalStore } from "react";

/** A tiny observable store. Selectors should return primitives or stable references. */
export function createStore<T extends object>(initial: T) {
  let state = initial;
  const subs = new Set<() => void>();
  const sub = (f: () => void) => {
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  };
  return {
    get: () => state,
    set(patch: Partial<T> | ((s: T) => Partial<T>)) {
      const p = typeof patch === "function" ? patch(state) : patch;
      state = { ...state, ...p };
      subs.forEach((f) => f());
    },
    sub,
    use<S>(sel: (s: T) => S): S {
      return useSyncExternalStore(sub, () => sel(state));
    },
  };
}
