//! Music files on this computer, without spotify.
//!
//! The person picks a folder in the system's own dialog, and only what's inside
//! of picked folders can be listed or played. Nothing is scanned ahead: a folder
//! is read when it's opened, the tags and the cover of a song when its row is on
//! screen. Songs and covers reach the page through the `files://` protocol.

use std::collections::{HashMap, HashSet, VecDeque};
use std::fs::{self, File};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{self, Cursor, Read, Seek, SeekFrom};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::UNIX_EPOCH;

use lofty::config::ParseOptions;
use lofty::file::{AudioFile, TaggedFile, TaggedFileExt};
use lofty::picture::PictureType;
use lofty::probe::Probe;
use lofty::tag::{Accessor, ItemKey};
use serde::{Deserialize, Serialize};
use tauri::async_runtime::spawn_blocking;
use tauri::http::{header, Request, Response, StatusCode};
use tauri::{AppHandle, Manager, WebviewWindow};
use tauri_plugin_opener::OpenerExt;

/// What the page asks for songs and covers: `files://localhost/…`, on windows `http://files.localhost/…`.
pub const SCHEME: &str = "files";

/// Every kind of song that gets listed. The webview can't play the ones without a type.
const KINDS: &[(&str, &str)] = &[
    ("mp3", "audio/mpeg"),
    ("m4a", "audio/mp4"),
    ("m4b", "audio/mp4"),
    ("mp4", "audio/mp4"),
    ("aac", "audio/aac"),
    ("flac", "audio/flac"),
    ("wav", "audio/wav"),
    ("ogg", "audio/ogg"),
    ("oga", "audio/ogg"),
    ("opus", "audio/ogg"),
    ("webm", "audio/webm"),
    ("weba", "audio/webm"),
    ("aif", ""),
    ("aiff", ""),
    ("wma", ""),
    ("ape", ""),
    ("wv", ""),
    ("alac", ""),
];
/// Pictures lying next to the songs.
const PICTURES: &[&str] = &["jpg", "jpeg", "png", "webp"];
const COVER_NAMES: &[&str] = &["cover", "folder", "front", "album", "artwork", "art"];
/// One question never gets more than this back.
const MOST: usize = 20_000;
const MOST_FOUND: usize = 300;

#[derive(Default)]
pub struct Files {
    kept: Mutex<Option<Kept>>,
    covers: Mutex<Covers>,
    /// One picture is only decoded once at a time, and never more than three together.
    slots: [Mutex<()>; 3],
    search: AtomicU64,
    asking: AtomicBool,
}

/// Every folder that was ever picked, the current one last. Playlists can reach into the older ones.
#[derive(Default, Serialize, Deserialize)]
struct Kept {
    folders: Vec<PathBuf>,
}

#[derive(Serialize)]
pub struct Folder {
    path: String,
    /// It may be on a drive that isn't plugged in.
    there: bool,
}

impl Folder {
    fn of(path: &Path) -> Option<Self> {
        Some(Folder { path: path.to_str()?.into(), there: path.is_dir() })
    }
}

#[derive(Serialize, Debug, PartialEq, Default)]
pub struct Listing {
    folders: Vec<String>,
    /// name, bytes, last change in seconds
    songs: Vec<(String, u64, u64)>,
}

#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Tags {
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    ms: u64,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Mix {
    id: String,
    name: String,
    count: usize,
    /// a few songs from the top, for the cover
    first: Vec<String>,
}

// ---- What may be touched ---------------------------------------------------

fn home(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|e| e.to_string())
}

impl Files {
    fn kept(&self, app: &AppHandle) -> MutexGuard<'_, Option<Kept>> {
        let mut kept = self.kept.lock().unwrap_or_else(|e| e.into_inner());
        if kept.is_none() {
            let read = home(app).ok().and_then(|h| fs::read(h.join("files.json")).ok()).and_then(|b| serde_json::from_slice(&b).ok());
            *kept = Some(read.unwrap_or_default());
        }
        kept
    }

    fn current(&self, app: &AppHandle) -> Option<PathBuf> {
        self.kept(app).as_ref()?.folders.last().cloned()
    }

    fn may(&self, app: &AppHandle, path: &str) -> Result<PathBuf, String> {
        let path = PathBuf::from(path);
        let kept = self.kept(app);
        match kept.as_ref() {
            Some(k) if inside(&k.folders, &path) => Ok(path),
            _ => Err("that's outside of the folders you picked".into()),
        }
    }
}

