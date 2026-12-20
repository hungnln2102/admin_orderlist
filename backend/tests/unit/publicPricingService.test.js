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
    TABLES,
    SCHEMAS,
    COLS,
  },
};

const {
  verifySellerPriceKey,
  getPublicPriceList,
  getSellerPriceList,
} = require("../../src/domains/products/services/publicPricingService");

test.after(() => {
  if (originalDbModule) require.cache[dbIndexPath] = originalDbModule;
  else delete require.cache[dbIndexPath];
});


test("getPublicPriceList gom liền kề Product + Variant, tách price/promo_price và không lộ dữ liệu nội bộ", async () => {
  mockRawHandler = async () => ({
    rows: [
      {
        id: "258",
        product_id: "1",
        product_name: "Adobe",
        category: "Thiết kế & Đồ họa",
        image_url: "https://admin.mavrykpremium.com/image_product/adobe.jpg",
        variant_name: "Adobe Acc Cấp",
        display_name: "Adobe_Renew2--3m",
          package_id: 10, package_name: "Adobe_Renew2", duration_value: 3, duration_unit: "month",
        description: null,
        retail_price: "450000.00",
        promo_price: "0.00",
      },
      {
        id: "260",
        product_id: "1",
        product_name: "Adobe",
        category: "Thiết kế & Đồ họa",
        image_url: "https://admin.mavrykpremium.com/image_product/adobe.jpg",
        variant_name: "Adobe Add Team",
        display_name: "Adobe_Add--1m",
          package_id: 11, package_name: "Adobe_Add", duration_value: 1, duration_unit: "month",
        description: "Nâng cấp chính chủ",
        retail_price: "350000.00",
        promo_price: "290000.00",
      },
      {
        id: "259",
        product_id: "1",
        product_name: "Adobe",
        category: "Thiết kế & Đồ họa",
        image_url: "https://admin.mavrykpremium.com/image_product/adobe.jpg",
        variant_name: "Adobe Acc Cấp",
        display_name: "Adobe_Renew2--1m",
          package_id: 10, package_name: "Adobe_Renew2", duration_value: 1, duration_unit: "month",
        description: null,
        retail_price: "150000.00",
        promo_price: "0.00",
      },
    ],
  });

  const result = await getPublicPriceList();
  assert.equal(result.total, 3);

  // Adobe_Add đứng trước Adobe_Renew2; trong Adobe_Renew2 thì 1m đứng trước 3m
  assert.deepEqual(
    result.items.map((it) => ({
      id: it.id,
      group: it.variant_group,
      duration: it.duration,
      price: it.price,
      promo_price: it.promo_price,
      desc: it.desc,
    })),
    [
      {
        id: 260,
        group: "pkg:11",
        duration: "1 tháng",
        price: 350000,
        promo_price: 290000,
        desc: "Nâng cấp chính chủ",
      },
      {
        id: 259,
        group: "pkg:10",
        duration: "1 tháng",
        price: 150000,
        promo_price: null,
        desc: "",
      },
      {
        id: 258,
        group: "pkg:10",
        duration: "3 tháng",
        price: 450000,
        promo_price: null,
        desc: "",
      },
    ]
  );

  const forbidden = [
    "base_price",
    "cost_price",
    "supplier_min_cost",
    "ctv_price",
    "student_price",
    "margin_ratio",
  ];
  for (const item of result.items) {
    for (const key of forbidden) {
      assert.equal(key in item, false, `Không được lộ trường nội bộ: ${key}`);
    }
  }
});

test("verifySellerPriceKey xác minh đúng key mặc định MAVRYKSELLER và từ chối key sai", () => {
  const prevEnv = process.env.SELLER_PRICE_KEY;
  delete process.env.SELLER_PRICE_KEY;
  try {
    assert.equal(verifySellerPriceKey("MAVRYKSELLER"), true);
    assert.equal(verifySellerPriceKey("  MAVRYKSELLER  "), true);
    assert.equal(verifySellerPriceKey("mavrykseller"), false);
    assert.equal(verifySellerPriceKey("WRONGKEY"), false);
    assert.equal(verifySellerPriceKey(""), false);
    assert.equal(verifySellerPriceKey(null), false);
  } finally {
    if (prevEnv !== undefined) process.env.SELLER_PRICE_KEY = prevEnv;
    else delete process.env.SELLER_PRICE_KEY;
  }
});

test("getSellerPriceList lấy giá CTV (tier_id = 1), không trả promo_price và không lộ trường nội bộ", async () => {
  let capturedSql = "";
  mockRawHandler = async (sql) => {
    capturedSql = sql;
    return {
      rows: [
        {
          id: "259",
          product_id: "1",
          product_name: "Adobe",
          category: "Thiết kế & Đồ họa",
          image_url: null,
          variant_name: "Adobe Acc Cấp",
          display_name: "Adobe_Renew2--1m",
          package_id: 10, package_name: "Adobe_Renew2", duration_value: 1, duration_unit: "month",
          description: "Bảo hành trọn gói",
          ctv_price: "110000.00",
          promo_price: "140000.00",
        },
      ],
    };
  };

  const result = await getSellerPriceList();
  assert.match(capturedSql, /TIER_ID\s*=\s*1|tier_id\s*=\s*1/i);
  assert.equal(result.total, 1);
  assert.equal(result.items[0].price, 110000);
  assert.equal(result.items[0].promo_price, null);

  const forbidden = [
    "base_price",
    "cost_price",
    "supplier_min_cost",
    "ctv_price",
    "retail_price",
    "student_price",
    "margin_ratio",
  ];
  for (const key of forbidden) {
    assert.equal(key in result.items[0], false, `Không được lộ trường nội bộ: ${key}`);
  }
});
