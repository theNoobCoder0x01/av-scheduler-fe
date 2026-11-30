export interface PlaylistTrack {
  /** Alternatives for one logical track, in preferred order. */
  locations: string[];
  title?: string;
  creator?: string;
  album?: string;
  /** Seconds in the application; XSPF milliseconds are converted by its adapter. */
  duration?: number;
}

export interface PlaylistDocument {
  title?: string;
  tracks: PlaylistTrack[];
}
