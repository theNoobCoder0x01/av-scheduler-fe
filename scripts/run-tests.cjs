const { spawnSync } = require("node:child_process");
const { readdirSync } = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function runTests(directory = path.join(root, "tests")) {
  const files = readdirSync(directory).filter(file => file.endsWith(".test.cjs")).sort();
  if (!files.length) {
    console.error(`No test files found in ${directory}`);
    return 1;
  }

  const failures = [];
  for (const file of files) {
    console.log(`\nRunning ${file}`);
    // Keep each file in its own process, but use node:test's direct TAP mode.
    // The --test parent/child binary protocol can fail when application logs
    // interleave with result frames in CI (nodejs/node#64061).
    const result = spawnSync(process.execPath, [
      "--require", path.join(__dirname, "register-typescript.cjs"), path.join(directory, file),
    ], { cwd: root, stdio: "inherit" });
    if (result.error) console.error(result.error.message);
    if (result.error || result.status !== 0) failures.push(file);
  }

  console.log(`\nTest files: ${files.length - failures.length} passed, ${failures.length} failed.`);
  if (failures.length) console.error(`Failed files: ${failures.join(", ")}`);
  return failures.length ? 1 : 0;
}

if (require.main === module) process.exitCode = runTests();
module.exports = { runTests };
