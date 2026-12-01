const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

function isInside(directory, filename) {
  const relative = path.relative(directory, filename);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

async function verifySqlite(archivePath) {
  if (!archivePath) throw new Error("The packaged app.asar path is required");
  const archive = fs.realpathSync(path.resolve(archivePath));
  const appRequire = createRequire(path.join(archive, "package.json"));
  const entry = appRequire.resolve("sqlite3");
  if (![archive, `${archive}.unpacked`].some(directory => isInside(directory, entry))) {
    throw new Error(`SQLite resolved outside the packaged application: ${entry}`);
  }

  // Load the public JS wrapper: it attaches EventEmitter and statement methods
  // that the native addon expects. Requiring the .node file directly skips them.
  const { Database } = appRequire("sqlite3");
  const db = await new Promise((resolve, reject) => {
    new Database(":memory:", function (error) {
      if (error) reject(error);
      else resolve(this);
    });
  });
  try {
    await new Promise((resolve, reject) => {
      db.exec("CREATE TABLE smoke (id INTEGER); INSERT INTO smoke VALUES (1);", error => error ? reject(error) : resolve());
    });
    const row = await new Promise((resolve, reject) => {
      db.get("SELECT id FROM smoke", (error, row) => error ? reject(error) : resolve(row));
    });
    assert.equal(row?.id, 1, "SQLite did not return the inserted value");
  } finally {
    await new Promise((resolve, reject) => db.close(error => error ? reject(error) : resolve()));
  }
  return entry;
}

if (require.main === module) {
  verifySqlite(process.argv[2]).then(entry => {
    console.log(`Loaded packaged sqlite3: ${entry}`);
    console.log("SQLite package smoke test passed");
  }).catch(error => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}

module.exports = { verifySqlite };
