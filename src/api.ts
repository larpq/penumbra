// Thin Spotify Web API client: token refresh, retry on 401/429, premium
// detection, and a small memory cache so revisiting a page is instant.
import { getToken } from "./auth";
import { createStore } from "./store";
import type { Img } from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string, public reason?: string) {
    super(message);
  }
}

/** null = unknown, false = the account can't control playback (not premium). */
export const account = createStore<{ premium: boolean | null }>({ premium: null });

const BASE = "https://api.spotify.com/v1";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Every kind of question has its own limit per day. Once one is used up there's no
// point in asking again before it opens, so that's remembered, also after a restart.
const SHUT = "penumbra.shut";
const kindOf = (path: string) => path.replace(BASE, "").replace(/\?.*$/, "").replace(/^\/(albums|artists|playlists|tracks|users)\/[^/]+/, "/$1/*");
function shutUntil(kind: string): number {
  try {
    return JSON.parse(localStorage.getItem(SHUT) || "{}")[kind] ?? 0;
  } catch {
    return 0;
  }
}
function shut(kind: string, seconds: number) {
  let all: Record<string, number> = {};
  try {
    all = JSON.parse(localStorage.getItem(SHUT) || "{}");
  } catch {
    /* starts over */
  }
  for (const k in all) if (all[k] < Date.now()) delete all[k];
  all[kind] = Date.now() + seconds * 1000;
  localStorage.setItem(SHUT, JSON.stringify(all));
}
function usedUp(until: number) {
  const at = new Date(until);
  const day = at.toDateString() === new Date().toDateString() ? "" : " tomorrow";
  return new ApiError(429, `spotify only allows this so many times a day, and that's used up. it should open again${day} around ${at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`, "QUOTA_EXCEEDED");
}
export const isUsedUp = (e: unknown) => e instanceof ApiError && e.reason === "QUOTA_EXCEEDED";

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}, attempt = 0, fresh = false): Promise<T> {
  const kind = kindOf(path);
  const asks = !init.method || init.method === "GET";
  if (asks && shutUntil(kind) > Date.now()) throw usedUp(shutUntil(kind));
  const token = await getToken(fresh);
  const { json, ...rest } = init;
  const res = await fetch(path.startsWith("http") ? path : BASE + path, {
    ...rest,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...rest.headers,
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });

  if (res.status === 204 || res.status === 202) return null as T;
  const text = await res.text();
  let body: any = null;
  try {
    // Spotify sometimes leaves a null in a list where a song or playlist should be.
    body = text ? JSON.parse(text, (_, v) => (Array.isArray(v) ? v.filter((x) => x !== null) : v)) : null;
  } catch {
    /* some player endpoints answer 200 with an empty or non-JSON body */
  }
  if (res.ok) return body as T;

  const msg: string = body?.error?.message || body?.error_description || res.statusText || `request failed (${res.status})`;
  const reason: string | undefined = body?.error?.reason || body?.reason;

  if (res.status === 401 && attempt === 0) {
    return api<T>(path, init, 1, true);
  }
  if (res.status === 429) {
    const after = Number(res.headers.get("Retry-After")) || 0;
    if (reason === "QUOTA_EXCEEDED" || after > 60) {
      const wait = after || 3600; // it doesn't always say when
      if (asks) shut(kind, wait);
      throw usedUp(Date.now() + wait * 1000);
    }
    if (attempt < 2) {
      const wait = Math.min(8, after || 1);
      await sleep(wait * 1000);
      return api<T>(path, init, attempt + 1);
    }
  }
  if (res.status === 403 && (reason === "PREMIUM_REQUIRED" || /premium/i.test(msg))) {
    account.set({ premium: false });
    throw new ApiError(403, "playback needs spotify premium", "PREMIUM_REQUIRED");
  }
  if (res.status === 403 && /user may not be registered|not registered|developer/i.test(msg)) {
    throw new ApiError(403, "this spotify account isn't on the app's user list, add it under user management in the developer dashboard", reason);
  }
  if (res.status === 404 && reason === "NO_ACTIVE_DEVICE") throw new ApiError(404, "no active device", reason);
  throw new ApiError(res.status, msg.toLowerCase(), reason);
}

const cache = new Map<string, { at: number; v: unknown }>();
/** GET with a memory cache; `ttl` in ms. */
export async function cached<T>(path: string, ttl = 120_000): Promise<T> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < ttl) return hit.v as T;
  const v = await api<T>(path);
  cache.set(path, { at: Date.now(), v });
  return v;
}
export const peek = <T,>(path: string) => cache.get(path)?.v as T | undefined;
export const bust = (prefix: string) => {
  for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k);
};

/** Pick the smallest image at least `px` wide (Spotify sorts largest first). */
export function pick(images: Img[] | null | undefined, px: number) {
  if (!images?.length) return undefined;
  const sorted = [...images].sort((a, b) => (a.width ?? 640) - (b.width ?? 640));
  return (sorted.find((i) => (i.width ?? 640) >= px) ?? sorted[sorted.length - 1]).url;
}

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).toLowerCase();

export function fmt(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export const idOf = (uri: string) => uri.split(":").pop() || "";
