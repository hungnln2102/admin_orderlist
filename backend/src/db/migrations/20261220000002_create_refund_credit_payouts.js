const { TABLES, COLS, SCHEMAS } = require('../tables');
exports.up = async knex => {
  const C=COLS.REFUND_CREDIT_PAYOUTS;
  await knex.schema.withSchema(SCHEMAS.RECEIPT).createTable('refund_credit_payouts', t=>{
    t.bigIncrements(C.ID);
    t.bigInteger(C.CREDIT_NOTE_ID).notNullable().references(COLS.REFUND_CREDIT_NOTES.ID).inTable(TABLES.REFUND_CREDIT_NOTES).onDelete('RESTRICT');
    t.bigInteger(C.RECEIPT_ID).notNullable().references(COLS.PAYMENT_RECEIPT.ID).inTable(TABLES.PAYMENT_RECEIPT).onDelete('RESTRICT');
    t.bigInteger(C.ALLOCATION_ID).notNullable().unique().references(COLS.PAYMENT_RECEIPT_ALLOCATIONS.ID).inTable(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).onDelete('RESTRICT');
    t.decimal(C.AMOUNT,15,2).notNullable();t.check('?? > 0',[C.AMOUNT]);
    t.string(C.REQUEST_KEY,128).notNullable().unique();t.jsonb(C.REQUEST_DATA).notNullable();
    t.text(C.CREATED_BY).notNullable();t.timestamp(C.CREATED_AT,{useTz:true}).notNullable().defaultTo(knex.raw('clock_timestamp()'));
    t.index(C.CREDIT_NOTE_ID);
  });
};
exports.down=knex=>knex.schema.dropTable(TABLES.REFUND_CREDIT_PAYOUTS);
