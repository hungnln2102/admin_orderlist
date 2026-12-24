require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { db, TABLES, withTransaction } = require("@/db");
const service = require("@/domains/products/services/packageProductService");
const activation = require("@/domains/products/services/activationKeyService");
const { renameWarehouseAccountInTrx } = require("@/domains/warehouse/services/warehouseAssignmentSyncService");

test("package assignment identity, rollback and concurrent recovery", { timeout: 20000 }, async (t) => {
  const token = randomUUID();
  let pn; const accounts = []; const slots = []; const packages = []; const codes = [];
  t.after(async () => {
    if (pn) {
      await db(TABLES.WAREHOUSE_ALLOCATIONS).whereIn('source_id', slots.map((slot) => slot.id)).del();
      await db(TABLES.ACTIVATION_KEYS).where("product_name_id", pn.id).del();
      await db(TABLES.ORDER_LIST).whereIn("id_order", codes).del();
      await db(TABLES.PACKAGE_PRODUCT).where("product_name_id", pn.id).del();
      await db(TABLES.ACCOUNT_SLOTS).where("name_id", pn.id).del();
      await db(TABLES.ACCOUNTS).whereIn("id", accounts.map((a) => a.id)).del();
      await db(TABLES.PRODUCT_NAMES).where("id", pn.id).del();
    }
    await db.destroy();
  });
  [pn] = await db(TABLES.PRODUCT_NAMES).insert({ name: `Adobe Identity ${token}`, is_package: true, requires_storage: false }).returning("*");
  for (let i = 0; i < 3; i++) {
    const [account] = await db(TABLES.ACCOUNTS).insert({ product_name_id: pn.id, account_username: `identity-${i}-${token}@example.test` }).returning("*");
    accounts.push(account);
    const [slot] = await db(TABLES.ACCOUNT_SLOTS).insert({ account_id: account.id, name_id: pn.id, variant_tag: "Renew", status: "AVAILABLE", status_check_enabled: false }).returning("*");
    slots.push(slot);
    if (i < 2) {
      const [pack] = await db(TABLES.PACKAGE_PRODUCT).insert({ account_id: account.id, product_name_id: pn.id, account_slot_id: slot.id, slot: 4 }).returning("*");
      packages.push(pack);
    }
  }
  async function addKey(index, { legacy = false, status = "PAID" } = {}) {
    const code = `IDENTITY-${codes.length}-${token}`; codes.push(code);
    await db(TABLES.ORDER_LIST).insert({ id_order: code, status, customer: "Identity customer", slot: "stale@example.test", expired_at: "2099-01-01" });
    const [key] = await db(TABLES.ACTIVATION_KEYS).insert({ key_code: `KEY-${code}`, id_order: code, product_name_id: pn.id,
      package_product_id: legacy ? null : packages[index].id, account_slot_id: slots[index].id,
      assigned_account: accounts[index].account_username, status: "ACTIVATED", activated_at: db.fn.now(), target_variant_tag: "Renew" }).returning("*");
    return key;
  }
  const current = await addKey(0, { legacy: true });
  await db(TABLES.ACTIVATION_KEYS).where("id", current.id).update({ activated_at: null });
  const sibling = await addKey(1);
  const history = await addKey(0, { status: "EXPIRED" });
  const revoked = await addKey(0);
  await db(TABLES.ACTIVATION_KEYS).where("id", revoked.id).update({ status: "REVOKED" });
  await db(TABLES.ORDER_LIST).where("id_order", revoked.id_order).update({ slot: accounts[0].account_username });
  const listed = await service.getPackageProducts({ productNameId: pn.id });
  assert.equal(listed.find((p) => p.id === packages[0].id).usedSlots, 1, "Legacy ACTIVATED key with null activated_at must consume capacity");
  assert.equal(listed.find((p) => p.id === packages[0].id).slotAssignments[0].orderCode, current.id_order);
  const [ledger] = await db(TABLES.WAREHOUSE_ALLOCATIONS).insert({ order_code: current.id_order.toUpperCase(),
    key_id: current.id, package_product_id: packages[0].id, source_id: slots[0].id,
    slots: 1, expires_at: '2099-01-01' }).returning('*');
  const usage = async () => (await service.getPackageProducts({ productNameId: pn.id, usageOnly: true }))
    .find((row) => Number(row.packageProductId) === Number(packages[0].id)).usedSlots;
  assert.equal(await usage(), 1, 'A legacy key represented by the ledger must not be counted twice');
  await db(TABLES.WAREHOUSE_ALLOCATIONS).where('id', ledger.id).update({ released_at: db.fn.now() });
  assert.equal(await usage(), 0, 'A released ledger allocation must not reappear as a legacy key');
  await db(TABLES.WAREHOUSE_ALLOCATIONS).where('id', ledger.id).del();
  await assert.rejects(service.updatePackageProduct(packages[0].id, { totalSlots: 0 }), /Sức chứa/);
  await assert.rejects(service.updatePackageProduct(packages[0].id, { accountUsername: accounts[1].account_username, accountSlotId: slots[1].id }), /gói khác/);
  await assert.rejects(service.updatePackageProduct(packages[0].id, {
    accountUsername: accounts[2].account_username, accountSlotId: slots[2].id, totalSlots: 2147483648,
  }));
  assert.equal((await db(TABLES.ACTIVATION_KEYS).where("id", current.id).first()).account_slot_id, slots[0].id,
    "Failure after assignment sync must roll back the key");
  assert.equal((await db(TABLES.ORDER_LIST).where("id_order", current.id_order).first()).slot, "stale@example.test",
    "Failure after assignment sync must roll back the order snapshot");
  assert.equal((await db(TABLES.PACKAGE_PRODUCT).where("id", packages[0].id).first()).account_slot_id, slots[0].id);
  const remapped = await service.updatePackageProduct(packages[0].id, { accountUsername: accounts[2].account_username, accountSlotId: slots[2].id, usedSlots: 999 });
  assert.equal(remapped.usedSlots, 1, "Update response must report actual usage rather than client supplied usage");
  assert.equal((await db(TABLES.ACTIVATION_KEYS).where("id", current.id).first()).account_slot_id, slots[2].id);
  assert.equal((await db(TABLES.ORDER_LIST).where("id_order", current.id_order).first()).slot, accounts[2].account_username);
  assert.equal((await db(TABLES.ACTIVATION_KEYS).where("id", sibling.id).first()).account_slot_id, slots[1].id);
  assert.equal((await db(TABLES.ACTIVATION_KEYS).where("id", history.id).first()).account_slot_id, slots[0].id);
  const renamed = `renamed-${token}@example.test`;
  let signalLocked;
  let releaseRename;
  const locked = new Promise((resolve) => { signalLocked = resolve; });
  const release = new Promise((resolve) => { releaseRename = resolve; });
  const renameTask = withTransaction(async (trx) => {
    await renameWarehouseAccountInTrx(trx, accounts[2].id, renamed);
    const { rows } = await trx.raw("SELECT pg_backend_pid() AS pid");
    signalLocked(rows[0].pid);
    await release;
  });
  const holderPid = await Promise.race([locked, renameTask.then(() => { throw new Error("Rename exited before gate"); })]);
  const recoveryTask = activation.activateKeyWithTransaction({ keyCode: current.key_code, recovery: "check" });
  // Observe the database lock rather than merely starting two promises at once.
  // A third pool connection inspects the blocked recovery while rename retains its transaction.
  let observedWait = false;
  let observationError;
  try {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const { rows } = await db.raw("SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND ? = ANY(pg_blocking_pids(pid)) AND wait_event_type = 'Lock' AND wait_event = 'advisory'", [holderPid]);
      if (rows.length) { observedWait = true; break; }
      await delay(20);
    }
    assert.ok(observedWait, "Recovery must wait on the rename transaction advisory lock");
  } catch (error) {
    observationError = error;
  } finally {
    releaseRename();
  }
  await Promise.all([renameTask, recoveryTask]);
  if (observationError) throw observationError;
  assert.equal((await db(TABLES.ACTIVATION_KEYS).where("id", current.id).first()).assigned_account, renamed);
  assert.equal((await db(TABLES.ORDER_LIST).where("id_order", current.id_order).first()).slot, renamed);
  for (let index = 0; index < 4; index++) {
    const code = `OVERCAP-${index}-${token}`;
    codes.push(code);
    await db(TABLES.ORDER_LIST).insert({ id_order: code, status: "PAID", customer: "Overcapacity customer", slot: renamed, expired_at: "2099-01-01" });
    await db(TABLES.ACTIVATION_KEYS).insert({
      key_code: `KEY-${code}`, id_order: code, product_name_id: pn.id,
      package_product_id: packages[0].id, account_slot_id: slots[2].id, assigned_account: renamed,
      status: "ACTIVATED", activated_at: db.fn.now(), expired_at: "2099-01-01", target_variant_tag: "Renew",
    });
  }
  const overCapacity = (await service.getPackageProducts({ productNameId: pn.id, usageOnly: true }))
    .find((item) => Number(item.packageProductId) === Number(packages[0].id));
  assert.equal(overCapacity.totalSlots, 4);
  assert.equal(overCapacity.usedSlots, 5, "Existing overcapacity must remain observable");
  await assert.rejects(service.updatePackageProduct(packages[0].id, { totalSlots: 4 }), /Sức chứa/);
  await db(TABLES.ACCOUNT_SLOTS).where("id", slots[1].id).update({
    status: "UNAVAILABLE", status_check_enabled: false, profile_name: "Manual Candidate", expired_at: "2099-01-01",
  });
  const pending = await addKey(1);
  await db(TABLES.ACTIVATION_KEYS).where("id", pending.id).update({
    package_product_id: null, account_slot_id: null, assigned_account: null, activated_at: null,
  });
  await db(TABLES.ORDER_LIST).where('id_order', pending.id_order).update({ slot: '' });
  const autoAllocated = await activation.activateKeyWithTransaction({ keyCode: pending.key_code });
  assert.equal(autoAllocated.success, true);
  assert.ok([accounts[0].account_username, accounts[1].account_username].includes(autoAllocated.account),
    "A paid key without a slot auto-allocates from an available warehouse package");
  const manualAllocation = await activation.activateKeyWithTransaction({ keyCode: sibling.key_code });
  assert.equal(manualAllocation.account, accounts[1].account_username,
    "An explicitly assigned manual Adobe profile remains available without automatic selection");
  assert.equal(manualAllocation.profile_name, "Manual Candidate");
  assert.equal(manualAllocation.status_check_enabled, false);
  const needsReplacement = await addKey(0);
  await db(TABLES.ACTIVATION_KEYS).where("id", needsReplacement.id).update({ package_product_id: null });
  await db(TABLES.ACCOUNT_SLOTS).where("id", slots[0].id).update({ expired_at: "2020-01-01" });
  const replacementOptions = {
    keyCode: needsReplacement.key_code, recovery: "check",
  };
  const expiredCandidate = await activation.activateKeyWithTransaction(replacementOptions);
  assert.equal(expiredCandidate.waitingForSource, true, "An expired assigned source must wait even when another source is available");
  assert.equal((await db(TABLES.ACTIVATION_KEYS).where('id', needsReplacement.id).first()).account_slot_id, slots[0].id);
  await db(TABLES.ACCOUNT_SLOTS).where("id", slots[0].id).update({ expired_at: "2099-01-01" });
  const recoveredCandidate = await activation.activateKeyWithTransaction(replacementOptions);
  assert.equal(recoveredCandidate.account, accounts[0].account_username);
  assert.equal(recoveredCandidate.slotId, slots[0].id, 'Recovery preserves the assigned source');
});
