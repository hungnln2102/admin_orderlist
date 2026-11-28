const { TABLES, COLS } = require("../tables");

const receiptId = COLS.FINANCIAL_ACCOUNT_LEDGER.RECEIPT_ID;
const uniqueName = "financial_account_ledger_receipt_id_unique";

exports.up = async (knex) => {
  await knex.schema.alterTable(TABLES.FINANCIAL_ACCOUNT_LEDGER, (table) => {
    table.bigInteger(receiptId).references(COLS.PAYMENT_RECEIPT.ID)
      .inTable(TABLES.PAYMENT_RECEIPT).onDelete("SET NULL");
    table.unique([receiptId], { indexName: uniqueName });
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable(TABLES.FINANCIAL_ACCOUNT_LEDGER, (table) => {
    table.dropUnique([receiptId], uniqueName);
    table.dropColumn(receiptId);
  });
};
