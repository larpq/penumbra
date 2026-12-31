# penumbra

a fast, minimal spotify client for the desktop. tauri 2 + react 19 + typescript + vite,
with umbra's liquid glass dock, pointer effects and glass system.

- now playing: big cover, title, artist, seek bar, volume, like, device picker, up next
- play / pause / next / previous / shuffle / repeat
- search songs, albums, artists, playlists
- library: playlists, saved albums, liked songs, followed artists
- queue
- album and playlist pages
- full artist pages: albums, mixtapes, eps, singles, compilations and features, and **all songs** on one page
- **your own files:** walk through a folder on your computer like in a file explorer, play it, make playlists out of it. works without a login. see "files" below
- **visuals** that hit with the music: seven worlds behind the app and on it, from blood and chrome bells to a concert and a sky full of cinnamon rolls. see "visuals" below
- updates itself. see "updates" below
- settings in six tabs:
  - **sound:** volume, volume curve (natural / linear), volume step, sleep timer (15–60 min or end of song)
  - **visuals:** the look, its colour, a switch for every single effect, how hard it hits, bright flashes, feeling the beat
  - **playback:** take over on launch, seek step, refresh rate (live / balanced / saver), the folder with your files
  - **look:** low-usage mode, accent (album, monochrome or a fixed colour), colour strength, liquid glass (off = flat oled), animations, dock magnify, magnetic buttons, cursor glow, cover tilt, backdrop on/off, intensity and drift, interface scale, compact lists
  - **window:** fullscreen (f11), mini player (ctrl m), always on top, global hotkeys (media keys, ctrl alt space / arrows) that work in the background
  - **account:** sign out, updates, clear cache, reset settings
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
**use without login** skips all of this and only plays files.

release build: `npm run tauri build`.

## files

press the folder in the dock and pick the folder your music is in. double click goes into a folder, as deep as you
like. the arrow (or alt ↑), the path at the top and "back" lead out again, to where you were.

- **nothing gets scanned.** a folder is read when you open it, and only the names in it. tags and covers are read for
  the rows on your screen, once you stop scrolling. a folder with 20,000 songs opens as fast as one with 20.
- "find in here" looks through this folder and everything further down.
- select with click, ctrl click, shift click, ctrl a or the arrow keys. right click for everything else.
- **plays:** mp3, flac, m4a / aac, ogg, opus and wav, whatever the webview can decode. it can't decode wma, ape, wavpack,
  alac or aiff: those are listed, but greyed out.
- covers come from the file, or from a picture next to it (cover.jpg, folder.jpg and the like).
- **playlists** hold files and folders in any order. they're plain `.m3u8` files in penumbra's data folder, so other players
  can open them. moving or renaming a song breaks its place in a playlist, like anywhere else.
