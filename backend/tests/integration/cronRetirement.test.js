const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const knex = require("knex");

test("retirement preserves execution logs, custom jobs and savings; rollback never enables jobs", async (t) => {
  if (!process.env.TEST_DATABASE_URL) return t.skip("Requires a local TEST_DATABASE_URL");
  const url = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.match(url.pathname.slice(1), /(^|[_-])test([_-]|$)/i);
  assert.equal(url.search, "");
  const db = knex({ client: "pg", connection: url.href });
  let trx;
  t.after(async () => {
    if (trx && !trx.isCompleted()) await trx.rollback();
    await db.destroy();
  });
  trx = await db.transaction();
  const schema = "test_cron_" + randomUUID().replaceAll("-", "");
  process.env.DB_SCHEMA_SYSTEM = schema;
  const { TABLES, COLS } = require("../../src/db/tables");
  assert.equal(TABLES.CRON_JOBS, schema + ".cron_jobs");
  await require("../../src/db/migrations/20261023000001_cron_jobs").up(trx);
  await require("../../src/db/migrations/20261103000004_register_credit_ledger_jobs").up(trx);
  const migration = require("../../src/db/migrations/20261219000002_retire_credit_ledger_jobs");
  const jobs = () => trx(TABLES.CRON_JOBS);
  const ids = ["task_credit_overdraft_accrual", "task_credit_overdraft_statement_close", "task_credit_card_due_evaluation"];
  const custom = { id: "custom_test", name: "Custom", group_name: "finance", frequency: "daily", time: "12:00", enabled: false };
  await jobs().insert(custom);
  await trx(TABLES.CRON_JOB_LOGS).insert({
    job_id: ids[0], duration_ms: 1, status: "success", output: "historical", triggered_by: "cron_schedule",
  });
  for (const [id, handler_key] of [[ids[0], "other"], [custom.id, "credit_overdraft_accrual"]]) {
    await assert.rejects(trx.transaction(async (inner) => {
      await inner(TABLES.CRON_JOBS).where({ id }).update({ handler_key });
      await migration.up(inner);
    }), /Unexpected credit cron job mapping/);
    assert.equal(await trx.schema.withSchema(schema).hasColumn("cron_jobs", "retired_at"), false);
  }
  await migration.up(trx);
  const retired = await jobs().whereNotNull("retired_at").orderBy("id");
  assert.deepEqual(retired.map(row => row.id), [...ids].sort());
  assert.ok(retired.every(row => !row.enabled));
  await migration.up(trx);
  assert.deepEqual(await jobs().whereNotNull("retired_at").orderBy("id"), retired);
  const originalRetirement = new Date("2026-01-01T00:00:00Z");
  await jobs().where({ id: ids[0] }).update({ enabled: true, retired_at: originalRetirement });
  await migration.up(trx);
  const repaired = await jobs().where({ id: ids[0] }).first();
  assert.equal(repaired.enabled, false);
  assert.deepEqual(repaired.retired_at, originalRetirement);

  const service = { exports: {} };
  require("node:vm").runInNewContext(require("node:fs").readFileSync(
    require.resolve("../../src/domains/system/services/cronJobService"), "utf8"
  ), {
    module: service,
    require: (name) => name === "@/db" ? { db: trx, TABLES, COLS, withTransaction: fn => trx.transaction(fn) } : {},
  });
  const visible = await service.exports.listJobs();
  assert.ok(!visible.some(job => ids.includes(job.id)));
  assert.ok(visible.some(job => job.id === custom.id));
  assert.ok(visible.some(job => job.id === "task_credit_savings_profit" && job.enabled));
  await assert.rejects(service.exports.updateJob(ids[0], { enabled: true }), /not found/);
  assert.equal((await service.exports.listLogs(ids[0]))[0].output, "historical");
  await migration.down(trx);
  assert.equal(await trx.schema.withSchema(schema).hasColumn("cron_jobs", "retired_at"), false);
  assert.equal((await jobs().whereIn("id", ids).where({ enabled: false })).length, 3);
  assert.equal((await service.exports.listLogs(ids[0]))[0].output, "historical");
  await jobs().where({ id: ids[2] }).del();
  await migration.up(trx);
  assert.equal((await jobs().whereNotNull("retired_at")).length, 2);
  assert.equal(await jobs().where({ id: ids[2] }).first(), undefined);
  await trx.rollback();
});
