import { PlaylistFormatId } from "./formats";
import { PlaylistDocument } from "./types";

const escapeXml = (value: string) => value.replace(/[<>&"']/g, character => ({
  "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;",
}[character]!));

/** Convert native paths to URIs without requiring Node in the renderer bundle. */
function locationUri(location: string): string {
  if (/^[a-z][a-z\d+.-]*:/i.test(location) && !/^[a-z]:[\\/]/i.test(location)) return location;
  const normalized = location.replace(/\\/g, "/");
  const encoded = normalized.split("/").map(encodeURIComponent).join("/");
  if (/^[a-z]:\//i.test(normalized)) return `file:///${normalized[0]}:${encoded.slice(4)}`;
  if (normalized.startsWith("//")) return `file:${encoded}`;
  if (normalized.startsWith("/")) return `file://${encoded}`;
  return encoded;
}

const serializers: Record<PlaylistFormatId, (document: PlaylistDocument) => string> = {
  m3u: document => "#EXTM3U\n" + document.tracks.map(track => {
    const location = track.locations[0];
    if (!location || /[\r\n\0]/.test(location) || location.startsWith("#")) {
      throw new Error("A track contains an invalid M3U location");
    }
    const title = (track.title || location.split(/[\\/]/).pop() || location).replace(/[\r\n]/g, " ");
    return `#EXTINF:${track.duration ?? -1},${title}\n${location}\n`;
  }).join(""),
  xspf: document => {
    const tag = (name: string, value?: string) => value === undefined ? "" : `<${name}>${escapeXml(value)}</${name}>`;
    const tracks = document.tracks.map(track => {
      const locations = track.locations.map(location => tag("location", locationUri(location))).join("");
      return `    <track>${locations}${tag("title", track.title)}${tag("creator", track.creator)}${tag("album", track.album)}${tag("duration", track.duration === undefined ? undefined : String(Math.round(track.duration * 1000)))}</track>`;
    }).join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>\n<playlist version="1" xmlns="http://xspf.org/ns/0/">\n  ${tag("title", document.title)}\n  <trackList>\n${tracks}\n  </trackList>\n</playlist>\n`;
  },
};

export function serializePlaylist(document: PlaylistDocument, format: PlaylistFormatId): string {
  return serializers[format](document);
}