fn inside(folders: &[PathBuf], path: &Path) -> bool {
    path.is_absolute() && !path.components().any(|c| c == Component::ParentDir) && folders.iter().any(|f| path.starts_with(f))
}

// ---- Folders ---------------------------------------------------------------

fn ext(name: &str) -> Option<String> {
    let (stem, ext) = name.rsplit_once('.')?;
    (!stem.is_empty()).then(|| ext.to_ascii_lowercase())
}

fn kind(name: &str) -> Option<&'static str> {
    let ext = ext(name)?;
    KINDS.iter().find(|(e, _)| *e == ext).map(|(_, mime)| *mime)
}

#[cfg(windows)]
fn hidden(meta: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    meta.file_attributes() & 0x2 != 0
}
#[cfg(not(windows))]
fn hidden(_: &fs::Metadata) -> bool {
    false
}

/// The visible things in one folder, and nothing from the folders inside it.
fn entries(dir: &Path) -> io::Result<impl Iterator<Item = (String, fs::Metadata, bool)>> {
    Ok(fs::read_dir(dir)?.flatten().filter_map(|e| {
        let name = e.file_name().into_string().ok()?;
        if name.starts_with(['.', '$']) || name == "System Volume Information" {
            return None;
        }
        let meta = e.metadata().ok()?;
        let link = meta.file_type().is_symlink();
        let meta = if link { fs::metadata(e.path()).ok()? } else { meta };
        (!hidden(&meta)).then_some((name, meta, link))
    }))
}

fn list(dir: &Path) -> io::Result<Listing> {
    let mut l = Listing::default();
    for (name, meta, _) in entries(dir)? {
        if meta.is_dir() {
            l.folders.push(name);
        } else if kind(&name).is_some() {
            let at = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs());
            l.songs.push((name, meta.len(), at));
        }
    }
    Ok(l)
}

/// Every song below a folder, as long as `go` says yes. Links to other folders aren't followed: they can go in circles.
fn below(dir: &Path, most: usize, go: &dyn Fn() -> bool, pick: &dyn Fn(&str) -> bool) -> Vec<String> {
    let mut found = Vec::new();
    let mut todo = VecDeque::from([dir.to_path_buf()]);
    while let Some(dir) = todo.pop_front() {
        if found.len() >= most || !go() {
            break;
        }
        let Ok(all) = entries(&dir) else { continue };
        for (name, meta, link) in all {
            let path = dir.join(&name);
            if meta.is_dir() {
                if !link {
                    todo.push_back(path);
                }
            } else if kind(&name).is_some() && pick(&name) && found.len() < most {
                found.extend(path.to_str().map(String::from));
            }
        }
    }
    found
}

fn no_folder(e: io::Error) -> String {
    match e.kind() {
        io::ErrorKind::NotFound => "that folder isn't there any more".into(),
        io::ErrorKind::PermissionDenied => "penumbra isn't allowed into that folder".into(),
        _ => e.to_string(),
    }
}

#[tauri::command]
pub async fn files_folder(app: AppHandle) -> Option<Folder> {
    spawn_blocking(move || Folder::of(&app.state::<Files>().current(&app)?)).await.ok()?
}

/// Asks for the folder with the music. None: the person closed the dialog.
#[tauri::command]
pub async fn files_pick(app: AppHandle, window: WebviewWindow) -> Result<Option<Folder>, String> {
    let files = app.state::<Files>();
    if files.asking.swap(true, Ordering::SeqCst) {
        return Ok(None); // it's open already
    }
    let mut ask = rfd::AsyncFileDialog::new().set_title("pick the folder with your music").set_parent(&window);
    if let Some(now) = files.current(&app).filter(|f| f.is_dir()) {
        ask = ask.set_directory(now);
    }
    let picked = ask.pick_folder().await;
    files.asking.store(false, Ordering::SeqCst);
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.path().to_path_buf();
    let folder = Folder::of(&path).ok_or("penumbra can't read that folder's name")?;
    let mut kept = files.kept(&app);
    let kept = kept.get_or_insert_default();
    kept.folders.retain(|f| *f != path);
    kept.folders.push(path);
    let home = home(&app)?;
    save(&home, "files.json", &serde_json::to_vec_pretty(kept).map_err(|e| e.to_string())?)?;
    Ok(Some(folder))
}

