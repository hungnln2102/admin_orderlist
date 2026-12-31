const { termLabelSql } = require("@/domains/products/services/catalogTermQuery");
const { renameWarehouseAccountInTrx } = require("@/domains/warehouse/services/warehouseAssignmentSyncService");
const { TABLES, COLS } = require("@/db");
const { listImportWarehouseTags } = require("@/domains/warehouse/services/importWarehouseTagService");

const A = COLS.ACCOUNTS;
const AS = COLS.ACCOUNT_SLOTS;
const PN = COLS.PRODUCT_NAMES;
const PP = COLS.PACKAGE_PRODUCT;
const S = COLS.SUPPLIER;
const V = COLS.PACKAGE_TERM;
const PRD = COLS.PRODUCT;

function pickNonEmptyText(value) {
  if (value == null) return null;
  const trimmed = String(value).trim();
  return trimmed ? trimmed : null;
}

function parseOptionalDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

async function resolveImportSupplierNameInTrx(trx, supplyId) {
  const rawSupplier = pickNonEmptyText(supplyId);
  if (!rawSupplier) return "Mavryk";
  const numericId = Number(rawSupplier);
  if (Number.isInteger(numericId) && numericId > 0) {
    const supplier = await trx(TABLES.SUPPLIER).where(S.ID, numericId).first();
    if (supplier) {
      return pickNonEmptyText(supplier[S.SUPPLIER_NAME] || supplier.ncc_name) || rawSupplier;
    }
  }
  return rawSupplier;
}

/**
 * Chuẩn hóa các trường đồng bộ slot kho theo quy tắc:
 * trường bảo mật/ghi chú chỉ cập nhật khi có giá trị mới khác rỗng; bỏ trống thì giữ nguyên dữ liệu kho.
 */
function buildPreservedSlotUpdates(trx, payload, { days, expiredAt, variantTag } = {}) {
  const slotUpdates = { [AS.UPDATED_AT]: trx.fn.now() };
  const password = pickNonEmptyText(payload?.warehouse_password);
  const backupEmail = pickNonEmptyText(payload?.warehouse_backup_email);
  const twoFa = pickNonEmptyText(payload?.warehouse_two_fa);
  const otpType = pickNonEmptyText(payload?.warehouse_otp_type) || pickNonEmptyText(payload?.otp_type);
  const serviceNote = pickNonEmptyText(payload?.note);
  const nextVariantTag = pickNonEmptyText(variantTag);
  const nextExpiredAt = parseOptionalDate(expiredAt);
  const numericDays = Number(days || 0);

  const { encryptForStorage } = require("@/utils/secretCipher");
  if (password) slotUpdates[AS.PASSWORD] = encryptForStorage(password);
  if (backupEmail) slotUpdates[AS.BACKUP_EMAIL] = backupEmail;
  if (twoFa) slotUpdates[AS.TWO_FA] = encryptForStorage(twoFa);
  if (otpType) slotUpdates[AS.OTP_TYPE] = otpType;
  if (serviceNote) slotUpdates[AS.SERVICE_NOTE] = serviceNote;
  if (nextVariantTag) slotUpdates[AS.VARIANT_TAG] = nextVariantTag;
  if (Number.isFinite(numericDays) && numericDays > 0) slotUpdates[AS.DAYS] = numericDays;
  if (nextExpiredAt) slotUpdates[AS.EXPIRED_AT] = nextExpiredAt;

  return slotUpdates;
}

/**
 * Đối chiếu và cập nhật Giá + NCC cho gói đã tồn tại trong warehouse.package_products
 * theo tài khoản gốc + loại dịch vụ (ưu tiên khớp đúng account_slot_id).
 */
