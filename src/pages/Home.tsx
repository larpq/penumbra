import { cached, pick } from "../api";
import { Rail, SkeletonTiles, Tile } from "../components/Tile";
import { useLoad } from "../hooks";
import { go } from "../nav";
import { playContext } from "../player";
import type { Album, Artist, Paging, Playlist, Track } from "../types";

const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? "good night" : h < 12 ? "good morning" : h < 18 ? "good afternoon" : "good evening";
};

export function Home() {
  const recent = useLoad(
    () => cached<{ items: { track: Track }[] }>("/me/player/recently-played?limit=30", 60_000),
    [],
    "/me/player/recently-played?limit=30",
  );
  const artists = useLoad(() => cached<Paging<Artist>>("/me/top/artists?limit=12&time_range=short_term", 600_000), [], "/me/top/artists?limit=12&time_range=short_term");
  const lists = useLoad(() => cached<Paging<Playlist>>("/me/playlists?limit=20", 120_000), [], "/me/playlists?limit=20");

  // Recently played tracks, folded into the albums they came from.
  const albums: Album[] = [];
  for (const it of recent.data?.items ?? []) {
    const a = it.track?.album;
    if (a && !albums.some((x) => x.id === a.id)) albums.push(a);
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{greeting()}</h1>
          <div className="sub">pick up where you left off</div>
        </div>
      </div>

      <h2>jump back in</h2>
      {recent.error && !recent.data ? <p className="muted">{recent.error}</p> : !recent.data ? <SkeletonTiles /> : albums.length ? (
        <Rail>
          {albums.slice(0, 12).map((a, i) => (
            <Tile key={a.id} i={i} img={pick(a.images, 300)} title={a.name} sub={a.artists.map((x) => x.name).join(", ")}
              onOpen={() => go({ page: "album", id: a.id })} onPlay={() => playContext(a.uri)} />
          ))}
        </Rail>
      ) : <p className="muted">nothing played recently.</p>}

      <h2>your playlists</h2>
      {lists.error && !lists.data ? <p className="muted">{lists.error}</p> : !lists.data ? <SkeletonTiles /> : (
        <Rail>
          {lists.data.items.filter(Boolean).map((p, i) => (
            <Tile key={p.id} i={i} img={pick(p.images, 300)} title={p.name} sub={`by ${p.owner.display_name ?? "spotify"}`}
              onOpen={() => go({ page: "playlist", id: p.id })} onPlay={() => playContext(p.uri)} />
          ))}
        </Rail>
      )}

      {artists.data && artists.data.items.length > 0 && (
        <>
          <h2>on repeat lately</h2>
          <Rail>
            {artists.data.items.map((a, i) => (
              <Tile key={a.id} i={i} round img={pick(a.images, 300)} title={a.name} sub="artist"
                onOpen={() => go({ page: "artist", id: a.id })} onPlay={() => playContext(a.uri)} />
            ))}
          </Rail>
        </>
      )}
    </div>
  );
}
