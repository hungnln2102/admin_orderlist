const { TABLES, COLS } = require("../../src/db/tables");

async function createTermFixture(connection, values) {
  const { product_id, variant_name, display_name, duration_value = 1, duration_unit = "month", ...fields } = values;
  let productId = product_id;
  if (!productId) {
    const [product] = await connection(TABLES.PRODUCT).insert({ package_name: variant_name || "Test Product" }).returning("*");
    productId = product.id;
  }
  const [group] = await connection(TABLES.PRODUCT_PACKAGE).insert({ product_id: productId, name: variant_name || display_name || "Test package" }).returning("*");
  const [term] = await connection(TABLES.PACKAGE_TERM).insert({ ...fields, package_id: group.id, duration_value, duration_unit }).returning("*");
  return { ...term, fixtureProductId: productId, fixturePackageId: group.id };
}

async function deleteProductTerms(connection, productIds) {
  const groups = connection(TABLES.PRODUCT_PACKAGE).whereIn(COLS.PRODUCT_PACKAGE.PRODUCT_ID, productIds).select(COLS.PRODUCT_PACKAGE.ID);
  await connection(TABLES.PACKAGE_TERM).whereIn(COLS.PACKAGE_TERM.PACKAGE_ID, groups).del();
  await connection(TABLES.PRODUCT_PACKAGE).whereIn(COLS.PRODUCT_PACKAGE.PRODUCT_ID, productIds).del();
}

module.exports = { createTermFixture, deleteProductTerms };