async function syncMatchingPackageProductsInTrx(trx, {
  accountId,
  productNameId,
  slotId = null,
  accountUsername = "",
  cost,
  supplyId,
  packageSlots,
}) {
  if (!accountId || !productNameId) return [];

  const packageUpdates = { [PP.UPDATED_AT]: trx.fn.now() };
  if (cost !== undefined) packageUpdates[PP.COST] = Number(cost || 0);
  if (supplyId !== undefined) packageUpdates[PP.SUPPLIER] = await resolveImportSupplierNameInTrx(trx, supplyId);
  if (packageSlots !== undefined) packageUpdates[PP.SLOT] = Number(packageSlots || 0) || null;
  if (Object.keys(packageUpdates).length <= 1) return [];

  let matchingPackages = await trx(TABLES.PACKAGE_PRODUCT)
    .where(PP.PRODUCT_NAME_ID, productNameId)
    .where((q) => { q.where(PP.ACCOUNT_ID, accountId); if (slotId) q.orWhere(PP.ACCOUNT_SLOT_ID, slotId); })
    .forUpdate();
  if (matchingPackages.length === 0) return [];

  if (slotId != null) {
    const slotMatched = matchingPackages.filter(
      (pkg) => Number(pkg[PP.ACCOUNT_SLOT_ID]) === Number(slotId),
    );
    if (slotMatched.length > 0) {
      matchingPackages = slotMatched;
    } else {
      const unlinkedMatched = matchingPackages.filter((pkg) => pkg[PP.ACCOUNT_SLOT_ID] == null);
      if (unlinkedMatched.length > 0) {
        matchingPackages = unlinkedMatched;
      }
    }
  }

  if (matchingPackages.length > 1) {
    throw new Error(`Không thể đồng bộ kho gói: tài khoản ${accountUsername || accountId} có nhiều gói cùng dịch vụ.`);
  }

  const packageProductId = matchingPackages[0][PP.ID];
  await trx(TABLES.PACKAGE_PRODUCT).where(PP.ID, packageProductId).update(packageUpdates);
  return [packageProductId];
}

function normalizeWarehouseAccountUsername(order) {
  const value = order?.information_order || order?.slot || order?.customer || "";
  return String(value).trim().toLowerCase();
}

async function resolveWarehouseProductNameIdInTrx(trx, order) {
  const variantId = Number(order?.id_product);
  let productName = "";

  if (Number.isInteger(variantId) && variantId > 0) {
    const variant = await trx(TABLES.PACKAGE_TERM + " as v")
      .join(TABLES.PRODUCT_PACKAGE + " as pkg", `pkg.${COLS.PRODUCT_PACKAGE.ID}`, "v." + V.PACKAGE_ID)
      .leftJoin(TABLES.PRODUCT + " as p", "p." + PRD.ID, `pkg.${COLS.PRODUCT_PACKAGE.PRODUCT_ID}`)
      .where("v." + V.ID, variantId)
      .select(
        `pkg.${COLS.PRODUCT_PACKAGE.NAME} as variant_name`,
        trx.raw(`${termLabelSql()} as display_name`),
        "p." + PRD.PACKAGE_NAME + " as package_name"
      )
      .first();
    productName = variant?.package_name || variant?.variant_name || variant?.display_name || "";
  }

  if (!productName) productName = String(order?.information_order || "").trim();
  if (!productName) return null;

  const productNameRow = await trx(TABLES.PRODUCT_NAMES)
    .whereRaw("LOWER(TRIM(??)) = ?", [PN.NAME, productName.toLowerCase()])
    .first();
  return productNameRow ? Number(productNameRow[PN.ID]) : null;
}

function hasWarehouseSyncFields(payload) {
  return [
    "information_order",
    "id_product",
    "slot",
    "note",
    "days",
    "expired_at",
    "cost",
    "supply_id",
    "package_slots",
    "warehouse_password",
    "warehouse_backup_email",
    "warehouse_two_fa",
    "warehouse_otp_type",
    "otp_type",
  ].some((field) => payload[field] !== undefined);
}

