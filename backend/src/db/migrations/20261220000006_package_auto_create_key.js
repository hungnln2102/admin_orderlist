const { TABLES, COLS } = require('../tables');
exports.up = async (knex) => {
  const R = COLS.WAREHOUSE_PACKAGE_RULES;
  await knex.schema.alterTable(TABLES.WAREHOUSE_PACKAGE_RULES, (table) => {
    table.boolean(R.AUTO_CREATE_KEY).notNullable().defaultTo(false);
  });
  // Previously enabling warehouse fulfillment also enabled automatic key creation.
  await knex(TABLES.WAREHOUSE_PACKAGE_RULES).where(R.ENABLED, true).update({ [R.AUTO_CREATE_KEY]: true });
  await knex.raw('ALTER TABLE ?? ADD CONSTRAINT ?? CHECK (NOT ?? OR (?? AND ?? IS NOT NULL))', [
    TABLES.WAREHOUSE_PACKAGE_RULES, 'warehouse_auto_key_requires_fulfillment', R.AUTO_CREATE_KEY, R.ENABLED, R.TAG_ID,
  ]);
};
exports.down = async (knex) => {
  await knex.raw('ALTER TABLE ?? DROP CONSTRAINT ??', [TABLES.WAREHOUSE_PACKAGE_RULES, 'warehouse_auto_key_requires_fulfillment']);
  await knex.schema.alterTable(TABLES.WAREHOUSE_PACKAGE_RULES, (table) => table.dropColumn(COLS.WAREHOUSE_PACKAGE_RULES.AUTO_CREATE_KEY));
};
