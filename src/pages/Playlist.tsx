import { api, cached, pick } from "../api";
import { Save } from "../components/Save";
import { TrackList } from "../components/TrackList";
import { useLoad } from "../hooks";
import { goBack } from "../nav";
import { playContext } from "../player";
import type { Paging, Playlist as P, PlaylistItem, Track } from "../types";
import { Empty, Icon, Spinner } from "../ui";
import { BackBtn, Hero } from "./Hero";

const strip = (html?: string) => (html ? new DOMParser().parseFromString(html, "text/html").body.textContent ?? "" : "");

export function Playlist({ id }: { id: string }) {
  const { data, error } = useLoad(async () => {
    const p = await cached<P>(`/playlists/${id}`, 120_000);
    // Spotify only returns the items of playlists you own or collaborate on.
    let tracks: Track[] | null = null;
    try {
      tracks = [];
      let next: string | null = `/playlists/${id}/items?limit=50&additional_types=track,episode`;
      while (next && tracks.length < 1000) {
        const page: Paging<PlaylistItem> = await api<Paging<PlaylistItem>>(next);
        for (const it of page.items) {
          const t = it.item ?? it.track;
          if (t?.uri) tracks.push(t);
        }
        next = page.next;
      }
    } catch {
      if (!tracks?.length) tracks = null; // keep what came before a later page failed
    }
    return { p, tracks };
  }, [id]);

  if (error) return <div className="page"><BackBtn onClick={goBack} /><p className="err">{error}</p></div>;
  if (!data) return <div className="page"><Spinner /></div>;
  const { p, tracks } = data;
  const total = p.items?.total ?? p.tracks?.total;

  return (
    <div className="page">
      <BackBtn onClick={goBack} />
      <Hero img={pick(p.images, 640)} kind={p.collaborative ? "collaborative playlist" : "playlist"} title={p.name}
        sub={<>
          <span>by <b>{p.owner.display_name ?? p.owner.id}</b></span>
          {total != null && <span>{total} songs</span>}
        </>}>
        <button className="btn primary" onClick={() => playContext(p.uri)}><Icon name="play" size={14} /> play</button>
        <Save uri={p.uri} what="your library" big />
      </Hero>
      {strip(p.description) && <p className="desc">{strip(p.description)}</p>}
      <div className="mt">
        {tracks === null ? (
          <Empty>spotify only shares the tracklist of playlists you own or collaborate on with apps like this one. press play to listen to it anyway.</Empty>
        ) : tracks.length === 0 ? (
          <Empty>this playlist is empty.</Empty>
        ) : (
          <TrackList tracks={tracks} onPlay={(i) => playContext(p.uri, tracks[i].uri)} />
        )}
      </div>
    </div>
  );
}
