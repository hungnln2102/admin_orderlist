const { TABLES: T, COLS: C } = require('../tables');
exports.up = async (knex) => {
  const constraints = await knex.raw('SELECT conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid = ?::regclass AND contype = ?', [T.WAREHOUSE_PACKAGE_RULES, 'c']);
  for (const row of constraints.rows) if (/tag_id.*IS NOT NULL/i.test(row.definition)) {
    await knex.raw('ALTER TABLE ?? DROP CONSTRAINT ??', [T.WAREHOUSE_PACKAGE_RULES, row.conname]);
  }
  await knex.raw('ALTER TABLE ?? ADD CONSTRAINT ?? CHECK (?? > 0)', [T.WAREHOUSE_PACKAGE_RULES, 'warehouse_rule_positive_slots', C.WAREHOUSE_PACKAGE_RULES.SLOTS]);
  await knex.raw('ALTER TABLE ?? ADD CONSTRAINT ?? CHECK (NOT ?? OR ??)', [T.WAREHOUSE_PACKAGE_RULES, 'warehouse_auto_key_requires_enabled', C.WAREHOUSE_PACKAGE_RULES.AUTO_CREATE_KEY, C.WAREHOUSE_PACKAGE_RULES.ENABLED]);
};
exports.down = async () => { throw new Error('Manual-source rules may have no required service; restore a verified backup to revert.'); };
