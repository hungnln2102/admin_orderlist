const { TABLES, COLS } = require("../tables");

exports.up = async function up(knex) {
  await knex.raw("ALTER TABLE ?? ALTER COLUMN ?? TYPE VARCHAR(32), ALTER COLUMN ?? DROP NOT NULL",
    [TABLES.BANK_INSTRUMENT_MAPPINGS, COLS.BANK_INSTRUMENT_MAPPINGS.MASKED_SUFFIX,
      COLS.BANK_INSTRUMENT_MAPPINGS.MASKED_SUFFIX]);
};

exports.down = async function down(knex) {
  const table = TABLES.BANK_INSTRUMENT_MAPPINGS;
  const mask = COLS.BANK_INSTRUMENT_MAPPINGS.MASKED_SUFFIX;
  const incompatible = await knex(table).whereNull(mask).orWhereRaw("length(??) > 8", [mask]).first();
  if (incompatible) throw new Error("Remove incompatible VPBank instrument identifiers before rollback");
  await knex.raw("ALTER TABLE ?? ALTER COLUMN ?? SET NOT NULL, ALTER COLUMN ?? TYPE VARCHAR(8)", [table, mask, mask]);
};
