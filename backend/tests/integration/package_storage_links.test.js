require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const database = require("@/db");
const { db, TABLES } = database;
let transaction;
// Exercise public mutations while keeping fixtures, events and changes rolled back.
database.withTransaction = (handler) => transaction.transaction(async (trx) => {
  trx.afterCommit = () => {};
  return handler(trx);
});
const service = require("@/domains/products/services/packageProductService");

test("storage package mutations resolve the linked account and preserve ordinary packages", async () => {
  const rollback = new Error("rollback test fixtures");
  try {
    await assert.rejects(db.transaction(async (trx) => {
      transaction = trx;
      trx.afterCommit = () => {};
      const token = randomUUID();
      const [product] = await trx(TABLES.PRODUCT_NAMES).insert({
        name: `Storage ${token}`, is_package: true, requires_storage: true,
      }).returning("*");
      const [ordinary] = await trx(TABLES.PRODUCT_NAMES).insert({
        name: `Ordinary ${token}`, is_package: true, requires_storage: false,
      }).returning("*");
      const accounts = await trx(TABLES.ACCOUNTS).insert([0, 1, 2].map((i) => ({
        account_username: `storage-${i}-${token}@example.test`,
      }))).returning("*");
      const [slot] = await trx(TABLES.ACCOUNT_SLOTS).insert({
        account_id: accounts[1].id, name_id: product.id, expired_at: "2099-01-01",
      }).returning("*");
      const first = await service.createPackageProduct({ category: product.name,
        accountUsername: accounts[0].account_username, storageAccountUsername: accounts[1].account_username });
      assert.equal((await trx(TABLES.PACKAGE_PRODUCT).where("id", first.id).first()).account_slot_id, slot.id);
      await service.updatePackageProduct(first.id, { note: "preserve service" });
      await assert.rejects(service.updatePackageProduct(first.id, { storageAccountUsername: "" }), /tài khoản liên kết/);
      await assert.rejects(service.updatePackageProduct(first.id, { storageAccountUsername: accounts[2].account_username }), /đúng một dịch vụ/);
      await trx(TABLES.ACCOUNT_SLOTS).insert({ account_id: accounts[1].id, name_id: product.id });
      await assert.rejects(service.createPackageProduct({ category: product.name,
        accountUsername: accounts[0].account_username, storageAccountUsername: accounts[1].account_username }), /đúng một dịch vụ/);
      const [ordinarySlot] = await trx(TABLES.ACCOUNT_SLOTS).insert({ account_id: accounts[0].id, name_id: ordinary.id }).returning("*");
      const normal = await service.createPackageProduct({ category: ordinary.name, accountUsername: accounts[0].account_username });
      assert.equal((await trx(TABLES.PACKAGE_PRODUCT).where("id", normal.id).first()).account_slot_id, ordinarySlot.id);
      const [sibling] = await trx(TABLES.PACKAGE_PRODUCT).insert({ account_id: accounts[0].id,
        storage_account_id: accounts[1].id, product_name_id: product.id, account_slot_id: slot.id, slot: 5, storage_total: 5000 }).returning("*");
      const termId = await require('../helpers/catalogTermFixture').createTermFixture(trx, {
        variant_name: `Storage term ${token}`, duration_value: 1, duration_unit: 'month',
      });
      await trx(TABLES.PACKAGE_VARIANT_CONFIGS).insert({ product_name_id: product.id,
        package_term_id: termId.id, capacity_gb: 100 });
      const code = `STORAGE-${token}`;
      await trx(TABLES.ORDER_LIST).insert({ id_order: code, id_product: termId.id,
        information_order: accounts[0].account_username, status: "PAID", customer: "Storage fixture", expired_at: "2099-01-01" });
      const [tag] = await trx(TABLES.WAREHOUSE_TAGS).insert({ product_id: null, name: `Storage ${token}`,
        kind: "resource", resource_key: "storage", unit: "GB", value: 5000 }).returning("*");
      await trx(TABLES.WAREHOUSE_SOURCE_TAGS).insert({ slot_id: slot.id, tag_id: tag.id });
      await require("@/domains/warehouse/services/warehouseAllocationService").allocateInTrx(trx, {
        rule: { tag_id: null, slots: 1, resource_key: "storage", unit: "GB", amount: 100 },
        packageId: sibling.id, orderCode: code, expiresAt: "2099-01-01",
      });
      const listed = await service.getPackageProducts({ connection: trx, productNameId: product.id });
      assert.equal(listed.length, 2);
      assert.equal(listed.reduce((sum, p) => sum + p.usedSlots, 0), 1, "Shared service must count an allocated order once");
      assert(listed.every((p) => p.resources[0].used === 100), "Both packages display the same shared budget");
      assert(listed.some((p) => String(p.id) === String(sibling.id)));
      throw rollback;
    }), (error) => error === rollback);
  } finally { await db.destroy(); }
});
