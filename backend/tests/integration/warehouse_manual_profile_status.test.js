require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { db, TABLES } = require("../../src/db");
const warehouse = require("../../src/domains/warehouse/services/warehouseService");

test("Adobe manual profiles recover unavailable service on partial save and legacy list", { timeout: 20000 }, async (t) => {
  const tag = randomUUID();
  const serviceName = `Adobe ${tag}`;
  const account = await warehouse.createWarehouseAccount({
    account: `manual-${tag}@example.test`, serviceName,
    password: "keep-password", profileName: "Profile A", statusCheckEnabled: true,
    statusProviderKey: "fix_ades_status",
  });
  const load = async () => (await warehouse.listWarehouseAccounts())
    .find((item) => Number(item.id) === Number(account.id)).services;
  const [slot] = await load();
  const raw = () => db(TABLES.ACCOUNT_SLOTS).where("id", slot.id).first();
  t.after(async () => {
    await warehouse.deleteWarehouseAccount(account.id);
    await db(TABLES.PRODUCT_NAMES).where("name", serviceName).del();
    await db(TABLES.PRODUCT_NAMES).where("name", `Netflix ${tag}`).del();
    await db.destroy();
  });
  await db(TABLES.ACCOUNT_SLOTS).where("id", slot.id).update({ status: "UNAVAILABLE" });
  const flagOnly = await warehouse.updateWarehouseServiceSlot(slot.id, { statusCheckEnabled: false });
  assert.equal(flagOnly.status, "AVAILABLE");
  assert.equal((await raw()).profile_name, "Profile A");
  assert.equal((await raw()).password, "keep-password");
  assert.equal((await raw()).status_provider_key, "fix_ades_status");

  await db(TABLES.ACCOUNT_SLOTS).where("id", slot.id).update({ status: "UNAVAILABLE", profile_name: null });
  await warehouse.updateWarehouseServiceSlot(slot.id, { profileName: " Profile B " });
  assert.equal((await raw()).status, "AVAILABLE");
  assert.equal((await raw()).profile_name, "Profile B");

  await db(TABLES.ACCOUNT_SLOTS).where("id", slot.id).update({ status: "UNAVAILABLE" });
  await warehouse.updateWarehouseServiceSlot(slot.id, { statusCheckEnabled: true });
  assert.equal((await raw()).status, "UNAVAILABLE");
  await db(TABLES.ACCOUNT_SLOTS).where("id", slot.id).update({ status_check_enabled: false, profile_name: " " });
  await warehouse.updateWarehouseServiceSlot(slot.id, { profileName: " " });
  assert.equal((await raw()).status, "UNAVAILABLE");

  // Legacy raw UNAVAILABLE presents effective availability before package linkage,
  // and transitions to IN_USE once linked to a package while keeping raw UNAVAILABLE.
  await db(TABLES.ACCOUNT_SLOTS).where("id", slot.id).update({ profile_name: "Legacy Profile", status_check_enabled: false });
  const [unlinkedLegacy] = await load();
  assert.equal(unlinkedLegacy.status, "AVAILABLE");
  assert.equal((await raw()).status, "UNAVAILABLE");

  await db(TABLES.PACKAGE_PRODUCT).insert({
    account_id: account.id, product_name_id: slot.name_id || (await raw()).name_id,
    account_slot_id: slot.id,
  });
  const [linkedLegacy] = await load();
  assert.equal(linkedLegacy.status, "IN_USE");
  assert.equal((await raw()).status, "UNAVAILABLE");

  const other = await warehouse.addServiceSlotToAccount(account.id, {
    serviceName: `Netflix ${tag}`, profileName: "Other Profile", statusCheckEnabled: false,
  });
  await db(TABLES.ACCOUNT_SLOTS).where("id", other.id).update({ status: "UNAVAILABLE" });
  await warehouse.updateWarehouseServiceSlot(other.id, { profileName: "Other Updated" });
  assert.equal((await db(TABLES.ACCOUNT_SLOTS).where("id", other.id).first()).status, "UNAVAILABLE");
});
