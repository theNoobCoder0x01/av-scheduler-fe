const { spawnSync } = require("node:child_process");
const { packagingOptions } = require("./release-config.cjs");

try {
  const [requestedPlatform, ...options] = process.argv.slice(2);
  const platform = requestedPlatform === "host" ? ({ darwin: "mac", win32: "win", linux: "linux" }[process.platform]) : requestedPlatform;
  const architecture = options.find(option => !option.startsWith("--")) || process.arch;
  if (options.some(option => option.startsWith("--") && option !== "--signed")) throw new Error("Only --signed is accepted");
  const { args, env } = packagingOptions(platform, architecture, options.includes("--signed"));
  const cli = require.resolve("electron-builder/cli.js");
  const result = spawnSync(process.execPath, [cli, ...args], { stdio: "inherit", env });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
