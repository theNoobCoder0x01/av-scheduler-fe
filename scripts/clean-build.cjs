const { rmSync } = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
for (const directory of ["dist", "out", ".next"]) {
  rmSync(path.join(root, directory), { recursive: true, force: true });
}
// Installers live in release/, separately from compiler output. Clean them explicitly.
if (process.argv.includes("--installers")) {
  rmSync(path.join(root, "release"), { recursive: true, force: true });
}
