const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
require("module-alias/register");

const { db, TABLES, COLS } = require("@/db");
const { EVENTS } = require("@/events");
const { createOrder, updateOrder, deleteOrder } = require("@/domains/orders/services/orderService");
const { getOrderById } = require("@/domains/orders/services/orderQueryService");

async function runTest() {
  const code = `MAVN${randomBytes(6).toString("hex").toUpperCase()}`;
  const saleCode = code.replace("MAVN", "MAVL");
  const purchaseColumns = COLS.PURCHASE_ORDERS;
  const log = COLS.SUPPLIER_ORDER_COST_LOG;
  const event = COLS.DOMAIN_EVENT_STORE;
  let purchaseId, supplierId, saleInserted = false;

  try {
    const [supplier] = await db(TABLES.SUPPLIER)
      .insert({ supplier_name: `QA Purchase ${code}`, active_supply: true }).returning("id");
    supplierId = supplier.id;
    const purchase = await createOrder({
      id_order: code, customer: "QA purchase", supply_id: supplierId,
      price: 125_000, cost: 125_000, days: 30,
      order_date: new Date().toISOString().slice(0, 10),
      save_to_warehouse: false, save_to_package: false,
    }, true);
    purchaseId = purchase.id;
    assert.equal(purchase.status, "PAID");
    assert.equal(Number(purchase.price), 0);
    assert.equal(Number(purchase.cost), 125_000);

    const [sale] = await db(TABLES.ORDER_LIST).insert({
      id: purchaseId, id_order: saleCode, customer: "QA sales", status: "UNPAID",
    }).onConflict(COLS.ORDER_LIST.ID).ignore().returning("id");
    saleInserted = Boolean(sale);
    const salesBefore = await getOrderById(purchaseId);
    assert(salesBefore, "Expected a sales row with the same numeric ID");
    const updated = await updateOrder(purchaseId, { note: "QA purchase edit" }, true);
    assert.equal(updated.id_order, code);
    assert.equal(updated.note, "QA purchase edit");
    assert.equal((await getOrderById(purchaseId)).id_order, salesBefore.id_order);
    assert.equal((await getOrderById(purchaseId)).note, salesBefore.note);

    const debt = await db(TABLES.SUPPLIER_ORDER_COST_LOG)
      .where(log.PURCHASE_ORDER_ID, purchaseId).first();
    assert(debt);
    assert.equal(debt[log.ORDER_LIST_ID], null);
    assert.equal(Number(debt[log.IMPORT_COST]), 125_000);
    const created = await db(TABLES.DOMAIN_EVENT_STORE)
      .where(event.EVENT_NAME, EVENTS.ORDER_IMPORT_CREATED)
      .whereRaw("??->>'id_order' = ?", [event.PAYLOAD, code]).first();
    assert(created);
    assert.equal(Number(created[event.PAYLOAD].cost), 125_000);

    const canceled = await deleteOrder(purchaseId, true);
    assert.equal(canceled.action, "canceled");
    assert.equal((await getOrderById(purchaseId, true)).status, "CANCELED");
    assert.equal((await getOrderById(purchaseId)).status, salesBefore.status);
    assert.equal(await db(TABLES.ORDER_LIST).where(COLS.ORDER_LIST.ID_ORDER, code).first(), undefined);
    console.log("Purchase storage, supplier debt, import outbox and ID isolation passed.");
  } finally {
    try {
      await db.transaction(async (trx) => {
        await trx(TABLES.DOMAIN_EVENT_STORE).whereRaw("??->>'id_order' = ?", [event.PAYLOAD, code]).del();
        if (purchaseId != null) {
          await trx(TABLES.SUPPLIER_ORDER_COST_LOG).where(log.PURCHASE_ORDER_ID, purchaseId).del();
          await trx(TABLES.PURCHASE_ORDERS).where(purchaseColumns.ID, purchaseId).del();
        }
        if (saleInserted) await trx(TABLES.ORDER_LIST).where(COLS.ORDER_LIST.ID_ORDER, saleCode).del();
        if (supplierId != null) await trx(TABLES.SUPPLIER).where(COLS.SUPPLIER.ID, supplierId).del();
      });
    } finally {
      await db.destroy();
    }
  }
}

runTest().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
