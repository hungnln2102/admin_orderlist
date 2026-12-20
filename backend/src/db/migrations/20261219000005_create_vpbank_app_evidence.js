const { TABLES, COLS } = require("../tables");

exports.up = async (knex) => {
  const E = COLS.VPBANK_APP_EVIDENCE;
  await knex.schema.createTable(TABLES.VPBANK_APP_EVIDENCE, (table) => {
    table.string(E.KEY, 64).notNullable();
    table.primary([E.KEY], { constraintName: "vpbank_app_evidence_pkey" });
    table.string(E.MASK, 48).notNullable();
    table.timestamp(E.OCCURRED_AT, { useTz: true }).notNullable();
    table.string(E.DIRECTION, 16).notNullable();
    table.bigInteger(E.AMOUNT).notNullable();
    table.bigInteger(E.OBSERVED).notNullable();
    table.string(E.REFERENCE, 64);
    table.string(E.CONTENT, 500);
    table.string(E.INSTRUMENT, 32);
    table.string(E.STATUS, 24).notNullable();
    table.string(E.REASON, 80);
    table.bigInteger(E.ACCOUNT_ID);
    table.bigInteger(E.LEDGER_ID);
    table.index([E.STATUS, E.OCCURRED_AT], "vpbank_app_evidence_status_time");
    table.check("direction IN ('INFLOW', 'OUTFLOW') AND amount > 0", [], "vpbank_app_evidence_valid_movement");
    table.check("status IN ('RECEIVED', 'APPLIED', 'MANUAL_REVIEW')", [], "vpbank_app_evidence_valid_status");
  });
};
exports.down = (knex) => knex.schema.dropTable(TABLES.VPBANK_APP_EVIDENCE);
