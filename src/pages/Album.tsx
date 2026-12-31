import { fmt, pick } from "../api";
import { Save } from "../components/Save";
import { TrackList } from "../components/TrackList";
import { kindOf, release } from "../discography";
import { useLoad } from "../hooks";
import { go, goBack } from "../nav";
import { playContext } from "../player";
import { Icon, Spinner } from "../ui";
import { BackBtn, Hero } from "./Hero";

export function Album({ id }: { id: string }) {
  const { data, error } = useLoad(async () => {
    const { album: a, songs } = await release(id);
    return { a, tracks: songs.map((t) => ({ ...t, album: a })) };
  }, [id]);

  if (error) return <div className="page"><BackBtn onClick={goBack} /><p className="err">{error}</p></div>;
  if (!data) return <div className="page"><Spinner /></div>;
  const { a, tracks } = data;
  const total = tracks.reduce((s, t) => s + t.duration_ms, 0);

  return (
    <div className="page">
      <BackBtn onClick={goBack} />
      <Hero img={pick(a.images, 640)} kind={kindOf(a)} title={a.name}
        sub={<>
          {a.artists.map((x, i) => <span key={x.id}>{i > 0 && ", "}<a onClick={() => go({ page: "artist", id: x.id })}><b>{x.name}</b></a></span>)}
          <span>{a.release_date?.slice(0, 4)}</span>
          <span>{tracks.length} songs, {fmt(total)}</span>
        </>}>
        <button className="btn primary" onClick={() => playContext(a.uri)}><Icon name="play" size={14} /> play</button>
        <Save uri={a.uri} what="your albums" big />
      </Hero>
      <div className="mt">
        <TrackList tracks={tracks} covers={false} album={false} numbered onPlay={(i) => playContext(a.uri, tracks[i].uri)} />
      </div>
    </div>
  );
}
