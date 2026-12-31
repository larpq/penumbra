// OAuth 2 authorization code flow with PKCE. No client secret ever ships in
// the app; the redirect lands on a loopback listener in the Rust side.
import { invoke } from "@tauri-apps/api/core";
import { createStore } from "./store";

export const PORT = 43821;
export const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = [
  "streaming",
  "user-read-email",
  "user-read-private",
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
  "user-read-recently-played",
  "user-top-read",
  "user-library-read",
  "user-library-modify",
  "user-follow-read",
  "playlist-read-private",
  "playlist-read-collaborative",
].join(" ");

type Tokens = { access: string; refresh: string; expires: number };
const KEY = "penumbra.auth";
const CID = "penumbra.client_id";
const GUEST = "penumbra.guest";

function loadTokens(): Tokens | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
}

/** guest: penumbra is used without spotify, only for music files on this computer. */
export const auth = createStore<{ tokens: Tokens | null; clientId: string; guest: boolean }>({
  tokens: loadTokens(),
  guest: !!localStorage.getItem(GUEST),
  clientId: localStorage.getItem(CID) || (import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined) || "",
});
auth.sub(() => {
  const { tokens, clientId, guest } = auth.get();
  if (tokens) localStorage.setItem(KEY, JSON.stringify(tokens));
  else localStorage.removeItem(KEY);
  if (clientId) localStorage.setItem(CID, clientId);
  if (guest) localStorage.setItem(GUEST, "1");
  else localStorage.removeItem(GUEST);
});

const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

function randomString(len: number) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const v = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(v, (x) => chars[x % chars.length]).join("");
}

async function tokenRequest(body: Record<string, string>): Promise<Tokens> {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error_description || j.error || `token request failed (${res.status})`);
  return {
    access: j.access_token,
    refresh: j.refresh_token || auth.get().tokens?.refresh || "",
    expires: Date.now() + (j.expires_in ?? 3600) * 1000,
  };
}

export async function login(clientId: string) {
  clientId = clientId.trim();
  if (!/^[0-9a-f]{32}$/i.test(clientId)) throw new Error("that doesn't look like a client id (32 hex characters)");
  auth.set({ clientId });
  const verifier = randomString(64);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const state = randomString(16);
  const url =
    "https://accounts.spotify.com/authorize?" +
    new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      scope: SCOPES,
      code_challenge_method: "S256",
      code_challenge: challenge,
      redirect_uri: REDIRECT_URI,
      state,
    });
  const query = await invoke<string>("oauth_login", { url, port: PORT });
  const p = new URLSearchParams(query);
  if (p.get("error")) throw new Error(p.get("error") === "access_denied" ? "sign-in was cancelled" : p.get("error")!);
  if (p.get("state") !== state) throw new Error("sign-in state didn't match, try again");
  const tokens = await tokenRequest({
    grant_type: "authorization_code",
    code: p.get("code") || "",
    redirect_uri: REDIRECT_URI,
    client_id: clientId,
    code_verifier: verifier,
  });
  auth.set({ tokens, guest: false });
}

let refreshing: Promise<string> | null = null;

/** A valid access token, refreshed (once, shared) when close to expiry. */
export async function getToken(force = false): Promise<string> {
  const t = auth.get().tokens;
  if (!t) throw new Error("signed out");
  if (!force && t.expires - Date.now() > 60_000) return t.access;
  if (!refreshing) {
    refreshing = tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh, client_id: auth.get().clientId })
      .then((tokens) => {
        auth.set({ tokens });
        return tokens.access;
      })
      .catch((e) => {
        // A revoked or expired refresh token means signing in again.
        if (/invalid_grant|revoked|invalid/i.test(String(e))) logout();
        throw e;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export function logout() {
  auth.set({ tokens: null, guest: false });
  sessionStorage.clear();
}