#[tauri::command]
pub async fn files_open(app: AppHandle, path: String) -> Result<Listing, String> {
    let dir = app.state::<Files>().may(&app, &path)?;
    spawn_blocking(move || list(&dir).map_err(no_folder)).await.map_err(|e| e.to_string())?
}

/// All songs in a folder and the folders inside it. Only their names: for playing or adding a whole folder.
#[tauri::command]
pub async fn files_below(app: AppHandle, path: String) -> Result<Vec<String>, String> {
    let dir = app.state::<Files>().may(&app, &path)?;
    spawn_blocking(move || below(&dir, MOST, &|| true, &|_| true)).await.map_err(|e| e.to_string())
}

/// Songs whose file name has every word in it. The next search ends this one.
#[tauri::command]
pub async fn files_find(app: AppHandle, path: String, words: String) -> Result<Vec<String>, String> {
    let files = app.state::<Files>();
    let me = files.search.fetch_add(1, Ordering::SeqCst) + 1;
    let dir = files.may(&app, &path)?;
    let words: Vec<String> = words.to_lowercase().split_whitespace().map(String::from).collect();
    if words.is_empty() {
        return Ok(Vec::new());
    }
    let handle = app.clone();
    spawn_blocking(move || {
        let files = handle.state::<Files>();
        below(&dir, MOST_FOUND, &|| files.search.load(Ordering::SeqCst) == me, &|name| {
            let name = name.to_lowercase();
            words.iter().all(|w| name.contains(w))
        })
    })
    .await
    .map_err(|e| e.to_string())
}

/// Shows a song or a folder in the system's file explorer.
#[tauri::command]
pub async fn files_show(app: AppHandle, path: String) -> Result<(), String> {
    let path = app.state::<Files>().may(&app, &path)?;
    app.opener().reveal_item_in_dir(path).map_err(|e| e.to_string())
}

// ---- Tags ------------------------------------------------------------------

fn read(path: &Path, covers: bool) -> Option<TaggedFile> {
    let options = ParseOptions::new().read_cover_art(covers).read_properties(!covers);
    Probe::open(path).ok()?.options(options).guess_file_type().ok()?.read().ok()
}

/// None: the file is gone. Without any tags the page goes by the file's name.
fn tags(path: &Path) -> Option<Tags> {
    if !path.is_file() {
        return None;
    }
    let Some(file) = read(path, false) else { return Some(Tags::default()) };
    let clean = |s: &str| Some(s.trim_matches(|c: char| c.is_whitespace() || c == '\0').to_string()).filter(|s| !s.is_empty());
    // A file can have several kinds of tags, some with holes.
    let mut tags: Vec<_> = file.primary_tag().into_iter().collect();
    tags.extend(file.tags());
    Some(Tags {
        title: tags.iter().find_map(|t| clean(&t.title()?)),
        artist: tags.iter().find_map(|t| {
            let all: Vec<_> = t.get_strings(ItemKey::TrackArtist).filter_map(clean).collect();
            (!all.is_empty()).then(|| all.join(", "))
        }),
        album: tags.iter().find_map(|t| clean(&t.album()?)),
        ms: file.properties().duration().as_millis() as u64,
    })
}

/// For the rows on screen.
#[tauri::command]
pub async fn files_tags(app: AppHandle, paths: Vec<String>) -> Result<Vec<Option<Tags>>, String> {
    let files = app.state::<Files>();
    let paths: Vec<_> = paths.iter().take(200).map(|p| files.may(&app, p).ok()).collect();
    let mut found = Vec::with_capacity(paths.len());
    for p in paths {
        // One by one, and a file that breaks the reader only costs its own tags.
        found.push(match p {
            Some(p) => spawn_blocking(move || tags(&p)).await.unwrap_or(Some(Tags::default())),
            None => None,
        });
    }
    Ok(found)
}

// ---- Covers ----------------------------------------------------------------

/// The latest small versions of covers, by what's in the picture: an album's songs all share one.
#[derive(Default)]
struct Covers {
    found: HashMap<(u64, u32), Arc<Vec<u8>>>,
    order: VecDeque<(u64, u32)>,
    bytes: usize,
}

