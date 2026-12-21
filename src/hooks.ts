import { useEffect, useState } from "react";
import { errText, peek } from "./api";

/** Run an async loader when deps change; starts from a cached value if there is one. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[], cacheKey?: string) {
  const [data, setData] = useState<T | undefined>(() => (cacheKey ? peek<T>(cacheKey) : undefined));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setError(null);
    fn().then(
      (v) => live && setData(v),
      (e) => live && setError(errText(e)),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error, setData };
}
