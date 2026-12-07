const { TABLES, COLS } = require("../tables");

const SS = COLS.ACCOUNT_SLOTS;
const CONSTRAINT_NAME = "chk_account_slots_session_auth_state";

exports.up = async function up(knex) {
  await knex.raw(
    `ALTER TABLE ?? ADD COLUMN IF NOT EXISTS ?? VARCHAR(24) NOT NULL DEFAULT 'IDLE'`,
    [TABLES.ACCOUNT_SLOTS, SS.SESSION_AUTH_STATE]
  );

  await knex.raw(
    `UPDATE ?? SET ?? = CASE WHEN ?? = true THEN 'AUTHENTICATED' ELSE 'IDLE' END`,
    [TABLES.ACCOUNT_SLOTS, SS.SESSION_AUTH_STATE, SS.SESSION_IS_AUTHENTICATED]
  );

  await knex.raw(
    `ALTER TABLE ?? DROP CONSTRAINT IF EXISTS ??`,
    [TABLES.ACCOUNT_SLOTS, CONSTRAINT_NAME]
  );

  await knex.raw(
    `ALTER TABLE ?? ADD CONSTRAINT ?? CHECK (?? IN ('VERIFYING', 'IDLE', 'AUTHENTICATED'))`,
    [TABLES.ACCOUNT_SLOTS, CONSTRAINT_NAME, SS.SESSION_AUTH_STATE]
  );
};

exports.down = async function down(knex) {
  await knex.raw(
    `ALTER TABLE ?? DROP CONSTRAINT IF EXISTS ??`,
    [TABLES.ACCOUNT_SLOTS, CONSTRAINT_NAME]
  );

  await knex.raw(
    `ALTER TABLE ?? DROP COLUMN IF EXISTS ??`,
    [TABLES.ACCOUNT_SLOTS, SS.SESSION_AUTH_STATE]
  );
};