impl Covers {
    const ROOM: usize = 24 << 20;

    fn keep(&mut self, key: (u64, u32), small: Arc<Vec<u8>>) {
        self.bytes += small.len();
        if let Some(old) = self.found.insert(key, small) {
            self.bytes -= old.len();
        } else {
            self.order.push_back(key);
        }
        while self.bytes > Self::ROOM {
            let Some(old) = self.order.pop_front().and_then(|k| self.found.remove(&k)) else { break };
            self.bytes -= old.len();
        }
    }
}

/// The picture inside of a song.
fn embedded(path: &Path) -> Option<Vec<u8>> {
    let file = read(path, true)?;
    let all: Vec<_> = file.tags().iter().flat_map(|t| t.pictures()).collect();
    let best = all.iter().find(|p| p.pic_type() == PictureType::CoverFront).or(all.first())?;
    Some(best.data().to_vec())
}

/// The picture lying in a folder: one that's called cover, or the only one there is.
fn lying(dir: &Path) -> Option<PathBuf> {
    let mut all: Vec<String> = entries(dir).ok()?.filter(|(n, m, _)| m.is_file() && ext(n).is_some_and(|e| PICTURES.contains(&e.as_str()))).map(|(n, ..)| n).collect();
    all.sort_by_key(|n| {
        let stem = n.rsplit_once('.').map_or(n.as_str(), |(s, _)| s).to_lowercase();
        COVER_NAMES.iter().position(|c| stem == *c).or_else(|| COVER_NAMES.iter().position(|c| stem.starts_with(c)).map(|i| i + 50)).unwrap_or(100)
    });
    let best = all.first()?;
    let named = COVER_NAMES.iter().any(|c| best.to_lowercase().starts_with(c));
    (named || all.len() == 1).then(|| dir.join(best))
}

/// A song's own cover, else the one of its folder. For a folder, whatever is in it or one step further down.
fn picture(path: &Path) -> Option<Vec<u8>> {
    if path.is_file() {
        return embedded(path).or_else(|| fs::read(lying(path.parent()?)?).ok());
    }
    let look = |dir: &Path| {
        if let Some(p) = lying(dir) {
            return fs::read(p).ok();
        }
        let mut songs = list(dir).ok()?.songs;
        songs.sort();
        songs.iter().take(2).find_map(|(name, ..)| embedded(&dir.join(name)))
    };
    look(path).or_else(|| {
        let mut folders = list(path).ok()?.folders;
        folders.sort();
        folders.iter().take(3).find_map(|name| look(&path.join(name)))
    })
}

/// At most `px` wide, as a jpeg, unless it's small already.
fn shrink(full: &[u8], px: u32) -> Option<Vec<u8>> {
    let mut reader = image::ImageReader::new(Cursor::new(full)).with_guessed_format().ok()?;
    let mut limits = image::Limits::default();
    (limits.max_image_width, limits.max_image_height) = (Some(12_000), Some(12_000));
    reader.limits(limits);
    let img = reader.decode().ok()?;
    if img.width().max(img.height()) <= px && full.len() < 200 << 10 {
        return Some(full.to_vec());
    }
    let img = if img.width().max(img.height()) > px { img.thumbnail(px, px) } else { img };
    let mut out = Vec::new();
    img.into_rgb8().write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 84)).ok()?;
    Some(out)
}

impl Files {
    fn cover(&self, path: &Path, px: u32) -> Option<Arc<Vec<u8>>> {
        let full = picture(path)?;
        let mut h = DefaultHasher::new();
        full.hash(&mut h);
        let key = (h.finish(), px);
        let known = || self.covers.lock().unwrap_or_else(|e| e.into_inner()).found.get(&key).cloned();
        if let Some(small) = known() {
            return Some(small);
        }
        let _one = self.slots[key.0 as usize % self.slots.len()].lock().unwrap_or_else(|e| e.into_inner());
        if let Some(small) = known() {
            return Some(small); // somebody else just made it
        }
        let small = Arc::new(shrink(&full, px)?);
        self.covers.lock().unwrap_or_else(|e| e.into_inner()).keep(key, small.clone());
        Some(small)
    }
}

// ---- The protocol ------------------------------------------------------------

