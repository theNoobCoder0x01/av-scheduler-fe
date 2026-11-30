const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

test("concurrent database users share one initialized connection and failed initialization can retry", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "av-db-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const settingsPath = require.resolve("../api-server/lib/settings.ts");
  require.cache[settingsPath] = { id: settingsPath, filename: settingsPath, loaded: true, exports: { APP_CONFIG_DIR: dir } };
  const originalLoad = Module._load;
  let opens = 0;
  let initialized = false;
  let fail = false;
  let closed = 0;
  const db = {
    async exec() { await new Promise(setImmediate); if (fail) throw new Error("schema failed"); initialized = true; },
    async all() { assert(initialized); return []; },
    async run() { assert(initialized); return { lastID: 1 }; },
    async close() { closed++; },
  };
  Module._load = function(name, ...args) {
    if (name === "sqlite") return { open: async () => { opens++; await new Promise(setImmediate); return db; } };
    if (name === "sqlite3") return { Database: class {} };
    return originalLoad.call(this, name, ...args);
  };
  t.after(() => { Module._load = originalLoad; });
  const modulePath = require.resolve("../api-server/lib/db.ts");
  let api = require(modulePath);
  await Promise.all([api.initializeDB(), api.query("SELECT 1"), api.execute("UPDATE test SET x=1"), api.initializeDB()]);
  assert.equal(opens, 1);
  delete require.cache[modulePath];
  initialized = false;
  fail = true;
  api = require(modulePath);
  await assert.rejects(api.initializeDB(), /schema failed/);
  assert.equal(closed, 1);
  fail = false;
  await api.initializeDB();
  assert.equal(opens, 3);
});
