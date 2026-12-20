require("module-alias/register");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { TABLES, COLS } = require("@/db/tables");
const {
  buildPreservedSlotUpdates,
  resolveImportSupplierNameInTrx,
  syncMatchingPackageProductsInTrx,
  syncExistingImportOrderToWarehouseInTrx,
} = require("@/domains/orders/services/orderWarehouseSyncService");

const A = COLS.ACCOUNTS;
const AS = COLS.ACCOUNT_SLOTS;
const PN = COLS.PRODUCT_NAMES;
const PP = COLS.PACKAGE_PRODUCT;
const S = COLS.SUPPLIER;

function createMockTrx({
  suppliers = [],
  accounts = [],
  productNames = [],
  accountSlots = [],
  packageProducts = [],
  variants = [],
} = {}) {
  const updates = [];

  const createQueryBuilder = (tableName) => {
    const state = {
      table: tableName.replace(/\s+as\s+\w+$/i, ""),
      filters: [],
      rawFilters: [],
    };

    const getSourceRows = () => {
      switch (state.table) {
        case TABLES.SUPPLIER:
          return suppliers;
        case TABLES.ACCOUNTS:
          return accounts;
        case TABLES.PRODUCT_NAMES:
          return productNames;
        case TABLES.ACCOUNT_SLOTS:
          return accountSlots;
        case TABLES.PACKAGE_PRODUCT:
          return packageProducts;
        case TABLES.PACKAGE_TERM:
          return variants;
        default:
          return [];
      }
    };

    const matchesRow = (row) => {
      for (const filter of state.filters) {
        if (filter.type === "eq") {
          for (const [key, val] of Object.entries(filter.obj)) {
            const cleanKey = key.includes(".") ? key.split(".")[1] : key;
            if (row[cleanKey] !== val) return false;
          }
        }
      }
      for (const raw of state.rawFilters) {
        if (raw.sql.includes("LOWER") && raw.bindings.length === 1) {
          const val = String(raw.bindings[0] || "").trim().toLowerCase();
          const candidates = [row.account_username, row.name].filter(Boolean);
          if (!candidates.some((c) => String(c).trim().toLowerCase() === val)) {
            return false;
          }
        }
      }
      return true;
    };

    const builder = {
      join() { return builder; },
      leftJoin() {
        return builder;
      },
      select() {
        return builder;
      },
      forUpdate() {
        return builder;
      },
      where(keyOrObj, val) {
        if (typeof keyOrObj === "string") {
          state.filters.push({ type: "eq", obj: { [keyOrObj]: val } });
        } else if (keyOrObj && typeof keyOrObj === "object") {
          state.filters.push({ type: "eq", obj: keyOrObj });
        }
        return builder;
      },
      whereRaw(sql, bindings = []) {
        state.rawFilters.push({ sql, bindings });
        return builder;
      },
      async first() {
        return getSourceRows().find(matchesRow);
      },
      async update(patch) {
        const matched = getSourceRows().filter(matchesRow);
        for (const row of matched) {
          Object.assign(row, patch);
        }
        updates.push({ table: state.table, patch, count: matched.length });
        return matched.length;
      },
      then(resolve, reject) {
        return Promise.resolve(getSourceRows().filter(matchesRow)).then(resolve, reject);
      },
    };
    return builder;
  };

  const trx = (tableName) => createQueryBuilder(tableName);
  trx.raw = () => ({});
  trx.fn = { now: () => "__NOW__" };
  trx.updates = updates;
  return trx;
}

