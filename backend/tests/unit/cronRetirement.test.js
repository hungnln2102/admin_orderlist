const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { COLS, TABLES } = require("../../src/db/tables");

test("retired jobs cannot run manually, on refresh or through the watchdog", async t => {
  // Use a registered handler and enabled=true to prove retirement itself blocks execution.
  const job = { id: "retired", handler_key: "credit_savings_profit", enabled: true, retired_at: new Date() };
  const task = t.mock.fn(async () => ({}));
  const schedule = t.mock.fn();
  const query = {
    whereNull: t.mock.fn(() => query),
    where: t.mock.fn(() => query),
    whereNotNull: t.mock.fn(async () => []),
  };
  const service = {
    getJob: async () => job,
    recordExecution: t.mock.fn(),
  };
  const scheduler = { exports: {} };
  const imports = {
    "@/db": { COLS, TABLES, db: () => query },
    "@/domains/system/services/cronJobService": service,
    "./tasks/creditSavingsProfitTask": { creditSavingsProfitTask: task },
    "node-cron": { schedule },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../../src/scheduler"), "utf8"), {
    module: scheduler, require: name => imports[name] || {},
    console: { error: assert.fail },
  });
  await scheduler.exports.refreshJob(job.id);
  await assert.rejects(scheduler.exports.runJobNow(job.id), /ngừng hoạt động/);
  await scheduler.exports.checkAndRunMissedJobs();
  assert.equal(query.whereNull.mock.calls[0].arguments[0], "retired_at");
  assert.equal(schedule.mock.callCount(), 0);
  assert.equal(task.mock.callCount(), 0);
  assert.equal(service.recordExecution.mock.callCount(), 0);
  job.retired_at = null;
  await scheduler.exports.runJobNow(job.id);
  assert.equal(task.mock.callCount(), 1);
  assert.equal(service.recordExecution.mock.callCount(), 1);
});
