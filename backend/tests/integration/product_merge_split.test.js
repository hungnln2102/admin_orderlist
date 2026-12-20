const { createTermFixture, deleteProductTerms } = require("../helpers/catalogTermFixture");
require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express");
const { db, TABLES, COLS } = require("@/db");

test("mergeProducts keeps lowest ID & variant relations, and splitProductVariants reuses lowest empty ID", { timeout: 30000 }, async (t) => {
  assert.equal(new URL(require("@/config/env").DATABASE_URL).hostname, "127.0.0.1", "Integration fixtures require local database");

  const token = randomUUID().slice(0, 8);
  const created = {
    productIds: [],
    variantIds: [],
    supplierIds: [],
    supplierCostIds: [],
    purchaseOrderCodes: [],
    orderCodes: [],
    keyCodes: [],
    productNameIds: [],
    eventProductIds: [],
  };

  t.after(async () => {
    if (created.eventProductIds.length > 0) {
      await db(TABLES.DOMAIN_EVENT_STORE)
        .where("aggregate_type", "PRODUCT")
        .whereIn("aggregate_id", created.eventProductIds.map(String))
        .del();
    }
    if (created.keyCodes.length > 0) {
      await db(TABLES.ACTIVATION_KEYS).whereIn("key_code", created.keyCodes).del();
    }
    if (created.orderCodes.length > 0) {
      await db(TABLES.ORDER_LIST).whereIn("id_order", created.orderCodes).del();
    }
    if (created.purchaseOrderCodes.length > 0) {
      await db(TABLES.PURCHASE_ORDERS).whereIn("order_code", created.purchaseOrderCodes).del();
    }
    if (created.productNameIds.length > 0) {
      await db(TABLES.PRODUCT_NAMES).whereIn("id", created.productNameIds).del();
    }
    if (created.supplierCostIds.length > 0) {
      await db(TABLES.SUPPLIER_COST).whereIn("id", created.supplierCostIds).del();
    }
    if (created.variantIds.length > 0) {
      await db(TABLES.TERM_PRICE).whereIn("package_term_id", created.variantIds).del();
      await db(TABLES.PACKAGE_TERM).whereIn("id", created.variantIds).del();
    }
    if (created.productIds.length > 0) {
      await db(TABLES.PRODUCT_API_CONFIGS).whereIn("product_id", created.productIds).del();
      await deleteProductTerms(db, created.productIds);
    await db(TABLES.PRODUCT).whereIn("id", created.productIds).del();
    }
    if (created.supplierIds.length > 0) {
      await db(TABLES.SUPPLIER).whereIn("id", created.supplierIds).del();
    }
    await db.raw(
      `SELECT SETVAL(pg_get_serial_sequence(?, ?), GREATEST(COALESCE((SELECT MAX(id) FROM ${TABLES.PRODUCT}), 1), 1), true)`,
      [TABLES.PRODUCT, "id"]
    );
    await db.destroy();
  });

  // Find 2 high unused IDs with an intentional gap between them so lowest-empty-ID is deterministic
  const maxProd = await db(TABLES.PRODUCT).max("id as maxId").first();
  const baseId = Number(maxProd?.maxId || 100) + 100;
  const lowId = baseId;
  const highId = baseId + 2; // leaves baseId + 1 as a guaranteed gap if no lower gap exists
  created.productIds.push(lowId, highId);
  created.eventProductIds.push(lowId, highId);

  await db(TABLES.PRODUCT).insert([
    { id: lowId, package_name: `Target-${token}`, category: "AI & Trợ lý", is_active: true },
    { id: highId, package_name: `Source-${token}`, category: "Khác", is_active: true },
  ]);

  const [supplier] = await db(TABLES.SUPPLIER)
    .insert({ supplier_name: `Sup-${token}`, active_supply: true })
    .returning("*");
  created.supplierIds.push(supplier.id);

  const v1 = await createTermFixture(db, { product_id: lowId, variant_name: `V1-${token}`, display_name: `V1-${token}--6m`, is_active: true });
  const v2 = await createTermFixture(db, { product_id: highId, variant_name: `V2-${token}`, display_name: `V2-${token}--12m`, is_active: true });
  created.variantIds.push(v1.id, v2.id);

  await db(TABLES.TERM_PRICE).insert([
    { package_term_id: v1.id, tier_id: 2, price: 200000 },
    { package_term_id: v2.id, tier_id: 2, price: 350000 },
  ]);

  const maxSc = await db(TABLES.SUPPLIER_COST).max("id as maxId").first();
  const scId1 = Number(maxSc?.maxId || 0) + 1;
  const scId2 = scId1 + 1;
  created.supplierCostIds.push(scId1, scId2);
  await db(TABLES.SUPPLIER_COST).insert([
    { id: scId1, package_term_id: v1.id, supplier_id: supplier.id, price: 100000 },
    { id: scId2, package_term_id: v2.id, supplier_id: supplier.id, price: 180000 },
  ]);

  // Product API configs: one conflicting provider ('tinyhost') and one unique ('ades')
  await db(TABLES.PRODUCT_API_CONFIGS).insert([
    { product_id: lowId, provider_key: `prov-dup-${token}`, is_default: true, sort_order: 1 },
    { product_id: highId, provider_key: `prov-dup-${token}`, is_default: true, sort_order: 1 },
    { product_id: highId, provider_key: `prov-new-${token}`, is_default: false, sort_order: 2 },
  ]);

  const poCode = `PO-MRG-${token}`;
  created.purchaseOrderCodes.push(poCode);
  await db(TABLES.PURCHASE_ORDERS).insert({
    order_code: poCode,
    product_id: v2.id,
    supplier_id: supplier.id,
    purchase_cost: 180000,
    days: 30,
    order_date: "2026-12-19",
    expired_at: "2027-01-19",
    status: "PAID",
  });

  const [pn] = await db(TABLES.PRODUCT_NAMES)
    .insert({ name: `Cat-${token}`, is_package: true, product_id: highId })
    .returning("*");
  created.productNameIds.push(pn.id);

  const orderCode = `ORD-MRG-${token}`;
  created.orderCodes.push(orderCode);
  await db(TABLES.ORDER_LIST).insert({
    id_order: orderCode,
    id_product: v2.id,
    information_order: "merge-fixture@example.test",
    customer: "Merge Fixture",
    status: "PAID",
    expired_at: "2027-01-19",
  });

  const keyCode = `KEY-MRG-${token}`;
  created.keyCodes.push(keyCode);
  await db(TABLES.ACTIVATION_KEYS).insert({
    key_code: keyCode,
    id_order: orderCode,
    product_name_id: pn.id,
    product_id: highId,
    status: "INACTIVE",
  });

  const app = express();
  app.use(express.json());
  app.use("/api/products", require("@/domains/products/routes"));
  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise((resolve) => (server.listening ? resolve() : server.once("listening", resolve)));
    const base = `http://127.0.0.1:${server.address().port}/api/products`;

    // 1. Merge [highId, lowId] -> must keep lowId as targetId
    const mergeRes = await fetch(`${base}/merge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productIds: [highId, lowId],
        targetName: `Merged-${token}`,
        category: "AI & Trợ lý",
      }),
    });
    assert.equal(mergeRes.status, 200);
    const mergeJson = await mergeRes.json();
    assert.equal(mergeJson.data.targetId, lowId);
    assert.deepEqual(mergeJson.data.sourceIds, [highId]);
    assert.equal(mergeJson.data.movedVariantCount, 1);

    const deletedHigh = await db(TABLES.PRODUCT).where("id", highId).first();
    assert.equal(deletedHigh, undefined);

    const v2AfterMerge = await db(TABLES.PACKAGE_TERM).where("id", v2.id).first();
    assert.equal(Number((await db(TABLES.PRODUCT_PACKAGE).where("id", v2AfterMerge.package_id).first()).product_id), lowId);
    const scAfterMerge = await db(TABLES.SUPPLIER_COST).where("package_term_id", v2.id).first();
    assert.equal(Number(scAfterMerge.price), 180000);
    const priceAfterMerge = await db(TABLES.TERM_PRICE).where({ package_term_id: v2.id, tier_id: 2 }).first();
    assert.equal(Number(priceAfterMerge.price), 350000);

    const apiRows = await db(TABLES.PRODUCT_API_CONFIGS).where("product_id", lowId);
    assert.equal(apiRows.length, 2);

    const poRow = await db(TABLES.PURCHASE_ORDERS).where("order_code", poCode).first();
    assert.equal(Number(poRow.product_id), Number(v2.id));
    const keyRow = await db(TABLES.ACTIVATION_KEYS).where("key_code", keyCode).first();
    assert.equal(Number(keyRow.product_id), lowId);
    const pnRow = await db(TABLES.PRODUCT_NAMES).where("id", pn.id).first();
    assert.equal(Number(pnRow.product_id), lowId);

    // 2. Check lowest empty ID before splitting v2 out
    const existingIds = new Set(
      (await db(TABLES.PRODUCT).orderBy("id", "asc").select("id")).map((r) => Number(r.id))
    );
    let expectedEmptyId = 1;
    while (existingIds.has(expectedEmptyId)) expectedEmptyId += 1;

    // Splitting ALL variants must fail 400
    const splitAllRes = await fetch(`${base}/split`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sourceProductId: lowId,
        variantIds: [v1.id, v2.id],
        newProductName: `AllSplit-${token}`,
      }),
    });
    assert.equal(splitAllRes.status, 400);

    // Split v2 into new Product using lowest empty ID
    const splitRes = await fetch(`${base}/split`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sourceProductId: lowId,
        variantIds: [v2.id],
        newProductName: `Split-${token}`,
        category: "AI & Trợ lý",
      }),
    });
    assert.equal(splitRes.status, 201);
    const splitJson = await splitRes.json();
    assert.equal(splitJson.data.newProductId, expectedEmptyId);
    created.productIds.push(expectedEmptyId);
    created.eventProductIds.push(expectedEmptyId);

    const v1AfterSplit = await db(TABLES.PACKAGE_TERM).where("id", v1.id).first();
    const v2AfterSplit = await db(TABLES.PACKAGE_TERM).where("id", v2.id).first();
    assert.equal(Number((await db(TABLES.PRODUCT_PACKAGE).where("id", v1AfterSplit.package_id).first()).product_id), lowId);
    assert.equal(Number((await db(TABLES.PRODUCT_PACKAGE).where("id", v2AfterSplit.package_id).first()).product_id), expectedEmptyId);

    const scAfterSplit = await db(TABLES.SUPPLIER_COST).where("package_term_id", v2.id).first();
    assert.equal(Number(scAfterSplit.price), 180000);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