describe("orderWarehouseSyncService Unit Suite", () => {
  it("1. COLS.PACKAGE_PRODUCT khai báo đầy đủ cột để cập nhật giá, NCC, slot và updated_at", () => {
    assert.equal(PP.SUPPLIER, "supplier");
    assert.equal(PP.COST, "cost");
    assert.equal(PP.SLOT, "slot");
    assert.equal(PP.UPDATED_AT, "updated_at");
    assert.equal(PP.ACCOUNT_SLOT_ID, "account_slot_id");
  });

  it("2. buildPreservedSlotUpdates bỏ qua MK, 2FA, mail phụ khi để trống nhưng vẫn cập nhật thời hạn", () => {
    const trx = createMockTrx();
    const result = buildPreservedSlotUpdates(
      trx,
      {
        slot: "",
        warehouse_password: "",
        warehouse_two_fa: "   ",
        warehouse_backup_email: "",
        warehouse_otp_type: "",
        note: "",
      },
      {
        days: 365,
        expiredAt: "2027-12-31",
        variantTag: "Youtube",
      },
    );

    assert.equal(Object.prototype.hasOwnProperty.call(result, AS.PASSWORD), false);
    assert.equal(Object.prototype.hasOwnProperty.call(result, AS.TWO_FA), false);
    assert.equal(Object.prototype.hasOwnProperty.call(result, AS.BACKUP_EMAIL), false);
    assert.equal(Object.prototype.hasOwnProperty.call(result, AS.OTP_TYPE), false);
    assert.equal(Object.prototype.hasOwnProperty.call(result, AS.SERVICE_NOTE), false);
    assert.equal(result[AS.VARIANT_TAG], "Youtube");
    assert.equal(result[AS.DAYS], 365);
    assert.ok(result[AS.EXPIRED_AT] instanceof Date);
    assert.equal(result[AS.EXPIRED_AT].toISOString().slice(0, 10), "2027-12-31");
  });

  it("3. syncMatchingPackageProductsInTrx cập nhật giá và NCC cho gói trùng theo tài khoản + loại dịch vụ", async () => {
    const packageProducts = [
      { id: 11, account_id: 7, product_name_id: 3, account_slot_id: 21, cost: 100000, supplier: "NCC Cũ" },
    ];
    const trx = createMockTrx({
      suppliers: [{ [S.ID]: 5, [S.SUPPLIER_NAME]: "NCC Mới" }],
      packageProducts,
    });

    const supplierName = await resolveImportSupplierNameInTrx(trx, 5);
    assert.equal(supplierName, "NCC Mới");

    const updatedIds = await syncMatchingPackageProductsInTrx(trx, {
      accountId: 7,
      productNameId: 3,
      slotId: 21,
      cost: 245000,
      supplyId: 5,
    });

    assert.deepEqual(updatedIds, [11]);
    assert.equal(packageProducts[0].cost, 245000);
    assert.equal(packageProducts[0].supplier, "NCC Mới");
    assert.equal(packageProducts[0].updated_at, "__NOW__");
  });

  it("4. syncExistingImportOrderToWarehouseInTrx không xóa trắng MK/2FA khi sửa đơn và đồng bộ giá + NCC sang gói", async () => {
    const accountSlots = [
      {
        id: 21,
        account_id: 7,
        name_id: 3,
        variant_tag: "Youtube",
        password: "KeepSecretPassword!",
        two_fa: "JBSWY3DPEHPK3PXP",
        backup_email: "keep@backup.com",
        expired_at: "2027-01-04",
      },
    ];
    const packageProducts = [
      { id: 11, account_id: 7, product_name_id: 3, account_slot_id: 21, cost: 100000, supplier: "NCC Cũ" },
    ];
    const trx = createMockTrx({
      suppliers: [{ [S.ID]: 9, [S.SUPPLIER_NAME]: "NCC Gia Hạn" }],
      accounts: [{ [A.ID]: 7, [A.ACCOUNT_USERNAME]: "mavrykstore2024@gmail.com" }],
      productNames: [{ [PN.ID]: 3, [PN.NAME]: "Youtube" }],
      variants: [{ id: 88, variant_name: "Youtube", display_name: "Youtube", package_name: "Youtube" }],
      accountSlots,
      packageProducts,
    });

    const syncResult = await syncExistingImportOrderToWarehouseInTrx(trx, {
      existingOrder: {
        order_kind: "purchase",
        information_order: "mavrykstore2024@gmail.com",
        id_product: 88,
      },
      updatedOrder: {
        order_kind: "purchase",
        information_order: "mavrykstore2024@gmail.com",
        id_product: 88,
        cost: 320000,
        supply_id: 9,
        days: 365,
        expired_at: "2028-01-04",
      },
      payload: {
        slot: "",
        warehouse_password: "",
        warehouse_two_fa: "",
        cost: 320000,
        supply_id: 9,
        days: 365,
        expired_at: "2028-01-04",
      },
    });

    assert.deepEqual(syncResult, { accountId: 7, slotId: 21, packageProductId: 11 });
    assert.equal(accountSlots[0].password, "KeepSecretPassword!");
    assert.equal(accountSlots[0].two_fa, "JBSWY3DPEHPK3PXP");
    assert.equal(accountSlots[0].backup_email, "keep@backup.com");
    assert.equal(accountSlots[0].expired_at.toISOString().slice(0, 10), "2028-01-04");
    assert.equal(packageProducts[0].cost, 320000);
    assert.equal(packageProducts[0].supplier, "NCC Gia Hạn");
  });
});
