require("module-alias/register");
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const Module = require("node:module");

const displayNameUtilUrl = pathToFileURL(
  path.resolve(__dirname, "../../../frontend/src/features/pricing/utils/displayName.ts")
).href;

test("formatAutoDisplayName builds clean Vietnamese display names from product and variant_name", async () => {
  const { formatAutoDisplayName } = await import(displayNameUtilUrl);
  assert.equal(formatAutoDisplayName("Adobe", "Adobe_Add--3m"), "Adobe Add 3 Tháng");
  assert.equal(formatAutoDisplayName("YouTube", "Youtube_Fam--12m"), "YouTube Fam 12 Tháng");
  assert.equal(formatAutoDisplayName("Canva", "Pro--1y"), "Canva Pro 1 Năm");
  assert.equal(formatAutoDisplayName("Netflix", "4K_Slot--30d"), "Netflix 4K Slot 30 Ngày");
  assert.equal(formatAutoDisplayName("Adobe", ""), "Adobe");
});

test("createProduct links selected product, inserts tier prices and optional supplier_cost inside one transaction", async () => {
  const originalLoad = Module._load;
  const inserted = { product: [], variant: [], variantPrice: [], supplierCost: [] };
  const publishedEvents = [];

  const mockTrx = (table) => {
    const state = { where: null };
    const builder = {
      where(cond) {
        state.where = cond;
        return builder;
      },
      whereRaw() {
        return builder;
      },
      async first() {
        if (table.includes("supplier_cost")) return { maxId: 40 };
        if (table.includes("supplier")) return { id: 7, supplier_name: "@rocky_VIVA" };
        if (table.includes("product")) return { id: 12, package_name: "Adobe", category: "Thiết kế & Đồ họa" };
        return null;
      },
      max() {
        return builder;
      },
      update() {
        return Promise.resolve(1);
      },
      insert(rows) {
        const list = Array.isArray(rows) ? rows : [rows];
        if (table.includes("variant_price")) {
          inserted.variantPrice.push(...list);
          return Promise.resolve(list);
        }
        if (table.includes("supplier_cost")) {
          inserted.supplierCost.push(...list);
          return { returning: async () => [{ id: 41, ...list[0] }] };
        }
        if (table.includes("variant")) {
          inserted.variant.push(...list);
          return { returning: async () => [{ id: 99, ...list[0] }] };
        }
        inserted.product.push(...list);
        return { returning: async () => [{ id: 12, ...list[0] }] };
      },
    };
    return builder;
  };
  mockTrx.fn = { now: () => "NOW()" };

  const dbModule = require("@/db");
  const eventsModule = require("@/events");

  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === "@/db") {
      return {
        ...dbModule,
        withTransaction: async (fn) => fn(mockTrx),
      };
    }
    if (request === "@/events") {
      return {
        ...eventsModule,
        publishEventInTrx: async (_trx, evt) => {
          publishedEvents.push(evt);
        },
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    const servicePath = require.resolve("@/domains/products/services/productService");
    delete require.cache[servicePath];
    const { createProduct } = require(servicePath);

    const res = await createProduct({
      product_id: 12,
      product_name: "Adobe",
      variant_name: "Adobe_Add--3m",
      display_name: "Adobe Add 3 Tháng",
      category: "Thiết kế & Đồ họa",
      supplier_id: 7,
      supplier_price: 380000,
      retail_price: 750000,
      ctv_price: 620000,
      promo_price: 690000,
      student_price: 0,
    });

    assert.equal(res.id, 99);
    assert.equal(res.product_id, 12);
    assert.equal(res.variant_name, "Adobe_Add--3m");
    assert.equal(res.display_name, "Adobe Add 3 Tháng");
    assert.equal(res.base_price, 380000);
    assert.equal(res.supplier_cost.supplier_id, 7);
    assert.equal(res.supplier_cost.price, 380000);

    assert.equal(inserted.variant.length, 1);
    assert.equal(inserted.variant[0].product_id, 12);
    assert.equal(inserted.variantPrice.length, 3); // CTV, Retail, Promo (Student=0 skipped)
    assert.equal(inserted.supplierCost.length, 1);
    assert.equal(inserted.supplierCost[0].id, 41);
    assert.equal(publishedEvents.map((e) => e.eventName).includes("SUPPLIER_COST_ADDED"), true);
    assert.equal(publishedEvents.map((e) => e.eventName).includes("PRODUCT_CREATED"), true);
  } finally {
    Module._load = originalLoad;
    const servicePath = require.resolve("@/domains/products/services/productService");
    delete require.cache[servicePath];
  }
});
