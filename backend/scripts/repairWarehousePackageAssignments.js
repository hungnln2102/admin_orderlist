require("module-alias/register");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const { db, TABLES, COLS, withTransaction } = require("../src/db");
const { EVENTS, publishEventInTrx } = require("../src/events");
const { ORDER_STATUS } = require("../src/constants/orderStatus");
const { excludeLegacyPurchases } = require("../src/domains/orders/services/orderStorage");
const { getVietnamDateString } = require("../src/utils/time");
const { getPackageProducts } = require("../src/domains/products/services/packageProductService");
const {
  lockAssignmentProductsInTrx, syncWarehouseAssignmentsInTrx,
} = require("../src/domains/warehouse/services/warehouseAssignmentSyncService");

const S = COLS.ACCOUNT_SLOTS;
const A = COLS.ACCOUNTS;
const P = COLS.PACKAGE_PRODUCT;
const K = COLS.ACTIVATION_KEYS;
const O = COLS.ORDER_LIST;

function validatePlan(input) {
  if (!Array.isArray(input) || !input.length) throw new Error("A nonempty repair plan is required");
  const seen = new Set();
  for (const plan of input) {
    for (const field of ["slotId", "accountId", "productNameId"]) {
      if (!Number.isSafeInteger(plan[field]) || plan[field] <= 0) throw new Error(`Invalid ${field}`);
    }
    if (seen.has(plan.slotId)) throw new Error("Duplicate planned slot");
    seen.add(plan.slotId);
    if (typeof plan.accountUsername !== "string" || !plan.accountUsername.trim()) throw new Error("Account identity is required");
    if (typeof plan.variantTag !== "string" || !plan.variantTag.trim()) throw new Error("Variant tag is required");
    if (plan.existingPackageId != null && (!Number.isSafeInteger(plan.existingPackageId) || plan.existingPackageId <= 0)) {
      throw new Error("Invalid existing package ID");
    }
    if (plan.existingPackageId != null && plan.create) throw new Error("Existing and new package metadata are mutually exclusive");
    if (plan.existingPackageId == null && !plan.create) throw new Error("Missing package metadata");
    if (plan.create && (!Number.isInteger(plan.create.totalSlots) || plan.create.totalSlots <= 0
      || !Number.isFinite(plan.create.costPrice) || plan.create.costPrice < 0
      || typeof plan.create.supplier !== "string"
      || !["slot", "information", "information_order", "both"].includes(plan.create.matchRule))) {
      throw new Error("Invalid package metadata");
    }
    if (plan.create?.providerBySlot != null && (typeof plan.create.providerBySlot !== "object"
      || Array.isArray(plan.create.providerBySlot)
      || Object.entries(plan.create.providerBySlot).some(([slot, provider]) => !/^[a-z_]{1,64}$/.test(slot)
        || typeof provider !== "string" || !/^[a-z0-9_-]{1,100}$/.test(provider)))) {
      throw new Error("Invalid provider map");
    }
  }
  return [...input].sort((a, b) => a.slotId - b.slotId);
}

async function readState(trx, plans) {
  const slotIds = plans.map((plan) => plan.slotId);
  const slots = await trx({ s: TABLES.ACCOUNT_SLOTS })
    .join({ a: TABLES.ACCOUNTS }, `a.${A.ID}`, `s.${S.ACCOUNT_ID}`)
    .whereIn(`s.${S.ID}`, slotIds)
    .select("s.*", `a.${A.ACCOUNT_USERNAME} as canonicalAccount`)
    .orderBy(`s.${S.ID}`, "asc");
  const packages = await trx(TABLES.PACKAGE_PRODUCT).whereIn(P.ACCOUNT_SLOT_ID, slotIds).orderBy(P.ID, "asc");
  const keys = await trx(TABLES.ACTIVATION_KEYS).where((query) => {
    query.whereIn(K.ACCOUNT_SLOT_ID, slotIds);
    if (packages.length) query.orWhereIn(K.PACKAGE_PRODUCT_ID, packages.map((pkg) => pkg[P.ID]));
  })
    .select(K.ID, K.ID_ORDER, K.STATUS, K.PRODUCT_NAME_ID, K.PACKAGE_PRODUCT_ID,
      K.ACCOUNT_SLOT_ID, K.ASSIGNED_ACCOUNT, K.TARGET_VARIANT_TAG, K.EXPIRED_AT, K.UPDATED_AT)
    .orderBy(K.ID, "asc");
  const codes = [...new Set(keys.map((key) => key[K.ID_ORDER]).filter(Boolean))];
  const orders = codes.length ? await trx(TABLES.ORDER_LIST).whereIn(O.ID_ORDER, codes)
    .modify(excludeLegacyPurchases)
    .select(O.ID, O.ID_ORDER, O.STATUS, O.EXPIRED_AT, O.SLOT, O.UPDATED_AT).orderBy(O.ID, "asc") : [];
  return { slots, packages, keys, orders };
}

