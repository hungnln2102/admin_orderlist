const { TABLES, COLS } = require("../tables");

/**
 * Dọn các liên kết biến thể mồ côi gắn với product_names có is_package = false
 * (và không có gói nào trong warehouse.package_products), đồng thời đảm bảo
 * các loại gói đang tắt requires_storage không còn đọng capacity_gb cũ.
 */
exports.up = async function (knex) {
  const C = COLS.PACKAGE_VARIANT_CONFIGS;
  const N = COLS.PRODUCT_NAMES;
  const PK = COLS.PACKAGE_PRODUCT;

  const nonPackageNames = await knex(TABLES.PRODUCT_NAMES)
    .where(N.IS_PACKAGE, false)
    .whereNotExists(function () {
      this.select(1)
        .from(TABLES.PACKAGE_PRODUCT)
        .whereRaw(`${TABLES.PACKAGE_PRODUCT}.${PK.PRODUCT_NAME_ID} = ${TABLES.PRODUCT_NAMES}.${N.ID}`);
    })
    .select(N.ID);

  const nonPackageIds = nonPackageNames.map((row) => row[N.ID]);
  if (nonPackageIds.length > 0) {
    await knex(TABLES.PACKAGE_VARIANT_CONFIGS)
      .whereIn(C.PRODUCT_NAME_ID, nonPackageIds)
      .del();
  }

  const disabledStorageNames = await knex(TABLES.PRODUCT_NAMES)
    .where(N.REQUIRES_STORAGE, false)
    .select(N.ID);
  const disabledIds = disabledStorageNames.map((row) => row[N.ID]);
  if (disabledIds.length > 0) {
    await knex(TABLES.PACKAGE_VARIANT_CONFIGS)
      .whereIn(C.PRODUCT_NAME_ID, disabledIds)
      .whereNotNull(C.CAPACITY_GB)
      .update({
        [C.CAPACITY_GB]: null,
        [C.UPDATED_AT]: knex.fn.now(),
      });
  }
};

exports.down = async function () {
  // No-op: dọn bản ghi mồ côi một chiều.
};
