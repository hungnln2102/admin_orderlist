const { TABLES, COLS } = require("../tables");

const C = COLS.SEPAY_WEBHOOK_INBOX;

exports.up = async function (knex) {
  await knex.schema.createTable(TABLES.SEPAY_WEBHOOK_INBOX, (table) => {
    table.bigIncrements(C.ID).primary();
    table.text(C.TRANSACTION_ID).notNullable().unique();
    table.string(C.PAYLOAD_FINGERPRINT, 64).notNullable();
    table.text(C.ACCOUNT_NUMBER).nullable();
    table.text(C.GATEWAY).notNullable();
    table.string(C.DIRECTION, 3).notNullable();
    table.decimal(C.AMOUNT, 20, 0).notNullable();
    table.text(C.BANK_REFERENCE).nullable();
    table.text(C.CONTENT).nullable();
    table.timestamp(C.OCCURRED_AT, { useTz: true }).nullable();
    table.timestamp(C.RECEIVED_AT, { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp(C.UPDATED_AT, { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.bigInteger(C.FINANCIAL_ACCOUNT_ID).nullable()
      .references(COLS.FINANCIAL_ACCOUNTS.ID).inTable(TABLES.FINANCIAL_ACCOUNTS).onDelete("SET NULL");
    table.string(C.ACCOUNT_SCOPE, 8).nullable();
    table.string(C.STATUS, 16).notNullable().defaultTo("PENDING");
    table.text(C.REASON).nullable();
    table.index([C.STATUS, C.RECEIVED_AT]);
    table.index([C.FINANCIAL_ACCOUNT_ID, C.OCCURRED_AT]);
  });
  await knex.raw("ALTER TABLE ?? ADD CONSTRAINT ?? CHECK (?? IN ('IN', 'OUT')), ADD CONSTRAINT ?? CHECK (?? IN ('PENDING', 'REVIEW', 'APPLIED')), ADD CONSTRAINT ?? CHECK (?? IS NULL OR ?? IN ('SHOP', 'PERSONAL')), ADD CONSTRAINT ?? CHECK (?? > 0)", [
    TABLES.SEPAY_WEBHOOK_INBOX,
    "sepay_webhook_inbox_direction_check", C.DIRECTION,
    "sepay_webhook_inbox_status_check", C.STATUS,
    "sepay_webhook_inbox_scope_check", C.ACCOUNT_SCOPE, C.ACCOUNT_SCOPE,
    "sepay_webhook_inbox_amount_check", C.AMOUNT,
  ]);
};

exports.down = async function (knex) {
  await knex.schema.dropTable(TABLES.SEPAY_WEBHOOK_INBOX);
};
