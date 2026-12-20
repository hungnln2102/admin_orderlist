require("module-alias/register");
require("dotenv").config();
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Client } = require("pg");
const knex = require("knex");

test("catalog conversion rehearsal in an isolated schema on the test database", { timeout: 120000 }, async (t) => {
  const targetUrl = process.env.TEST_DATABASE_URL;
  assert.ok(targetUrl && new URL(targetUrl).pathname.includes("test"), "TEST_DATABASE_URL must point to a test database");
  const sourceUrl = process.env.CATALOG_SOURCE_DATABASE_URL;
  assert.ok(sourceUrl, "CATALOG_SOURCE_DATABASE_URL is required for read-only schema/catalog inspection");
  assert.notEqual(new URL(sourceUrl).pathname, new URL(targetUrl).pathname);
  const sourceTables = require("../../src/db/tables").TABLES;
  const selected = ["PRODUCT", "VARIANT", "VARIANT_PRICE", "SUPPLIER", "SUPPLIER_COST", "PRODUCT_STOCKS",
    "VARIANT_DESCRIPTION_REVISION", "PORTAL_SLOT_ROUTING_RULES", "ACTIVATION_KEY_RULES", "PACKAGE_VARIANT_CONFIGS",
    "ORDER_LIST", "PURCHASE_ORDERS", "ACTIVATION_KEYS", "PRODUCT_NAMES", "PRODUCT_API_CONFIGS", "DOMAIN_EVENT_STORE"];
  const copyCatalog = new Set(["PRODUCT", "VARIANT", "VARIANT_PRICE", "SUPPLIER", "SUPPLIER_COST", "VARIANT_DESCRIPTION_REVISION"]);
  const schema = `catalog_${Date.now()}_test`;
  const source = new Client({ connectionString: sourceUrl });
  const target = knex({ client: "pg", connection: targetUrl, pool: { min: 0, max: 2 } });
  t.after(async () => { await target.raw("DROP SCHEMA IF EXISTS ?? CASCADE", [schema]); await target.destroy(); });
  const data = [];
  try {
    await source.connect(); await source.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    for (const key of selected) {
      const table = sourceTables[key];
      const normalizedTable = { VARIANT: sourceTables.PACKAGE_TERM, VARIANT_PRICE: sourceTables.TERM_PRICE, VARIANT_DESCRIPTION_REVISION: sourceTables.TERM_DESCRIPTION_REVISION }[key];
      const oldExists = (await source.query("SELECT to_regclass($1) AS t", [table])).rows[0].t;
      const actual = oldExists ? table : normalizedTable;
      if (!actual || !(await source.query("SELECT to_regclass($1) AS t", [actual])).rows[0].t) continue;
      let columns = (await source.query(`SELECT a.attname AS name, format_type(a.atttypid,a.atttypmod) AS type,
        a.attnotnull AS required, pg_get_expr(d.adbin,d.adrelid) AS default_value FROM pg_attribute a
        LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
        WHERE a.attrelid=to_regclass($1) AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum`, [actual])).rows;
      let constraints = (await source.query("SELECT conname,contype,pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid=to_regclass($1) AND contype IN ('p','u','c')", [actual])).rows;
      // Only catalog data is copied. Orders, keys and customer credentials stay out of the test fixture.
      let rows = copyCatalog.has(key) ? (await source.query(`SELECT * FROM ${actual}`)).rows : [];
      if (!oldExists && key === "VARIANT") {
        const groups = new Map((await source.query(`SELECT id,product_id FROM ${sourceTables.PRODUCT_PACKAGE}`)).rows.map((r) => [String(r.id), r]));
        const conversion = (await source.query(`SELECT * FROM ${sourceTables.CATALOG_CONVERSION} WHERE id=1`)).rows[0];
        const names = new Map((conversion?.legacy_names || []).map((r) => [String(r.id), r]));
        rows = rows.map(({package_id,duration_value,duration_unit,...row}) => ({ ...row,
          product_id: groups.get(String(package_id)).product_id,
          variant_name: row.variant_name ?? names.get(String(row.id))?.variant_name,
          display_name: row.display_name ?? names.get(String(row.id))?.display_name }));
        columns = columns.filter((c) => !["package_id","duration_value","duration_unit"].includes(c.name));
        for (const name of ["product_id","variant_name","display_name"]) if (!columns.some((c) => c.name===name)) columns.push({name,type:name==="product_id"?"bigint":"text",required:false});
        constraints = constraints.filter((c) => !/package_id|duration_value|duration_unit/.test(c.def));
      }
      if (columns.some((c) => c.name === "package_term_id")) {
        columns = columns.map((c) => c.name === "package_term_id" ? {...c,name:"variant_id"} : c);
        rows = rows.map(({package_term_id,...row}) => ({...row,variant_id:package_term_id}));
        constraints = constraints.map((c) => ({...c,def:c.def.replaceAll("package_term_id","variant_id")}));
      }
      data.push({ key, table, columns, constraints, rows });
    }
    await source.query("ROLLBACK");
  } finally { await source.end(); }
  await target.raw("CREATE SCHEMA ??", [schema]);
  for (const item of data) {
    const name = `${schema}.${item.table.split(".").pop()}`;
    const definitions = item.columns.map((c) => {
      const serial = c.default_value?.includes("nextval(") || c.name === "id";
      const type = serial && ["bigint", "integer"].includes(c.type) ? (c.type === "bigint" ? "bigserial" : "serial") : c.type;
      const def = !serial && c.default_value && !c.default_value.includes("::regclass") ? ` DEFAULT ${c.default_value}` : "";
      return `"${c.name}" ${type}${def}${c.required ? " NOT NULL" : ""}`;
    });
    await target.raw(`CREATE TABLE ?? (${definitions.join(",")})`, [name]);
    for (const constraint of item.constraints) await target.raw(`ALTER TABLE ?? ADD CONSTRAINT ?? ${constraint.def}`, [name, constraint.conname]);
    for (let i = 0; i < item.rows.length; i += 100) await target(name).insert(item.rows.slice(i, i + 100));
    if (item.columns.some((c) => c.name === "id" && ["bigint", "integer"].includes(c.type))) {
      await target.raw("SELECT setval(pg_get_serial_sequence(?, 'id'),GREATEST(COALESCE((SELECT MAX(id) FROM ??),1),1),true)", [name, name]);
    }
  }
  for (const key of ["DB_SCHEMA_BUSINESS", "DB_SCHEMA_PRODUCT", "DB_SCHEMA_ORDERS", "DB_SCHEMA_PARTNER", "DB_SCHEMA_WAREHOUSE", "DB_SCHEMA_SYSTEM"]) process.env[key] = schema;
  process.env.DATABASE_URL = targetUrl;
  delete require.cache[require.resolve("../../src/db/tables")];
  const { TABLES, COLS } = require("../../src/db/tables");
  // Recreate the incoming catalog FKs that matter for the migration.
  for (const table of [TABLES.VARIANT_PRICE, TABLES.SUPPLIER_COST, TABLES.PRODUCT_STOCKS,
    TABLES.VARIANT_DESCRIPTION_REVISION, TABLES.PORTAL_SLOT_ROUTING_RULES, TABLES.ACTIVATION_KEY_RULES, TABLES.PACKAGE_VARIANT_CONFIGS]) {
    await target.raw("ALTER TABLE ?? ADD FOREIGN KEY(variant_id) REFERENCES ??(id) ON DELETE CASCADE", [table, TABLES.VARIANT]);
  }
  await target.raw("ALTER TABLE ?? ADD FOREIGN KEY(product_id) REFERENCES ??(id)", [TABLES.VARIANT, TABLES.PRODUCT]);
  const termId = data.find((item) => item.key === "VARIANT").rows[0].id;
  const supplierId = data.find((item) => item.key === "SUPPLIER").rows[0].id;
  const [warehouseName] = await target(TABLES.PRODUCT_NAMES).insert({ name: "Catalog test fixture", is_package: true }).returning("*");
  await target(TABLES.ORDER_LIST).insert([
    { id_order: "CATALOG-PAID", id_product: termId, customer: "Fixture", price: 123456, cost: 65432, days: 30, status: "PAID", expired_at: "2027-01-31" },
    { id_order: "CATALOG-EXPIRED", id_product: termId, customer: "Fixture", price: 99999, cost: 11111, days: 365, status: "EXPIRED", expired_at: "2025-01-31" },
  ]);
  await target(TABLES.PURCHASE_ORDERS).insert({ order_code: "CATALOG-PURCHASE", product_id: String(termId), purchase_cost: 34567, days: 30, status: "PAID", expired_at: "2027-01-31" });
  await target(TABLES.PRODUCT_STOCKS).insert({ variant_id: termId });
  await target(TABLES.ACTIVATION_KEY_RULES).insert({ variant_id: termId, supplier_id: supplierId, product_name_id: warehouseName.id, target_variant_tag: "Fixture" });
  await target(TABLES.PORTAL_SLOT_ROUTING_RULES).insert({ variant_id: termId, supplier_id: supplierId, slot_key: "fixture", provider_key: "fixture" });
  await target(TABLES.PACKAGE_VARIANT_CONFIGS).insert({ variant_id: termId, product_name_id: warehouseName.id, capacity_gb: 100 });
  const { inspectConversion, applyConversion, verifyConversion } = require("../../src/db/catalogConversion");
  const before = await target.transaction(async (trx) => { await trx.raw("SET TRANSACTION READ ONLY"); return inspectConversion(trx, "prefix"); });
  assert.deepEqual(before.errors, []);
  const { types } = require('pg');
  const dateParser = types.getTypeParser(1082);
  try {
    types.setTypeParser(1082, (value) => value);
    const alternate = await target.transaction((trx) => inspectConversion(trx, 'prefix'));
    assert.deepEqual(alternate.snapshots, before.snapshots, 'Snapshot hashes must not depend on the pg DATE parser');
  } finally { types.setTypeParser(1082, dateParser); }
  assert.equal(before.sourceCount, data.find((item) => item.key === "VARIANT").rows.length);
  await assert.rejects(target.transaction(async (trx) => { await applyConversion(trx, "prefix"); throw new Error("intentional rollback"); }), /intentional rollback/);
  assert.equal((await target.raw("SELECT to_regclass(?) AS t", [TABLES.PACKAGE_TERM])).rows[0].t, null);
  const converted = await target.transaction((trx) => applyConversion(trx, "prefix"));
  assert.deepEqual(converted.errors, []);
  assert.equal(converted.packageCount, before.packages.length);
  const again = await target.transaction((trx) => applyConversion(trx, "prefix"));
  assert.equal(again.alreadyConverted, true);
  assert.deepEqual((await target.transaction(verifyConversion)).errors, []);
  await target.transaction(require("../../src/db/migrations/20261220000004_derive_term_labels").up);
  assert.equal((await target("information_schema.columns").where({table_schema:schema,table_name:"package_term"}).whereIn("column_name",["variant_name","display_name"])).length,0);
  assert.deepEqual((await target.transaction(verifyConversion)).errors, []);
  for (const fixtureTest of ["variant_description_editorial.test.js", "product_merge_split.test.js"]) {
    const result = require("node:child_process").spawnSync(process.execPath, [require("node:path").join(__dirname, fixtureTest)], {
      env: { ...process.env, DATABASE_URL: targetUrl }, encoding: "utf8", timeout: 45000,
    });
    assert.equal(result.status, 0, `${fixtureTest}: ${result.stdout}\n${result.stderr}`);
  }
  for (const table of [TABLES.PRODUCT_STOCKS, TABLES.ACTIVATION_KEY_RULES, TABLES.PORTAL_SLOT_ROUTING_RULES, TABLES.PACKAGE_VARIANT_CONFIGS]) {
    assert.equal(String((await target(table).first()).package_term_id), String(termId));
  }
  const migration = { directory: require("node:path").resolve(__dirname, "../../src/db/migrations"),
    tableName: "catalog_test_migrations", schemaName: schema, name: "20261220000003_normalize_product_catalog.js" };
  await target.migrate.up(migration);
  await target.migrate.up(migration);
  assert.equal(Number((await target(`${schema}.catalog_test_migrations`).count("* as n").first()).n), 1);
  const { db } = require("../../src/db");
  t.after(() => db.destroy());
  const service = require("../../src/domains/products/services/productService");
  const prices = await service.getProductPrices({ grouped: true, limit: 1000 });
  assert.equal(prices.data.length, before.sourceCount);
  assert.ok(prices.data.every((row) => row.package_id && row.duration_value && row.duration_unit));
  for (const row of prices.data) assert.equal(row.san_pham, `${row.package_name} · ${row.duration_value} ${row.duration_unit === "month" ? "tháng" : "ngày"}`);
  const publicPrices = await require("../../src/domains/products/services/publicPricingService").getPublicPriceList();
  assert.ok(publicPrices.items.length > 0);
  assert.ok(publicPrices.items.every((row) => !Object.hasOwn(row, "base_price") && !Object.hasOwn(row, "supplier_id")));
  await assert.rejects(service.deleteProduct(termId), /lịch sử|Đã Thanh Toán|hoạt động/i);
  const matchingRule = await require("../../src/domains/products/services/activationKeyService").findMatchingKeyRule({ variantId: termId, supplierId });
  assert.equal(String(matchingRule.package_term_id), String(termId));
  assert.equal((await require("../../src/domains/products/services/packageVariantConfigService").listVariantOptions()).length, before.sourceCount);
  const group = before.packages[0];
  const created = await service.createProduct({ product_id: group.product_id, package_id: group.id,
    package_name: group.name, duration_value: 41, duration_unit: "day", retail_price: 123000 });
  assert.ok(created.id);
  await assert.rejects(service.createProduct({ product_id: group.product_id, package_id: group.id,
    package_name: group.name, duration_value: 41, duration_unit: "day" }), /thời hạn này/i);
  await service.updateProduct(created.id, { duration_value: 42, duration_unit: "day" });
  const changed = await db(TABLES.PACKAGE_TERM).where(COLS.PACKAGE_TERM.ID, created.id).first();
  assert.equal(changed.duration_value, 42);
  const descriptions = require("../../src/domains/products/services/variantDescriptionEditorialService");
  await db(TABLES.PACKAGE_TERM).where("id", termId).update({ description: "<p>Fixture published</p>", description_published_version: 1, is_active: true });
  const archived = (await db(TABLES.CATALOG_CONVERSION).where("id", 1).first()).legacy_names.find((row) => String(row.id) === String(termId));
  assert.deepEqual(await descriptions.getPublicDescription(archived.display_name), { descriptionHtml: "<p>Fixture published</p>" });
  assert.deepEqual(await descriptions.getPublicDescriptionById(termId), { descriptionHtml: "<p>Fixture published</p>" });
  const oldPackageId = (await db(TABLES.PACKAGE_TERM).where("id", termId).first()).package_id;
  await db(TABLES.PRODUCT_PACKAGE).where("id", oldPackageId).update({ name: "Fixture renamed group" });
  const renamed = (await service.getProductPrices({ search: "Fixture renamed group", limit: 1000 })).data;
  assert.ok(renamed.length > 0 && renamed.every((row) => row.san_pham.startsWith("Fixture renamed group · ")));
  assert.deepEqual(await descriptions.getPublicDescription(archived.display_name), { descriptionHtml: "<p>Fixture published</p>" });
  const renewal = await require("../../src/domains/orders/services/orderPaymentService").calculateNewExpiry(
    { id_product: created.id, expired_at: "2027-01-31" });
  assert.equal(renewal.newExpiredAt, "2027-03-14");
  assert.equal(renewal.monthsAdded, 0);
  const catalog = require("../../src/domains/products/services/catalogProductService");
  const catalogPackages = require("../../src/domains/products/services/catalogPackageService");
  const emptyProduct = await catalog.saveCatalogProduct(null, { name: "Fixture empty Product", category: "Khác" });
  const emptyPackage = await catalogPackages.savePackage(null, { product_id: emptyProduct.id, name: "Fixture empty package" });
  await catalogPackages.savePackage(emptyPackage.id, { product_id: emptyProduct.id, name: "Fixture renamed", is_active: false });
  await assert.rejects(catalog.deleteCatalogProduct(emptyProduct.id), /liên kết/);
  await catalogPackages.deletePackage(emptyPackage.id);
  await catalog.deleteCatalogProduct(emptyProduct.id);
  const purchaseBefore = await db(TABLES.PURCHASE_ORDERS).select("*");
  const split = await require("../../src/domains/products/services/productMergeSplitService").splitProductVariants({
    sourceProductId: group.product_id, variantIds: [Number(created.id)], newProductName: "Fixture split product" });
  assert.equal(String((await db(TABLES.PACKAGE_TERM).where("id", created.id).first()).package_id) === String(group.id), false);
  await require("../../src/domains/products/services/productMergeSplitService").mergeProducts({
    productIds: [Number(group.product_id), split.newProductId], targetName: "Fixture merged product" });
  assert.deepEqual(await db(TABLES.PURCHASE_ORDERS).select("*"), purchaseBefore);
  assert.ok(await db(TABLES.PACKAGE_TERM).where("id", created.id).first());
  t.diagnostic(JSON.stringify({ sourceCount: before.sourceCount, packageCount: before.packages.length,
    rollback: true, idempotence: true, publicPrices: publicPrices.items.length, crud: true, dayRenewal: true,
    catalogCrud: true, mergeSplit: true, purchaseOrdersPreserved: true }));
});
