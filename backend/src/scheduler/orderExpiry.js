const { COLS } = require("@/db");
const { orderTable, orderRecord } = require("@/domains/orders/services/orderStorage");

const todaySql = "(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date";

async function selectOrdersAtExpiry(connection, days, statuses) {
  const batches = await Promise.all([false, true].map(async (purchase) => {
    const column = purchase ? COLS.PURCHASE_ORDERS : COLS.ORDER_LIST;
    const orders = await orderTable(connection, purchase)
      .whereRaw(`(??::date - ${todaySql}) = ?`, [column.EXPIRED_AT, days])
      .whereIn(column.STATUS, statuses)
      .select("*");
    return orders.map((order) => ({ ...orderRecord(order, purchase), days_left: days }));
  }));
  return batches.flat().sort((a, b) => {
    const aId = BigInt(a.id);
    const bId = BigInt(b.id);
    return aId > bId ? -1 : aId < bId ? 1 : 0;
  });
}

module.exports = { todaySql, selectOrdersAtExpiry };
