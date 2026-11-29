const { SCHEMAS, TABLES, COLS } = require("../tables");

const purchases = COLS.PURCHASE_ORDERS;
const orders = COLS.ORDER_LIST;
const purchaseTable = "purchase_orders";
const slotLog = COLS.PACKAGE_SLOT_DAILY_LOGS;
const supplierLog = COLS.SUPPLIER_ORDER_COST_LOG;
const logReferences = [
  [TABLES.SUPPLIER_ORDER_COST_LOG, supplierLog.ORDER_LIST_ID, supplierLog.PURCHASE_ORDER_ID],
  [TABLES.PACKAGE_SLOT_DAILY_LOGS, slotLog.IMPORT_ORDER_ID, slotLog.PURCHASE_ORDER_ID],
];

async function detachLegacyPurchaseReferences(trx) {
  for (const [table, legacyId, purchaseId] of logReferences) {
    await trx.raw(`
      UPDATE ?? AS log SET ?? = NULL
      FROM ?? AS purchase
      JOIN ?? AS source ON source.?? = purchase.?? AND source.?? = purchase.??
      WHERE log.?? = purchase.?? AND log.?? = purchase.??
    `, [
      table, legacyId, TABLES.PURCHASE_ORDERS, TABLES.ORDER_LIST,
      orders.ID, purchases.ID, orders.ID_ORDER, purchases.ORDER_CODE,
      purchaseId, purchases.ID, legacyId, purchases.ID,
    ]);
  }
}

// Transactional data sync for local databases with the earlier migration applied.
exports.detachLegacyPurchaseReferences = detachLegacyPurchaseReferences;

const extraFields = [
  purchases.CUSTOMER, purchases.CONTACT, purchases.SLOT, purchases.DAYS,
  purchases.PRICE, purchases.NOTE, purchases.REFUND, purchases.CANCELED_AT,
  purchases.GROSS_SELLING_PRICE, purchases.TRANSACTION, purchases.PAYMENT_METHOD,
  purchases.USDT_AMOUNT_USD, purchases.USDT_EXCHANGE_RATE, purchases.WAS_PAID,
  purchases.CREDIT_PAID_AMOUNT,
];

exports.config = { transaction: true };

exports.up = async (knex) => {
  await knex.raw("LOCK TABLE ?? IN SHARE MODE", [TABLES.ORDER_LIST]);

  await knex.schema.withSchema(SCHEMAS.BUSINESS).createTable(purchaseTable, (table) => {
    table.bigIncrements(purchases.ID);
    table.string(purchases.ORDER_CODE, 100).notNullable().unique();
    table.string(purchases.PRODUCT_ID, 100);
    table.text(purchases.ORDER_INFO);
    table.bigInteger(purchases.SUPPLIER_ID);
    table.specificType(purchases.PURCHASE_COST, "numeric");
    table.string(purchases.STATUS, 100);
    table.date(purchases.ORDER_DATE);
    table.date(purchases.EXPIRED_AT);
    table.timestamp(purchases.CREATED_AT, { useTz: true }).defaultTo(knex.fn.now());
    table.timestamp(purchases.UPDATED_AT, { useTz: true }).defaultTo(knex.fn.now());
  });

  // Preserve legacy payload fields needed by the purchase lifecycle.
  const { rows: fields } = await knex.raw(`
    SELECT attname AS name, format_type(atttypid, atttypmod) AS type
    FROM pg_attribute WHERE attrelid = ?::regclass AND attnum > 0 AND NOT attisdropped
  `, [TABLES.ORDER_LIST]);
  const fieldTypes = new Map(fields.map(({ name, type }) => [name, type]));
  for (const field of extraFields) {
    const type = fieldTypes.get(field);
    if (!type) throw new Error(`Missing source column: ${field}`);
    await knex.raw(`ALTER TABLE ?? ADD COLUMN ?? ${type}`, [TABLES.PURCHASE_ORDERS, field]);
  }

  const sourceColumns = [
    orders.ID, orders.ID_ORDER, orders.ID_PRODUCT, orders.INFORMATION_ORDER, orders.SUPPLY_ID,
    orders.COST, orders.STATUS, orders.ORDER_DATE, orders.EXPIRED_AT,
    orders.CREATED_AT, orders.UPDATED_AT, ...extraFields,
  ];
  const destinationColumns = [
    purchases.ID, purchases.ORDER_CODE, purchases.PRODUCT_ID, purchases.ORDER_INFO, purchases.SUPPLIER_ID,
    purchases.PURCHASE_COST, purchases.STATUS, purchases.ORDER_DATE, purchases.EXPIRED_AT,
    purchases.CREATED_AT, purchases.UPDATED_AT, ...extraFields,
  ];
  // Keep the original catalog identifier and status, including legacy values.
  // Cast timestamps to business dates using the same timezone as the runtime.
  await knex.raw("SET LOCAL TIME ZONE 'Asia/Ho_Chi_Minh'");
  const source = knex(TABLES.ORDER_LIST).select(sourceColumns)
    .whereRaw("UPPER(BTRIM(??)) LIKE ?", [orders.ID_ORDER, "MAVN%"])
    .orderBy(orders.ID);
  const placeholders = destinationColumns.map(() => "??").join(", ");
  await knex.raw(`INSERT INTO ?? (${placeholders}) ?`, [
    TABLES.PURCHASE_ORDERS, ...destinationColumns, source,
  ]);
  const [{ rows: [sequence] }, maxId] = await Promise.all([
    knex.raw("SELECT pg_get_serial_sequence(?, ?) AS name", [TABLES.PURCHASE_ORDERS, purchases.ID]),
    knex(TABLES.PURCHASE_ORDERS).max({ value: purchases.ID }).first(),
  ]);
  await knex.raw("SELECT setval(?::regclass, GREATEST(COALESCE(?::bigint, 0), 1), ?)", [
    sequence.name, maxId.value, maxId.value != null,
  ]);

  for (const [name, legacy, purchaseId] of logReferences) {
    await knex.schema.alterTable(name, (table) => {
      table.bigInteger(purchaseId).references(purchases.ID).inTable(TABLES.PURCHASE_ORDERS);
    });
    await knex.raw(`
      UPDATE ?? AS log SET ?? = purchase.??, ?? = NULL
      FROM ?? AS purchase WHERE log.?? = purchase.??
    `, [name, purchaseId, purchases.ID, legacy, TABLES.PURCHASE_ORDERS, legacy, purchases.ID]);
  }
  await knex.schema.alterTable(TABLES.PACKAGE_SLOT_DAILY_LOGS, (table) => {
    table.unique([slotLog.LOG_DATE, slotLog.PACKAGE_PRODUCT_ID, slotLog.PURCHASE_ORDER_ID],
      { indexName: "package_slot_daily_logs_purchase_day_unique" });
  });
};