function currentKeys(state) {
  const orders = new Map(state.orders.map((order) => [order[O.ID_ORDER], order]));
  const today = getVietnamDateString();
  return state.keys.filter((key) => {
    if (key[K.STATUS] !== "ACTIVATED") return false;
    if (!key[K.ID_ORDER]) return !key[K.EXPIRED_AT] || new Date(key[K.EXPIRED_AT]) > new Date();
    const order = orders.get(key[K.ID_ORDER]);
    return Boolean(order && [ORDER_STATUS.PAID, ORDER_STATUS.RENEW_REQUIRED].includes(order[O.STATUS])
      && (!order[O.EXPIRED_AT] || String(order[O.EXPIRED_AT]).slice(0, 10) >= today));
  });
}

function verifyState(state, plans) {
  for (const plan of plans) {
    const slot = state.slots.find((row) => Number(row[S.ID]) === plan.slotId);
    if (!slot || Number(slot[S.ACCOUNT_ID]) !== plan.accountId || Number(slot[S.NAME_ID]) !== plan.productNameId
      || slot.canonicalAccount !== plan.accountUsername || String(slot[S.VARIANT_TAG] || "").trim() !== plan.variantTag) {
      throw new Error(`Warehouse identity changed for slot ${plan.slotId}`);
    }
    const linked = state.packages.filter((row) => Number(row[P.ACCOUNT_SLOT_ID]) === plan.slotId);
    if (linked.length > 1) throw new Error(`Ambiguous package link for slot ${plan.slotId}`);
    if (plan.existingPackageId != null && Number(linked[0]?.[P.ID]) !== plan.existingPackageId) {
      throw new Error(`Expected package changed for slot ${plan.slotId}`);
    }
    if (linked[0] && (Number(linked[0][P.ACCOUNT_ID]) !== plan.accountId
      || Number(linked[0][P.PRODUCT_NAME_ID]) !== plan.productNameId)) throw new Error("Conflicting package identity");
    if (linked[0] && plan.create) {
      const pkg = linked[0];
      if (pkg[P.SUPPLIER] !== plan.create.supplier || Number(pkg[P.COST]) !== plan.create.costPrice
        || Number(pkg[P.SLOT]) !== plan.create.totalSlots || pkg[P.MATCH_RULE] !== plan.create.matchRule) {
        throw new Error(`Restored package metadata changed for slot ${plan.slotId}`);
      }
      assert.deepEqual(pkg[P.PROVIDER_BY_SLOT] || {}, plan.create.providerBySlot || {}, "Provider configuration changed");
    }
    const keys = currentKeys(state).filter((key) => Number(key[K.ACCOUNT_SLOT_ID]) === plan.slotId
      || (linked[0] && String(key[K.PACKAGE_PRODUCT_ID]) === String(linked[0][P.ID])));
    for (const key of keys) {
      if (Number(key[K.ACCOUNT_SLOT_ID]) !== plan.slotId || Number(key[K.PRODUCT_NAME_ID]) !== plan.productNameId
        || (key[K.TARGET_VARIANT_TAG] && String(key[K.TARGET_VARIANT_TAG]).trim() !== plan.variantTag)
        || (key[K.PACKAGE_PRODUCT_ID] != null && String(key[K.PACKAGE_PRODUCT_ID]) !== String(linked[0]?.[P.ID]))) {
        throw new Error(`Conflicting current assignment ${key[K.ID]}`);
      }
    }
    const used = new Set(keys.map((key) => key[K.ID_ORDER] || `standalone-${key[K.ID]}`)).size;
    if (used > Number(linked[0]?.[P.SLOT] ?? plan.create.totalSlots)) throw new Error("Assigned capacity exceeds package capacity");
  }
}

