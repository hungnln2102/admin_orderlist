require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { db, TABLES } = require("@/db");
const { repairWarehousePackageAssignments } = require("../../scripts/repairWarehousePackageAssignments");

test("assignment repair previews, restores missing packages and is idempotent", async (t) => {
  const token = randomUUID();
  const accounts = []; const codes = []; const slots = [];
  const [product] = await db(TABLES.PRODUCT_NAMES)
    .insert({ name: `Adobe Repair ${token}`, is_package: true }).returning("*");
  t.after(async () => {
    await db(TABLES.ACTIVATION_KEYS).where("product_name_id", product.id).del();
    await db(TABLES.ORDER_LIST).whereIn("id_order", codes).del();
    await db(TABLES.PACKAGE_PRODUCT).where("product_name_id", product.id).del();
    await db(TABLES.ACCOUNT_SLOTS).where("name_id", product.id).del();
    await db(TABLES.ACCOUNTS).whereIn("id", accounts.map((row) => row.id)).del();
    await db(TABLES.PRODUCT_NAMES).where("id", product.id).del();
    await db.destroy();
  });
  for (let i = 0; i < 2; i++) {
    const [account] = await db(TABLES.ACCOUNTS).insert({
      product_name_id: product.id, account_username: `repair-${i}-${token}@example.test`,
    }).returning("*");
    accounts.push(account);
    const [slot] = await db(TABLES.ACCOUNT_SLOTS).insert({
      account_id: account.id, name_id: product.id, variant_tag: "Renew", status: "UNAVAILABLE",
      status_check_enabled: false, profile_name: `Profile ${i}`, expired_at: "2020-01-01",
    }).returning("*");
    slots.push(slot);
  }
  const [existingPackage] = await db(TABLES.PACKAGE_PRODUCT).insert({
    account_id: accounts[0].id, account_slot_id: slots[0].id, product_name_id: product.id,
    slot: 5, cost: 0, supplier: "Mavryk", match_rule: "slot", provider_by_slot: {},
  }).returning("*");
  const keys = [];
  for (let i = 0; i < 3; i++) {
    const code = `REPAIR-${i}-${token}`; codes.push(code);
    await db(TABLES.ORDER_LIST).insert({ id_order: code, status: i === 2 ? "EXPIRED" : "PAID",
      expired_at: "2099-01-01", customer: "Repair customer", slot: "old@example.test" });
    const [key] = await db(TABLES.ACTIVATION_KEYS).insert({
      key_code: `KEY-${code}`, id_order: code, product_name_id: product.id,
      account_slot_id: slots[i === 0 ? 0 : 1].id, assigned_account: "old@example.test",
      status: "ACTIVATED", activated_at: i === 0 ? null : db.fn.now(), target_variant_tag: "Renew",
    }).returning("*");
    keys.push(key);
  }
  const plans = slots.map((slot, i) => ({
    slotId: Number(slot.id), accountId: Number(accounts[i].id), productNameId: Number(product.id),
    accountUsername: accounts[i].account_username, variantTag: "Renew",
    ...(i === 0 ? { existingPackageId: Number(existingPackage.id) }
      : { create: { supplier: "Mavryk", costPrice: 95000, totalSlots: 5, matchRule: "slot", providerBySlot: { adobe_otp: "ades" } } }),
  }));
  const beforeSlots = await db(TABLES.ACCOUNT_SLOTS).where("name_id", product.id).orderBy("id");
  const beforeHistory = await db(TABLES.ACTIVATION_KEYS).where("id", keys[2].id).first();
  const preview = await repairWarehousePackageAssignments(plans);
  assert.equal(preview.applied, false);
  assert.equal(preview.summary.reduce((sum, row) => sum + row.missingPackageLinks, 0), 2);
  assert.equal((await db(TABLES.PACKAGE_PRODUCT).where("product_name_id", product.id)).length, 1);
  assert.equal((await db(TABLES.ACTIVATION_KEYS).where("id", keys[0].id).first()).assigned_account, "old@example.test");
  const conflictCode = `REPAIR-CONFLICT-${token}`; codes.push(conflictCode);
  await db(TABLES.ORDER_LIST).insert({ id_order: conflictCode, status: "PAID", expired_at: "2099-01-01" });
  const [conflict] = await db(TABLES.ACTIVATION_KEYS).insert({
    key_code: `KEY-${conflictCode}`, id_order: conflictCode, product_name_id: product.id,
    package_product_id: existingPackage.id, account_slot_id: null,
    status: "ACTIVATED", activated_at: db.fn.now(),
  }).returning("*");
  await assert.rejects(repairWarehousePackageAssignments(plans), /Conflicting current assignment/);
  await assert.rejects(repairWarehousePackageAssignments(plans, { apply: true }), /Conflicting current assignment/);
  await db(TABLES.ACTIVATION_KEYS).where("id", conflict.id).del();
  await assert.rejects(repairWarehousePackageAssignments([
    plans[0], { ...plans[1], accountUsername: "wrong@example.test" },
  ], { apply: true }), /identity changed/);
  const result = await repairWarehousePackageAssignments(plans, { apply: true });
  assert.equal(result.createdPackageIds.length, 1);
  assert(result.summary.every((row) => row.packageId && !row.missingPackageLinks && !row.staleKeyAccounts && !row.staleOrderAccounts));
  assert.deepEqual(await db(TABLES.ACCOUNT_SLOTS).where("name_id", product.id).orderBy("id"), beforeSlots);
  assert.deepEqual(await db(TABLES.ACTIVATION_KEYS).where("id", keys[2].id).first(), beforeHistory);
  assert.deepEqual(await db(TABLES.PACKAGE_PRODUCT).where("id", existingPackage.id).first(), existingPackage);
  const after = await db(TABLES.ACTIVATION_KEYS).whereIn("id", keys.slice(0, 2).map((key) => key.id)).orderBy("id");
  const repeated = await repairWarehousePackageAssignments(plans, { apply: true });
  assert.equal(repeated.createdPackageIds.length, 0);
  assert.deepEqual(await db(TABLES.ACTIVATION_KEYS).whereIn("id", after.map((key) => key.id)).orderBy("id"), after);
  const extraCodes = Array.from({ length: 5 }, (_, i) => `REPAIR-UNKEYED-${i}-${token}`);
  codes.push(...extraCodes);
  await db(TABLES.ORDER_LIST).insert(extraCodes.map((id_order) => ({
    id_order, status: "PAID", expired_at: "2099-01-01", customer: "Unkeyed customer", slot: accounts[0].account_username,
  })));
  await db(TABLES.ACTIVATION_KEYS).insert(extraCodes.map((id_order) => ({
    key_code: `KEY-${id_order}`, id_order, product_name_id: product.id,
    package_product_id: existingPackage.id, account_slot_id: slots[0].id,
    assigned_account: accounts[0].account_username, status: 'ACTIVATED',
  })));
  await assert.rejects(repairWarehousePackageAssignments(plans, { apply: true }), /capacity/);
});
