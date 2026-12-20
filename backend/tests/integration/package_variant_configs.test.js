const { createTermFixture, deleteProductTerms } = require("../helpers/catalogTermFixture");
require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { db, TABLES, COLS } = require("@/db");
const configs = require("@/domains/products/services/packageVariantConfigService");
const packages = require("@/domains/products/services/packageProductService");
const { resolveNetflixPortalAccess } = require("@/domains/system/services/netflixPortalAccessService");

test("package variant configuration lifecycle and cross-product matching", { timeout: 30000 }, async (t) => {
  assert.equal(new URL(require("@/config/env").DATABASE_URL).hostname, "127.0.0.1", "Integration fixtures require local database");
  const token = randomUUID();
  const created = { names: [], products: [], accounts: [], orders: [], configs: [] };
  t.after(async () => {
    await db(TABLES.DOMAIN_EVENT_STORE).where("aggregate_type", "PACKAGE_VARIANT_CONFIG").whereIn("aggregate_id", created.configs.map(String)).del();
    await db(TABLES.ACTIVATION_KEYS).whereIn("product_name_id", created.names).del();
    await db(TABLES.ORDER_LIST).whereIn("id_order", created.orders).del();
    await db(TABLES.PURCHASE_ORDERS).where("order_code", `CFG-PURCHASE-${token}`).del();
    await db(TABLES.PACKAGE_PRODUCT).whereIn("product_name_id", created.names).del();
    await db(TABLES.ACCOUNT_SLOTS).whereIn("name_id", created.names).del();
    await db(TABLES.ACCOUNTS).whereIn("id", created.accounts).del();
    await db(TABLES.PRODUCT_NAMES).whereIn("id", created.names).del();
    await deleteProductTerms(db, created.products);
    await deleteProductTerms(db, created.products);
    await db(TABLES.PRODUCT).whereIn("id", created.products).del();
    await db.destroy();
  });
  const [parent] = await db(TABLES.PRODUCT).insert({ package_name: `One-${token}` }).returning("*"); created.products.push(parent.id);
  const [other] = await db(TABLES.PRODUCT).insert({ package_name: `Gemini-${token}` }).returning("*"); created.products.push(other.id);
  const [name] = await db(TABLES.PRODUCT_NAMES).insert({ name: `One-${token}`, is_package: true, requires_storage: true, product_id: parent.id }).returning("*"); created.names.push(name.id);
  const variant = await createTermFixture(db, { product_id: other.id, variant_name: "Gemini fixture", display_name: `Gemini-${token}` });
  const [account] = await db(TABLES.ACCOUNTS).insert({ product_name_id: name.id, account_username: `config-${token}@example.test` }).returning("*"); created.accounts.push(account.id);
  const [slot] = await db(TABLES.ACCOUNT_SLOTS).insert({ account_id: account.id, name_id: name.id, expired_at: "2099-01-01", status_check_enabled: false }).returning("*");
  const [pack] = await db(TABLES.PACKAGE_PRODUCT).insert({ account_id: account.id, product_name_id: name.id, account_slot_id: slot.id, slot: 5, storage_total: 5000, match_rule: "information" }).returning("*");
  const code = `CFG-${token}`; created.orders.push(code);
  await db(TABLES.ORDER_LIST).insert({ id_order: code, id_product: variant.id, information_order: account.account_username, customer: "Configuration fixture", status: "PAID", expired_at: "2099-01-01" });
  const listed = async () => (await packages.getPackageProducts({ productNameId: name.id }))[0];
  let saved;
  await t.test("cross-product order is excluded before configuration", async () => {
    assert.equal((await listed()).usedSlots, 0);
  });
  await db(TABLES.PURCHASE_ORDERS).insert({ order_code: `CFG-PURCHASE-${token}`, order_info: account.account_username,
    purchase_cost: 150000, days: 30, order_date: "2020-01-01", expired_at: "2099-01-01", status: "PAID" });
  await t.test("required capacity, negative, boolean, precision and duplicate validation", async () => {
    for (const capacityGb of [null, -1, true, " ", "1.0001", Infinity]) {
      await assert.rejects(configs.saveConfig(null, { productNameId: name.id, variantId: variant.id, capacityGb }));
    }
    saved = await configs.saveConfig(null, { productNameId: name.id, variantId: variant.id, capacityGb: 2000 }); created.configs.push(saved.id);
    await assert.rejects(configs.saveConfig(null, { productNameId: name.id, variantId: variant.id, capacityGb: 100 }), { status: 409 });
    assert.equal(Number((await listed()).capacityUsed), 2000);
    assert.equal((await listed()).usedSlots, 1);
  });
  await t.test("CRUD route resolves before generic package id routes", async () => {
    const express = require("express"); const app = express(); app.use(express.json());
    app.use("/api/products", require("@/domains/products/routes"));
    const server = app.listen(0, "127.0.0.1");
    try {
      await new Promise((resolve) => server.listening ? resolve() : server.once("listening", resolve));
      const base = `http://127.0.0.1:${server.address().port}/api/products/packages/variant-configs`;
      const response = await fetch(base); assert.equal(response.status, 200);
      const row = (await response.json()).data.find((item) => String(item.id) === String(saved.id));
      assert.equal(row.affectedOrders, 1);
      assert.equal((await fetch(`${base}/options`)).status, 200);
      assert.equal((await fetch(`${base}/bad-id`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productNameId: name.id, variantId: variant.id, capacityGb: 100 }) })).status, 400);
    } finally { await new Promise((resolve) => server.close(resolve)); }
  });
  await t.test("configuration endpoints retain session and admin authorization", async () => {
    const express = require("express"); const app = express();
    app.use((req, _res, next) => { if (req.get("x-test-role")) req.session = { user: { role: req.get("x-test-role") } }; next(); });
    app.use(require("@/domains/auth/middleware/requireAuthenticatedUser").requireAuthenticatedUser);
    app.use(require("@/domains/auth/middleware/requireAdmin").requireAdmin);
    app.use("/api/products", require("@/domains/products/routes"));
    const server = app.listen(0, "127.0.0.1");
    try {
      await new Promise((resolve) => server.listening ? resolve() : server.once("listening", resolve));
      const url = `http://127.0.0.1:${server.address().port}/api/products/packages/variant-configs`;
      assert.equal((await fetch(url)).status, 401);
      assert.equal((await fetch(url, { headers: { "x-test-role": "customer" } })).status, 403);
      assert.equal((await fetch(url, { headers: { "x-test-role": "admin" } })).status, 200);
    } finally { await new Promise((resolve) => server.close(resolve)); }
  });
  await t.test("display name rename does not affect matching; zero remains zero", async () => {
    await db(TABLES.PACKAGE_TERM).where("id", variant.id).update({ display_name: "Renamed without capacity" });
    await configs.saveConfig(saved.id, { productNameId: name.id, variantId: variant.id, capacityGb: 0 });
    const row = await listed(); assert.equal(row.usedSlots, 1); assert.equal(row.slotAssignments[0].capacity, 0); assert.equal(row.capacityIncomplete, false);
    const audit = await db(TABLES.DOMAIN_EVENT_STORE).where("aggregate_type", "PACKAGE_VARIANT_CONFIG").where("aggregate_id", String(saved.id));
    assert.equal(audit.length, 2); assert.ok(audit.every((event) => event.status === "PUBLISHED"));
  });
  await t.test("slot cost dry run counts configured cross-product order without writing finance", async () => {
    const result = await require("@/domains/warehouse/services/slotCostService").calculateDailySlotCosts("2026-12-19", { dryRun: true });
    const log = result.logs.find((item) => String(item.package_product_id) === String(pack.id));
    assert.ok(log); assert.equal(log.occupied_slots, 1);
    assert.ok(JSON.parse(log.metadata).matched_order_codes.includes(code));
  });
  await t.test("account, match rule, expiry and status remain enforced", async () => {
    await db(TABLES.ORDER_LIST).where("id_order", code).update({ information_order: "different@example.test" });
    assert.equal((await listed()).usedSlots, 0);
    await db(TABLES.PACKAGE_PRODUCT).where("id", pack.id).update({ match_rule: "slot" });
    await db(TABLES.ORDER_LIST).where("id_order", code).update({ slot: account.account_username });
    assert.equal((await listed()).usedSlots, 1);
    for (const update of [{ status: "CANCELED" }, { status: "PAID", expired_at: "2000-01-01" }]) {
      await db(TABLES.ORDER_LIST).where("id_order", code).update(update); assert.equal((await listed()).usedSlots, 0);
    }
    await db(TABLES.ORDER_LIST).where("id_order", code).update({ status: "PAID", expired_at: "2099-01-01" });
  });
  await t.test("removing rule preserves active key allocation and exposes missing capacity", async () => {
    await db(TABLES.ACTIVATION_KEYS).insert({ key_code: `KEY-${token}`, id_order: code, product_name_id: name.id,
      package_product_id: pack.id, account_slot_id: slot.id, status: "ACTIVATED", activated_at: db.fn.now(), expired_at: "2099-01-01" });
    assert.equal((await listed()).usedSlots, 1, "key and text match are deduplicated");
    await configs.deleteConfig(saved.id);
    const row = await listed(); assert.equal(row.usedSlots, 1); assert.equal(row.capacityIncomplete, true);
    const costs = await require("@/domains/warehouse/services/slotCostService").calculateDailySlotCosts("2026-12-19", { dryRun: true });
    assert.equal(costs.logs.find((item) => String(item.package_product_id) === String(pack.id)).occupied_slots, 1);
    assert.equal(row.slotAssignments[0].capacity, null);
    assert.equal((await db(TABLES.ACTIVATION_KEYS).where("key_code", `KEY-${token}`).first()).status, "ACTIVATED");
    await db(TABLES.ACTIVATION_KEYS).where("key_code", `KEY-${token}`).del();
    assert.equal((await listed()).usedSlots, 0);
  });
  await t.test("concurrent creates cannot duplicate and null capacity works for non-storage", async () => {
    await db(TABLES.PRODUCT_NAMES).where("id", name.id).update({ requires_storage: false });
    const outcomes = await Promise.allSettled([1, 2].map(() => configs.saveConfig(null, { productNameId: name.id, variantId: variant.id, capacityGb: null })));
    const successes = outcomes.filter((item) => item.status === "fulfilled");
    assert.equal(successes.length, 1); saved = successes[0].value; created.configs.push(saved.id);
    assert.equal((await listed()).usedSlots, 1);
  });
  await t.test("disabling storage on category clears variant capacity_gb and listConfigs ignores non-package names", async () => {
    await db(TABLES.PRODUCT_NAMES).where("id", name.id).update({ requires_storage: true });
    await configs.saveConfig(saved.id, { productNameId: name.id, variantId: variant.id, capacityGb: 1500 });
    const [hiddenName] = await db(TABLES.PRODUCT_NAMES).insert({ name: `Hidden-${token}`, is_package: false, requires_storage: true }).returning("*");
    created.names.push(hiddenName.id);
    const hiddenConfig = await configs.saveConfig(null, { productNameId: hiddenName.id, variantId: variant.id, capacityGb: 100 });
    created.configs.push(hiddenConfig.id);

    const listedBefore = await configs.listConfigs();
    assert.ok(listedBefore.some((item) => String(item.id) === String(saved.id)));
    assert.equal(listedBefore.some((item) => String(item.id) === String(hiddenConfig.id)), false);

    await packages.updatePackageCategory({ oldName: name.name, newName: name.name, requiresStorage: false });
    const afterRow = await db(TABLES.PACKAGE_VARIANT_CONFIGS).where("id", saved.id).first();
    assert.equal(afterRow.capacity_gb, null);
  });
  await t.test("bulk update applies parent capacity to all children and child can override manually", async () => {
    const variantTwo = await createTermFixture(db, { product_id: other.id, variant_name: "Gemini 6m", display_name: `Gemini-${token}--6m` });
    const secondConfig = await configs.saveConfig(null, { productNameId: name.id, variantId: variantTwo.id, capacityGb: null });
    created.configs.push(secondConfig.id);

    const express = require("express");
    const app = express();
    app.use(express.json());
    app.use("/api/products", require("@/domains/products/routes"));
    const server = app.listen(0, "127.0.0.1");
    try {
      await new Promise((resolve) => (server.listening ? resolve() : server.once("listening", resolve)));
      const base = `http://127.0.0.1:${server.address().port}/api/products/packages/variant-configs`;
      const bulkRes = await fetch(`${base}/bulk`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [saved.id, secondConfig.id], capacityGb: 500 }),
      });
      assert.equal(bulkRes.status, 200);

      const firstAfterBulk = await db(TABLES.PACKAGE_VARIANT_CONFIGS).where("id", saved.id).first();
      const secondAfterBulk = await db(TABLES.PACKAGE_VARIANT_CONFIGS).where("id", secondConfig.id).first();
      assert.equal(Number(firstAfterBulk.capacity_gb), 500);
      assert.equal(Number(secondAfterBulk.capacity_gb), 500);

      const childOverrideRes = await fetch(`${base}/${secondConfig.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productNameId: name.id, variantId: variantTwo.id, capacityGb: 1000 }),
      });
      assert.equal(childOverrideRes.status, 200);

      const firstAfterOverride = await db(TABLES.PACKAGE_VARIANT_CONFIGS).where("id", saved.id).first();
      const secondAfterOverride = await db(TABLES.PACKAGE_VARIANT_CONFIGS).where("id", secondConfig.id).first();
      assert.equal(Number(firstAfterOverride.capacity_gb), 500);
      assert.equal(Number(secondAfterOverride.capacity_gb), 1000);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
  await t.test("Netflix access follows configured variant and still requires correct account", async () => {
    const [netflix] = await db(TABLES.PRODUCT_NAMES).whereRaw("LOWER(name) = ?", ["netflix"]).select("*");
    assert.ok(netflix);
    const [nfAccount] = await db(TABLES.ACCOUNTS).insert({ product_name_id: netflix.id, account_username: `netflix-${token}@example.test` }).returning("*"); created.accounts.push(nfAccount.id);
    const [nfSlot] = await db(TABLES.ACCOUNT_SLOTS).insert({ account_id: nfAccount.id, name_id: netflix.id, expired_at: "2099-01-01", status_check_enabled: false }).returning("*");
    const [nfPack] = await db(TABLES.PACKAGE_PRODUCT).insert({ account_id: nfAccount.id, product_name_id: netflix.id, account_slot_id: nfSlot.id, match_rule: "slot", slot: 2 }).returning("*");
    let nfConfig;
    try {
      nfConfig = await configs.saveConfig(null, { productNameId: netflix.id, variantId: variant.id, capacityGb: 0 }); created.configs.push(nfConfig.id);
      await db(TABLES.ORDER_LIST).where("id_order", code).update({ slot: nfAccount.account_username });
      assert.equal((await resolveNetflixPortalAccess({ orderCode: code, account: nfAccount.account_username, includePassword: false })).username, nfAccount.account_username);
      assert.equal(await resolveNetflixPortalAccess({ orderCode: code, account: "wrong@example.test" }), null);
      await configs.deleteConfig(nfConfig.id);
      assert.equal(await resolveNetflixPortalAccess({ orderCode: code, account: nfAccount.account_username }), null);
    } finally {
      if (nfConfig) await db(TABLES.PACKAGE_VARIANT_CONFIGS).where("id", nfConfig.id).del();
      await db(TABLES.PACKAGE_PRODUCT).where("id", nfPack.id).del();
      await db(TABLES.ACCOUNT_SLOTS).where("id", nfSlot.id).del();
    }
  });
});
