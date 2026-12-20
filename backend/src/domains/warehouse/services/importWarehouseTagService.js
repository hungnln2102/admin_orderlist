const { db } = require("@/db");
const { TABLES, COLS } = require("@/db/tables");

const { PACKAGE_TERM: VARIANT, PRODUCT, PRODUCT_NAMES, ACCOUNT_SLOTS } = COLS;

async function listImportWarehouseTags(variantId, connection = db) {
  if (!Number.isSafeInteger(variantId) || variantId <= 0) return [];
  const variant = await connection(TABLES.PACKAGE_TERM).where(VARIANT.ID, variantId).first();
  if (!variant) return [];

  const group = await connection(TABLES.PRODUCT_PACKAGE).where(COLS.PRODUCT_PACKAGE.ID, variant[VARIANT.PACKAGE_ID]).first();
  const productId = group?.[COLS.PRODUCT_PACKAGE.PRODUCT_ID];
  const product = await connection(TABLES.PRODUCT).where(PRODUCT.ID, productId).first();
  const productName = product?.[PRODUCT.PACKAGE_NAME] ||
    group?.[COLS.PRODUCT_PACKAGE.NAME];
  const catalog = await connection(TABLES.PRODUCT_NAMES)
    .whereRaw("LOWER(??) = ?", [PRODUCT_NAMES.NAME, String(productName || "").trim().toLowerCase()])
    .first();
  const slotTags = catalog
    ? await connection(TABLES.ACCOUNT_SLOTS)
      .where(ACCOUNT_SLOTS.NAME_ID, catalog[PRODUCT_NAMES.ID]).distinct(ACCOUNT_SLOTS.VARIANT_TAG)
      .pluck(ACCOUNT_SLOTS.VARIANT_TAG)
    : [];
  return [...new Set([...slotTags, catalog?.[PRODUCT_NAMES.CATEGORY]]
    .map((tag) => String(tag || "").trim()).filter(Boolean))].sort();
}

module.exports = { listImportWarehouseTags };
