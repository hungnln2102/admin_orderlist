const { TABLES, COLS } = require("@/db/tables");
const { EVENTS, publishEventInTrx } = require("@/events");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { excludeLegacyPurchases } = require("@/domains/orders/services/orderStorage");
const K = COLS.ACTIVATION_KEYS;
const O = COLS.ORDER_LIST;
const S = COLS.ACCOUNT_SLOTS;
const A = COLS.ACCOUNTS;

async function lockAssignmentProductsInTrx(trx, productNameIds, { nonBlocking = false } = {}) {
  const ids = [...new Set(productNameIds.filter((id) => id != null).map(String))]
    .sort((a, b) => Number(a) - Number(b));
  for (const id of ids) {
    if (nonBlocking) {
      const result = await trx.raw("SELECT pg_try_advisory_xact_lock(hashtext(?), hashtext(?)) AS acquired", [
        "activation_key_package_allocation", id,
      ]);
      if (!result.rows[0]?.acquired) throw new Error("Warehouse assignment is busy. Please retry.");
    } else await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))", [
      "activation_key_package_allocation", id,
    ]);
  }
}

function assignmentKeys(trx, { slotIds = [], packageId, productNameId }) {
  return trx({ k: TABLES.ACTIVATION_KEYS })
    .where(`k.${K.STATUS}`, "ACTIVATED")
    .where((query) => {
      if (packageId != null) {
        query.where(`k.${K.PACKAGE_PRODUCT_ID}`, packageId);
        if (slotIds.length && productNameId != null) query.orWhere((legacy) => {
          legacy.whereNull(`k.${K.PACKAGE_PRODUCT_ID}`)
            .whereIn(`k.${K.ACCOUNT_SLOT_ID}`, slotIds)
            .where(`k.${K.PRODUCT_NAME_ID}`, productNameId);
        });
      } else query.whereIn(`k.${K.ACCOUNT_SLOT_ID}`, slotIds);
    });
}

function currentOrders(query) {
  query.modify(excludeLegacyPurchases).whereIn(O.STATUS, [ORDER_STATUS.PAID, ORDER_STATUS.RENEW_REQUIRED])
    .whereRaw("(?? IS NULL OR ??::date >= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)", [O.EXPIRED_AT, O.EXPIRED_AT]);
}

// Call after product advisory locks and before package/slot/account row locks.
async function syncWarehouseAssignmentsInTrx(trx, options) {
  const { packageId, targetSlotId, targetAccountUsername } = options;
  if (typeof targetAccountUsername !== "string" || !targetAccountUsername.trim()) {
    throw new TypeError("Assignment account is required");
  }
  const account = targetAccountUsername.trim().toLowerCase();
  const candidates = await assignmentKeys(trx, options).select(`k.${K.ID}`, `k.${K.ID_ORDER}`);
  const orderCodes = [...new Set(candidates.map((key) => key[K.ID_ORDER]).filter(Boolean))].sort();
  const orders = orderCodes.length ? await trx(TABLES.ORDER_LIST)
    .whereIn(O.ID_ORDER, orderCodes).modify(currentOrders).orderBy(O.ID, "asc").forUpdate().select("*") : [];
  const orderByCode = new Map(orders.map((order) => [order[O.ID_ORDER], order]));
  const keys = candidates.length ? await assignmentKeys(trx, options)
    .whereIn(`k.${K.ID}`, candidates.map((key) => key[K.ID]))
    .orderBy(`k.${K.ID}`, "asc").forUpdate().select("k.*") : [];
  const keyIds = [];
  const orderIds = [];
  for (const key of keys) {
    const order = key[K.ID_ORDER] ? orderByCode.get(key[K.ID_ORDER]) : null;
    if (key[K.ID_ORDER] && !order) continue;
    if (!order && key[K.EXPIRED_AT] && new Date(key[K.EXPIRED_AT]) <= new Date()) continue;
    if (packageId != null && options.slotIds?.length && key[K.ACCOUNT_SLOT_ID] != null
        && !options.slotIds.some((id) => String(id) === String(key[K.ACCOUNT_SLOT_ID]))) {
      throw new Error("Current package assignment conflicts with its warehouse slot");
    }
    keyIds.push(key[K.ID]);
    const updates = {};
    if (key[K.ASSIGNED_ACCOUNT] !== account) updates[K.ASSIGNED_ACCOUNT] = account;
    if (targetSlotId != null && String(key[K.ACCOUNT_SLOT_ID]) !== String(targetSlotId)) updates[K.ACCOUNT_SLOT_ID] = targetSlotId;
    if (packageId != null && String(key[K.PACKAGE_PRODUCT_ID]) !== String(packageId)) updates[K.PACKAGE_PRODUCT_ID] = packageId;
    if (Object.keys(updates).length) await trx(TABLES.ACTIVATION_KEYS).where(K.ID, key[K.ID])
      .update({ ...updates, [K.UPDATED_AT]: trx.fn.now() });
    if (order && order[O.SLOT] !== account) {
      await trx(TABLES.ORDER_LIST).where(O.ID, order[O.ID])
        .update({ [O.SLOT]: account, [O.UPDATED_AT]: trx.fn.now() });
      // Multiple keys may share an order in legacy databases.
      order[O.SLOT] = account;
      orderIds.push(order[O.ID]);
      await publishEventInTrx(trx, {
        eventName: EVENTS.ORDER_UPDATED, aggregateType: "ORDER", aggregateId: order[O.ID],
        action: "UPDATE", source: "WAREHOUSE_ASSIGNMENT_SYNC",
        payload: { id: order[O.ID], id_order: order[O.ID_ORDER] },
      });
    }
  }
  return { keyIds, orderIds };
}

async function renameWarehouseAccountInTrx(trx, accountId, username, lockOptions) {
  const account = String(username || "").trim().toLowerCase();
  if (!account) throw new TypeError("Warehouse account is required");
  const slots = await trx(TABLES.ACCOUNT_SLOTS).where(S.ACCOUNT_ID, accountId)
    .select(S.ID, S.NAME_ID).orderBy(S.ID, "asc");
  await lockAssignmentProductsInTrx(trx, slots.map((slot) => slot[S.NAME_ID]), lockOptions);
  const currentSlots = await trx(TABLES.ACCOUNT_SLOTS).where(S.ACCOUNT_ID, accountId)
    .select(S.ID, S.NAME_ID).orderBy(S.ID, "asc");
  if (JSON.stringify(slots) !== JSON.stringify(currentSlots)) {
    throw new Error("Warehouse services changed. Please retry.");
  }
  await syncWarehouseAssignmentsInTrx(trx, {
    slotIds: slots.map((slot) => slot[S.ID]), targetAccountUsername: account,
  });
  const existing = await trx(TABLES.ACCOUNTS).where(A.ID, accountId).forUpdate().first(A.ID);
  if (!existing) throw new Error("Warehouse account no longer exists");
  const lockedSlots = await trx(TABLES.ACCOUNT_SLOTS).where(S.ACCOUNT_ID, accountId)
    .select(S.ID, S.NAME_ID).orderBy(S.ID, "asc");
  if (JSON.stringify(slots) !== JSON.stringify(lockedSlots)) {
    throw new Error("Warehouse services changed. Please retry.");
  }
  await trx(TABLES.ACCOUNTS).where(A.ID, accountId)
    .update({ [A.ACCOUNT_USERNAME]: account, [A.UPDATED_AT]: trx.fn.now() });
}

module.exports = { lockAssignmentProductsInTrx, syncWarehouseAssignmentsInTrx, renameWarehouseAccountInTrx };
