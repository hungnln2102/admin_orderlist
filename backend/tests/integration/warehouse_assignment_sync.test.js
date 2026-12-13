require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { db, TABLES, withTransaction } = require("../../src/db");
const warehouse = require("../../src/domains/warehouse/services/warehouseService");
const { renameWarehouseAccountInTrx, lockAssignmentProductsInTrx, syncWarehouseAssignmentsInTrx } =
  require("../../src/domains/warehouse/services/warehouseAssignmentSyncService");

test("warehouse assignment synchronization is stable, transactional and preserves historical orders", { timeout: 20000 }, async (t) => {
  const tag = randomUUID();
  const oldAccount = `old-${tag}@example.test`;
  const [account] = await db(TABLES.ACCOUNTS).insert({ account_username: oldAccount }).returning("*");
  const names = await db(TABLES.PRODUCT_NAMES).insert([
    { name: `Adobe ${tag}` }, { name: `Other ${tag}` },
  ]).returning("*");
  const slots = await db(TABLES.ACCOUNT_SLOTS).insert(names.map((name) => ({
    account_id: account.id, name_id: name.id, status: "AVAILABLE", profile_name: "Do not change",
    status_check_enabled: false, variant_tag: "Renew",
  }))).returning("*");
  const [pkg] = await db(TABLES.PACKAGE_PRODUCT).insert({
    account_id: account.id, product_name_id: names[0].id, account_slot_id: slots[0].id,
  }).returning("*");
  const orderRows = await db(TABLES.ORDER_LIST).insert([
    { id_order: `CURRENT-A-${tag}`, slot: oldAccount, status: "PAID", expired_at: "2099-01-01" },
    { id_order: `CURRENT-B-${tag}`, slot: oldAccount, status: "RENEW_REQUIRED", expired_at: "2099-01-01" },
    { id_order: `EXPIRED-${tag}`, slot: oldAccount, status: "PAID", expired_at: "2000-01-01" },
    { id_order: `CANCELED-${tag}`, slot: oldAccount, status: "CANCELED", expired_at: "2099-01-01" },
  ]).returning("*");
  const keys = await db(TABLES.ACTIVATION_KEYS).insert(orderRows.map((order, index) => ({
    key_code: `TEST-${index}-${tag}`, id_order: order.id_order, status: "ACTIVATED",
    account_slot_id: slots[index === 1 ? 1 : 0].id, product_name_id: names[index === 1 ? 1 : 0].id,
    assigned_account: oldAccount, activated_at: new Date(),
  }))).returning("*");
  t.after(async () => {
    await db(TABLES.DOMAIN_EVENT_STORE).whereIn("aggregate_id", orderRows.map((order) => String(order.id))).del();
    await db(TABLES.ACTIVATION_KEYS).whereIn("id", keys.map((key) => key.id)).del();
    await db(TABLES.ORDER_LIST).whereIn("id", orderRows.map((order) => order.id)).del();
    await db(TABLES.PACKAGE_PRODUCT).where("id", pkg.id).del();
    await db(TABLES.ACCOUNT_SLOTS).whereIn("id", slots.map((slot) => slot.id)).del();
    await db(TABLES.ACCOUNTS).where("id", account.id).del();
    await db(TABLES.PRODUCT_NAMES).whereIn("id", names.map((name) => name.id)).del();
    await db.destroy();
  });
  const readKey = (index) => db(TABLES.ACTIVATION_KEYS).where("id", keys[index].id).first();
  const readOrder = (index) => db(TABLES.ORDER_LIST).where("id", orderRows[index].id).first();

  await t.test("rename from one service synchronizes sibling current assignments only", async () => {
    const next = `new-${tag}@example.test`;
    await warehouse.updateWarehouseServiceSlot(slots[0].id, { accountUsername: next });
    for (const index of [0, 1]) {
      assert.equal((await readKey(index)).assigned_account, next);
      assert.equal((await readOrder(index)).slot, next);
      assert.equal(String((await readKey(index)).account_slot_id), String(slots[index].id));
    }
    for (const index of [2, 3]) {
      assert.equal((await readKey(index)).assigned_account, oldAccount);
      assert.equal((await readOrder(index)).slot, oldAccount);
    }
    const unchanged = await db(TABLES.ACCOUNT_SLOTS).where("id", slots[0].id).first();
    assert.equal(unchanged.profile_name, "Do not change");
    assert.equal(unchanged.status_check_enabled, false);
  });

  await t.test("same-slot package repair reattaches null FK and excludes historical keys", async () => {
    await withTransaction(async (trx) => {
      await lockAssignmentProductsInTrx(trx, [names[0].id]);
      const result = await syncWarehouseAssignmentsInTrx(trx, {
        slotIds: [slots[0].id], packageId: pkg.id, productNameId: names[0].id,
        targetSlotId: slots[0].id, targetAccountUsername: `new-${tag}@example.test`,
      });
      assert.deepEqual(result.keyIds.map(String), [String(keys[0].id)]);
    });
    assert.equal(String((await readKey(0)).package_product_id), String(pkg.id));
    assert.equal((await readKey(2)).package_product_id, null);
  });

  await t.test("failure after synchronization rolls back account, key, order and outbox", async () => {
    const beforeKey = await readKey(0);
    const beforeOrder = await readOrder(0);
    const eventsBefore = await db(TABLES.DOMAIN_EVENT_STORE).where("aggregate_id", String(orderRows[0].id)).count("* as n").first();
    await assert.rejects(withTransaction(async (trx) => {
      await renameWarehouseAccountInTrx(trx, account.id, `rollback-${tag}@example.test`);
      throw new Error("forced rollback");
    }), /forced rollback/);
    assert.equal((await readKey(0)).assigned_account, beforeKey.assigned_account);
    assert.equal((await readOrder(0)).slot, beforeOrder.slot);
    assert.equal((await db(TABLES.ACCOUNTS).where("id", account.id).first()).account_username, beforeKey.assigned_account);
    const eventsAfter = await db(TABLES.DOMAIN_EVENT_STORE).where("aggregate_id", String(orderRows[0].id)).count("* as n").first();
    assert.equal(eventsAfter.n, eventsBefore.n);
  });

  await t.test("purchase rename fails without waiting while another allocation holds product lock", async () => {
    const holder = await db.transaction();
    try {
      await lockAssignmentProductsInTrx(holder, [names[0].id]);
      const before = (await readKey(0)).assigned_account;
      await assert.rejects(withTransaction(async (trx) => {
        await trx.raw("SET LOCAL lock_timeout = '1000ms'");
        await renameWarehouseAccountInTrx(trx, account.id, `busy-${tag}@example.test`, { nonBlocking: true });
      }), /busy/);
      assert.equal((await readKey(0)).assigned_account, before);
      assert.equal((await readOrder(0)).slot, before);
      assert.equal((await db(TABLES.ACCOUNTS).where("id", account.id).first()).account_username, before);
    } finally { await holder.rollback(); }
  });

  await t.test("concurrent renames serialize and leave account and all current snapshots consistent", async () => {
    await Promise.all([
      warehouse.updateWarehouseAccount(account.id, { account: `race-a-${tag}@example.test` }),
      warehouse.updateWarehouseAccount(account.id, { account: `race-b-${tag}@example.test` }),
    ]);
    const current = (await db(TABLES.ACCOUNTS).where("id", account.id).first()).account_username;
    for (const index of [0, 1]) {
      assert.equal((await readKey(index)).assigned_account, current);
      assert.equal((await readOrder(index)).slot, current);
    }
  });
});
