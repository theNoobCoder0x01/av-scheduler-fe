const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const files = fs.readdirSync("release").filter(name => /\.(exe|dmg)$/.test(name)).sort();
if (!files.length) throw new Error("No installers were produced");
const platform = process.platform === "darwin" ? "mac" : "win";
const checksums = files.map(name => `${createHash("sha256").update(fs.readFileSync(path.join("release", name))).digest("hex")}  ${name}`).join("\n") + "\n";
fs.writeFileSync(path.join("release", `SHA256SUMS-${platform}-${process.arch}.txt`), checksums);
