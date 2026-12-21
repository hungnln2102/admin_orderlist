require("module-alias/register");
const { db, TABLES: T, COLS: C, withTransaction } = require("../src/db");
const assert = require("node:assert/strict");
const migration = require("../src/db/migrations/20261220000005_dynamic_warehouse_tags");
const { getPackageProducts } = require("../src/domains/products/services/packageProductService");
const { parseVariantTags } = require("../src/domains/warehouse/utils/variantTags");
const { publishEventInTrx, recordEventInTrx, EVENTS } = require("../src/events");
async function convert({ apply = false, connection = null, schemaReady = false } = {}) {
  const work = async (trx) => {
    if (!apply) await trx.raw("SET TRANSACTION READ ONLY");
    if (!schemaReady && await migration.hasTable(trx, T.WAREHOUSE_TAGS)) return { alreadyApplied: true };
    if (apply) {
      await trx.raw("SET LOCAL lock_timeout = '10s'");
      await trx.raw("LOCK TABLE ??, ??, ??, ?? IN SHARE ROW EXCLUSIVE MODE", [T.ACCOUNT_SLOTS, T.PACKAGE_PRODUCT, T.ORDER_LIST, T.ACTIVATION_KEYS]);
    }
    const snapshots = await getPackageProducts({ connection: trx, legacyUsage: true });
    const slots = await trx(T.ACCOUNT_SLOTS);
    const names = await trx(T.PRODUCT_NAMES);
    const packs = await trx(T.PACKAGE_PRODUCT);
    const capacities = new Map(); const conflicts = [];
    for (const pack of packs) if (pack.storage_total && pack.account_slot_id != null) {
      const source = String(pack.account_slot_id);
      const explicit = String(pack.storage_total).trim().match(/^(\d+(?:\.\d{1,3})?)\s*(GB|TB)?$/i);
      const value = explicit ? Number(explicit[1]) * (explicit[2]?.toUpperCase() === 'TB' ? 1000 : 1) : NaN;
      if (!Number.isFinite(value) || value <= 0 || (capacities.has(source) && capacities.get(source) !== value)) conflicts.push(pack.id);
      capacities.set(source, value);
    }
    assert.equal(conflicts.length, 0, `Conflicting legacy capacities: ${conflicts.join(',')}`);
    const summary = { sources: slots.length, packages: packs.length, resources: capacities.size,
      historicalOrders: new Set(snapshots.flatMap((p) => (p.slotAssignments || []).map((a) => a.orderCode))).size };
    if (!apply) return { applied: false, summary };
    if (!schemaReady) {
      await migration.up(trx);
      return { applied: true, summary };
    }
    const tagIds = new Map();
    async function tag(productId, name, resource = null) {
      const identity = `${productId || ''}:${name.toLowerCase()}`;
      if (tagIds.has(identity)) return tagIds.get(identity);
      const [row] = await trx(T.WAREHOUSE_TAGS).insert({ product_id: productId, name,
        kind: resource ? "resource" : "service", resource_key: resource ? "storage" : null,
        unit: resource ? "GB" : null, value: resource }).returning("id");
      tagIds.set(identity, row.id); return row.id;
    }
    for (const slot of slots) {
      const name = names.find((n) => String(n.id) === String(slot.name_id));
      const ids = [];
      for (const label of parseVariantTags(slot.variant_tag)) ids.push(await tag(name?.product_id || null, label));
      if (capacities.has(String(slot.id))) ids.push(await tag(name?.product_id || null,
        `Dung lượng ${capacities.get(String(slot.id))} GB`, capacities.get(String(slot.id))));
      if (ids.length) await trx(T.WAREHOUSE_SOURCE_TAGS).insert(ids.map((id) => ({ slot_id: slot.id, tag_id: id })));
    }
    const rules = await trx({ c: T.PACKAGE_VARIANT_CONFIGS }).join({ t: T.PACKAGE_TERM }, "t.id", "c.package_term_id")
      .select("t.package_id", "c.capacity_gb");
    const groups = new Map();
    for (const row of rules) {
      const key = String(row.package_id); const value = row.capacity_gb == null ? null : Number(row.capacity_gb);
      if (groups.has(key)) assert.equal(groups.get(key), value, `Conflicting package ${key}`);
      groups.set(key, value);
    }
    // Preserve amounts without guessing the new matching tag; user enables each package explicitly.
    for (const [id, value] of groups) await trx(T.WAREHOUSE_PACKAGE_RULES).insert({ package_id: id, enabled: false,
      slots: 1, amount: value, resource_key: value == null ? null : "storage", unit: value == null ? null : "GB" });
    const oldKeyRules = await trx(T.ACTIVATION_KEY_RULES).where(C.ACTIVATION_KEY_RULES.IS_ACTIVE, true);
    for (const old of oldKeyRules) {
      const term = await trx(T.PACKAGE_TERM).where(C.PACKAGE_TERM.ID, old[C.ACTIVATION_KEY_RULES.PACKAGE_TERM_ID]).first();
      const product = names.find((n) => String(n.id) === String(old.product_name_id));
      const identity = `${product?.product_id || ''}:${String(old.target_variant_tag).toLowerCase()}`;
      const tagId = tagIds.get(identity);
      if (term && tagId) await trx(T.WAREHOUSE_PACKAGE_RULES).insert({ package_id: term.package_id, tag_id: tagId,
        enabled: true, slots: 1 }).onConflict("package_id").merge({ tag_id: tagId, enabled: true });
    }
    const seen = new Set();
    for (const pack of snapshots) for (const assignment of pack.slotAssignments || []) {
      const code = String(assignment.orderCode).trim().toUpperCase();
      if (seen.has(code)) continue; seen.add(code);
      const order = await trx(T.ORDER_LIST).where(C.ORDER_LIST.ID_ORDER, assignment.orderCode).first();
      await trx(T.WAREHOUSE_ALLOCATIONS).insert({ order_code: code, package_product_id: pack.id,
        source_id: pack.warehouseSlotId, slots: 1, amount: assignment.capacity,
        resource_key: assignment.capacity == null ? null : "storage", unit: assignment.capacity == null ? null : "GB",
        expires_at: order?.[C.ORDER_LIST.EXPIRED_AT] || null });
    }
    const keys = await trx(T.ACTIVATION_KEYS).where(C.ACTIVATION_KEYS.STATUS, "ACTIVATED")
      .whereNotNull(C.ACTIVATION_KEYS.ACCOUNT_SLOT_ID);
    for (const key of keys) {
      if (key.id_order && seen.has(String(key.id_order).trim().toUpperCase())) {
        await trx(T.WAREHOUSE_ALLOCATIONS).where("order_code", String(key.id_order).trim().toUpperCase()).whereNull("key_id").update({ key_id: key.id });
      } else if (!key.id_order) {
        const pack = packs.find((p) => String(p.id) === String(key.package_product_id))
          || packs.find((p) => String(p.account_slot_id) === String(key.account_slot_id));
        if (pack) await trx(T.WAREHOUSE_ALLOCATIONS).insert({ key_id: key.id, package_product_id: pack.id,
          source_id: key.account_slot_id, slots: 1, expires_at: key.expired_at });
      }
    }
    await (typeof trx.afterCommit === "function" ? publishEventInTrx : recordEventInTrx)(trx, { eventName: EVENTS.WAREHOUSE_STOCK_UPDATED, aggregateType: "WAREHOUSE",
      aggregateId: "RESOURCE_CONVERSION", source: "WAREHOUSE_RESOURCE_CONVERSION", payload: summary });
    return { applied: true, summary };
  };
  return connection ? work(connection) : withTransaction(work);
}
if (require.main === module) convert({ apply: process.argv.includes("--apply") })
  .then((r) => console.log(JSON.stringify(r, null, 2))).catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => db.destroy());
module.exports = { convert };
