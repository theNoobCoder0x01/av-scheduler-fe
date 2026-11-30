import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { getPlaylistFormat, PlaylistFormatId } from "../../../lib/playlists/formats";
import { parseM3uContentWithMetadata } from "../../../lib/playlist-utils";
import { PlaylistDocument } from "../../../lib/playlists/types";
import { parseXspf } from "./xspf";

interface PlaylistParser {
  parse: (content: string, documentUri: string) => PlaylistDocument;
}

const parsers: Record<PlaylistFormatId, PlaylistParser> = {
  m3u: { parse: content => ({ tracks: parseM3uContentWithMetadata(content).map(track => ({
    locations: [track.path], title: track.title, duration: track.duration,
  })) }) },
  xspf: { parse: parseXspf },
};

export function parsePlaylist(content: string, filePath: string): PlaylistDocument {
  const format = getPlaylistFormat(filePath);
  if (!format) throw new Error("Unsupported playlist format");
  return parsers[format.id].parse(content, pathToFileURL(path.resolve(filePath)).href);
}

/** Local paths stay local; HTTP(S) media is played directly by the renderer. */
export function resolveTrackLocation(location: string, playlistPath: string): string | null {
  try {
    if (/^https?:\/\//i.test(location)) return new URL(location).href;
    if (/^file:/i.test(location)) return fileURLToPath(location);
    if (/^[a-z]:[\\/]/i.test(location) || location.startsWith("\\\\")) return location;
    if (/^[a-z][a-z\d+.-]*:/i.test(location)) return null;
    return path.resolve(path.dirname(playlistPath), location);
  } catch {
    return null;
  }
}