- **they don't mix with spotify songs.** spotify's [developer policy](https://developer.spotify.com/policy) (section III)
  doesn't allow combining its music with music from somewhere else. starting a file pauses spotify, and the other way round.
- everything else works the same for both: media keys, hotkeys, sleep timer, mini player, visuals, eq.
- penumbra only opens folders you picked, and nothing about them leaves your computer.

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

## visuals

settings → visuals, or press `v`. they're off until you pick a look:

- **hexxed:** an upside down star in a carved seal, with an eye behind it, and claw marks, cracks and running blood on the app
- **blood:** a room of crumpled foil with lasers, and everything bleeds
- **bells:** chrome bells hanging on cords in a green storm, and liquid chrome instead of blood. push them with the cursor
- **beast:** the app sits in something's fur. its eyes open on the beat and follow your cursor
- **heartache:** a rainy window at night. a finger draws a heart into the fog for every song, thorns and black roses grow
  along the covers
- **concert:** penny, penumbra's own singer, dances on an led stage and looks at your cursor. the crowd throws glow sticks
  that land on the covers
- **cinnamon:** the whole app by day: blue sky, soft clouds, cinnamon rolls, icing on the covers, and crumb, a bun puppy
  that hops from one to the next. switch "daylight" off for a starry night
- **custom:** mix any effect from any of them, or switch on everything at once

**your own picture:** in concert, cinnamon and custom a picture or gif of yours can take penny's or crumb's place. a
plain background is cut away, and it dances and bounces to the beat. it's kept in penumbra's own storage on your
computer and never uploaded.

under "everything in …" every single effect of a look has its own switch, from the star, the lasers or one kind of
splash to the shaking and the grain. each look remembers its own, and "back to normal" undoes it.

every look comes in its own colour. it can also take the colour of the cover, so it changes with every song, or
any colour you pick, from white to black ink.

you can set how strong it gets, and whether the biggest hits flash. **live liquid** simulates thousands of drops
that pour over the app and slosh around. it's super heavy, so it starts off in every look. covers stay mostly clean
(fur, thorns and icing only hang a little way over them) and writing keeps a calm spot behind it. low-usage mode turns
all of it off.

### feeling the beat

on windows (10 version 2004 or newer) penumbra listens to its own sound output, not to other programs, and
turns it into a handful of numbers: how loud the bass, middle and treble are, and whether that was a kick, a
clap or a drop. the sound itself is thrown away right there. nothing is recorded, saved or sent.
on other systems, or when the music plays on another device, a slow heartbeat takes over.

**spotify's rules:** its [developer policy](https://developer.spotify.com/policy) doesn't allow analysing its
music or syncing it with visuals. that part is one switch, "feel the beat". with it off, penumbra doesn't
listen to anything.

## updates

penumbra looks at its github releases shortly after it opens and every six hours. a new version is downloaded
in the background and installed when you press "restart now" or close the app. settings → account shows the
version, checks on demand and switches this off. 0.1.0 couldn't do this yet, so 0.2.0 has to be installed by
hand once.

### releasing a new version

updates are signed, and installed copies only accept files signed with the key they know.

1. once: add the private key as a repository secret named `TAURI_SIGNING_PRIVATE_KEY` (github → settings →
   secrets and variables → actions). keep a copy somewhere safe and never commit it. if it gets lost, installed
   copies can't update any more and everyone has to install by hand again.
2. raise the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml` and push to
   main. the release workflow builds, signs and publishes it, and installed copies find it on their own.

to try a branch before that, open its run of the check workflow (actions → check) and download
"penumbra-setup". it's a beta of the version in the branch, so it moves on to the real one by itself.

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
- **visuals cost nothing until you pick a look.** their code, shaders and pictures load only then. once they run, they draw every frame on the graphics card, so they're the one thing here that isn't light.
- **without visuals, nothing ticks every frame in js.** the seek bar is one css transition per track or seek, and the clock updates once a second.
- **pointer effects run at most once per frame**, and the cursor spotlight is a non-inherited css property, so moving over a long track list doesn't restyle every row.
- **off-screen track rows skip layout and paint** (`content-visibility`). in lists of files they don't exist at all until you get there.
- effects animate only transform, opacity or one colour.

`npm run tauri dev` is the heavy way to run it: an unminified react dev build, strict-mode double renders, vite's hot reload client and a debug rust build. for real-world speed and memory use, build it with `npm run tauri build` and run the installer or exe from `src-tauri/target/release`.

## development-mode limits

spotify changed what development-mode apps can do in 2026. penumbra is written around those limits:

- search returns at most 10 results per type per request (use "more" to page)
- playlist tracklists are only shared for playlists you own or collaborate on. other playlists show their details and still play.
- artist top tracks aren't available, so the artist page starts with what the search finds, or with the songs on the latest releases
- an artist's releases come ten at a time, and spotify only answers that a limited number of times a day. so older ones load when you ask for them or scroll down to them, and the answers are kept (lists for a day, the songs on a release for a week). if it's used up, the page says when it opens again and shows what the search finds until then
- background polling is gentle (every 5 s, slower when hidden, in eco mode, or when the sdk pushes state itself) to stay under the account-wide quota

## keyboard

| keys | action |
| --- | --- |
| space | play / pause |
| ctrl → / ctrl ← | next / previous |
| ctrl ↑ / ctrl ↓ | volume |
| → / ← | seek 5 s |
| m / s / r | mute / shuffle / repeat |
| ctrl k, ctrl f or / | search, or find in the folder you're in |
| f11 | fullscreen, esc leaves it too |
| ctrl m | mini player |
| v | visuals on / off |
| alt ← or backspace | back |
| alt ↑ | up one folder |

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
  discography.ts  everything an artist has put out, asked for bit by bit
  keep.ts         answers from spotify that are kept for a while (indexeddb)
  keys.ts         shortcuts
  update.ts       when to look for a new version, and telling you about it
  visuals/        engine.ts runs a look: back.ts draws behind the app, front.ts on it, beat.ts follows the music.
                  parts.ts lists every effect, looks.ts what each look is made of. worlds/ holds what's behind the app,
                  things/ what sits on it
  fonts/          the headings of the looks (sil open font license)
  files/          music files: files.ts reads folders, tags and covers, play.ts is their player and queue, mixes.ts their playlists
  components/     now-playing stage, seek / volume sliders, tiles, track list, long lists, menu, dialog
  pages/          home, search, library, album, playlist, artist, all songs, files, queue, settings, sign-in
src-tauri/
  src/lib.rs      the window + a one-shot 127.0.0.1 listener for the oauth redirect
  src/apo.rs      writes the effects for equalizer apo
  src/listen.rs   penumbra's own sound output (windows), and src/beat.rs finds the hits in it
  src/files.rs    lists folders, reads tags and covers, hands files to the player, saves playlists
  src/update.rs   finds, downloads and installs new versions
```

sign-in tokens are kept in the webview's local storage on your machine.
