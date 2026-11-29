const { COLS, TABLES } = require("../tables");

const table = TABLES.SUPPLIER_ORDER_COST_LOG;
const status = COLS.SUPPLIER_ORDER_COST_LOG.NCC_PAYMENT_STATUS;

const legacyStatuses = [
  ["Chưa Thanh Toán", "UNPAID"],
  ["Đã Thanh Toán", "PAID"],
  ["Đã Hủy", "CANCELED"],
  ["Hủy", "CANCELED"],
];

exports.config = { transaction: true };

exports.up = async (knex) => {
  await knex.raw("ALTER TABLE ?? ALTER COLUMN ?? SET DEFAULT 'UNPAID'", [table, status]);

  for (const [legacy, code] of legacyStatuses) {
    await knex(table).where(status, legacy).update({ [status]: code });
  }

  const [{ count }] = await knex(table)
    .whereNotIn(status, ["UNPAID", "PAID", "CANCELED"])
    .orWhereNull(status)
    .count("* as count");
  if (Number(count) > 0) {
    console.warn(`Supplier payment status migration left ${count} unrecognized row(s) unchanged.`);
  }
};

exports.down = async (knex) => {
  await knex.raw("LOCK TABLE ?? IN SHARE ROW EXCLUSIVE MODE", [table]);

  for (const [legacy, code] of legacyStatuses.slice(0, 3)) {
    await knex(table).where(status, code).update({ [status]: legacy });
  }
};