exports.down = async (knex) => {
  await knex.raw("LOCK TABLE ?? IN SHARE MODE", [TABLES.ORDER_LIST]);
  for (const [table] of logReferences) {
    await knex.raw("LOCK TABLE ?? IN ACCESS EXCLUSIVE MODE", [table]);
  }
  await knex.raw("LOCK TABLE ?? IN ACCESS EXCLUSIVE MODE", [TABLES.PURCHASE_ORDERS]);
  await knex.raw("SET LOCAL TIME ZONE 'Asia/Ho_Chi_Minh'");
  const p = (column) => `purchase.${column}`;
  const o = (column) => `source.${column}`;
  const extraPlaceholders = extraFields.map(() => ", ??").join("");
  const unmatched = await knex({ purchase: TABLES.PURCHASE_ORDERS })
    .leftJoin({ source: TABLES.ORDER_LIST }, o(orders.ID), p(purchases.ID))
    .whereRaw(`ROW(??, ??, ??, ??, ??, ??, ??, ??, ??, ??${extraPlaceholders})
      IS DISTINCT FROM ROW(??, ??, ??, ??, ??, ??, ??::date, ??::date, ??, ??${extraPlaceholders})`, [
      p(purchases.ORDER_CODE), p(purchases.PRODUCT_ID), p(purchases.ORDER_INFO),
      p(purchases.SUPPLIER_ID), p(purchases.PURCHASE_COST), p(purchases.STATUS),
      p(purchases.ORDER_DATE), p(purchases.EXPIRED_AT), p(purchases.CREATED_AT), p(purchases.UPDATED_AT), ...extraFields.map(p),
      o(orders.ID_ORDER), o(orders.ID_PRODUCT), o(orders.INFORMATION_ORDER),
      o(orders.SUPPLY_ID), o(orders.COST), o(orders.STATUS),
      o(orders.ORDER_DATE), o(orders.EXPIRED_AT), o(orders.CREATED_AT), o(orders.UPDATED_AT), ...extraFields.map(o),
    ])
    .first(p(purchases.ID));
  if (unmatched) throw new Error("Cannot roll back purchase orders with data different from the source.");
  for (const [name, legacy, purchaseId] of logReferences) {
    const conflictingLink = await knex(name).whereNotNull(purchaseId).whereNotNull(legacy)
      .whereRaw("?? <> ??", [purchaseId, legacy]).first(purchaseId);
    if (conflictingLink) throw new Error("Cannot roll back conflicting purchase references.");
    await knex(name).whereNotNull(purchaseId).whereNull(legacy)
      .update({ [legacy]: knex.ref(purchaseId) });
    await knex.schema.alterTable(name, (table) => table.dropColumn(purchaseId));
  }
  await knex.schema.withSchema(SCHEMAS.BUSINESS).dropTable(purchaseTable);
};
