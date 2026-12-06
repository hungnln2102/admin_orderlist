require("module-alias/register");
const test = require("node:test");
const assert = require("node:assert/strict");

const dbIndexPath = require.resolve("../../src/db");
const originalDbModule = require.cache[dbIndexPath];
const { TABLES, SCHEMAS, COLS } = require("../../src/db/tables");

let mockRawHandler = async () => ({ rows: [] });

require.cache[dbIndexPath] = {
  id: dbIndexPath,
  filename: dbIndexPath,
  loaded: true,
  exports: {
    db: { raw: (...args) => mockRawHandler(...args) },
    withTransaction: async (fn) => fn({}),
    TABLES,
    SCHEMAS,
    COLS,
  },
};

const { parseVariantDurationInfo } = require("../../src/domains/products/utils/variantDuration");
const { getProductPrices } = require("../../src/domains/products/services/productService");

test.after(() => {
  if (originalDbModule) require.cache[dbIndexPath] = originalDbModule;
  else delete require.cache[dbIndexPath];
});

test("parseVariantDurationInfo hỗ trợ --xm ở cả display_name và variant_name", () => {
  const adobe = parseVariantDurationInfo("Adobe_Renew--12m", "Adobe Renew", "Adobe");
  assert.equal(adobe.duration, "12 tháng");
  assert.equal(adobe.durationTag, "12T");
  assert.equal(adobe.durationMonths, 12);
  assert.equal(adobe.suffix, "--12m");
  assert.equal(adobe.prefix, "Adobe_Renew");
  assert.equal(adobe.groupLabel, "Adobe Renew");
  assert.equal(adobe.suffixLocation, "display");

  const netflix = parseVariantDurationInfo("Netflix Slot 3 Tháng", "Netflix_Slot--3m", "Netflix");
  assert.equal(netflix.duration, "3 tháng");
  assert.equal(netflix.durationTag, "3T");
  assert.equal(netflix.durationMonths, 3);
  assert.equal(netflix.suffix, "--3m");
  assert.equal(netflix.prefix, "Netflix_Slot");
  assert.equal(netflix.groupLabel, "Netflix Slot");
  assert.equal(netflix.suffixLocation, "variant");
});

test("getProductPrices({ grouped: true }) gom nhóm --xm, giữ biến thể ẩn cùng nhóm và phân trang theo nhóm", async () => {
  const rawRows = [
    {
      id: 1,
      product_id: 10,
      san_pham: "Netflix_Slot--12m",
      package_product: "Netflix Slot",
      parent_package_name: "Netflix",
      category: "Giải trí & Streaming",
      base_price: "950000",
      retail_price: "740000",
      ctv_price: "560000",
      student_price: "690000",
      promo_price: "679000",
      supplier_min_cost: "420000",
      count: 42,
      is_active: true,
    },
    {
      id: 2,
      product_id: 10,
      san_pham: "Netflix_Slot--1m",
      package_product: "Netflix Slot",
      parent_package_name: "Netflix",
      category: "Giải trí & Streaming",
      base_price: "85000",
      retail_price: "75000",
      ctv_price: "55000",
      student_price: "69000",
      promo_price: "0",
      supplier_min_cost: "40000",
      count: 128,
      is_active: true,
    },
    {
      id: 3,
      product_id: 10,
      san_pham: "Netflix_Slot--6m",
      package_product: "Netflix Slot",
      parent_package_name: "Netflix",
      category: "Giải trí & Streaming",
      base_price: "490000",
      retail_price: "390000",
      ctv_price: "295000",
      student_price: "360000",
      promo_price: "0",
      supplier_min_cost: "220000",
      count: 61,
      is_active: false,
    },
    {
      id: 4,
      product_id: 20,
      san_pham: "Adobe_Renew--3m",
      package_product: "Adobe Renew",
      parent_package_name: "Adobe",
      category: "Thiết kế & Đồ họa",
      base_price: "1900000",
      retail_price: "450000",
      ctv_price: "350000",
      student_price: "301000",
      promo_price: "0",
      supplier_min_cost: "95000",
      count: 38,
      is_active: true,
    },
  ];

  mockRawHandler = async (sql) => {
    if (sql.includes("total_count")) {
      return { rows: [{ total_count: "4", active_count: "3", inactive_count: "1" }] };
    }
    return { rows: rawRows };
  };

  // limit = 1 nhóm -> Trang 1 chỉ trả nhóm "Adobe Renew", Trang 2 trả đủ cả 3 mốc (kể cả mốc 6m đang ẩn) của "Netflix Slot"
  const page1 = await getProductPrices({ page: 1, limit: 1, grouped: true });
  assert.equal(page1.pagination.total, 2);
  assert.equal(page1.pagination.totalPages, 2);
  assert.deepEqual(
    page1.data.map((d) => d.san_pham),
    ["Adobe_Renew--3m"]
  );

  const page2 = await getProductPrices({ page: 2, limit: 1, grouped: true });
  assert.deepEqual(
    page2.data.map((d) => ({ san_pham: d.san_pham, tag: d.duration_tag, active: d.is_active })),
    [
      { san_pham: "Netflix_Slot--1m", tag: "1T", active: true },
      { san_pham: "Netflix_Slot--6m", tag: "6T", active: false },
      { san_pham: "Netflix_Slot--12m", tag: "12T", active: true },
    ]
  );
});

test("getProductPrices mặc định (grouped=false) giữ nguyên phân trang phẳng theo biến thể", async () => {
  let executedLimitOffset = null;
  mockRawHandler = async (sql, params) => {
    if (sql.includes("AS total")) return { rows: [{ total: "10" }] };
    if (sql.includes("total_count")) return { rows: [{ total_count: "10", active_count: "10", inactive_count: "0" }] };
    executedLimitOffset = params.slice(-2);
    return {
      rows: [
        {
          id: 99,
          product_id: 1,
          san_pham: "Adobe_Renew--1m",
          package_product: "Adobe Renew",
          parent_package_name: "Adobe",
          base_price: "100000",
          retail_price: "150000",
          ctv_price: "100000",
          student_price: "0",
          promo_price: "0",
          count: 10,
          is_active: true,
        },
      ],
    };
  };

  const res = await getProductPrices({ page: 2, limit: 5 });
  assert.deepEqual(executedLimitOffset, [5, 5]);
  assert.equal(res.pagination.total, 10);
  assert.equal(res.pagination.totalPages, 2);
  assert.equal(res.data.length, 1);
});
