require("module-alias/register");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const activationKeyService = require("../../src/domains/products/services/activationKeyService");

describe("Activation Key Generation & Format Suite", () => {
  it("generates MAVKEY codes with six uppercase base36 characters", () => {
    for (let i = 0; i < 50; i++) {
      assert.match(activationKeyService.generateOrderActivationKey(), /^MAVKEY[A-Z0-9]{6}$/);
    }
  });

  it("activateKeyWithTransaction ném lỗi khi không truyền mã key", async () => {
    await assert.rejects(
      async () => {
        await activationKeyService.activateKeyWithTransaction({ keyCode: "" });
      },
      {
        message: "Vui lòng nhập mã key kích hoạt!",
      }
    );
  });

  it("createActivationKeys yêu cầu rule_id và id_order, từ chối tham số cũ", async () => {
    await assert.rejects(
      async () => {
        await activationKeyService.createActivationKeys({ product_name_id: null });
      },
      {
        message: "Vui lòng chọn quy tắc cấp key.",
      }
    );
    await assert.rejects(activationKeyService.createActivationKeys({ rule_id: 1 }), /Vui lòng chọn đơn hàng/);
    await assert.rejects(activationKeyService.createActivationKeys({
      rule_id: 1, id_order: "TEST-ORDER", quantity: 2,
    }), /Chỉ nhận quy tắc cấp key và mã đơn hàng/);
  });

  it("saveActivationKeyRule ném lỗi khi thiếu variant_id, supplier_id, product_name_id hoặc target_variant_tag", async () => {
    const requiredFieldsMessage = "Vui lòng chọn đầy đủ Variant, Nhà cung cấp, Sản phẩm kho và Tag đích!";
    await assert.rejects(
      async () => {
        await activationKeyService.saveActivationKeyRule({ variant_id: null, supplier_id: 1, product_name_id: 1 });
      },
      {
        message: requiredFieldsMessage,
      }
    );
    await assert.rejects(
      async () => {
        await activationKeyService.saveActivationKeyRule({ variant_id: 1, supplier_id: null, product_name_id: 1 });
      },
      {
        message: requiredFieldsMessage,
      }
    );
    await assert.rejects(
      async () => {
        await activationKeyService.saveActivationKeyRule({ variant_id: 1, supplier_id: 1, product_name_id: null });
      },
      {
        message: requiredFieldsMessage,
      }
    );
    await assert.rejects(
      () => activationKeyService.saveActivationKeyRule({ variant_id: 1, supplier_id: 1, product_name_id: 1 }),
      { message: requiredFieldsMessage }
    );
  });

  it("findMatchingKeyRule trả về null khi không truyền đủ variantId hoặc supplierId", async () => {
    const res1 = await activationKeyService.findMatchingKeyRule({ variantId: null, supplierId: 1 });
    assert.equal(res1, null);
    const res2 = await activationKeyService.findMatchingKeyRule({ variantId: 1, supplierId: null });
    assert.equal(res2, null);
  });
});

