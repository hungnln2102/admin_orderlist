const { TABLES, COLS } = require("../tables");

exports.up = async (knex) => {
  const C = COLS.VPBANK_RECOVERY_CASES;
  const P = COLS.VPBANK_RECOVERY_ALLOCATIONS;
  const A = COLS.FINANCIAL_ACCOUNTS;
  const L = COLS.FINANCIAL_ACCOUNT_LEDGER;
  await knex.schema.createTable(TABLES.VPBANK_RECOVERY_CASES, (table) => {
    table.bigIncrements(C.ID);
    table.bigInteger(C.ACCOUNT_ID).notNullable().references(A.ID).inTable(TABLES.FINANCIAL_ACCOUNTS);
    table.bigInteger(C.LEDGER_ID).notNullable().references(L.ID).inTable(TABLES.FINANCIAL_ACCOUNT_LEDGER);
    table.unique([C.LEDGER_ID], "vpbank_recovery_cases_ledger_unique");
    table.timestamp(C.OBSERVED_AT, { useTz: true }).notNullable();
    table.bigInteger(C.OBSERVED_BALANCE).notNullable();
    table.bigInteger(C.SYSTEM_BALANCE).notNullable();
    table.bigInteger(C.ADJUSTMENT).notNullable();
    table.boolean(C.HAD_ADJUSTMENT).notNullable();
    table.boolean(C.ORDER_UNVERIFIED).notNullable();
    table.timestamp(C.CREATED_AT, { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.index([C.ACCOUNT_ID, C.OBSERVED_AT], "vpbank_recovery_cases_account_time");
  });
  await knex.schema.createTable(TABLES.VPBANK_RECOVERY_ALLOCATIONS, (table) => {
    table.bigIncrements(P.ID);
    table.bigInteger(P.CASE_ID).notNullable().references(C.ID).inTable(TABLES.VPBANK_RECOVERY_CASES);
    table.bigInteger(P.AMOUNT).notNullable();
    table.string(P.DIRECTION, 8).notNullable();
    table.string(P.DESCRIPTION, 500).notNullable();
    table.bigInteger(P.CATEGORY_ID).references(COLS.PERSONAL_SPENDING_CATEGORIES.ID).inTable(TABLES.PERSONAL_SPENDING_CATEGORIES);
    table.string(P.IDEMPOTENCY_KEY, 128).notNullable();
    table.string(P.ACTOR_ID, 128).notNullable();
    table.timestamp(P.CREATED_AT, { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp(P.REVERSED_AT, { useTz: true });
    table.string(P.REVERSED_BY, 128);
    table.string(P.REVERSAL_REASON, 500);
    table.string(P.REVERSAL_KEY, 128);
    table.unique([P.CASE_ID, P.IDEMPOTENCY_KEY], "vpbank_recovery_alloc_key_unique");
    table.unique([P.CASE_ID, P.REVERSAL_KEY], "vpbank_recovery_reversal_key_unique");
    table.check("?? > 0 AND ?? IN ('INFLOW', 'OUTFLOW')", [P.AMOUNT, P.DIRECTION], "vpbank_recovery_alloc_valid");
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTable(TABLES.VPBANK_RECOVERY_ALLOCATIONS);
  await knex.schema.dropTable(TABLES.VPBANK_RECOVERY_CASES);
};
