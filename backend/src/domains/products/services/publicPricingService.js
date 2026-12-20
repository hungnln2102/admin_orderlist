const { termLabelSql } = require("@/domains/products/services/catalogTermQuery");
const crypto = require("crypto");
const { db, TABLES, COLS } = require("@/db");
const { convert: htmlToText } = require("html-to-text");
const { formatTermDuration } = require("../utils/packageTerm");

const P_COLS = COLS.PRODUCT;
const V_COLS = COLS.PACKAGE_TERM;
const VP_COLS = COLS.TERM_PRICE;

const DEFAULT_SELLER_PRICE_KEY = "MAVRYKSELLER";

const DEFAULT_CATEGORY_ORDER = [
  "AI & Trợ lý",
  "Thiết kế & Đồ họa",
  "Video & Âm thanh",
  "Giải trí & Streaming",
  "Học tập & Văn phòng",
  "Bảo mật & Tiện ích",
  "Khác",
];

function resolveCategoryName(rawCategory) {
  const cleaned = String(rawCategory || "").trim();
  return cleaned || "Khác";
}

function slugifyCategory(name) {
  return String(name || "khac")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "khac";
}

function getCategoryOrderIndex(name) {
  const idx = DEFAULT_CATEGORY_ORDER.indexOf(name);
  return idx === -1 ? DEFAULT_CATEGORY_ORDER.length : idx;
}

function getSellerPriceKey() {
  return String(process.env.SELLER_PRICE_KEY || DEFAULT_SELLER_PRICE_KEY).trim();
}

/**
 * Xác minh mã truy cập bảng giá CTV (/price-seller) theo hằng thời gian.
 */
function verifySellerPriceKey(rawKey) {
  const candidate = String(rawKey || "").trim();
  const expected = getSellerPriceKey();
  if (!candidate || !expected) return false;
  const candidateDigest = crypto.createHash("sha256").update(candidate, "utf8").digest();
  const expectedDigest = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
}

/**
 * Truy vấn bảng giá theo bậc giá:
 * - "retail": giá bán lẻ (tier_id = 2) + khuyến mãi (tier_id = 3)
 * - "ctv": giá CTV/sỉ (tier_id = 1), không trả giá khuyến mãi lẻ
 * Tuyệt đối không lộ giá vốn/NCC/margin.
 */