/// First and last byte of a range request, cut to what one answer may hold. None: it can't be answered.
fn range(asked: &str, len: u64) -> Option<(u64, u64)> {
    const PIECE: u64 = 1 << 20;
    let (from, to) = asked.trim().strip_prefix("bytes=")?.split(',').next()?.trim().split_once('-')?;
    let (from, to) = match (from.parse::<u64>().ok(), to.parse::<u64>().ok()) {
        (Some(from), to) => (from, to.unwrap_or(u64::MAX)),
        (None, Some(last)) => (len.saturating_sub(last), u64::MAX), // the last so many bytes
        _ => return None,
    };
    let to = to.min(len.checked_sub(1)?).min(from.saturating_add(PIECE - 1));
    (from <= to).then_some((from, to))
}

fn song(path: &Path, asked: Option<&str>) -> io::Result<Response<Vec<u8>>> {
    let mime = path.to_str().and_then(kind).filter(|m| !m.is_empty()).unwrap_or("application/octet-stream");
    let mut file = File::open(path)?;
    let len = file.metadata()?.len();
    let answer = Response::builder()
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::ACCESS_CONTROL_EXPOSE_HEADERS, "content-range");
    let mut body = Vec::new();
    let answer = match asked {
        None => {
            file.read_to_end(&mut body)?;
            answer
        }
        Some(asked) => match range(asked, len) {
            None => answer.status(StatusCode::RANGE_NOT_SATISFIABLE).header(header::CONTENT_RANGE, format!("bytes */{len}")),
            Some((from, to)) => {
                file.seek(SeekFrom::Start(from))?;
                file.take(to + 1 - from).read_to_end(&mut body)?;
                answer.status(StatusCode::PARTIAL_CONTENT).header(header::CONTENT_RANGE, format!("bytes {from}-{to}/{len}"))
            }
        },
    };
    answer.header(header::CONTENT_LENGTH, body.len()).body(body).map_err(io::Error::other)
}

fn nothing(status: StatusCode) -> Response<Vec<u8>> {
    let mut r = Response::new(Vec::new());
    *r.status_mut() = status;
    r.headers_mut().insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, header::HeaderValue::from_static("*"));
    r
}

/// `/song/<path>` and `/cover/<px>/<path>`
pub fn serve(app: &AppHandle, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let files = app.state::<Files>();
    let decode = |p: &str| percent_encoding::percent_decode_str(p).decode_utf8().ok().and_then(|p| files.may(app, &p).ok());
    let asked = request.uri().path().trim_start_matches('/');
    if let Some(path) = asked.strip_prefix("song/") {
        let Some(path) = decode(path) else { return nothing(StatusCode::FORBIDDEN) };
        let range = request.headers().get(header::RANGE).and_then(|r| r.to_str().ok());
        return song(&path, range).unwrap_or_else(|_| nothing(StatusCode::NOT_FOUND));
    }
    let Some((px, path)) = asked.strip_prefix("cover/").and_then(|r| r.split_once('/')) else { return nothing(StatusCode::NOT_FOUND) };
    let Some(path) = decode(path) else { return nothing(StatusCode::FORBIDDEN) };
    let px = px.parse().unwrap_or(96u32).clamp(32, 1200);
    let Some(small) = files.cover(&path, px) else { return nothing(StatusCode::NOT_FOUND) };
    let mime = image::guess_format(&small).map_or("image/jpeg", |f| f.to_mime_type());
    Response::builder()
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL, "max-age=86400")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .body(small.to_vec())
        .unwrap_or_else(|_| nothing(StatusCode::INTERNAL_SERVER_ERROR))
}

// ---- Playlists ---------------------------------------------------------------
// Plain .m3u8 files in penumbra's data folder, so any other player can open them.

/// Never leaves half a file behind.
fn save(home: &Path, name: &str, what: &[u8]) -> Result<(), String> {
    let put = || {
        let to = home.join(name);
        fs::create_dir_all(to.parent().unwrap_or(home))?;
        let half = to.with_extension("half");
        fs::write(&half, what)?;
        fs::rename(&half, &to)
    };
    put().map_err(|e: io::Error| format!("couldn't save it: {e}"))
}

fn mix_file(id: &str) -> Result<String, String> {
    let fine = !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    if fine { Ok(format!("playlists/{id}.m3u8")) } else { Err("that's not a playlist".into()) }
}

