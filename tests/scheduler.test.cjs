const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const timers = new Set();
const original = { setTimeout, clearTimeout, setInterval, clearInterval };
global.setTimeout = (fn, delay) => { const timer = { fn, delay, kind: "timeout" }; timers.add(timer); return timer; };
global.setInterval = (fn, delay) => { const timer = { fn, delay, kind: "interval" }; timers.add(timer); return timer; };
global.clearTimeout = global.clearInterval = timer => timers.delete(timer);
const patches = [];
const messages = [];
let rows = [];
let playingResult = { success: true, message: "ok" };
let playCalls = 0;
let concurrentLoads = 0;
let maxConcurrentLoads = 0;
function stub(relative, exports) {
  const filename = require.resolve(relative);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
}
stub("../api-server/services/scheduler.service.ts", { SchedulerService: {
  getAllScheduledActions: async () => {
    concurrentLoads++; maxConcurrentLoads = Math.max(maxConcurrentLoads, concurrentLoads);
    await new Promise(setImmediate); concurrentLoads--; return rows;
  },
  getScheduledActionById: async id => {
    const row = rows.find(row => row.id === String(id));
    if (!row) throw new Error("missing"); return row;
  },
  patchScheduledAction: async (id, patch) => { patches.push(patch); Object.assign(rows.find(row => row.id === String(id)) || {}, patch); },
} });
stub("../api-server/lib/vlc-controller.ts", { controlVlc: async () => { playCalls++; return playingResult; } });
stub("../api-server/lib/web-socket.ts", { broadcast: message => messages.push(message) });
const { actionScheduler: scheduler } = require("../api-server/lib/scheduler.ts");
after(() => { scheduler.shutdown(); Object.assign(global, original); });
const action = overrides => ({ id: "1", actionType: "play", eventName: "Daily", time: "12:00", isDaily: false,
  date: new Date(Date.now() + 40 * 86400000), isActive: true, maxRetries: 0, ...overrides });

test("initialization is serialized and one-time timers beyond 24.8 days are bounded", async () => {
  rows = [action()];
  await Promise.all([scheduler.initializeSchedules(), scheduler.initializeSchedules(), scheduler.initializeSchedules()]);
  assert.equal(maxConcurrentLoads, 1);
  assert.equal(scheduler.getScheduleInfo().registrySize, 1);
  assert([...timers].filter(timer => timer.kind === "timeout").every(timer => timer.delay <= 2147483647));
});

test("failed playback is not recorded as successful, and maxRetries zero is honored", async () => {
  rows = [action()]; patches.length = messages.length = 0;
  playingResult = { success: false, message: "No playlist found" };
  await scheduler.initializeSchedules();
  const entry = scheduler.getScheduleInfo().schedules[0];
  await scheduler.executeActionSafely(rows[0], entry.id);
  assert.equal(patches.some(patch => patch.lastRun !== undefined), false);
  assert.equal(patches.some(patch => patch.retryCount !== undefined), false);
  assert.equal(messages.at(-1).type, "scheduledActionFailure");
});

test("retries are tracked and cancellation prevents further playback", async () => {
  rows = [action({ maxRetries: 2 })];
  await scheduler.initializeSchedules();
  const entry = scheduler.getScheduleInfo().schedules[0];
  await scheduler.executeActionSafely(rows[0], entry.id);
  const retry = [...timers].find(timer => timer.delay === 1000);
  assert(retry);
  const before = playCalls;
  scheduler.clearAllSchedules();
  assert.equal(timers.has(retry), false);
  retry.fn(); // A callback already queued by the event loop must also be harmless.
  await new Promise(setImmediate);
  assert.equal(playCalls, before);
});

test("completed one-time actions do not rearm after reinitialization", async () => {
  rows = [action({ lastRun: Math.floor(Date.now() / 1000) })];
  await scheduler.initializeSchedules();
  assert.equal(scheduler.getScheduleInfo().registrySize, 0);
});
