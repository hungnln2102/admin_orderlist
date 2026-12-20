const { publishEventInTrx, EVENTS } = require("@/events");
async function emitOrderEvent(trx, eventName, payload) {
  const orderCode = payload.id_order || payload.orderCode;
  const purchase = payload.orderKind === "purchase" || payload.order_kind === "purchase";
  if (!purchase && orderCode && [EVENTS.ORDER_CREATED, EVENTS.ORDER_UPDATED, EVENTS.ORDER_DELETED, EVENTS.ORDER_CANCELED_REFUNDED].includes(eventName)) {
    const { TABLES, COLS } = require("@/db");
    const allocation = require("@/domains/warehouse/services/warehouseAllocationService");
    const order = await trx(TABLES.ORDER_LIST).where(COLS.ORDER_LIST.ID_ORDER, orderCode).first();
    if (order) await allocation.syncOrderInTrx(trx, order, payload.old_values || null);
    else await allocation.releaseOrderInTrx(trx, orderCode);
  }
  const aggregateId = purchase ? orderCode : payload.orderId || payload.order_id || payload.id || payload.id_order || "";
  const aggregateType = eventName.startsWith("WAREHOUSE_")
    ? "WAREHOUSE"
    : eventName.startsWith("SUPPLIER_")
      ? "SUPPLIER"
      : "ORDER";

  return publishEventInTrx(trx, {
    eventName,
    aggregateType,
    aggregateId,
    action: payload.action || eventName,
    beforeState: payload.old_values || payload.beforeState || null,
    afterState: payload.new_values || payload.afterState || (eventName === EVENTS.ORDER_CREATED ? payload : null),
    changedFields: payload.changes || payload.changed_fields || {},
    source: "ORDER_SERVICE",
    payload: purchase ? { ...payload, orderKind: "purchase" } : payload,
  });
}

const isCustomerMavryk = (c) => String(c || "").trim().toLowerCase() === "mavryk";

module.exports = { emitOrderEvent, isCustomerMavryk };