async function syncExistingImportOrderToWarehouseInTrx(trx, { existingOrder, updatedOrder, payload }) {
  if (existingOrder.order_kind !== "purchase") return null;
  if (!hasWarehouseSyncFields(payload)) return null;

  const oldAccountUsername = normalizeWarehouseAccountUsername(existingOrder);
  const oldProductNameId = await resolveWarehouseProductNameIdInTrx(trx, existingOrder);
  if (!oldAccountUsername || !oldProductNameId) return null;

  const account = await trx(TABLES.ACCOUNTS)
    .whereRaw("LOWER(TRIM(??)) = ?", [A.ACCOUNT_USERNAME, oldAccountUsername])
    .first();
  if (!account) return null;
  let matchingSlots = await trx(TABLES.ACCOUNT_SLOTS)
    .where({ [AS.ACCOUNT_ID]: account[A.ID], [AS.NAME_ID]: oldProductNameId });
  if (matchingSlots.length === 0) return null;
  if (matchingSlots.length > 1 && Number(existingOrder.id_product) > 0) {
    const tags = await listImportWarehouseTags(Number(existingOrder.id_product), trx);
    const { hasVariantTag } = require("@/domains/warehouse/utils/variantTags");
    matchingSlots = matchingSlots.filter((slot) =>
      tags.some((tag) => hasVariantTag(slot[AS.VARIANT_TAG], tag))
    );
  }
  if (matchingSlots.length === 0) return null;
  if (matchingSlots.length > 1) {
    throw new Error(`Không thể đồng bộ kho: tài khoản ${oldAccountUsername} có nhiều slot cùng dịch vụ.`);
  }

  if (payload.information_order !== undefined) {
    const nextAccountUsername = normalizeWarehouseAccountUsername(updatedOrder);
    if (!nextAccountUsername) throw new Error("Warehouse account must not be empty");
    if (nextAccountUsername !== oldAccountUsername) {
      // The purchase order is already locked: never wait on allocation advisory locks here.
      await renameWarehouseAccountInTrx(trx, account[A.ID], nextAccountUsername, { nonBlocking: true });
    }
  }
  await trx(TABLES.ACCOUNTS).where(A.ID, account[A.ID]).forUpdate().first(A.ID);

  const matchedSlot = await trx(TABLES.ACCOUNT_SLOTS).where(AS.ID, matchingSlots[0][AS.ID]).forUpdate().first();
  if (!matchedSlot || String(matchedSlot[AS.ACCOUNT_ID]) !== String(account[A.ID]) ||
      String(matchedSlot[AS.NAME_ID]) !== String(oldProductNameId)) {
    throw new Error("Warehouse service changed. Please retry.");
  }
  const slot = matchingSlots[0];
  const slotUpdates = buildPreservedSlotUpdates(trx, payload, {
    days: payload.days !== undefined ? updatedOrder.days : undefined,
    expiredAt: payload.expired_at !== undefined ? updatedOrder.expired_at : undefined,
  });

  if (Object.keys(slotUpdates).length > 1) {
    await trx(TABLES.ACCOUNT_SLOTS).where(AS.ID, slot[AS.ID]).update(slotUpdates);
  }

  const updatedPackageIds = await syncMatchingPackageProductsInTrx(trx, {
    accountId: account[A.ID],
    productNameId: oldProductNameId,
    slotId: slot[AS.ID],
    accountUsername: oldAccountUsername,
    cost: payload.cost !== undefined ? updatedOrder.cost : undefined,
    supplyId: payload.supply_id !== undefined ? updatedOrder.supply_id : undefined,
    packageSlots: payload.package_slots,
  });

  return {
    accountId: account[A.ID],
    slotId: slot[AS.ID],
    packageProductId: updatedPackageIds[0] || null,
  };
}

module.exports = {
  pickNonEmptyText,
  resolveImportSupplierNameInTrx,
  buildPreservedSlotUpdates,
  syncMatchingPackageProductsInTrx,
  syncExistingImportOrderToWarehouseInTrx,
};
