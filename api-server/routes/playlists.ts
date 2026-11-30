import express from "express";
import { getSettings } from "../lib/settings";
import { createPlaylist, findPlaylists, listPlaylists, loadPlaylist, PlaylistError } from "../services/playlist.service";

const playlistsRouter = express.Router();

function respondWithError(res: express.Response, error: unknown) {
  const status = error instanceof PlaylistError ? error.status : (error as NodeJS.ErrnoException).code === "ENOENT" ? 404 : 500;
  res.status(status).json({ success: false, error: status === 500 ? "Playlist operation failed" : (error as Error).message });
}

playlistsRouter.get("/", async (_req, res) => {
  try {
    const folderPath = getSettings().playlistFolderPath;
    const data = await listPlaylists(folderPath);
    res.json({ message: "Playlists fetched successfully", data, folderPath, count: data.length });
  } catch (error) { respondWithError(res, error); }
});

playlistsRouter.get("/content/:encodedPath(*)", async (req, res) => {
  try {
    // Express decodes parameters once. Decoding again corrupts literal percent sequences.
    const data = await loadPlaylist(req.params.encodedPath);
    res.json({ message: "Playlist content loaded successfully", data });
  } catch (error) { respondWithError(res, error); }
});

playlistsRouter.get("/check/:name", async (req, res) => {
  try {
    const result = await findPlaylists(req.params.name, getSettings().playlistFolderPath);
    res.json({ message: result.found ? "Playlist found" : "Playlist not found", ...result });
  } catch (error) { respondWithError(res, error); }
});

playlistsRouter.post("/create", async (req, res) => {
  try { res.status(201).json(await createPlaylist(req.body, getSettings().playlistFolderPath)); }
  catch (error) { respondWithError(res, error); }
});

export default playlistsRouter;
