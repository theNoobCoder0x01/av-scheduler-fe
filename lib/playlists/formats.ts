/** Browser-safe format metadata. Keep Node parsers and filesystem access out of this module. */
export const PLAYLIST_FORMATS = [
  { id: "m3u", label: "M3U", extensions: ["m3u", "m3u8"], mimeType: "audio/x-mpegurl" },
  { id: "xspf", label: "XSPF", extensions: ["xspf"], mimeType: "application/xspf+xml" },
] as const;

export type PlaylistFormatId = (typeof PLAYLIST_FORMATS)[number]["id"];
export const PLAYLIST_EXTENSIONS: readonly string[] = PLAYLIST_FORMATS.flatMap(format => [...format.extensions]);

export function getPlaylistFormat(filePath: string) {
  const extension = filePath.split(/[\\/]/).pop()?.split(".").pop()?.toLowerCase();
  return PLAYLIST_FORMATS.find(format => (format.extensions as readonly string[]).includes(extension || ""));
}

export function isPlaylistFile(filePath: string): boolean {
  return !!getPlaylistFormat(filePath);
}

export function playlistFilename(name: string, formatId: PlaylistFormatId): string {
  const format = PLAYLIST_FORMATS.find(format => format.id === formatId)!;
  const existing = getPlaylistFormat(name);
  if (existing?.id === formatId) return name;
  return `${existing ? name.slice(0, name.lastIndexOf(".")) : name}.${format.extensions[0]}`;
}

/** Existing M3U choices keep priority when several formats match an event. */
export function generatePlaylistFilenames(eventName: string): string[] {
  if (!eventName?.trim()) return [];
  const clean = eventName.trim().replace(/[<>:"\\|?*]/g, "_");
  const names: string[] = [];
  if (clean.includes("/")) {
    const [first, ...rest] = clean.split("/").map(part => part.trim());
    const prefix = first.slice(0, first.lastIndexOf(" ") + 1);
    names.push(first, ...rest.filter(Boolean).map(part => prefix + part));
  } else {
    names.push(clean);
  }
  // A slash in an event name separates alternatives; it must never become a directory.
  const safeNames = [...new Set(names)].filter(name => name && name !== "." && name !== "..");
  return PLAYLIST_EXTENSIONS.flatMap(extension => safeNames.map(name => `${name}.${extension}`));
}
