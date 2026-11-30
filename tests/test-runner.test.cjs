const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

function runFixture(directory) {
  const script = require.resolve("../scripts/run-tests.cjs");
  return spawnSync(process.execPath, ["-e", `process.exitCode = require(${JSON.stringify(script)}).runTests(${JSON.stringify(directory)})`], { encoding: "utf8" });
}

test("test runner preserves process isolation and handles noisy Unicode logs", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "av-test-runner-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  await fs.writeFile(path.join(directory, "a.test.cjs"), `
    const { test } = require('node:test');
    test('logs', () => {
      global.fixtureState = 'must stay in this process';
      for (let index = 0; index < 200; index++) {
        console.log('📋 Scheduler initialized: આરતી', index);
        console.error('⚠️ Expected playback failure', index);
      }
    });
  `);
  await fs.writeFile(path.join(directory, "b.test.cjs"), `
    const { test } = require('node:test');
    const assert = require('node:assert/strict');
    test('isolated', () => assert.equal(global.fixtureState, undefined));
  `);
  const result = runFixture(directory);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Scheduler initialized: આરતી/);
  assert.match(result.stdout, /2 passed, 0 failed/);
});

test("test runner reports assertion failures, continues other files, and rejects an empty suite", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "av-test-failure-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  assert.equal(runFixture(directory).status, 1);
  await fs.writeFile(path.join(directory, "a.test.cjs"), `
    const { test } = require('node:test');
    test('intentional failure', () => { throw new Error('fixture assertion failed'); });
  `);
  await fs.writeFile(path.join(directory, "b.test.cjs"), `
    const { test } = require('node:test');
    test('still executes', () => console.log('FOLLOWING_FILE_EXECUTED'));
  `);
  const result = runFixture(directory);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /fixture assertion failed/);
  assert.match(result.stdout, /FOLLOWING_FILE_EXECUTED/);
  assert.match(result.stdout, /1 passed, 1 failed/);
});
