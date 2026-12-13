const { TABLES, COLS } = require("../../db/tables");

exports.up = (knex) => knex.schema.alterTable(TABLES.ACCOUNT_SLOTS, (table) => {
  table.string(COLS.ACCOUNT_SLOTS.PROFILE_NAME, 255).nullable();
});

exports.down = (knex) => knex.schema.alterTable(TABLES.ACCOUNT_SLOTS, (table) => {
  table.dropColumn(COLS.ACCOUNT_SLOTS.PROFILE_NAME);
});
