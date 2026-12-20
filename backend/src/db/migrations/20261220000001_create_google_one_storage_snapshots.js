const { TABLES, COLS, SCHEMAS } = require('../tables');
exports.up = async knex => {
  const C = COLS.GOOGLE_ONE_STORAGE_SNAPSHOTS;
  const name = TABLES.GOOGLE_ONE_STORAGE_SNAPSHOTS.split('.').pop();
  if (await knex.schema.withSchema(SCHEMAS.WAREHOUSE).hasTable(name)) {
    // The browser sidecar was deployed before this migration was registered.
    const columns = await knex.withSchema(SCHEMAS.WAREHOUSE).table(name).columnInfo();
    const expected = { [C.ACCOUNT_ID]: 'bigint', [C.LAST_ATTEMPT_AT]: 'timestamp with time zone',
      [C.LAST_SUCCESS_AT]: 'timestamp with time zone', [C.STATUS]: 'text', [C.DATA]: 'jsonb', [C.LAST_ERROR]: 'text' };
    if (Object.entries(expected).some(([key, type]) => columns[key]?.type !== type))
      throw new Error('Existing Google One snapshot schema is incompatible; refusing migration.');
    return;
  }
  await knex.schema.withSchema(SCHEMAS.WAREHOUSE).createTable(TABLES.GOOGLE_ONE_STORAGE_SNAPSHOTS.split('.').pop(), t => {
    t.bigInteger(C.ACCOUNT_ID).primary().references(COLS.ACCOUNTS.ID).inTable(TABLES.ACCOUNTS).onDelete('CASCADE');
    t.timestamp(C.LAST_ATTEMPT_AT, { useTz: true }).notNullable();
    t.timestamp(C.LAST_SUCCESS_AT, { useTz: true });
    t.text(C.STATUS).notNullable(); t.jsonb(C.DATA); t.text(C.LAST_ERROR);
  });
};
exports.down = knex => knex.schema.dropTable(TABLES.GOOGLE_ONE_STORAGE_SNAPSHOTS);
