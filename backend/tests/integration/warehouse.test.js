const test = require("node:test");
const assert = require("node:assert/strict");
require("module-alias/register");

const warehouseService = require("@/domains/warehouse/services/warehouseService");
const { issueLaunchTicket, redeemLaunchTicket } = require("@/domains/warehouse/services/localBrowserLaunchService");
const productApiService = require("@/domains/system/services/productApiService");
const { db } = require("@/db");
const { TABLES, COLS } = require("@/db/tables");

const AK = COLS.ACTIVATION_KEYS;
const { ensureYoutubeLoginUrl } = require("../fixtures/trustFlowFixtures");

test("Warehouse Integration Tests (V2)", async (t) => {
  const cleanupYoutubeLoginUrl = await ensureYoutubeLoginUrl(db, TABLES.PRODUCT_NAMES);
  t.after(async () => {
    await cleanupYoutubeLoginUrl();
    await db.destroy();
  });
  await t.test("profile and status control persist through account and slot CRUD", async (slotTest) => {
    const account = await warehouseService.createWarehouseAccount({
      account: `profile_${Date.now()}@example.test`,
      serviceName: "Youtube Premium", password: "test-only",
      profileName: "  Profile Original  ", statusCheckEnabled: false,
      statusProviderKey: "fix_ades_status",
    });
    slotTest.after(() => warehouseService.deleteWarehouseAccount(account.id));
    const load = async () => (await warehouseService.listWarehouseAccounts())
      .find((item) => Number(item.id) === Number(account.id)).services;
    let [slot] = await load();
    assert.equal(slot.profile_name, "Profile Original");
    assert.equal(slot.status_check_enabled, false);
    const updated = await warehouseService.updateWarehouseServiceSlot(slot.id, {
      profileName: "  Profile Updated  ", statusCheckEnabled: true,
    });
    assert.equal(updated.profile_name, "Profile Updated");
    assert.equal(updated.status_check_enabled, true);
    assert.equal(updated.status_provider_key, "fix_ades_status");
    [slot] = await load();
    assert.equal(slot.profile_name, "Profile Updated");
    const cleared = await warehouseService.updateWarehouseServiceSlot(slot.id, { profileName: " " });
    assert.equal(cleared.profile_name, null);
    assert.equal(cleared.status_check_enabled, true);
    const added = await warehouseService.addServiceSlotToAccount(account.id, {
      serviceName: "Youtube Premium", profileName: "Profile Added",
      statusCheckEnabled: false, statusProviderKey: "fix_ades_status",
    });
    assert.equal(added.profile_name, "Profile Added");
    assert.equal(added.status_check_enabled, false);
    assert.equal((await load()).find((item) => item.id === added.id).profile_name, "Profile Added");
    await assert.rejects(warehouseService.updateWarehouseServiceSlot(slot.id, {
      profileName: "x".repeat(256),
    }), /255/);
    assert.equal((await load()).find((item) => item.id === slot.id).profile_name, null);
  });

  await t.test("1. listWarehouseAccounts returns accounts structure properly", async () => {
    let accounts = await warehouseService.listWarehouseAccounts();
    assert.ok(Array.isArray(accounts));

    if (accounts.length === 0) {
      await warehouseService.createWarehouseAccount({
        account: "murciacelos@gmail.com",
        serviceName: "Youtube Premium",
        password: "qhw12ybv4o",
        twoFa: "rere test 2fa",
      });
      accounts = await warehouseService.listWarehouseAccounts();
    }

    assert.ok(accounts.length >= 1, "Should have at least 1 account");
    const account = accounts[0];
    assert.ok(account.account, "Must have account email");
    assert.ok(Array.isArray(account.services), "Services should be an array");
  });

  await t.test("2. listCatalogItems returns catalog list with accurate stats", async () => {
    const catalog = await warehouseService.listCatalogItems();
    assert.ok(Array.isArray(catalog));
    assert.ok(catalog.length > 0);

    const first = catalog[0];
    assert.ok(first.name);
    assert.ok(typeof first.inStockSlots === "number");
    assert.ok(typeof first.reservedSlots === "number");
  });

  await t.test("3. createWarehouseAccount and deleteWarehouseAccount lifecycle", async () => {
    const testAccountEmail = `test_account_${Date.now()}@testmavryk.com`;
    const created = await warehouseService.createWarehouseAccount({
      account: testAccountEmail,
      serviceName: "Youtube Premium",
      password: "TestPassword123!",
      backupEmail: "backup_test@test.com",
      twoFa: "TEST 2FAK EY12 3456",
      note: "Test note integration",
    });

    assert.ok(created.id);
    assert.equal(created.account, testAccountEmail);

    // Verify it exists in the list
    const listAfter = await warehouseService.listWarehouseAccounts();
    const found = listAfter.find((a) => a.account === testAccountEmail);
    assert.ok(found, "Newly created account must appear in list");
    assert.equal(found.services.length, 1);
    assert.equal(found.services[0].password, "TestPassword123!");

    // Delete it
    const delResult = await warehouseService.deleteWarehouseAccount(created.id);
    assert.equal(delResult.success, true);

    // Verify it is gone
    const listFinal = await warehouseService.listWarehouseAccounts();
    const notFound = listFinal.find((a) => a.account === testAccountEmail);
    assert.equal(notFound, undefined, "Deleted account should no longer exist");
  });

  await t.test("4. deleteCatalogItem enforces empty warehouse rule", async () => {
    // 4.1. Finding a service that has existing slots (e.g. Youtube Premium)
    const catalog = await warehouseService.listCatalogItems();
    const serviceWithStock = catalog.find((c) => c.inStockSlots > 0 || c.reservedSlots > 0);

    if (serviceWithStock) {
      await assert.rejects(
        async () => {
          await warehouseService.deleteCatalogItem(serviceWithStock.id);
        },
        (err) => {
          assert.match(err.message, /Kho phải trống hoàn toàn/);
          return true;
        },
        "Must reject deletion of catalog item with existing stock"
      );
    }

    // 4.2. Create an empty catalog item and delete it successfully
    const emptyServiceName = `EmptyService_${Date.now()}`;
    const createdItem = await warehouseService.createCatalogItem({ name: emptyServiceName });
    assert.ok(createdItem.id);

    // Should succeed since slots = 0
    const delRes = await warehouseService.deleteCatalogItem(createdItem.id);
    assert.equal(delRes.success, true);

    // Verify it was removed
    const listAfter = await warehouseService.listCatalogItems();
    const checkItem = listAfter.find((c) => c.id === createdItem.id);
    assert.equal(checkItem, undefined, "Deleted empty catalog service must no longer exist");
  });

  await t.test("5. warehouse launch ticket resolves the assigned slot's catalog URL", async (slotTest) => {
    const account = await warehouseService.createWarehouseAccount({
      account: `launch_ticket_${Date.now()}@test.com`,
      serviceName: "Youtube Premium",
      password: "TestPassword123!",
    });
    slotTest.after(() => warehouseService.deleteWarehouseAccount(account.id));
    const accounts = await warehouseService.listWarehouseAccounts();
    const result = accounts.find(({ id }) => Number(id) === Number(account.id));
    assert.equal(result.services.length, 1);
    const { ticket } = await issueLaunchTicket(account.id, result.services[0].id);
    assert.deepEqual(redeemLaunchTicket(ticket), {
      accountId: Number(account.id),
      url: "https://accounts.google.com/",
    });
  });

  await t.test("6. updateWarehouseServiceSlot updates credentials, 2fa, and account username", async () => {
    // 6.1. Create a test account with a slot
    const acc = await warehouseService.createWarehouseAccount({
      account: `slot_edit_${Date.now()}@test.com`,
      serviceName: "Youtube Premium",
      password: "initial_pass",
      twoFa: "initial_2fa",
      backupEmail: "initial_backup@test.com",
    });

    const accounts = await warehouseService.listWarehouseAccounts();
    const foundAcc = accounts.find((a) => Number(a.id) === Number(acc.id));
    assert.ok(foundAcc, "Account should be created");
    assert.ok(foundAcc.services.length > 0, "Account should have 1 service slot");
    const slot = foundAcc.services[0];

    // 6.2. Update the slot
    const updated = await warehouseService.updateWarehouseServiceSlot(slot.id, {
      password: "new_super_password_456",
      twoFa: "JBSWY3DPEHPK3PXP",
      backupEmail: "updated_backup@gmail.com",
      status: "IN_USE",
      note: "Updated via slot edit modal",
      accountUsername: `slot_edited_user_${Date.now()}@test.com`,
      providerKey: "tinyhost",
    });

    assert.equal(updated.password, "new_super_password_456");
    assert.equal(updated.two_fa, "JBSWY3DPEHPK3PXP");
    assert.equal(updated.backup_email, "updated_backup@gmail.com");
    assert.equal(updated.status, "IN_USE");
    assert.equal(updated.note, "Updated via slot edit modal");
    assert.equal(updated.provider_key, "tinyhost");

    // Cleanup
    await warehouseService.deleteWarehouseAccount(acc.id);
  });

  await t.test("7. addServiceSlotToAccount and deleteWarehouseServiceSlot lifecycle", async () => {
    // 7.1. Create a base account with 1 service
    const baseEmail = `multiservice_${Date.now()}@test.com`;
    const acc = await warehouseService.createWarehouseAccount({
      account: baseEmail,
      serviceName: "Mail",
      password: "mail_pass_123",
    });

    assert.ok(acc.id);

    // 7.2. Add a second service slot (Adobe) to this exact account
    const addedSlot = await warehouseService.addServiceSlotToAccount(acc.id, {
      serviceName: "Adobe All Apps 12M Slot",
      password: "adobe_pass_999",
      backupEmail: "backup_adobe@test.com",
      twoFa: "JBSWY3DPEHPK3PXP",
      expiresAt: "2027-12-31",
      status: "AVAILABLE",
      note: "Added via addServiceSlotToAccount",
      providerKey: "tinyhost",
    });

    assert.ok(addedSlot.id);
    assert.equal(Number(addedSlot.account_id), Number(acc.id));
    assert.equal(addedSlot.display_name, "Adobe All Apps 12M Slot");
    assert.equal(addedSlot.password, "adobe_pass_999");
    assert.equal(addedSlot.status, "AVAILABLE");
    assert.equal(addedSlot.provider_key, "tinyhost");

    // 7.3. Verify that listWarehouseAccounts shows 2 services under the same account
    const list = await warehouseService.listWarehouseAccounts();
    const foundAcc = list.find((a) => Number(a.id) === Number(acc.id));
    assert.ok(foundAcc);
    assert.equal(foundAcc.services.length, 2, "Account must now have exactly 2 service slots");
    assert.ok(foundAcc.services.some((s) => s.display_name === "Mail"));
    assert.ok(foundAcc.services.some((s) => s.display_name === "Adobe All Apps 12M Slot"));
    assert.equal(
      foundAcc.services.find((s) => s.id === addedSlot.id)?.provider_key,
      "tinyhost"
    );

    // 7.4. Delete just the newly added service slot
    const delSlotRes = await warehouseService.deleteWarehouseServiceSlot(addedSlot.id);
    assert.equal(delSlotRes.success, true);
    assert.equal(delSlotRes.remainingSlots, 1);

    // 7.5. Verify account still exists with remaining 1 service
    const listAfterSlotDel = await warehouseService.listWarehouseAccounts();
    const foundAccAfter = listAfterSlotDel.find((a) => Number(a.id) === Number(acc.id));
    assert.ok(foundAccAfter, "Account must still exist");
    assert.equal(foundAccAfter.services.length, 1, "Only 1 service remaining");

    // 7.6. Cleanup account
    await warehouseService.deleteWarehouseAccount(acc.id);
  });

  await t.test("8. routes OTP directly from the warehouse slot for account and activation key input", async () => {
    const accountEmail = `slot_provider_${Date.now()}@test.com`;
    const keyCode = `TEST-PROVIDER-${Date.now()}`;
    const account = await warehouseService.createWarehouseAccount({
      account: accountEmail,
      serviceName: "Youtube Premium",
      password: "provider_test_password",
    });

    try {
      const accounts = await warehouseService.listWarehouseAccounts();
      const createdAccount = accounts.find((item) => Number(item.id) === Number(account.id));
      const slot = createdAccount?.services[0];
      assert.ok(slot, "Created warehouse account should have a service slot");

      await warehouseService.updateWarehouseServiceSlot(slot.id, {
        provider_key: "tinyhost",
        otpEnabled: true,
      });

      const accountRoute = await productApiService.findRoutingProviderForInput({
        slotKey: "otp",
        input: accountEmail,
      });
      assert.deepEqual(accountRoute, {
        provider_key: "tinyhost",
        resolved_email: accountEmail,
        order_code: null,
        match_type: "EXACT_WAREHOUSE_CAPABILITY",
      });

      await db(TABLES.ACTIVATION_KEYS).insert({
        [AK.KEY_CODE]: keyCode,
        [AK.STATUS]: "ACTIVATED",
        [AK.ACCOUNT_SLOT_ID]: slot.id,
        [AK.ASSIGNED_ACCOUNT]: accountEmail,
        [AK.CREATED_AT]: db.fn.now(),
        [AK.UPDATED_AT]: db.fn.now(),
      });

      const keyRoute = await productApiService.findRoutingProviderForInput({
        slotKey: "otp",
        input: keyCode,
      });
      assert.deepEqual(keyRoute, accountRoute);
    } finally {
      await db(TABLES.ACTIVATION_KEYS).where(AK.KEY_CODE, keyCode).del();
      await warehouseService.deleteWarehouseAccount(account.id);
    }
  });

  await t.test("9. updateWarehouseSlotSessionState transitions 3 states and syncs session_is_authenticated", async (sessionTest) => {
    const accountEmail = `slot_session_${Date.now()}@test.com`;
    const account = await warehouseService.createWarehouseAccount({
      account: accountEmail,
      serviceName: "Youtube Premium",
      password: "session_test_password",
    });
    sessionTest.after(() => warehouseService.deleteWarehouseAccount(account.id));

    const initialAccounts = await warehouseService.listWarehouseAccounts();
    const createdAccount = initialAccounts.find((item) => Number(item.id) === Number(account.id));
    const slot = createdAccount?.services[0];
    assert.ok(slot, "Created warehouse account should have a service slot");
    assert.equal(slot.session_auth_state, "IDLE");
    assert.equal(slot.is_authenticated, false);

    const verifying = await warehouseService.updateWarehouseSlotSessionState(slot.id, "VERIFYING");
    assert.equal(verifying.session_auth_state, "VERIFYING");
    assert.equal(verifying.is_authenticated, false);
    assert.ok(verifying.session_checked_at);

    const authenticated = await warehouseService.updateWarehouseSlotSessionState(slot.id, "AUTHENTICATED");
    assert.equal(authenticated.session_auth_state, "AUTHENTICATED");
    assert.equal(authenticated.is_authenticated, true);

    const afterAuthList = await warehouseService.listWarehouseAccounts();
    const afterAuthSlot = afterAuthList.find((item) => Number(item.id) === Number(account.id))?.services[0];
    assert.equal(afterAuthSlot?.session_auth_state, "AUTHENTICATED");
    assert.equal(afterAuthSlot?.is_authenticated, true);

    const idle = await warehouseService.updateWarehouseSlotSessionState(slot.id, "IDLE");
    assert.equal(idle.session_auth_state, "IDLE");
    assert.equal(idle.is_authenticated, false);

    await assert.rejects(
      () => warehouseService.updateWarehouseSlotSessionState(slot.id, "INVALID_STATE"),
      /Trạng thái đăng nhập không hợp lệ/
    );
  });
});
