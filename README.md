# penumbra

a fast, minimal spotify client for the desktop. tauri 2 + react 19 + typescript + vite,
with umbra's liquid glass dock, pointer effects and glass system.

- now playing: big cover, title, artist, seek bar, volume, like, device picker, up next
- play / pause / next / previous / shuffle / repeat
- search songs, albums, artists, playlists
- library: playlists, saved albums, liked songs, followed artists
- queue
- album, playlist and artist pages
- settings in five tabs:
  - **sound:** volume, volume curve (natural / linear), volume step, sleep timer (15–60 min or end of song)
  - **playback:** take over on launch, seek step, refresh rate (live / balanced / saver)
  - **look:** low-usage mode, accent (album, monochrome or a fixed colour), colour strength, liquid glass (off = flat oled), animations, dock magnify, magnetic buttons, cursor glow, cover tilt, backdrop on/off, intensity and drift, interface scale, compact lists
  - **window:** mini player (ctrl m), always on top, global hotkeys (media keys, ctrl alt space / arrows) that work in the background
  - **account:** sign out, clear cache, reset settings
- effects (windows): 10-band eq, bass boost, reverb, stereo width and presets, applied through equalizer apo while spotify keeps playing, so plays still count on spotify and last.fm. see "effects" below
- effects: the dock and glows take the colours of the current cover, a cover that tilts toward the cursor with a moving glare, a morphing play/pause icon with a ripple, a slowly drifting backdrop
- keyboard shortcuts (see below)

it only uses spotify's official web api and web playback sdk, signing in with oauth (pkce). there's no client secret and no unofficial api.

## 1. set up the spotify developer app

1. go to https://developer.spotify.com/dashboard and log in. **the app owner's account needs spotify premium** (spotify requires it for development-mode apps).
2. click **create app**.
   - name / description: anything, e.g. `penumbra`
   - **redirect uri:** `http://127.0.0.1:43821/callback` (exactly this. spotify rejects `localhost`, so it has to be `127.0.0.1`)
   - **which api/sdks:** tick **web api** and **web playback sdk**
   - accept the terms and save.
3. open the app's **settings** and copy the **client id**. you don't need the client secret.
4. using a spotify account other than the owner's? add it under **user management** (up to 5 users in development mode).

## 2. run it

prerequisites: node 20+, rust (https://rustup.rs) and the tauri system dependencies for your os
(https://v2.tauri.app/start/prerequisites/ ; on windows that's webview2, which windows 11 already has).

```bash
npm install
cp .env.example .env        # optional: put your client id in VITE_SPOTIFY_CLIENT_ID
npm run tauri dev
```

the first run compiles the rust side, which takes a minute or two. after that it starts in a couple of seconds.
if you skipped `.env`, paste the client id on the sign-in screen, then press **sign in with spotify**. your browser opens; approve it and come back.

release build: `npm run tauri build`.

## effects (windows)

spotify's audio is protected, so nothing inside the app can touch it. instead penumbra drives
[equalizer apo](https://sourceforge.net/projects/equalizerapo/), a free open-source effects engine
that sits in windows' sound pipeline. spotify still plays the music, so plays count normally.

1. install equalizer apo. in the configurator that opens, tick the speakers/headphones you use, then restart windows if asked.
2. open settings → effects in penumbra and press "check again".
3. pick a preset or move the eq bands and knobs. changes apply in about a tenth of a second.

notes
- penumbra writes `penumbra.txt` (and `penumbra-room.wav` for reverb) into equalizer apo's config folder and adds one `Include:` line to `config.txt`. "remove from equalizer apo" undoes both.
- effects apply to the whole output device. "only while penumbra plays" switches them off when penumbra isn't the device playing, and they're cleared when penumbra closes.
- if penumbra says the folder isn't writable, run it once as administrator or give your user write access to `C:\Program Files\EqualizerAPO\config`.
- speed, pitch and "slowed + reverb" aren't possible: spotify controls playback speed.
- macos/linux: the tab shows as unsupported for now (eqmac / easyeffects could be added the same way).

## playback notes

- **premium:** spotify only allows premium accounts to play or control music through its apis. with a free account, browsing and search still work and penumbra tells you why play does nothing.
- **where audio plays:** penumbra registers itself as a spotify connect device called "penumbra". this needs drm (encrypted media) in the system webview:
  - **windows** (webview2, widevine): plays in the app.
  - **macos** (wkwebview, fairplay): should play in the app.
  - **linux** (webkitgtk has no drm): it can't play audio itself. it still works as a remote: open spotify on your phone or another computer and pick that device in the now-playing panel.
- the device chip in the now-playing panel switches playback between devices. settings → "take over on launch" moves playback to penumbra when it opens.

## why it's light

- **real blur only where it shows.** only the dock, menus and toasts use `backdrop-filter`. everything else sits on the already-blurred backdrop, so it uses tinted fills that look the same and cost nothing to scroll.
- **the backdrop is blurred once per song**, into a 72×48 canvas the gpu stretches to the window. no live css blur.
- **nothing ticks every frame in js.** the seek bar is one css transition per track or seek, and the clock updates once a second.
- **pointer effects run at most once per frame**, and the cursor spotlight is a non-inherited css property, so moving over a long track list doesn't restyle every row.
- **off-screen track rows skip layout and paint** (`content-visibility`).
- effects animate only transform, opacity or one colour.

`npm run tauri dev` is the heavy way to run it: an unminified react dev build, strict-mode double renders, vite's hot reload client and a debug rust build. for real-world speed and memory use, build it with `npm run tauri build` and run the installer or exe from `src-tauri/target/release`.

## development-mode limits

spotify changed what development-mode apps can do in 2026. penumbra is written around those limits:

- search returns at most 10 results per type per request (use "more" to page)
- playlist tracklists are only shared for playlists you own or collaborate on. other playlists show their details and still play.
- artist top tracks aren't available, so the artist page shows a search for the artist's songs instead
- background polling is gentle (every 5 s, slower when hidden, in eco mode, or when the sdk pushes state itself) to stay under the account-wide quota

## keyboard

| keys | action |
| --- | --- |
| space | play / pause |
| ctrl → / ctrl ← | next / previous |
| ctrl ↑ / ctrl ↓ | volume |
| → / ← | seek 5 s |
| m / s / r | mute / shuffle / repeat |
| ctrl k or / | search |
| alt ← or backspace | back |

media keys work while the window is focused, and the sdk hands track info to the system media controls.

## layout

```
src/
  dock.tsx        floating liquid glass dock (straight from umbra)
  fx.ts           cursor spotlight, magnet buttons, liquid lens (umbra, extended to the play button and transport)
  styles.css      umbra's glass system + player styles
  auth.ts         pkce sign-in and token refresh
  api.ts          web api client (refresh, retries, quota and premium detection, cache)
  player.ts       web playback sdk + spotify connect remote, polling, commands
  keys.ts         shortcuts
  components/     now-playing stage, seek / volume sliders, tiles, track list
  pages/          home, search, library, album, playlist, artist, queue, settings, sign-in
src-tauri/
  src/lib.rs      the window + a one-shot 127.0.0.1 listener for the oauth redirect
```

sign-in tokens are kept in the webview's local storage on your machine.
