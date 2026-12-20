const { TABLES, COLS } = require("../tables");

exports.up = async function (knex) {
  await knex.schema.alterTable(TABLES.FINANCIAL_ACCOUNTS, (table) => {
    table.timestamp(COLS.FINANCIAL_ACCOUNTS.BANK_MOVEMENT_CUTOVER_AT, { useTz: true })
      .nullable();
    table.jsonb(COLS.FINANCIAL_ACCOUNTS.BANK_MOVEMENT_BASELINE).nullable();
  });
};

exports.down = async function (knex) {
  await knex.schema.alterTable(TABLES.FINANCIAL_ACCOUNTS, (table) => {
    table.dropColumn(COLS.FINANCIAL_ACCOUNTS.BANK_MOVEMENT_CUTOVER_AT);
    table.dropColumn(COLS.FINANCIAL_ACCOUNTS.BANK_MOVEMENT_BASELINE);
  });
};
