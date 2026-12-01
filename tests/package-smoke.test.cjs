const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

async function fixture(t, failure = "") {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "av package smoke "));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const archive = path.join(root, "app.asar");
  const modulePath = path.join(archive, "node_modules", "sqlite3");
  await fs.mkdir(modulePath, { recursive: true });
  await fs.writeFile(path.join(archive, "package.json"), "{}");
  await fs.writeFile(path.join(modulePath, "package.json"), JSON.stringify({ main: "index.js" }));
  // A wrapper fixture exercises the same public lifecycle without needing an
  // Electron/native download in unit tests. CI runs the real packaged addon.
  await fs.writeFile(path.join(modulePath, "index.js"), `
    const { EventEmitter } = require('node:events');
    const fs = require('node:fs');
    class Database extends EventEmitter {
      constructor(filename, callback) {
        super();
        if (filename !== ':memory:') throw new Error('Only in-memory verification is allowed');
        setImmediate(() => { callback.call(this, null); this.emit('open'); });
      }
      exec(sql, callback) {
        fs.appendFileSync(${JSON.stringify(path.join(root, "operations.txt"))}, 'exec\\n');
        setImmediate(() => callback(${failure === "sql" ? "new Error('SQLITE_ERROR: fixture failure')" : "null"}));
      }
      get(sql, callback) {
        fs.appendFileSync(${JSON.stringify(path.join(root, "operations.txt"))}, 'get\\n');
        setImmediate(() => callback(null, { id: ${failure === "result" ? 99 : 1} }));
      }
      close(callback) {
        fs.appendFileSync(${JSON.stringify(path.join(root, "operations.txt"))}, 'close\\n');
        setImmediate(() => callback(null));
      }
    }
    module.exports = { Database };
  `);
  // If the verifier regresses to loading an addon directly, this must fail.
  await fs.writeFile(path.join(modulePath, "node_sqlite3.node"), "not a native module");
  return { root, archive };
}

function runSmoke(archive) {
  return spawnSync(process.execPath, [require.resolve("../scripts/sqlite-smoke.cjs"), archive], { encoding: "utf8" });
}

test("package smoke test loads the public SQLite wrapper and verifies read/write/close", async t => {
  const { root, archive } = await fixture(t);
  const result = runSmoke(archive);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /SQLite package smoke test passed/);
  assert.equal(await fs.readFile(path.join(root, "operations.txt"), "utf8"), "exec\nget\nclose\n");
});

test("package smoke test propagates SQL failures and still closes the database", async t => {
  const { root, archive } = await fixture(t, "sql");
  const result = runSmoke(archive);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /SQLITE_ERROR: fixture failure/);
  assert.doesNotMatch(result.stdout, /smoke test passed/);
  assert.equal(await fs.readFile(path.join(root, "operations.txt"), "utf8"), "exec\nclose\n");
});

test("package smoke test rejects incorrect query results and missing packaged SQLite", async t => {
  const { root, archive } = await fixture(t, "result");
  const result = runSmoke(archive);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /SQLite did not return the inserted value/);
  assert.equal(await fs.readFile(path.join(root, "operations.txt"), "utf8"), "exec\nget\nclose\n");
  await fs.rm(path.join(archive, "node_modules", "sqlite3"), { recursive: true });
  const missing = runSmoke(archive);
  assert.equal(missing.status, 1);
  assert.doesNotMatch(missing.stdout, /smoke test passed/);
});
