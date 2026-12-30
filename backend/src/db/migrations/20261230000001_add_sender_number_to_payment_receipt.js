const { TABLES, COLS } = require("../tables");

const TABLE = TABLES.PAYMENT_RECEIPT;
const COL = COLS.PAYMENT_RECEIPT.SENDER_NUMBER;

exports.up = async function (knex) {
  await knex.raw("ALTER TABLE ?? ADD COLUMN IF NOT EXISTS ?? TEXT NULL", [TABLE, COL]);
};

exports.down = async function (knex) {
  await knex.raw("ALTER TABLE ?? DROP COLUMN IF EXISTS ??", [TABLE, COL]);
};
