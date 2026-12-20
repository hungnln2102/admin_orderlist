const { SCHEMAS, TABLES, COLS } = require("../tables");

const J = COLS.CRON_JOBS;
const handlers = [
  "credit_overdraft_accrual",
  "credit_overdraft_statement_close",
  "credit_card_due_evaluation",
];
const ids = handlers.map((key) => `task_${key}`);
const hasRetiredAt = (knex) => knex.schema.withSchema(SCHEMAS.SYSTEM).hasColumn("cron_jobs", J.RETIRED_AT);

// Knex wraps this migration in one transaction. Keep the parent rows because
// deleting a cron job also deletes its execution history via ON DELETE CASCADE.
exports.up = async (knex) => {
  if (!(await hasRetiredAt(knex))) {
    await knex.schema.alterTable(TABLES.CRON_JOBS, (table) => {
      table.timestamp(J.RETIRED_AT, { useTz: true }).nullable();
    });
  }

  const jobs = await knex(TABLES.CRON_JOBS)
    .select(J.ID, J.HANDLER_KEY)
    .whereIn(J.ID, ids).orWhereIn(J.HANDLER_KEY, handlers)
    .forUpdate();
  for (const job of jobs) {
    const key = job[J.HANDLER_KEY];
    if (!handlers.includes(key) || job[J.ID] !== `task_${key}`) {
      throw new Error(`Unexpected credit cron job mapping: ${job[J.ID]}`);
    }
  }

  await knex(TABLES.CRON_JOBS).whereIn(J.ID, jobs.map((job) => job[J.ID]))
    .where((query) => query.whereNull(J.RETIRED_AT).orWhere(J.ENABLED, true))
    .update({
      [J.ENABLED]: false,
      [J.RETIRED_AT]: knex.raw("COALESCE(??, CURRENT_TIMESTAMP)", [J.RETIRED_AT]),
      [J.UPDATED_AT]: knex.fn.now(),
    });
};

exports.down = async (knex) => {
  if (!(await hasRetiredAt(knex))) return;
  // Restoring an older scheduler must never restart financial jobs automatically.
  await knex(TABLES.CRON_JOBS).whereIn(J.ID, ids).whereNotNull(J.RETIRED_AT)
    .update({ [J.ENABLED]: false });
  await knex.schema.alterTable(TABLES.CRON_JOBS, (table) => table.dropColumn(J.RETIRED_AT));
};
