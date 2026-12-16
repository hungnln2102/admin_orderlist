const { db, TABLES, COLS } = require("@/db");

const O = COLS.ORDER_LIST;
const P = COLS.PURCHASE_ORDERS;
const LOG = COLS.SUPPLIER_ORDER_COST_LOG;
const purchaseAliases = {
  [O.ID_ORDER]: P.ORDER_CODE,
  [O.ID_PRODUCT]: P.PRODUCT_ID,
  [O.INFORMATION_ORDER]: P.ORDER_INFO,
  [O.SUPPLY_ID]: P.SUPPLIER_ID,
  [O.COST]: P.PURCHASE_COST,
};

const isPurchaseCode = (value) => String(value || "").trim().toUpperCase().startsWith("MAVN");
const purchaseColumn = (column) => purchaseAliases[column] || column;
const supplierLogOrderColumn = (purchase) => purchase ? LOG.PURCHASE_ORDER_ID : LOG.ORDER_LIST_ID;
function excludeLegacyPurchases(query, orderCode = `${TABLES.ORDER_LIST}.${O.ID_ORDER}`) {
  return query.whereNotExists(function () {
    this.select(P.ID).from(TABLES.PURCHASE_ORDERS)
      .whereColumn(P.ORDER_CODE, orderCode);
  });
}

function orderTable(trx, purchase = false) {
  const query = (trx || db)(purchase ? TABLES.PURCHASE_ORDERS : TABLES.ORDER_LIST);
  return purchase ? query : excludeLegacyPurchases(query);
}

function orderWriteFields(fields, purchase) {
  if (!purchase) return fields;
  return Object.fromEntries(Object.entries(fields).map(([column, value]) => [purchaseColumn(column), value]));
}

function orderRecord(row, purchase) {
  if (!row || !purchase) return row;
  const order = { ...row, order_kind: "purchase" };
  for (const [alias, column] of Object.entries(purchaseAliases)) {
    order[alias] = order[column];
    delete order[column];
  }
  return order;
}

function projectOrders(purchase) {
  const query = orderTable(null, purchase);
  const projection = Object.fromEntries(Object.values(O).map((column) => [
    column, purchase ? purchaseColumn(column) : column,
  ]));
  // Keep the same searchable representation for both product identifiers.
  delete projection[O.ID_PRODUCT];
  if (purchase) projection[O.PAYMENT_CYCLE] = db.raw("null::jsonb");
  return query.select(projection,
    db.raw("CAST(?? AS text) AS ??", [purchase ? P.PRODUCT_ID : O.ID_PRODUCT, O.ID_PRODUCT]),
    db.raw("CAST(? AS text) AS ??", [purchase ? "purchase" : "sales", "order_kind"])
  );
}

module.exports = {
  isPurchaseCode, excludeLegacyPurchases, orderTable, orderWriteFields, orderRecord, purchaseColumn,
  supplierLogOrderColumn, projectOrders,
};
