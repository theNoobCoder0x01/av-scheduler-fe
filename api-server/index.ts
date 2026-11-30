import cors from "cors";
import express from "express";
import { createServer, Server } from "http";
import path from "path";
import { WebSocketServer } from "ws";
import {
  createRouteHandlers,
  createSmartFallbackHandler,
  discoverStaticRoutes,
} from "./lib/route-discovery";
import { setupWebSocket } from "./lib/web-socket";
import calendarEventsRouter from "./routes/calender-events";
import fileBrowserRouter from "./routes/file-browser";
import mediaRouter from "./routes/media";
import playerControlRouter from "./routes/player-control";
import playlistsRouter from "./routes/playlists";
import schedulerRoutes from "./routes/scheduler";
import settingsRouter from "./routes/settings";
import { initializeRuntime } from "./lib/runtime";
import { localAccessOnly } from "./lib/local-access";

const app = express();
const apiServer: Server = createServer(app);
const PORT = 8082;

app.use(localAccessOnly);
app.use(cors());
app.use(express.json());

// API Routes
app.use("/api/scheduler", schedulerRoutes);
app.use("/api/calendar-events", calendarEventsRouter);
app.use("/api/settings", settingsRouter);
app.use("/api/playlists", playlistsRouter);
app.use("/api/media", mediaRouter);
app.use("/api/files", fileBrowserRouter);
app.use("/api/player", playerControlRouter);

// Static file serving setup
const outDir = path.join(__dirname, "..", "..", "out");
console.log(`📁 Static files directory: ${outDir}`);

// Serve static assets
app.use("/_next", express.static(path.join(outDir, "_next")));
app.use("/favicon.ico", express.static(path.join(outDir, "favicon.ico")));

// 🚀 FULLY AUTOMATED ROUTING SYSTEM
function setupAutomatedRouting() {
  console.log("🔧 Setting up automated routing system...");

  // Discover all static routes
  const discoveredRoutes = discoverStaticRoutes(outDir);

  if (discoveredRoutes.length === 0) {
    console.warn(
      "⚠️ No static routes discovered. Make sure Next.js has been built with static export.",
    );
    return;
  }

  // Create route handlers for all discovered routes
  createRouteHandlers(app, discoveredRoutes);

  // Set up smart fallback handler for any unmatched routes
  app.get(/^(?!\/api).*/, createSmartFallbackHandler(outDir, discoveredRoutes));

  console.log("✅ Automated routing system configured successfully!");
  console.log(`📊 Total routes configured: ${discoveredRoutes.length}`);
}

// Initialize automated routing
setupAutomatedRouting();

export const startServer = async (callback: () => any) => {
  await initializeRuntime();
  apiServer.listen(PORT, "127.0.0.1", () => {
    console.info(`🚀 Local API server running at http://localhost:${PORT}`);
    console.info(`📁 Static files served from: ${outDir}`);
    console.info(
      `🤖 Fully automated routing enabled - no manual route configuration needed!`,
    );
    if (callback) callback();
  });

  apiServer.on("error", (error) => {
    console.error("❌ Error starting server:", error);
  });

  const webSocketServer: WebSocketServer = setupWebSocket(apiServer);
  console.log("📡 WebSocket server is running", apiServer.address());

  return {
    apiServer,
    webSocketServer,
  };
};