async function getPriceListByTier(tier = "retail") {
  const isSeller = tier === "ctv";
  const priceJoinSql = isSeller
    ? `
    LEFT JOIN ${TABLES.TERM_PRICE} p_ctv
      ON p_ctv.${VP_COLS.PACKAGE_TERM_ID} = v.${V_COLS.ID}
     AND p_ctv.${VP_COLS.TIER_ID} = 1`
    : `
    LEFT JOIN ${TABLES.TERM_PRICE} p_retail
      ON p_retail.${VP_COLS.PACKAGE_TERM_ID} = v.${V_COLS.ID}
     AND p_retail.${VP_COLS.TIER_ID} = 2
    LEFT JOIN ${TABLES.TERM_PRICE} p_promo
      ON p_promo.${VP_COLS.PACKAGE_TERM_ID} = v.${V_COLS.ID}
     AND p_promo.${VP_COLS.TIER_ID} = 3`;

  const priceSelectSql = isSeller
    ? `COALESCE(p_ctv.${VP_COLS.PRICE}, 0) AS ctv_price,
      0 AS promo_price`
    : `COALESCE(p_retail.${VP_COLS.PRICE}, 0) AS retail_price,
      COALESCE(p_promo.${VP_COLS.PRICE}, 0) AS promo_price`;

  const priceFilterSql = isSeller
    ? `AND COALESCE(p_ctv.${VP_COLS.PRICE}, 0) > 0`
    : `AND COALESCE(p_retail.${VP_COLS.PRICE}, 0) > 0`;

  const sql = `
    SELECT
      v.${V_COLS.ID} AS id,
      pkg.${COLS.PRODUCT_PACKAGE.PRODUCT_ID} AS product_id,
      pkg.${COLS.PRODUCT_PACKAGE.ID} AS package_id, pkg.${COLS.PRODUCT_PACKAGE.NAME} AS package_name,
      v.${V_COLS.DURATION_VALUE} AS duration_value, v.${V_COLS.DURATION_UNIT} AS duration_unit,
      p.${P_COLS.PACKAGE_NAME} AS product_name,
      p.${P_COLS.CATEGORY} AS category,
      COALESCE(NULLIF(BTRIM(v.${V_COLS.IMAGE_URL}), ''), NULLIF(BTRIM(p.${P_COLS.IMAGE_URL}), '')) AS image_url,
      pkg.${COLS.PRODUCT_PACKAGE.NAME} AS variant_name,
      ${termLabelSql()} AS display_name,
      v.${V_COLS.DESCRIPTION} AS description,
      v.${V_COLS.DESCRIPTION_PUBLISHED_VERSION} AS published_version,
      ${priceSelectSql}
    FROM ${TABLES.PACKAGE_TERM} v
    JOIN ${TABLES.PRODUCT_PACKAGE} pkg ON pkg.${COLS.PRODUCT_PACKAGE.ID} = v.${V_COLS.PACKAGE_ID}
    JOIN ${TABLES.PRODUCT} p ON p.${P_COLS.ID} = pkg.${COLS.PRODUCT_PACKAGE.PRODUCT_ID}
    ${priceJoinSql}
    WHERE v.${V_COLS.IS_ACTIVE} = true
      AND pkg.${COLS.PRODUCT_PACKAGE.IS_ACTIVE} = true
      AND (p.${P_COLS.IS_ACTIVE} IS NULL OR p.${P_COLS.IS_ACTIVE} = true)
      ${priceFilterSql}
  `;

  const result = await db.raw(sql);
  const rows = result.rows || [];

  const categoryCounts = new Map();
  const items = rows.map((row) => {
    const rawMainPrice = isSeller ? row.ctv_price : row.retail_price;
    const price = Math.round(Number(rawMainPrice ?? 0));
    const promoRaw = Math.round(Number(row.promo_price || 0));
    const promoPrice = !isSeller && promoRaw > 0 ? promoRaw : null;

    const category = resolveCategoryName(row.category);
    categoryCounts.set(category, (categoryCounts.get(category) || 0) + 1);

    const variantName = String(row.variant_name || "").trim();
    const { duration, durationMonths } = formatTermDuration(row.duration_value, row.duration_unit);
    const variantGroup = `pkg:${row.package_id}`;

    return {
      id: Number(row.id),
      product_id: Number(row.product_id),
      package_id: Number(row.package_id), package_name: row.package_name,
      duration_value: Number(row.duration_value), duration_unit: row.duration_unit,
      product_name: String(row.product_name || "").trim() || "Sản phẩm",
      image_url: row.image_url ? String(row.image_url).trim() : null,
      category,
      category_slug: slugifyCategory(category),
      variant_name: variantName,
      display_name: row.display_name,
      description_url: `/api/public/product-descriptions/by-id/${Number(row.id)}`,
      variant_group: variantGroup,
      duration,
      duration_months: durationMonths,
      desc: row.published_version
        ? htmlToText(row.description || "", {
          wordwrap: false,
          selectors: [
            { selector: "a", options: { ignoreHref: true } },
            { selector: "img", format: "skip" },
          ],
        }).trim()
        : String(row.description || "").trim(),
      price,
      promo_price: promoPrice,
    };
  });

  // Sắp xếp để các biến thể cùng Product và cùng đoạn đầu Variant luôn liền kề nhau theo thời hạn tăng dần
  items.sort((a, b) => {
    const catOrderDiff = getCategoryOrderIndex(a.category) - getCategoryOrderIndex(b.category);
    if (catOrderDiff !== 0) return catOrderDiff;

    const catNameDiff = a.category.localeCompare(b.category, "vi");
    if (catNameDiff !== 0) return catNameDiff;

    const prodNameDiff = a.product_name.localeCompare(b.product_name, "vi");
    if (prodNameDiff !== 0) return prodNameDiff;

    if (a.product_id !== b.product_id) return a.product_id - b.product_id;

    const groupDiff = a.package_name.localeCompare(b.package_name, "vi") || a.package_id - b.package_id;
    if (groupDiff !== 0) return groupDiff;

    const unitDiff = a.duration_unit.localeCompare(b.duration_unit);
    if (unitDiff) return unitDiff;
    const durA = a.duration_value;
    const durB = b.duration_value;
    if (durA !== durB) return durA - durB;

    if (a.price !== b.price) return a.price - b.price;
    return a.id - b.id;
  });

  const categories = Array.from(categoryCounts.entries())
    .map(([name, count]) => ({
      name,
      slug: slugifyCategory(name),
      count,
    }))
    .sort((a, b) => {
      const idxDiff = getCategoryOrderIndex(a.name) - getCategoryOrderIndex(b.name);
      if (idxDiff !== 0) return idxDiff;
      return a.name.localeCompare(b.name, "vi");
    });

  return {
    categories,
    items,
    total: items.length,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Lấy bảng giá công khai cho khách hàng (mavrykpremium.com/price).
 * Chỉ trả về các trường công khai, tuyệt đối không lộ giá vốn/NCC/CTV/margin.
 */
async function getPublicPriceList() {
  return getPriceListByTier("retail");
}

/**
 * Lấy bảng giá CTV sau khi xác minh key (mavrykpremium.com/price-seller).
 */
async function getSellerPriceList() {
  return getPriceListByTier("ctv");
}

module.exports = {
  DEFAULT_CATEGORY_ORDER,
  DEFAULT_SELLER_PRICE_KEY,
  verifySellerPriceKey,
  getPublicPriceList,
  getSellerPriceList,
};
