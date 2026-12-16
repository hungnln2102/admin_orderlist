const { TABLES, COLS } = require("../tables");

const order = COLS.ORDER_LIST;
const allocation = COLS.PAYMENT_RECEIPT_ALLOCATIONS;

exports.up = async (knex) => {
  // Leave historical receipts untouched. A payment cycle starts at the first new allocation.
  await knex.schema.alterTable(TABLES.ORDER_LIST, (table) => {
    table.jsonb(order.PAYMENT_CYCLE).nullable();
  });
  await knex.schema.alterTable(TABLES.PAYMENT_RECEIPT_ALLOCATIONS, (table) => {
    table.jsonb(allocation.ORDER_PAYMENT_CYCLE).nullable();
  });
  await knex.raw("CREATE UNIQUE INDEX order_receipt_once ON ?? (??, ??) WHERE ?? IS NOT NULL", [
    TABLES.PAYMENT_RECEIPT_ALLOCATIONS, allocation.RECEIPT_ID, allocation.TARGET_CODE, allocation.ORDER_PAYMENT_CYCLE,
  ]);
  await knex.raw("CREATE UNIQUE INDEX order_receipt_request_once ON ?? ((?? ->> 'requestKey')) WHERE ?? IS NOT NULL", [
    TABLES.PAYMENT_RECEIPT_ALLOCATIONS, allocation.ORDER_PAYMENT_CYCLE, allocation.ORDER_PAYMENT_CYCLE,
  ]);
};

exports.down = async (knex) => {
  if (await knex(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).whereNotNull(allocation.ORDER_PAYMENT_CYCLE).first()) {
    throw new Error("Không thể xóa kỳ thanh toán đã phát sinh phân bổ.");
  }
  await knex.schema.alterTable(TABLES.PAYMENT_RECEIPT_ALLOCATIONS, (table) => {
    table.dropColumn(allocation.ORDER_PAYMENT_CYCLE);
  });
  await knex.schema.alterTable(TABLES.ORDER_LIST, (table) => {
    table.dropColumn(order.PAYMENT_CYCLE);
  });
};