function summarize(state, plans) {
  const eligible = currentKeys(state);
  return plans.map((plan) => {
    const pkg = state.packages.find((row) => Number(row[P.ACCOUNT_SLOT_ID]) === plan.slotId);
    const keys = eligible.filter((key) => Number(key[K.ACCOUNT_SLOT_ID]) === plan.slotId);
    const codes = new Set(keys.map((key) => key[K.ID_ORDER]));
    return {
      slotId: plan.slotId, packageId: pkg?.[P.ID] || null, eligibleKeys: keys.length,
      missingPackageLinks: keys.filter((key) => key[K.PACKAGE_PRODUCT_ID] == null).length,
      staleKeyAccounts: keys.filter((key) => key[K.ASSIGNED_ACCOUNT] !== plan.accountUsername).length,
      staleOrderAccounts: state.orders.filter((order) => codes.has(order[O.ID_ORDER]) && order[O.SLOT] !== plan.accountUsername).length,
    };
  });
}

async function packageUsage(trx, state, plans, { enforceCapacity = false } = {}) {
  const usage = [];
  for (const productNameId of [...new Set(plans.map((plan) => plan.productNameId))]) {
    usage.push(...await getPackageProducts({ connection: trx, productNameId, usageOnly: true }));
  }
  return summarize(state, plans).map((item) => {
    const used = usage.find((row) => String(row.packageProductId) === String(item.packageId));
    const minimumUsage = new Set(currentKeys(state).filter((key) => Number(key[K.ACCOUNT_SLOT_ID]) === item.slotId)
      .map((key) => key[K.ID_ORDER] ? String(key[K.ID_ORDER]).trim().toUpperCase() : `standalone-${key[K.ID]}`)).size;
    if (enforceCapacity && (!used || used.usedSlots > used.totalSlots || used.usedSlots < minimumUsage)) {
      throw new Error(`Package capacity verification failed for slot ${item.slotId}`);
    }
    return { ...item, usedSlots: used?.usedSlots ?? null, totalSlots: used?.totalSlots ?? null };
  });
}

