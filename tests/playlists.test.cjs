const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL, fileURLToPath } = require("node:url");
const { isPlaylistFile, generatePlaylistFilenames, playlistFilename } = require("../lib/playlists/formats.ts");
const { serializePlaylist } = require("../lib/playlists/serialize.ts");
const { parsePlaylist, resolveTrackLocation } = require("../api-server/lib/playlists/index.ts");
const { createPlaylist, listPlaylists, findPlaylists, loadPlaylist } = require("../api-server/services/playlist.service.ts");
const wrap = tracks => `<playlist version="1" xmlns="http://xspf.org/ns/0/"><trackList>${tracks}</trackList></playlist>`;

test("registry drives detection and deterministic safe event alternatives", () => {
  assert.equal(isPlaylistFile("C:\\playlists\\આરતી.XSPF"), true);
  assert.equal(isPlaylistFile("daily.M3U8"), true);
  assert.equal(isPlaylistFile("unsupported.pls"), false);
  assert.deepEqual(generatePlaylistFilenames("12 Sud Chaudas/Punam"), [
    "12 Sud Chaudas.m3u", "12 Sud Punam.m3u", "12 Sud Chaudas.m3u8", "12 Sud Punam.m3u8", "12 Sud Chaudas.xspf", "12 Sud Punam.xspf",
  ]);
  assert(generatePlaylistFilenames("../../outside").every(name => !name.includes("/") && !name.includes("\\")));
  assert.equal(playlistFilename("daily.M3U8", "m3u"), "daily.M3U8");
  assert.equal(playlistFilename("daily.m3u", "xspf"), "daily.xspf");
});

test("XSPF parses namespace prefixes, xml:base, entities, CDATA, metadata and alternatives", () => {
  const xml = `<x:playlist xmlns:x="http://xspf.org/ns/0/" xmlns:vlc="http://www.videolan.org/vlc/playlist/ns/0/" version="1" xml:base="media/">
    <x:title>આરતી &amp; ધૂન</x:title><x:trackList xml:base="../songs/">
      <x:track xml:base="album/"><x:location>missing.mp3</x:location><x:location xml:base="../">one%20%26%20two.mp3</x:location>
        <x:title><![CDATA[Title <one>]]></x:title><x:creator>Artist</x:creator><x:album>Album</x:album><x:duration>12345</x:duration>
        <x:extension application="http://www.videolan.org/vlc/playlist/0"><vlc:location>ignore.mp3</vlc:location></x:extension>
      </x:track><x:track /></x:trackList></x:playlist>`;
  const playlistPath = path.join(os.tmpdir(), "playlists", "daily.xspf");
  const result = parsePlaylist(xml, playlistPath);
  assert.equal(result.title, "આરતી & ધૂન");
  assert.equal(result.tracks.length, 2);
  assert.deepEqual(result.tracks[0], {
    locations: [
      pathToFileURL(path.join(os.tmpdir(), "playlists", "songs", "album", "missing.mp3")).href,
      new URL("songs/one%20%26%20two.mp3", pathToFileURL(playlistPath)).href,
    ],
    title: "Title <one>", creator: "Artist", album: "Album", duration: 12.345,
  });
});

test("malformed XML, wrong namespaces, custom entities and excessive nesting fail clearly", () => {
  for (const xml of ["<playlist>", "<playlist/>", '<playlist xmlns="wrong" version="1"><trackList/></playlist>',
    '<!DOCTYPE playlist [<!ENTITY attack SYSTEM "file:///etc/passwd">]>' + wrap(""),
    wrap("<track><location>&unknown;</location></track>"), wrap("<track>" + "<x>".repeat(70) + "</x>".repeat(70) + "</track>"),
    '<playlist xmlns="http://xspf.org/ns/0/" version="1"><trackList/><trackList/></playlist>']) {
    assert.throws(() => parsePlaylist(xml, "/tmp/test.xspf"));
  }
});

