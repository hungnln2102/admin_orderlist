require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { db, TABLES } = require("@/db");
const client = require("@/domains/warehouse/services/warehouseBrowserClient");
const googleOneStorageService = require("@/domains/warehouse/services/googleOneStorageService");
const packageProductService = require("@/domains/products/services/packageProductService");

test("GoogleOne check requires authenticated slot and returns snapshot", { timeout: 15000 }, async (t) => {
  const token = randomUUID();
  let createdPn = false;
  let pn;
  let account;
  let storageAccount;
  let slot;
  let storageSlot;
  let pkg;

  t.after(async () => {
    if (account) await db(TABLES.GOOGLE_ONE_STORAGE_SNAPSHOTS).where("account_id", account.id).del();
    if (storageAccount) await db(TABLES.GOOGLE_ONE_STORAGE_SNAPSHOTS).where("account_id", storageAccount.id).del();
    if (pkg) await db(TABLES.PACKAGE_PRODUCT).where("id", pkg.id).del();
    if (slot) await db(TABLES.ACCOUNT_SLOTS).where("id", slot.id).del();
    if (storageSlot) await db(TABLES.ACCOUNT_SLOTS).where("id", storageSlot.id).del();
    if (account) await db(TABLES.ACCOUNTS).where("id", account.id).del();
    if (storageAccount) await db(TABLES.ACCOUNTS).where("id", storageAccount.id).del();
    if (createdPn && pn) await db(TABLES.PRODUCT_NAMES).where("id", pn.id).del();
    await db.destroy();
  });

  pn = await db(TABLES.PRODUCT_NAMES).whereRaw("LOWER(name) = 'googleone'").first();
  if (!pn) {
    [pn] = await db(TABLES.PRODUCT_NAMES)
      .insert({ name: "GoogleOne", is_package: true, requires_storage: true })
      .returning("*");
    createdPn = true;
  }

  [account] = await db(TABLES.ACCOUNTS)
    .insert({ product_name_id: pn.id, account_username: `g1-${token}@gmail.com` })
    .returning("*");

  [storageAccount] = await db(TABLES.ACCOUNTS)
    .insert({ product_name_id: pn.id, account_username: `g1-sto-${token}@gmail.com` })
    .returning("*");

  [slot] = await db(TABLES.ACCOUNT_SLOTS)
    .insert({
      account_id: account.id,
      name_id: pn.id,
      slot_index: 1,
      status: "AVAILABLE",
      session_is_authenticated: false,
      status_check_enabled: false,
    })
    .returning("*");

  [storageSlot] = await db(TABLES.ACCOUNT_SLOTS)
    .insert({
      account_id: storageAccount.id,
      name_id: pn.id,
      slot_index: 1,
      status: "AVAILABLE",
      session_is_authenticated: true,
      session_auth_state: "AUTHENTICATED",
      status_check_enabled: false,
    })
    .returning("*");

  [pkg] = await db(TABLES.PACKAGE_PRODUCT)
    .insert({
      account_id: account.id,
      storage_account_id: storageAccount.id,
      product_name_id: pn.id,
      account_slot_id: slot.id,
      slot: 5,
    })
    .returning("*");

  const fallbackToStorage = (await packageProductService.getPackageProducts({ productNameId: pn.id }))
    .find((item) => item.id === pkg.id);
  assert.equal(fallbackToStorage.accountId, Number(account.id));
  assert.equal(fallbackToStorage.checkAccountId, Number(storageAccount.id));
  assert.equal(fallbackToStorage.checkAccountSource, "storage");
  assert.equal(fallbackToStorage.isAuthenticated, true);

  await assert.rejects(
    googleOneStorageService.checkAccountStorage(account.id, { requireAuthenticated: true }),
    /Đã đăng nhập/
  );

  await db(TABLES.ACCOUNT_SLOTS)
    .where("id", slot.id)
    .update({ session_is_authenticated: true, session_auth_state: "AUTHENTICATED" });

  const afterAuth = (await packageProductService.getPackageProducts({ productNameId: pn.id }))
    .find((item) => item.id === pkg.id);
  assert.equal(afterAuth.isAuthenticated, true);
  assert.equal(afterAuth.checkAccountId, Number(account.id));
  assert.equal(afterAuth.checkAccountSource, "family");

  t.mock.method(client, "request", async (path, method, payload) => {
    assert.equal(path, "/checks/google-one");
    assert.equal(method, "POST");
    assert.equal(payload.expectedEmail, account.account_username);
    return {
      status: "success",
      checkedAt: new Date().toISOString(),
      accountEmail: account.account_username,
      totalText: "Đã dùng 346,08 GB/5 TB",
      members: [
        { email: "ongzugh@gmail.com", sharedStorageText: "0 GB", usedBytes: 0 },
        { email: "adamjaeger0612@gmail.com", sharedStorageText: "235,3 GB", usedBytes: 235300000000 },
      ],
    };
  });

  const result = await googleOneStorageService.checkAccountStorage(account.id, { requireAuthenticated: true });
  assert.equal(result.status, "success");
  assert.equal(result.snapshot.data.totalText, "Đã dùng 346,08 GB/5 TB");
  assert.equal(result.snapshot.data.members.length, 2);
});
