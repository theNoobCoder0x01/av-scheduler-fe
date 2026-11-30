const { test } = require("node:test");
const assert = require("node:assert/strict");
let refreshes = 0;
const queries = [];
function stub(relative, exports) {
  const filename = require.resolve(relative);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
}
stub("../api-server/lib/db.ts", {
  query: async (sql, params) => { queries.push({ sql, params }); return [{ id: 7, time: "12:00", is_daily: 1, is_active: 1 }]; },
  execute: async () => ({ lastID: 7 }),
});
stub("../api-server/lib/scheduler.ts", { actionScheduler: { initializeSchedules: async () => { refreshes++; } } });
const { SchedulerService } = require("../api-server/services/scheduler.service.ts");

test("execution bookkeeping does not rebuild schedules; definition edits do", async () => {
  await SchedulerService.patchScheduledAction(7, { lastRun: 123, nextRun: 234, retryCount: 0 });
  assert.equal(refreshes, 0);
  await SchedulerService.patchScheduledAction(7, { isActive: false });
  assert.equal(refreshes, 1);
  const rows = await SchedulerService.getAllScheduledActions();
  assert.equal(rows[0].id, "7");
  assert(!queries.at(-1).sql.includes("JOIN"), "calendar overlaps must not duplicate or overwrite scheduled events");
  await SchedulerService.createScheduledAction({ actionType: "pause", time: "12:00", isDaily: true });
  assert.deepEqual(queries.at(-1).params, [7], "read created action using its own insert result");
});