fn write_mix(name: &str, songs: &[String]) -> String {
    let mut out = format!("#EXTM3U\n#PLAYLIST:{}\n", name.replace(['\r', '\n'], " ").trim());
    for s in songs.iter().filter(|s| !s.is_empty() && !s.starts_with('#') && !s.contains(['\r', '\n'])) {
        out.push_str(s);
        out.push('\n');
    }
    out
}

fn read_mix(text: &str) -> (String, Vec<String>) {
    let mut name = String::new();
    let mut songs = Vec::new();
    for line in text.trim_start_matches('\u{feff}').lines() {
        if let Some(n) = line.strip_prefix("#PLAYLIST:") {
            name = n.trim().into();
        } else if !line.is_empty() && !line.starts_with('#') {
            songs.push(line.to_string());
        }
    }
    (name, songs)
}

fn mixes(home: &Path) -> Vec<Mix> {
    let Ok(dir) = fs::read_dir(home.join("playlists")) else { return Vec::new() };
    dir.flatten()
        .filter_map(|e| {
            let id = e.file_name().to_str()?.strip_suffix(".m3u8")?.to_string();
            let (name, songs) = read_mix(&fs::read_to_string(e.path()).ok()?);
            Some(Mix { id, name, count: songs.len(), first: fronts(&songs) })
        })
        .collect()
}

/// The songs a playlist's cover is made of: the first ones of up to four folders.
fn fronts(songs: &[String]) -> Vec<String> {
    let mut dirs = HashSet::new();
    songs.iter().filter(|p| dirs.len() < 4 && dirs.insert(Path::new(p.as_str()).parent())).cloned().collect()
}

