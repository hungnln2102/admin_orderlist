const { TABLES, COLS, SCHEMAS } = require('../tables');
exports.up = async knex => {
  const C = COLS.GOOGLE_ONE_STORAGE_SNAPSHOTS;
  await knex.schema.withSchema(SCHEMAS.WAREHOUSE).createTable(TABLES.GOOGLE_ONE_STORAGE_SNAPSHOTS.split('.').pop(), t => {
    t.bigInteger(C.ACCOUNT_ID).primary().references(COLS.ACCOUNTS.ID).inTable(TABLES.ACCOUNTS).onDelete('CASCADE');
    t.timestamp(C.LAST_ATTEMPT_AT, { useTz: true }).notNullable();
    t.timestamp(C.LAST_SUCCESS_AT, { useTz: true });
    t.text(C.STATUS).notNullable(); t.jsonb(C.DATA); t.text(C.LAST_ERROR);
  });
};
exports.down = knex => knex.schema.dropTable(TABLES.GOOGLE_ONE_STORAGE_SNAPSHOTS);
