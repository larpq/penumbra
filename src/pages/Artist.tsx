import { api, cached, pick } from "../api";
import { Grid, Tile } from "../components/Tile";
import { TrackList } from "../components/TrackList";
import { Save } from "../components/Save";
import { useLoad } from "../hooks";
import { go, goBack } from "../nav";
import { playContext, playUris } from "../player";
import type { Album, Artist as A, Paging, Track } from "../types";
import { Icon, Spinner } from "../ui";
import { BackBtn, Hero } from "./Hero";

export function Artist({ id }: { id: string }) {
  const { data, error } = useLoad(async () => {
    const a = await cached<A>(`/artists/${id}`, 600_000);
    const [albums, songs] = await Promise.all([
      cached<Paging<Album>>(`/artists/${id}/albums?include_groups=album,single&limit=30`, 600_000).catch(() => null),
      // Artist top tracks aren't available to development-mode apps; a
      // search scoped to the artist is the closest thing.
      api<{ tracks: Paging<Track> }>(`/search?q=${encodeURIComponent(`artist:"${a.name}"`)}&type=track&limit=10`).catch(() => null),
    ]);
    const tracks = (songs?.tracks.items ?? []).filter((t) => t?.artists.some((x) => x.id === id));
    return { a, albums: albums?.items ?? [], tracks };
  }, [id]);

  if (error) return <div className="page"><BackBtn onClick={goBack} /><p className="err">{error}</p></div>;
  if (!data) return <div className="page"><Spinner /></div>;
  const { a, albums, tracks } = data;

  return (
    <div className="page">
      <BackBtn onClick={goBack} />
      <Hero round img={pick(a.images, 640)} kind="artist" title={a.name} sub={a.genres?.length ? <span>{a.genres.slice(0, 3).join(" · ")}</span> : undefined}>
        <button className="btn primary" onClick={() => playContext(a.uri)}><Icon name="play" size={14} /> play</button>
        <Save uri={a.uri} what="artists you follow" big />
      </Hero>
      {tracks.length > 0 && (
        <>
          <h2>songs</h2>
          <TrackList tracks={tracks} onPlay={(i) => playUris(tracks.map((t) => t.uri), i)} />
        </>
      )}
      {albums.length > 0 && (
        <>
          <h2>discography</h2>
          <Grid>
            {albums.map((x, i) => (
              <Tile key={x.id} i={i} img={pick(x.images, 300)} title={x.name} sub={`${x.release_date?.slice(0, 4) ?? ""} · ${x.album_type ?? "album"}`}
                onOpen={() => go({ page: "album", id: x.id })} onPlay={() => playContext(x.uri)} />
            ))}
          </Grid>
        </>
      )}
    </div>
  );
}
