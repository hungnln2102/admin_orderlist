const { TABLES, COLS } = require("../tables");

exports.up = async function (knex) {
  const column = COLS.PERSONAL_ASSETS.PROFIT_DEDUCTION_RATE;
  await knex.schema.alterTable(TABLES.PERSONAL_ASSETS, (table) => {
    table.decimal(column, 7, 4).notNullable().defaultTo(0);
  });
  await knex.raw("ALTER TABLE ?? ADD CONSTRAINT ?? CHECK (?? BETWEEN 0 AND 100)", [
    TABLES.PERSONAL_ASSETS, "personal_assets_profit_deduction_range", column,
  ]);
};

exports.down = async function (knex) {
  await knex.schema.alterTable(TABLES.PERSONAL_ASSETS, (table) => {
    table.dropColumn(COLS.PERSONAL_ASSETS.PROFIT_DEDUCTION_RATE);
  });
};
