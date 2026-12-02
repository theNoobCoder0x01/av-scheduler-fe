const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { execFileSync } = require("node:child_process");

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const filename = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(filename) : [filename];
  });
}

try {
  const platform = process.argv[2] || ({ darwin: "mac", win32: "win" }[process.platform]);
  if (platform !== "mac" && platform !== "win") throw new Error("Package verification supports mac and win");
  const files = walk(path.resolve("release"));
  const executable = files.find(filename => platform === "win"
    ? path.basename(filename) === "BAPS AV Scheduler.exe"
    : filename.endsWith(path.join("Contents", "MacOS", "BAPS AV Scheduler")));
  if (!executable) throw new Error("Packaged application executable was not found");
  if (platform === "mac") {
    const app = path.resolve(path.dirname(executable), "..", "..");
    execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", "--verbose=2", app], { stdio: "inherit" });
  }
  const resources = platform === "mac"
    ? path.resolve(path.dirname(executable), "..", "Resources")
    : path.join(path.dirname(executable), "resources");
  const archive = path.join(resources, "app.asar");
  // Resolve the ASAR reader through the installed builder, rather than adding a runtime dependency.
  const builderRequire = createRequire(require.resolve("electron-builder/package.json"));
  const appBuilderRequire = createRequire(builderRequire.resolve("app-builder-lib/package.json"));
  const asar = appBuilderRequire("@electron/asar");
  const contents = new Set(asar.listPackage(archive).map(filename => filename.replace(/\\/g, "/").replace(/^\//, "")));
  for (const required of ["dist/main.js", "dist/preload.js", "dist/api-server/index.js", "dist/api-server/lib/playlists/index.js", "out/index.html", "out/media-player.html", "node_modules/sqlite3/lib/sqlite3.js", "node_modules/sqlite3/lib/sqlite3-binding.js"]) {
    if (!contents.has(required)) throw new Error(`Missing packaged file: ${required}`);
  }
  const nativeAddon = walk(path.join(resources, "app.asar.unpacked")).find(filename => path.basename(filename) === "node_sqlite3.node");
  if (!nativeAddon) throw new Error("SQLite native addon is missing from app.asar.unpacked");
  // Electron's Node mode supports ASAR, so use the shipped module's public API
  // rather than constructing an uninitialized Database from the raw .node file.
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
  delete env.ELECTRON_NO_ASAR;
  delete env.NODE_PATH;
  delete env.NODE_OPTIONS;
  const output = execFileSync(executable, [path.join(__dirname, "sqlite-smoke.cjs"), archive], {
    env, encoding: "utf8", timeout: 30000,
  });
  if (!output.includes("SQLite package smoke test passed")) throw new Error("SQLite package smoke test did not complete");
  console.log(output.trim());
  console.log(`Verified application payload: ${archive}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
