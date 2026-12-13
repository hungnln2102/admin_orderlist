const { TABLES, COLS } = require("../tables");
const R = COLS.CREDIT_RECONCILIATION_RECORDS;
exports.up = async (knex) => {
  await knex.schema.alterTable(TABLES.CREDIT_RECONCILIATION_RECORDS, (table) => {
    table.bigInteger(R.PERSONAL_DEBT_ID).nullable().references(COLS.PERSONAL_DEBTS.ID)
      .inTable(TABLES.PERSONAL_DEBTS).onDelete("RESTRICT");
  });
  await knex.raw("ALTER TABLE ?? ALTER COLUMN ?? DROP NOT NULL", [TABLES.CREDIT_RECONCILIATION_RECORDS, R.ACCOUNT_ID]);
  await knex.raw("ALTER TABLE ?? ADD CONSTRAINT credit_observation_target CHECK (num_nonnulls(??, ??) = 1)",
    [TABLES.CREDIT_RECONCILIATION_RECORDS, R.ACCOUNT_ID, R.PERSONAL_DEBT_ID]);
  await knex.raw("ALTER TABLE ?? ADD CONSTRAINT credit_observation_statement_target CHECK (?? IS NULL OR ?? IS NOT NULL)",
    [TABLES.CREDIT_RECONCILIATION_RECORDS, R.STATEMENT_ID, R.ACCOUNT_ID]);
  await knex.raw("CREATE UNIQUE INDEX uq_direct_debt_observation_source ON ?? (??, ??, ??) WHERE ?? IS NOT NULL AND ?? IS NOT NULL",
    [TABLES.CREDIT_RECONCILIATION_RECORDS, R.PERSONAL_DEBT_ID, R.SOURCE_KIND, R.SOURCE_REFERENCE, R.PERSONAL_DEBT_ID, R.SOURCE_REFERENCE]);
};
exports.down = async (knex) => {
  const direct = await knex(TABLES.CREDIT_RECONCILIATION_RECORDS).whereNotNull(R.PERSONAL_DEBT_ID).first(R.ID);
  if (direct) throw new Error("Direct debt observations exist; preserve or migrate evidence before rollback.");
  await knex.raw("DROP INDEX IF EXISTS ??", [`${TABLES.CREDIT_RECONCILIATION_RECORDS.split('.').slice(0,-1).join('.')}.uq_direct_debt_observation_source`]);
  await knex.raw("ALTER TABLE ?? DROP CONSTRAINT credit_observation_statement_target, DROP CONSTRAINT credit_observation_target", [TABLES.CREDIT_RECONCILIATION_RECORDS]);
  await knex.raw("ALTER TABLE ?? ALTER COLUMN ?? SET NOT NULL", [TABLES.CREDIT_RECONCILIATION_RECORDS, R.ACCOUNT_ID]);
  await knex.schema.alterTable(TABLES.CREDIT_RECONCILIATION_RECORDS, (table) => table.dropColumn(R.PERSONAL_DEBT_ID));
};