describe("Adobe Recovery Package Slot Validation", () => {
  const { db } = require("../../src/db");
  const { TABLES } = require("../../src/db/tables");
  const packageProductService = require("../../src/domains/products/services/packageProductService");
  const otpPortalDispatcher = require("../../src/domains/system/services/otpPortalDispatcher");
  const servicePath = require.resolve("../../src/domains/products/services/activationKeyService");

  const runRecoveryWithStatuses = async (t, slotStatuses, options = {}) => {
    const keyRow = {
      id: 16,
      key_code: "MAVKEYZWQUQL",
      product_name_id: 2,
      product_id: 1,
      package_product_id: null,
      id_order: "MAVL9AML4",
      status: "ACTIVATED",
      account_slot_id: null,
      assigned_account: null,
      customer_info: null,
      activated_at: null,
      expired_at: null,
      target_variant_tag: "Renew",
    };
    const orderRow = {
      id: 949,
      id_order: "MAVL9AML4",
      id_product: 239,
      supply_id: 1,
      slot: null,
      status: "PAID",
      customer: "Khách Test",
      contact: "fb.com/test",
      expired_at: "2099-01-01",
    };
    const packages = [
      {
        id: 49,
        warehouseSlotId: 77,
        variantTags: ["Renew"],
        usedSlots: 0,
        totalSlots: 5,
        providerBySlot: { adobe_otp: "ades", adobe_check: "fix_ades_status" },
      },
      {
        id: 48,
        warehouseSlotId: 76,
        variantTags: ["Renew"],
        usedSlots: 0,
        totalSlots: 5,
        providerBySlot: { adobe_otp: "ades", adobe_check: "fix_ades_status" },
      },
    ];
    const slotRows = [
      {
        slot_id: 77,
        account_id: 67,
        slot_index: 1,
        slot_password: "pw-49",
        key_hint: null,
        backup_email: null,
        two_fa: null,
        status: "AVAILABLE",
        expired_at: "2099-01-01",
        status_check_enabled: true,
        status_provider_key: "fix_ades_status",
        account_username: "first.pkg@example.test",
      },
      {
        slot_id: 76,
        account_id: 66,
        slot_index: 1,
        slot_password: "pw-48",
        key_hint: null,
        backup_email: null,
        two_fa: null,
        status: "AVAILABLE",
        expired_at: "2099-01-01",
        status_check_enabled: true,
        status_provider_key: "fix_ades_status",
        account_username: "second.pkg@example.test",
      },
    ];

    if (options.current) {
      keyRow.account_slot_id = 77;
      keyRow.package_product_id = 49;
      keyRow.assigned_account = "first.pkg@example.test";
    }
    if (options.staleOrderSlot) {
      keyRow.account_slot_id = 77;
      keyRow.assigned_account = "first.pkg@example.test";
      orderRow.slot = "stale.pkg@example.test";
    }
    if (options.wasAssigned) {
      keyRow.account_slot_id = 999;
      keyRow.assigned_account = "old.pkg@example.test";
    }
    if (Object.prototype.hasOwnProperty.call(options, "enabled")) {
      slotRows.forEach((slot) => { slot.status_check_enabled = options.enabled; });
    }
    slotRows[0].profile_name = options.profileName === undefined ? "Profile First" : options.profileName;
    if (options.unavailable) slotRows.forEach((slot) => { slot.status = "UNAVAILABLE"; });
    if (options.slotExpiredAt) slotRows.forEach((slot) => { slot.expired_at = options.slotExpiredAt; });
    const validationCalls = [];
    const deletedPackages = [];
    const updatedOrderSlots = [];
    const updatedKeyPayloads = [];
    const quarantinedSlots = [];

    const connection = {
      query(queryArg, callback) {
        const sql = typeof queryArg === "string" ? queryArg : String(queryArg?.text || "");
        const values = typeof queryArg === "string" ? [] : (queryArg?.values || []);
        const norm = sql.replace(/"/g, "").trim();
        if (/^(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)/i.test(norm) || norm.includes("pg_advisory_xact_lock")) {
          return callback(null, { command: "SELECT", rows: [] });
        }
        if (/^select\b/i.test(norm)) {
          if (norm.includes(TABLES.ACTIVATION_KEYS)) {
            return callback(null, { command: "SELECT", rows: [{ ...keyRow }] });
          }
          if (norm.includes(TABLES.ORDER_LIST)) {
            return callback(null, { command: "SELECT", rows: [{ ...orderRow }] });
          }
          if (norm.includes(TABLES.PRODUCT_NAMES)) {
            return callback(null, { command: "SELECT", rows: [{ name: "Adobe" }] });
          }
          if (norm.includes(TABLES.PACKAGE_PRODUCT)) {
            if (options.staleOrderSlot && norm.includes(" join ")) {
              assert.ok(values.includes(77), "Recovery must resolve the current stable slot ID");
              assert.ok(!values.includes(orderRow.slot), "Stale order email must not override stable slot identity");
              return callback(null, { command: "SELECT", rows: [{ id: 49, account_slot_id: 77, provider_by_slot: packages[0].providerBySlot }] });
            }
            if (options.wasAssigned && norm.includes(" join ")) return callback(null, { command: "SELECT", rows: [] });
            return callback(null, {
              command: "SELECT",
              rows: (options.current ? packages.slice(0, 1) : packages).map((p) => ({ id: p.id, account_slot_id: p.warehouseSlotId, provider_by_slot: p.providerBySlot })),
            });
          }
          if (norm.includes(TABLES.ACCOUNT_SLOTS)) {
            return callback(null, { command: "SELECT", rows: (options.current ? slotRows.slice(0, 1) : slotRows).map((s) => ({ ...s, password: s.slot_password })) });
          }
          return callback(null, { command: "SELECT", rows: [] });
        }
        if (/^update\b/i.test(norm)) {
          if (norm.includes(TABLES.ORDER_LIST)) updatedOrderSlots.push(values);
          else if (norm.includes(TABLES.ACTIVATION_KEYS)) updatedKeyPayloads.push(values);
          else if (norm.includes(TABLES.ACCOUNT_SLOTS)) quarantinedSlots.push(values);
          return callback(null, { command: "UPDATE", rowCount: 1, rows: [] });
        }
        if (/^insert\b/i.test(norm) && norm.includes(TABLES.DOMAIN_EVENT_STORE)) {
          return callback(null, { command: "INSERT", rowCount: 1, rows: [{ id: 1 }] });
        }
        return callback(null, { command: "SELECT", rows: [] });
      },
    };

    t.mock.method(db.client, "acquireConnection", async () => connection);
    t.mock.method(db.client, "releaseConnection", async () => {});
    t.mock.method(packageProductService, "getPackageProducts", async () => packages);
    t.mock.method(packageProductService, "deletePackageProduct", async (id) => {
      deletedPackages.push(id);
      return { success: true };
    });
    t.mock.method(otpPortalDispatcher, "getActiveSlots", () => [
      { slot_key: "adobe_check", enabled: true, assigned_services: ["fix_ades_status"] },
    ]);

    const originalModule = require.cache[servicePath];
    delete require.cache[servicePath];
    t.after(() => {
      if (originalModule) require.cache[servicePath] = originalModule;
      else delete require.cache[servicePath];
    });

    const freshService = require(servicePath);
    const result = await freshService.activateKeyWithTransaction({
      keyCode: "MAVKEYZWQUQL",
      recovery: options.initial ? undefined : "check",
      validateReplacement: async ({ account }) => {
        validationCalls.push(account);
        return slotStatuses[account];
      },
    });
    return { result, deletedPackages, updatedOrderSlots, updatedKeyPayloads, quarantinedSlots, validationCalls };
  };

  it("explicit false overrides package provider and permits replacement without provider calls", async (t) => {
    const { result, deletedPackages, validationCalls } = await runRecoveryWithStatuses(t, {}, {
      enabled: false, wasAssigned: true,
    });
    assert.equal(result.account, "first.pkg@example.test");
    assert.equal(result.profile_name, "Profile First");
    assert.equal(result.statusCheckEnabled, false);
    assert.equal(result.statusProviderKey, null);
    assert.deepEqual(validationCalls, []);
    assert.deepEqual(deletedPackages, []);
  });

  it("current account returns profile and explicit disabled status before package override", async (t) => {
    const { result, validationCalls, deletedPackages } = await runRecoveryWithStatuses(t, {}, {
      enabled: false, current: true,
    });
    assert.equal(result.account, "first.pkg@example.test");
    assert.equal(result.profile_name, "Profile First");
    assert.equal(result.statusCheckEnabled, false);
    assert.equal(result.statusProviderKey, null);
    assert.deepEqual(validationCalls, []);
    assert.deepEqual(deletedPackages, []);
  });

  it("current unavailable Adobe slot with manual profile returns the same account without provider calls", async (t) => {
    const { result, validationCalls, deletedPackages } = await runRecoveryWithStatuses(t, {}, {
      enabled: false, current: true, unavailable: true, slotExpiredAt: "2000-01-01",
    });
    assert.equal(result.account, "first.pkg@example.test");
    assert.equal(result.statusProviderKey, null);
    assert.deepEqual(validationCalls, []);
    assert.deepEqual(deletedPackages, []);
  });

  it("nonrecovery unavailable Adobe manual slot remains accessible", async (t) => {
    const { result } = await runRecoveryWithStatuses(t, {}, {
      enabled: false, current: true, unavailable: true, initial: true,
    });
    assert.equal(result.already_activated, true);
    assert.equal(result.account, "first.pkg@example.test");
  });

  it("unavailable slot with blank profile does not bypass direct activation guard", async (t) => {
    await assert.rejects(runRecoveryWithStatuses(t, {}, {
      enabled: false, current: true, unavailable: true, initial: true, profileName: "  ",
    }), /Tài khoản đã ngừng cấp/);
  });

  it("enabled status checking does not trust profile on an unavailable slot", async (t) => {
    await assert.rejects(runRecoveryWithStatuses(t, {}, {
      enabled: true, current: true, unavailable: true, initial: true,
    }), /Tài khoản đã ngừng cấp/);
  });

  it("initial activation returns selected profile and status control", async (t) => {
    const { result, validationCalls } = await runRecoveryWithStatuses(t, {}, { enabled: false, initial: true });
    assert.equal(result.profile_name, "Profile First");
    assert.equal(result.status_check_enabled, false);
    assert.deepEqual(validationCalls, []);
  });

  it("legacy key recovery prefers current slot ID over stale order email", async (t) => {
    const { result, validationCalls } = await runRecoveryWithStatuses(t, {}, { enabled: false, staleOrderSlot: true });
    assert.equal(result.account, "first.pkg@example.test");
    assert.deepEqual(validationCalls, []);
  });

  it("legacy null preserves package provider validation", async (t) => {
    const { result, validationCalls } = await runRecoveryWithStatuses(t, {
      "first.pkg@example.test": { status_type: "active" },
    }, { enabled: null });
    assert.equal(result.statusProviderKey, "fix_ades_status");
    assert.deepEqual(validationCalls, ["first.pkg@example.test"]);
  });

  it("cấp slot inactive (CẦN CHUYỂN TEAM) khi kho không còn slot active nào", async (t) => {
    const { result, deletedPackages, updatedOrderSlots, updatedKeyPayloads, quarantinedSlots } =
      await runRecoveryWithStatuses(t, {
        "first.pkg@example.test": { status_type: "inactive", status: "CẦN CHUYỂN TEAM", organization: "Team A" },
        "second.pkg@example.test": { status_type: "inactive", status: "CẦN CHUYỂN TEAM", organization: "Team B" },
      });

    assert.equal(result.account, "first.pkg@example.test");
    assert.equal(result.validatedStatus.status_type, "inactive");
    assert.equal(result.slotId, 77);
    assert.deepEqual(deletedPackages, []);
    assert.deepEqual(quarantinedSlots, []);
    assert.equal(updatedOrderSlots.length, 1);
    assert.equal(updatedKeyPayloads.length, 1);
  });

  it("ưu tiên cấp slot active nếu sau slot inactive vẫn còn slot active", async (t) => {
    const { result, deletedPackages } = await runRecoveryWithStatuses(t, {
      "first.pkg@example.test": { status_type: "inactive", status: "CẦN CHUYỂN TEAM", organization: "Team A" },
      "second.pkg@example.test": { status_type: "active", status: "ĐANG HOẠT ĐỘNG", organization: "Team B" },
    });

    assert.equal(result.account, "second.pkg@example.test");
    assert.equal(result.validatedStatus.status_type, "active");
    assert.equal(result.slotId, 76);
    assert.deepEqual(deletedPackages, []);
  });

  it("chỉ cách ly và báo outOfStock khi các gói đều expired/not_found", async (t) => {
    const { result, deletedPackages } = await runRecoveryWithStatuses(t, {
      "first.pkg@example.test": { status_type: "not_found" },
      "second.pkg@example.test": { status_type: "expired" },
    });

    assert.deepEqual(result, { replacementRequired: false, outOfStock: true });
    assert.deepEqual(deletedPackages, [49, 48]);
  });
});