async function repairWarehousePackageAssignments(input, { apply = false } = {}) {
  const plans = validatePlan(input);
  return withTransaction(async (trx) => {
    if (!apply) await trx.raw("SET TRANSACTION READ ONLY");
    if (apply) {
      await trx.raw("SET LOCAL lock_timeout = '15s'");
      await trx.raw("SET LOCAL statement_timeout = '60s'");
      await lockAssignmentProductsInTrx(trx, plans.map((plan) => plan.productNameId));
    }
    const before = await readState(trx, plans);
    verifyState(before, plans);
    if (!apply) return { applied: false, summary: await packageUsage(trx, before, plans) };

    // Lock current orders and keys before package/slot rows, matching allocation lock order.
    for (const plan of plans) await syncWarehouseAssignmentsInTrx(trx, {
      slotIds: [plan.slotId], targetAccountUsername: plan.accountUsername,
    });
    await trx(TABLES.PACKAGE_PRODUCT).whereIn(P.ACCOUNT_SLOT_ID, plans.map((plan) => plan.slotId))
      .orderBy(P.ID, "asc").forUpdate().select(P.ID);
    await trx(TABLES.ACCOUNT_SLOTS).whereIn(S.ID, plans.map((plan) => plan.slotId))
      .orderBy(S.ID, "asc").forUpdate().select(S.ID);
    await trx(TABLES.ACCOUNTS).whereIn(A.ID, plans.map((plan) => plan.accountId))
      .orderBy(A.ID, "asc").forUpdate().select(A.ID);
    const locked = await readState(trx, plans);
    verifyState(locked, plans);
    assert.deepEqual(locked.slots, before.slots, "Warehouse configuration changed during repair");
    const createdPackageIds = [];
    for (const plan of plans) {
      let pkg = locked.packages.find((row) => Number(row[P.ACCOUNT_SLOT_ID]) === plan.slotId);
      if (!pkg) {
        const metadata = plan.create;
        [pkg] = await trx(TABLES.PACKAGE_PRODUCT).insert({
          [P.ACCOUNT_ID]: plan.accountId, [P.ACCOUNT_SLOT_ID]: plan.slotId,
          [P.PRODUCT_NAME_ID]: plan.productNameId, [P.SUPPLIER]: metadata.supplier,
          [P.COST]: metadata.costPrice, [P.SLOT]: metadata.totalSlots,
          [P.MATCH_RULE]: metadata.matchRule, [P.PROVIDER_BY_SLOT]: metadata.providerBySlot || {},
          [P.CREATED_AT]: trx.fn.now(), [P.UPDATED_AT]: trx.fn.now(),
        }).returning("*");
        createdPackageIds.push(pkg[P.ID]);
        await publishEventInTrx(trx, {
          eventName: EVENTS.PACKAGE_PRODUCT_CREATED, aggregateType: "PRODUCT", aggregateId: pkg[P.ID],
          action: "CREATE", source: "WAREHOUSE_ASSIGNMENT_REPAIR",
          payload: { id: pkg[P.ID], accountSlotId: plan.slotId, totalSlots: pkg[P.SLOT] },
        });
      }
      await syncWarehouseAssignmentsInTrx(trx, {
        slotIds: [plan.slotId], packageId: pkg[P.ID], productNameId: plan.productNameId,
        targetSlotId: plan.slotId, targetAccountUsername: plan.accountUsername,
      });
    }
    const after = await readState(trx, plans);
    verifyState(after, plans);
    assert.deepEqual(after.slots, before.slots, "Repair must preserve all warehouse settings");
    for (const pkg of before.packages) assert.deepEqual(after.packages.find((row) => row[P.ID] === pkg[P.ID]), pkg);
    const eligibleIds = new Set(currentKeys(before).map((key) => String(key[K.ID])));
    const eligibleCodes = new Set(currentKeys(before).map((key) => key[K.ID_ORDER]).filter(Boolean));
    for (const key of before.keys) if (!eligibleIds.has(String(key[K.ID]))) {
      assert.deepEqual(after.keys.find((row) => row[K.ID] === key[K.ID]), key, "Historical keys must remain unchanged");
    }
    for (const order of before.orders) if (!eligibleCodes.has(order[O.ID_ORDER])) {
      assert.deepEqual(after.orders.find((row) => row[O.ID] === order[O.ID]), order, "Historical orders must remain unchanged");
    }
    const result = await packageUsage(trx, after, plans, { enforceCapacity: true });
    assert(result.every((row) => row.packageId && !row.missingPackageLinks && !row.staleKeyAccounts && !row.staleOrderAccounts));
    const changed = JSON.stringify({ keys: before.keys, orders: before.orders }) !== JSON.stringify({ keys: after.keys, orders: after.orders });
    const auditPackageId = after.packages.find((pkg) => Number(pkg[P.ACCOUNT_SLOT_ID]) === plans[0].slotId)[P.ID];
    if (changed || createdPackageIds.length) await publishEventInTrx(trx, {
      eventName: EVENTS.PACKAGE_PRODUCT_UPDATED, aggregateType: "PRODUCT", aggregateId: auditPackageId,
      action: "REPAIR", source: "WAREHOUSE_ASSIGNMENT_REPAIR", reason: "Restore stable warehouse assignment links",
      beforeState: { keys: before.keys, orders: before.orders }, afterState: { keys: after.keys, orders: after.orders },
      payload: { id: auditPackageId, slotIds: plans.map((plan) => plan.slotId), createdPackageIds, eligibleKeys: eligibleIds.size },
    });
    return { applied: true, createdPackageIds, summary: result };
  });
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.some((arg) => !["--apply"].includes(arg))) throw new Error("Usage: node scripts/repairWarehousePackageAssignments.js [--apply] < plan.json");
  Promise.resolve().then(() => repairWarehousePackageAssignments(JSON.parse(fs.readFileSync(0, "utf8")), {
    apply: args.includes("--apply"),
  })).then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((error) => { console.error(error.message); process.exitCode = 1; })
    .finally(() => db.destroy());
}

module.exports = { repairWarehousePackageAssignments, validatePlan };
