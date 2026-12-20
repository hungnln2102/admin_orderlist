require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { db, withTransaction, TABLES: T } = require("@/db");
const { allocateInTrx } = require("@/domains/warehouse/services/warehouseAllocationService");

test("two concurrent allocations cannot exceed a shared resource budget", { timeout: 15000 }, async () => {
  const token = randomUUID().toUpperCase();
  let name, account, source, pack, product;
  const codes = [`RACE-A-${token}`, `RACE-B-${token}`];
  try {
    await db.transaction(async (trx) => {
      [product] = await trx(T.PRODUCT).insert({ package_name: `Race ${token}` }).returning("*");
      [name] = await trx(T.PRODUCT_NAMES).insert({ name: `Race ${token}`, product_id: product.id, is_package: true }).returning("*");
      [account] = await trx(T.ACCOUNTS).insert({ account_username: `${token}@example.test` }).returning("*");
      [source] = await trx(T.ACCOUNT_SLOTS).insert({ account_id: account.id, name_id: name.id, status: "AVAILABLE", expired_at: "2099-01-01" }).returning("*");
      [pack] = await trx(T.PACKAGE_PRODUCT).insert({ account_id: account.id, product_name_id: name.id, account_slot_id: source.id, slot: 5 }).returning("*");
      await trx(T.ORDER_LIST).insert(codes.map((code) => ({ id_order: code, status: "PAID", customer: "Concurrency fixture", expired_at: "2099-01-01" })));
    });
    const [tag] = await db(T.WAREHOUSE_TAGS).insert({ product_id: product.id, name: `Quota ${token}`, kind: "resource", resource_key: "quota", unit: "unit", value: 100 }).returning("*");
    await db(T.WAREHOUSE_SOURCE_TAGS).insert({ slot_id: source.id, tag_id: tag.id });
    const rule = { tag_id: null, slots: 1, resource_key: "quota", unit: "unit", amount: 60 };
    const results = await Promise.allSettled(codes.map((code) => withTransaction((trx) => allocateInTrx(trx, {
      rule, packageId: pack.id, orderCode: code, expiresAt: "2099-01-01",
    }))));
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.match(results.find((r) => r.status === "rejected").reason.message, /không đủ tài nguyên/);
    const allocated = await db(T.WAREHOUSE_ALLOCATIONS).where("source_id", source.id);
    assert.equal(allocated.length, 1); assert.equal(Number(allocated[0].amount), 60);
  } finally {
    if (product) await db.transaction(async (trx) => {
      if (source) {
        await trx(T.DOMAIN_EVENT_STORE).where("source", "WAREHOUSE_RESOURCES").whereRaw("payload->>'slotId' = ?", [String(source.id)]).del();
        await trx(T.WAREHOUSE_ALLOCATIONS).where("source_id", source.id).del();
        await trx(T.WAREHOUSE_SOURCE_TAGS).where("slot_id", source.id).del();
      }
      await trx(T.ORDER_LIST).whereIn("id_order", codes).del();
      if (pack) await trx(T.PACKAGE_PRODUCT).where("id", pack.id).del();
      if (source) await trx(T.ACCOUNT_SLOTS).where("id", source.id).del();
      if (account) await trx(T.ACCOUNTS).where("id", account.id).del();
      if (name) await trx(T.PRODUCT_NAMES).where("id", name.id).del();
      await trx(T.WAREHOUSE_TAGS).where("product_id", product.id).del();
      await trx(T.PRODUCT).where("id", product.id).del();
    });
    await db.destroy();
  }
});
