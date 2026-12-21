// Minimal typings for https://sdk.scdn.co/spotify-player.js
declare namespace Spotify {
  interface SdkTrack {
    uri: string;
    id: string | null;
    name: string;
    duration_ms: number;
    artists: { name: string; uri: string }[];
    album: { name: string; uri: string; images: { url: string; width?: number; height?: number }[] };
    type?: string;
  }
  interface PlaybackState {
    context: { uri: string | null };
    paused: boolean;
    position: number;
    duration: number;
    shuffle: boolean;
    repeat_mode: 0 | 1 | 2;
    track_window: { current_track: SdkTrack; next_tracks: SdkTrack[]; previous_tracks: SdkTrack[] };
  }
  interface Error {
    message: string;
  }
  class Player {
    constructor(o: { name: string; getOAuthToken: (cb: (t: string) => void) => void; volume?: number; enableMediaSession?: boolean });
    connect(): Promise<boolean>;
    disconnect(): void;
    addListener(ev: "ready" | "not_ready", cb: (d: { device_id: string }) => void): boolean;
    addListener(ev: "player_state_changed", cb: (s: PlaybackState | null) => void): boolean;
    addListener(ev: "initialization_error" | "authentication_error" | "account_error" | "playback_error" | "autoplay_failed", cb: (e: Error) => void): boolean;
    getCurrentState(): Promise<PlaybackState | null>;
    getVolume(): Promise<number>;
    setVolume(v: number): Promise<void>;
    pause(): Promise<void>;
    resume(): Promise<void>;
    togglePlay(): Promise<void>;
    seek(ms: number): Promise<void>;
    previousTrack(): Promise<void>;
    nextTrack(): Promise<void>;
    activateElement(): Promise<void>;
  }
}
interface Window {
  onSpotifyWebPlaybackSDKReady?: () => void;
  Spotify?: typeof Spotify;
}