#[tauri::command]
pub async fn mix_all(app: AppHandle) -> Result<Vec<Mix>, String> {
    let home = home(&app)?;
    spawn_blocking(move || mixes(&home)).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn mix_open(app: AppHandle, id: String) -> Result<(String, Vec<String>), String> {
    let file = home(&app)?.join(mix_file(&id)?);
    let text = spawn_blocking(move || fs::read_to_string(file)).await.map_err(|e| e.to_string())?;
    text.map(|t| read_mix(&t)).map_err(|_| "that playlist isn't there any more".into())
}

#[tauri::command]
pub async fn mix_save(app: AppHandle, id: String, name: String, songs: Vec<String>) -> Result<(), String> {
    let (home, file) = (home(&app)?, mix_file(&id)?);
    spawn_blocking(move || save(&home, &file, write_mix(&name, &songs).as_bytes())).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn mix_delete(app: AppHandle, id: String) -> Result<(), String> {
    fs::remove_file(home(&app)?.join(mix_file(&id)?)).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use lofty::config::WriteOptions;
    use lofty::picture::{MimeType, Picture};
    use lofty::tag::{Tag, TagExt, TagType};

    use super::*;

    /// A folder that's gone again after the test.
    struct Temp(PathBuf);
    impl Temp {
        fn new() -> Self {
            static N: AtomicU64 = AtomicU64::new(0);
            let dir = std::env::temp_dir().join(format!("penumbra-test-{}-{}", std::process::id(), N.fetch_add(1, Ordering::SeqCst)));
            fs::create_dir_all(&dir).unwrap();
            Temp(dir)
        }
        fn file(&self, name: &str, what: &[u8]) -> PathBuf {
            let path = self.0.join(name);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, what).unwrap();
            path
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    /// Silence, 8000 one-byte samples a second.
    fn wav(seconds: u32) -> Vec<u8> {
        let len = seconds * 8000;
        let mut b = Vec::new();
        b.extend(b"RIFF");
        b.extend((36 + len).to_le_bytes());
        b.extend(b"WAVEfmt ");
        b.extend(16u32.to_le_bytes());
        b.extend([1, 0, 1, 0]);
        b.extend(8000u32.to_le_bytes());
        b.extend(8000u32.to_le_bytes());
        b.extend([1, 0, 8, 0]);
        b.extend(b"data");
        b.extend(len.to_le_bytes());
        b.resize(44 + len as usize, 128);
        b
    }

    fn png(w: u32, h: u32, red: u8) -> Vec<u8> {
        let mut out = Cursor::new(Vec::new());
        image::RgbImage::from_fn(w, h, |x, y| image::Rgb([red, (x % 256) as u8, (y % 256) as u8])).write_to(&mut out, image::ImageFormat::Png).unwrap();
        out.into_inner()
    }

    #[test]
    fn lists_one_folder_and_only_that() {
        let t = Temp::new();
        t.file("b.MP3", b"x");
        t.file("a.flac", b"xy");
        t.file("notes.txt", b"");
        t.file(".hidden.mp3", b"");
        t.file("demos/deep/inside.wav", b"");
        t.file("$RECYCLE.BIN/old.mp3", b"");
        let mut l = list(&t.0).unwrap();
        l.songs.sort();
        assert_eq!(l.folders, ["demos"]);
        assert_eq!(l.songs.iter().map(|s| (s.0.as_str(), s.1)).collect::<Vec<_>>(), [("a.flac", 2), ("b.MP3", 1)]);
        assert!(l.songs[0].2 > 1_600_000_000);
        assert_eq!(no_folder(list(&t.0.join("nope")).unwrap_err()), "that folder isn't there any more");
    }

    #[test]
    fn a_huge_folder_is_quick() {
        let t = Temp::new();
        for i in 0..5000 {
            fs::write(t.0.join(format!("song {i}.mp3")), b"").unwrap();
        }
        let start = std::time::Instant::now();
        assert_eq!(list(&t.0).unwrap().songs.len(), 5000);
        assert!(start.elapsed().as_secs() < 5, "{:?}", start.elapsed());
    }

    #[test]
    fn stays_inside_the_picked_folders() {
        let t = Temp::new();
        let music = t.0.join("music");
        let picked = [music.clone()];
        assert!(inside(&picked, &music));
        assert!(inside(&picked, &music.join("a").join("b.mp3")));
        assert!(!inside(&picked, &t.0));
        assert!(!inside(&picked, &t.0.join("music 2").join("b.mp3")));
        assert!(!inside(&picked, &music.join("..").join("secret.mp3")));
        assert!(!inside(&picked, Path::new("music/a.mp3")));
        assert!(!inside(&[], &music));
    }

    #[test]
    fn finds_songs_further_down() {
        let t = Temp::new();
        t.file("one.mp3", b"");
        t.file("x/two.mp3", b"");
        t.file("x/y/three.ogg", b"");
        t.file("x/y/three.txt", b"");
        let names = |mut v: Vec<String>| {
            v.sort();
            v.iter().map(|p| Path::new(p).file_name().unwrap().to_str().unwrap().to_string()).collect::<Vec<_>>()
        };
        assert_eq!(names(below(&t.0, 99, &|| true, &|_| true)), ["one.mp3", "two.mp3", "three.ogg"]);
        assert_eq!(names(below(&t.0, 99, &|| true, &|n| n.contains("thr"))), ["three.ogg"]);
        assert_eq!(below(&t.0, 2, &|| true, &|_| true).len(), 2);
        assert!(below(&t.0, 99, &|| false, &|_| true).is_empty());
    }

    #[test]
    fn reads_tags_and_covers() {
        let t = Temp::new();
        let path = t.file("album/01 x.wav", &wav(3));
        assert_eq!(tags(&path), Some(Tags { ms: 3000, ..Default::default() }));
        assert!(picture(&path).is_none());

        let mut tag = Tag::new(TagType::Id3v2);
        tag.set_title("  Τραγούδι\0".into());
        tag.set_artist("somebody".into());
        tag.set_album("demos".into());
        tag.push_picture(Picture::unchecked(png(900, 700, 200)).pic_type(PictureType::CoverFront).mime_type(MimeType::Png).build());
        tag.save_to_path(&path, WriteOptions::default()).unwrap();
        let s = |s: &str| Some(s.to_string());
        assert_eq!(tags(&path), Some(Tags { title: s("Τραγούδι"), artist: s("somebody"), album: s("demos"), ms: 3000 }));

        let files = Files::default();
        let small = files.cover(&path, 96).unwrap();
        let img = image::load_from_memory(&small).unwrap();
        assert_eq!((img.width(), img.height()), (96, 75));
        assert!(Arc::ptr_eq(&small, &files.cover(&path, 96).unwrap()), "made only once");
        // the folder wears the cover of its songs, and so does the one above
        assert!(Arc::ptr_eq(&small, &files.cover(&t.0.join("album"), 96).unwrap()));
        assert!(Arc::ptr_eq(&small, &files.cover(&t.0, 96).unwrap()));

        // not a song at all, and gone
        let broken = t.file("album/broken.mp3", b"nothing useful in here");
        assert_eq!(tags(&broken), Some(Tags::default()));
        assert_eq!(tags(&t.0.join("gone.mp3")), None);
    }

    #[test]
    fn takes_the_right_picture_from_a_folder() {
        let t = Temp::new();
        let song = t.file("a/song.wav", &wav(1));
        t.file("a/zz.png", &png(40, 40, 1));
        assert_eq!(lying(song.parent().unwrap()), Some(t.0.join("a/zz.png")), "the only one");
        t.file("a/back.png", &png(40, 40, 2));
        assert_eq!(lying(song.parent().unwrap()), None, "can't know which");
        let cover = png(40, 40, 3);
        t.file("a/Folder.PNG", &cover);
        assert_eq!(picture(&song), Some(cover.clone()));
        assert_eq!(shrink(&cover, 96), Some(cover), "small ones stay as they are");
    }

    #[test]
    fn covers_make_room() {
        let mut c = Covers::default();
        for i in 0..40 {
            c.keep((i, 96), Arc::new(vec![0; 1 << 20]));
        }
        assert_eq!(c.found.len(), 24);
        assert!(!c.found.contains_key(&(0, 96)) && c.found.contains_key(&(39, 96)));
        assert_eq!(c.bytes, 24 << 20);
    }

    #[test]
    fn answers_in_pieces() {
        assert_eq!(range("bytes=0-", 10), Some((0, 9)));
        assert_eq!(range("bytes=4-6", 10), Some((4, 6)));
        assert_eq!(range("bytes=4-60", 10), Some((4, 9)));
        assert_eq!(range("bytes=-3", 10), Some((7, 9)));
        assert_eq!(range("bytes=0-", 5 << 20), Some((0, (1 << 20) - 1)));
        for bad in ["bytes=10-", "bytes=6-4", "bytes=-", "rows=1-2", ""] {
            assert_eq!(range(bad, 10), None, "{bad}");
        }
        assert_eq!(range("bytes=0-", 0), None);

        let t = Temp::new();
        let path = t.file("a.mp3", b"0123456789");
        let part = song(&path, Some("bytes=2-4")).unwrap();
        assert_eq!((part.status().as_u16(), part.body().as_slice()), (206, &b"234"[..]));
        assert_eq!(part.headers()["content-range"], "bytes 2-4/10");
        assert_eq!(part.headers()["content-type"], "audio/mpeg");
        let whole = song(&path, None).unwrap();
        assert_eq!((whole.status().as_u16(), whole.body().len()), (200, 10));
        assert_eq!(song(&path, Some("bytes=99-")).unwrap().status().as_u16(), 416);
        assert!(song(&t.0.join("gone.mp3"), None).is_err());
    }

    #[test]
    fn playlists_survive_the_trip() {
        let t = Temp::new();
        let songs: Vec<String> = ["/music/ü ñ 音.mp3", "/music/a#b.flac"].map(String::from).into();
        save(&t.0, &mix_file("ab-1").unwrap(), write_mix(" my\nleaks ", &songs).as_bytes()).unwrap();
        assert_eq!(mixes(&t.0), [Mix { id: "ab-1".into(), name: "my leaks".into(), count: 2, first: songs[..1].to_vec() }]);
        let many = ["/a/1.mp3", "/a/2.mp3", "/b/1.mp3", "/c/1.mp3", "/a/3.mp3", "/d/1.mp3", "/e/1.mp3"].map(String::from);
        assert_eq!(fronts(&many), ["/a/1.mp3", "/b/1.mp3", "/c/1.mp3", "/d/1.mp3"]);
        let text = fs::read_to_string(t.0.join("playlists/ab-1.m3u8")).unwrap();
        assert!(text.starts_with("#EXTM3U\n"));
        assert_eq!(read_mix(&text), ("my leaks".into(), songs));
        assert_eq!(read_mix("\u{feff}#EXTM3U\r\n#EXTINF:1,x\r\nC:\\a b.mp3\r\n").1, ["C:\\a b.mp3"]);
        for bad in ["", "../x", "a/b", "a.b", "a\\b"] {
            assert!(mix_file(bad).is_err());
        }
        assert!(mixes(&t.0.join("nowhere")).is_empty());
    }
}
