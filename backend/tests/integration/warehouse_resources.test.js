require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const database = require("@/db");
let parent;
database.withTransaction = (fn) => parent.transaction(async (trx) => { trx.afterCommit = () => {}; return fn(trx); });
const { db, TABLES: T } = database;
const resources = require("@/domains/warehouse/services/warehouseResourceService");
const allocation = require("@/domains/warehouse/services/warehouseAllocationService");
const { convert } = require("../../scripts/convertWarehouseResources");

test("dynamic warehouse conversion, matching, shared capacity, snapshots and rollback", async () => {
  const rollback = new Error("fixture rollback");
  try {
    await assert.rejects(db.transaction(async (trx) => {
      parent = trx;
      trx.afterCommit = () => {};
      const migration = require("../../src/db/migrations/20261220000005_dynamic_warehouse_tags");
      if (await migration.hasTable(trx, T.WAREHOUSE_TAGS)) await migration.down(trx);
      const converted = await convert({ apply: true });
      await require("../../src/db/migrations/20261220000006_package_auto_create_key").up(trx);
      await require("../../src/db/migrations/20261221000001_manual_warehouse_sources").up(trx);
      assert(converted.applied || converted.alreadyApplied);
      const token = randomUUID();
      const [product] = await trx(T.PRODUCT).insert({ package_name: `Resource ${token}` }).returning("*");
      const [group] = await trx(T.PRODUCT_PACKAGE).insert({ product_id: product.id, name: `Group ${token}` }).returning("*");
      const [term] = await trx(T.PACKAGE_TERM).insert({ package_id: group.id, duration_value: 1, duration_unit: "month" }).returning("*");
      const [name] = await trx(T.PRODUCT_NAMES).insert({ name: `Resource ${token}`, product_id: product.id, is_package: true }).returning("*");
      const [account] = await trx(T.ACCOUNTS).insert({ account_username: `${token}@example.test` }).returning("*");
      const [source] = await trx(T.ACCOUNT_SLOTS).insert({ account_id: account.id, name_id: name.id, expired_at: "2099-01-01", status: "AVAILABLE" }).returning("*");
      const [pack] = await trx(T.PACKAGE_PRODUCT).insert({ account_id: account.id, product_name_id: name.id, account_slot_id: source.id, slot: 5 }).returning("*");
      const [sibling] = await trx(T.PACKAGE_PRODUCT).insert({ account_id: account.id, product_name_id: name.id, account_slot_id: source.id, slot: 5 }).returning("*");
      const tag = await resources.saveTag({ name: `Service ${token}`, kind: "service", productId: product.id });
      const big = await resources.saveTag({ name: `Budget ${token}`, kind: "resource", productId: product.id, resourceKey: "credits", unit: "point", value: 100 });
      const small = await resources.saveTag({ name: `Small ${token}`, kind: "resource", productId: product.id, resourceKey: "credits", unit: "point", value: 20 });
      await resources.setSourceTagsInTrx(trx, source.id, [tag.id, big.id]);
      await assert.rejects(trx.transaction((savepoint) => resources.setSourceTagsInTrx(savepoint, source.id, [tag.id, big.id, small.id])), /một mức tổng/);
      await resources.savePackageRule(group.id, { tagId: tag.id, enabled: true, autoCreateKey: true, slots: 1, manageResource: true, resourceKey: "credits", unit: "point", amount: 60 });
      const rule = await trx(T.WAREHOUSE_PACKAGE_RULES).where("package_id", group.id).first();
      const resolved = await require("@/domains/products/services/activationKeyService").resolveOrderActivationRule({ variantId: term.id }, trx);
      assert.equal(String(resolved.rule.dynamicPackageId), String(group.id), "Order key generation uses package configuration without supplier-specific rules");
      const code = `RESOURCE-${token}`.toUpperCase();
      await trx(T.ORDER_LIST).insert({ id_order: code, status: "PAID", customer: "Resource fixture", expired_at: "2099-01-01" });
      await allocation.allocateInTrx(trx, { rule, packageId: pack.id, orderCode: code, expiresAt: "2099-01-01" });
      await allocation.allocateInTrx(trx, { rule, packageId: pack.id, orderCode: code, expiresAt: "2099-01-01" });
      assert.equal(Number((await trx(T.WAREHOUSE_ALLOCATIONS).where("order_code", code).count("* as count").first()).count), 1);
      const second = `SECOND-${token}`.toUpperCase();
      await trx(T.ORDER_LIST).insert({ id_order: second, status: "PAID", customer: "Resource fixture", expired_at: "2099-01-01" });
      await assert.rejects(trx.transaction((savepoint) => allocation.allocateInTrx(savepoint, { rule, packageId: sibling.id, orderCode: second })), /không đủ tài nguyên/);
      await assert.rejects(trx.transaction((savepoint) => resources.setSourceTagsInTrx(savepoint, source.id, [tag.id, small.id])), /không đủ tài nguyên/);
      await resources.savePackageRule(group.id, { tagId: tag.id, enabled: true, slots: 1, manageResource: true, resourceKey: "credits", unit: "point", amount: 10 });
      assert.equal(Number((await trx(T.WAREHOUSE_ALLOCATIONS).where("order_code", code).first()).amount), 60, "Existing allocations retain their resource snapshot");
      const packages = await require("@/domains/products/services/packageProductService").getPackageProducts({ connection: trx, productNameId: name.id });
      assert.equal(packages.length, 2); assert.equal(packages[0].resources[0].total, 100);
      assert.equal(packages[0].resources[0].used, 60);
      assert.equal(packages.reduce((sum, p) => sum + p.usedSlots, 0), 1);
      await assert.rejects(resources.deleteTag(tag.id), /đang được sử dụng/);
      await allocation.releaseOrderInTrx(trx, code);
      await resources.setSourceTagsInTrx(trx, source.id, [tag.id, small.id]);
      const nextRule = await trx(T.WAREHOUSE_PACKAGE_RULES).where("package_id", group.id).first();
      await allocation.allocateInTrx(trx, { rule: nextRule, packageId: sibling.id, orderCode: second, expiresAt: "2099-01-01" });
      assert.equal(Number((await trx(T.WAREHOUSE_ALLOCATIONS).where("order_code", second).first()).amount), 10);
      const [replacement] = await trx(T.ACCOUNT_SLOTS).insert({ account_id: account.id, name_id: name.id,
        status: "AVAILABLE", expired_at: "2099-01-01" }).returning("*");
      const tiny = await resources.saveTag({ name: `Tiny ${token}`, kind: "resource", productId: product.id,
        resourceKey: "credits", unit: "point", value: 5 });
      await resources.setSourceTagsInTrx(trx, replacement.id, [tag.id, tiny.id]);
      await assert.rejects(trx.transaction((savepoint) => allocation.movePackageSourceInTrx(savepoint, sibling.id, replacement.id)), /không đủ tài nguyên/);
      await resources.setSourceTagsInTrx(trx, replacement.id, [tag.id, big.id]);
      await allocation.movePackageSourceInTrx(trx, sibling.id, replacement.id);
      assert.equal((await trx(T.WAREHOUSE_ALLOCATIONS).where("order_code", second).first()).source_id, replacement.id);
      assert((await resources.listPackageRules(trx)).some((r) => String(r.package_id) === String(group.id)), "Catalog includes every package");
      throw rollback;
    }), (e) => e === rollback);
  } finally { await db.destroy(); }
});