test("M3U relative paths, file URIs, remote locations and percent characters resolve once", () => {
  const playlistPath = path.join(os.tmpdir(), "list", "daily.m3u8");
  const result = parsePlaylist("\uFEFF#EXTM3U\r\n#EXTINF:10,First\r\n../song%20literal.mp3\r\n#comment\r\n", playlistPath);
  assert.equal(result.tracks[0].duration, 10);
  assert.equal(resolveTrackLocation(result.tracks[0].locations[0], playlistPath), path.join(os.tmpdir(), "song%20literal.mp3"));
  const percentPath = path.join(os.tmpdir(), "a%20 #.mp3");
  assert.equal(resolveTrackLocation(pathToFileURL(percentPath).href, playlistPath), percentPath);
  assert.equal(resolveTrackLocation("https://example.org/music.mp3", "/tmp/list.xspf"), "https://example.org/music.mp3");
  assert.equal(resolveTrackLocation("javascript:alert(1)", "/tmp/list.xspf"), null);
});

test("XSPF serialization round trips Unicode, XML characters, Windows, UNC and local paths", () => {
  const locations = [path.join(os.tmpdir(), "આરતી & #100%20.mp3"), "C:\\Music\\song #1.mp3", "\\\\server\\share\\song.mp3", "https://example.org/?a=1&b=2"];
  const xml = serializePlaylist({ title: "<આરતી>", tracks: locations.map(location => ({ locations: [location], title: "<title>", duration: 1.25 })) }, "xspf");
  const parsed = parsePlaylist(xml, "/tmp/test.xspf");
  assert.equal(parsed.title, "<આરતી>");
  assert.equal(fileURLToPath(parsed.tracks[0].locations[0]), locations[0]);
  assert.equal(parsed.tracks[1].locations[0], "file:///C:/Music/song%20%231.mp3");
  assert.equal(parsed.tracks[2].locations[0], "file://server/share/song.mp3");
  assert.equal(parsed.tracks[0].duration, 1.25);
});

test("filesystem service selects one accessible alternative, preserves order and reports invalid tracks", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "av-playlist-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(path.join(dir, "આરતી & #100%20.mp3"), "media");
  const location = pathToFileURL(path.join(dir, "આરતી & #100%20.mp3")).href;
  const playlist = path.join(dir, "100%20.XSPF");
  await fs.writeFile(playlist, wrap(`<track><location>missing.mp3</location><location>${location.replaceAll("&", "&amp;")}</location></track>
    <track><location>${location.replaceAll("&", "&amp;")}</location></track><track/><track><location>https://example.org/song.mp3</location></track>`));
  const result = await loadPlaylist(playlist);
  assert.deepEqual(result.tracks, [path.join(dir, "આરતી & #100%20.mp3"), path.join(dir, "આરતી & #100%20.mp3"), "https://example.org/song.mp3"]);
  assert.equal(result.metadata.totalTracks, 4);
  assert.equal(result.metadata.invalidTracks, 1);
  assert.equal(result.invalidTracks[0].index, 2);
  await fs.mkdir(path.join(dir, "not-a-playlist.xspf"));
  assert.equal((await listPlaylists(dir)).length, 1);
  assert.equal((await findPlaylists("100%20", dir)).data[0].path, playlist);
});

test("create supports XSPF and default M3U; rejects bad inputs and bounds large files", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "av-create-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const track = path.join(dir, "song.mp3");
  await fs.writeFile(track, "media");
  const result = await createPlaylist({ name: "Daily", format: "xspf", tracks: [track] }, dir);
  assert.equal(path.extname(result.filePath), ".xspf");
  assert.deepEqual((await loadPlaylist(result.filePath)).tracks, [track]);
  const m3u = await createPlaylist({ name: "Daily", tracks: [track] }, dir);
  assert.equal(path.extname(m3u.filePath), ".m3u");
  assert.equal((await findPlaylists("Daily", dir)).data[0].path, m3u.filePath);
  for (const bad of [null, { name: 2, tracks: [track] }, { name: "..", tracks: [track] }, { name: "test", tracks: [2] },
    { name: "test", tracks: [track + "\nother.mp3"] }, { name: "test", format: "pls", tracks: [track] }]) {
    await assert.rejects(createPlaylist(bad, dir), error => error.status === 400);
  }
  const oversized = path.join(dir, "large.xspf");
  await fs.writeFile(oversized, " ".repeat(5 * 1024 * 1024 + 1));
  await assert.rejects(loadPlaylist(oversized), error => error.status === 413);
});
