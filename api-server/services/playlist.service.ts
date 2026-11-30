import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { generatePlaylistFilenames, getPlaylistFormat, isPlaylistFile, PLAYLIST_FORMATS } from "../../lib/playlists/formats";
import { serializePlaylist } from "../../lib/playlists/serialize";
import { parsePlaylist, resolveTrackLocation } from "../lib/playlists";

export class PlaylistError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}

const MAX_PLAYLIST_BYTES = 5 * 1024 * 1024;
const MAX_TRACKS = 10000;

async function describePlaylist(filePath: string) {
  const stats = await fs.stat(filePath);
  if (!stats.isFile()) return null;
  return {
    name: path.basename(filePath), nameWithoutExtension: path.parse(filePath).name,
    path: filePath, size: stats.size, createdAt: stats.birthtime, modifiedAt: stats.mtime,
    format: getPlaylistFormat(filePath)?.id,
  };
}

export async function listPlaylists(folder: string) {
  let entries;
  try { entries = await fs.readdir(folder); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const descriptions = await Promise.all(entries.filter(isPlaylistFile).map(async name => {
    try { return await describePlaylist(path.join(folder, name)); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }));
  return descriptions.filter((item): item is NonNullable<typeof item> => item !== null).sort((a, b) => a.name.localeCompare(b.name));
}

/** Listing, checks and both playback modes share the same matching policy. */
export async function findPlaylists(name: string, folder: string) {
  const possibleFilenames = generatePlaylistFilenames(name);
  const available = await listPlaylists(folder);
  const data = possibleFilenames.flatMap(candidate => available.filter(item => item.name.toLowerCase() === candidate.toLowerCase()));
  return { found: data.length > 0, data, searchedFor: name, possibleFilenames };
}

export async function loadPlaylist(filePath: string) {
  if (!isPlaylistFile(filePath)) throw new PlaylistError("Not a supported playlist file");
  // Check and read through one handle; bound the read even if another process grows the file.
  const handle = await fs.open(filePath, "r");
  let content: string;
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new PlaylistError("Playlist path is not a file");
    if (stat.size > MAX_PLAYLIST_BYTES) throw new PlaylistError("Playlist exceeds the 5 MiB limit", 413);
    const buffer = Buffer.alloc(MAX_PLAYLIST_BYTES + 1);
    let size = 0;
    while (size < buffer.length) {
      const { bytesRead } = await handle.read(buffer, size, buffer.length - size, size);
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size > MAX_PLAYLIST_BYTES) throw new PlaylistError("Playlist exceeds the 5 MiB limit", 413);
    content = buffer.subarray(0, size).toString("utf8");
  } finally { await handle.close(); }
  let document;
  try { document = parsePlaylist(content, filePath); } catch (error) {
    throw new PlaylistError((error as Error).message);
  }
  if (document.tracks.length > MAX_TRACKS) throw new PlaylistError("Playlist exceeds the 10000 track limit", 413);
  const trackDetails = [];
  const invalidTracks = [];
  // Sequential checks bound filesystem concurrency and preserve track order and duplicates.
  for (const [index, track] of document.tracks.entries()) {
    let selected: string | undefined;
    for (const location of track.locations) {
      const resolved = resolveTrackLocation(location, filePath);
      if (!resolved) continue;
      if (/^https?:\/\//i.test(resolved)) { selected = resolved; break; }
      try { if ((await fs.stat(resolved)).isFile()) { selected = resolved; break; } } catch { /* Try the next alternative. */ }
    }
    if (selected) trackDetails.push({ ...track, path: selected });
    else invalidTracks.push({ index, locations: track.locations, reason: "No accessible supported location" });
  }
  return {
    tracks: trackDetails.map(track => track.path), trackDetails, invalidTracks,
    metadata: {
      name: path.basename(filePath), path: filePath, title: document.title,
      format: getPlaylistFormat(filePath)!.id, trackCount: trackDetails.length,
      totalTracks: document.tracks.length, invalidTracks: invalidTracks.length,
    },
  };
}

export async function createPlaylist(input: unknown, defaultFolder: string) {
  const body = input as Record<string, unknown> | null;
  if (!body || typeof body.name !== "string" || !body.name.trim() ||
    !Array.isArray(body.tracks) || !body.tracks.length || body.tracks.length > MAX_TRACKS ||
    body.tracks.some(track => typeof track !== "string" || !track.trim() || /[\r\n\0]/.test(track)) ||
    (body.savePath !== undefined && (typeof body.savePath !== "string" || !body.savePath.trim())) ||
    (body.eventId !== undefined && typeof body.eventId !== "string")) {
    throw new PlaylistError("A name, 1–10000 valid track paths and a valid save folder are required");
  }
  const formatId = body.format ?? getPlaylistFormat(body.name)?.id ?? "m3u";
  const format = PLAYLIST_FORMATS.find(candidate => candidate.id === formatId);
  if (!format) throw new PlaylistError("Unsupported playlist format");
  let cleanName = body.name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "_");
  const existingFormat = getPlaylistFormat(cleanName);
  if (existingFormat && existingFormat.id !== format.id) cleanName = cleanName.slice(0, cleanName.lastIndexOf("."));
  if (!getPlaylistFormat(cleanName)) cleanName += `.${format.extensions[0]}`;
  if (!cleanName.replace(/\.[^.]+$/, "").replace(/[.\s]/g, "")) throw new PlaylistError("Invalid playlist name");
  const target = path.resolve((body.savePath as string) || defaultFolder);
  const filePath = path.join(target, cleanName);
  const content = serializePlaylist({ title: body.name, tracks: (body.tracks as string[]).map(location => ({ locations: [location] })) }, format.id);
  if (Buffer.byteLength(content, "utf8") > MAX_PLAYLIST_BYTES) throw new PlaylistError("Playlist exceeds the 5 MiB limit", 413);
  await fs.mkdir(target, { recursive: true });
  const temporaryPath = path.join(target, `.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporaryPath, content, { encoding: "utf8", flag: "wx" });
    await fs.rename(temporaryPath, filePath);
  } finally { await fs.unlink(temporaryPath).catch(() => undefined); }
  return {
    success: true, filePath, message: `Playlist "${cleanName}" created successfully with ${body.tracks.length} tracks`,
    data: { name: cleanName, path: filePath, trackCount: body.tracks.length, eventId: body.eventId || null, format: format.id },
  };
}
