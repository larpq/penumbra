// Only the fields penumbra reads. Development-mode apps get fewer fields
// (no popularity, followers, product...), so everything optional is optional.
export type Img = { url: string; width?: number | null; height?: number | null };
export type ArtistRef = { id: string; name: string; uri: string };
export type Album = {
  id: string;
  name: string;
  uri: string;
  images: Img[];
  artists: ArtistRef[];
  release_date?: string;
  total_tracks?: number;
  album_type?: string;
  tracks?: Paging<Track>;
};
export type Track = {
  id: string;
  name: string;
  uri: string;
  duration_ms: number;
  artists: ArtistRef[];
  album?: Album;
  explicit?: boolean;
  is_playable?: boolean;
  is_local?: boolean;
  type?: "track" | "episode";
  images?: Img[]; // episodes
  show?: { name: string; images: Img[] };
};
export type Artist = { id: string; name: string; uri: string; images?: Img[]; genres?: string[] };
export type Playlist = {
  id: string;
  name: string;
  uri: string;
  images: Img[] | null;
  owner: { id: string; display_name?: string };
  description?: string;
  collaborative?: boolean;
  items?: { total: number } & Partial<Paging<PlaylistItem>>;
  tracks?: { total: number } & Partial<Paging<PlaylistItem>>;
};
export type PlaylistItem = { item?: Track | null; track?: Track | null; added_at?: string };
export type Paging<T> = { items: T[]; next: string | null; total: number; offset?: number; limit?: number };
export type Device = { id: string | null; name: string; type: string; is_active: boolean; volume_percent: number | null; is_restricted?: boolean };
export type Me = { id: string; display_name?: string; images?: Img[]; product?: string };
