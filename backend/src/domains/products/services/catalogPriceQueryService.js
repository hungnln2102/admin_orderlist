const { termLabelSql } = require("@/domains/products/services/catalogTermQuery");
const { db, TABLES, COLS } = require("@/db");
const { formatTermDuration } = require("../utils/packageTerm");
const V_COLS = COLS.PACKAGE_TERM;
const R_COLS = COLS.TERM_DESCRIPTION_REVISION;
const VP_COLS = COLS.TERM_PRICE;
const SC_COLS = COLS.SUPPLIER_COST;
const P_COLS = COLS.PRODUCT;
const G = COLS.PRODUCT_PACKAGE;

const formatPricingRow = (r) => {
  const retailPrice = parseFloat(r.retail_price || 0);
  const ctvPrice = parseFloat(r.ctv_price || 0);
  const studentPrice = parseFloat(r.student_price || 0);
  const promoPrice = parseFloat(r.promo_price || 0);
  const basePrice = parseFloat(r.base_price || 0);
  const supplierMinCost =
    r.supplier_min_cost !== null && r.supplier_min_cost !== undefined
      ? parseFloat(r.supplier_min_cost)
      : 0;
  const costPrice = supplierMinCost > 0 ? supplierMinCost : (basePrice > 0 ? basePrice : 0);

  let minProfitAmount = 0;
  let maxProfitAmount = 0;
  let minMarginPct = 0;
  let maxMarginPct = 0;

  if (costPrice > 0) {
    minProfitAmount = ctvPrice > 0 ? ctvPrice - costPrice : 0;
    maxProfitAmount = retailPrice > 0 ? retailPrice - costPrice : 0;
    minMarginPct = ctvPrice > 0 ? ((ctvPrice - costPrice) / ctvPrice) * 100 : 0;
    maxMarginPct = retailPrice > 0 ? ((retailPrice - costPrice) / retailPrice) * 100 : 0;
  } else {
    // Khi chưa có giá vốn NCC và base_price = 0, fallback theo margin_ratio định sẵn
    const ctvRatio =
      r.ctv_margin_ratio !== null && r.ctv_margin_ratio !== undefined
        ? parseFloat(r.ctv_margin_ratio)
        : null;
    const retailRatio =
      r.retail_margin_ratio !== null && r.retail_margin_ratio !== undefined
        ? parseFloat(r.retail_margin_ratio)
        : null;

    if (ctvRatio !== null) {
      minMarginPct = ctvRatio * 100;
    } else if (ctvPrice > 0 && retailPrice > 0) {
      minMarginPct = ((retailPrice - ctvPrice) / retailPrice) * 100;
    }

    if (retailRatio !== null) {
      maxMarginPct = retailRatio * 100;
    } else {
      maxMarginPct = minMarginPct;
    }

    minProfitAmount = ctvPrice > 0 ? ctvPrice * (minMarginPct / 100) : 0;
    maxProfitAmount = retailPrice > 0 ? retailPrice * (maxMarginPct / 100) : 0;
  }

  let marginStr = "0.0%";
  if (minMarginPct !== 0 || maxMarginPct !== 0) {
    if (Math.abs(minMarginPct - maxMarginPct) < 0.1) {
      marginStr = `${minMarginPct.toFixed(1)}%`;
    } else {
      marginStr = `${minMarginPct.toFixed(1)}% - ${maxMarginPct.toFixed(1)}%`;
    }
  }

  const productId = r.product_id ? Number(r.product_id) : null;
  const sanPham = r.san_pham || r.package_product || "N/A";
  const packageProduct = r.package_product || "";
  const parentPackageName = r.parent_package_name || "";
  const durationInfo = formatTermDuration(r.duration_value, r.duration_unit);
  const groupKey = `pkg:${r.package_id}`;

  return {
    id: Number(r.id),
    product_id: productId,
    package_id: Number(r.package_id),
    package_name: r.package_name,
    duration_value: Number(r.duration_value),
    duration_unit: r.duration_unit,
    san_pham: sanPham,
    package_product: packageProduct,
    parent_package_name: parentPackageName,
    group_key: groupKey,
    group_label: r.package_name,
    group_prefix: r.package_name,
    duration_label: durationInfo.duration,
    duration_tag: durationInfo.durationTag,
    duration_months: durationInfo.durationMonths,
    duration_suffix: "",
    suffix_location: null,
    category: r.category || "Khác",
    description: r.description || "",
    editorial_status: r.editorial_status,
    editorial_version: r.editorial_version,
    editorial_updated_at: r.editorial_updated_at,
    published_at: r.published_at,
    published_version: r.published_version,
    image_url: r.image_url || null,
    base_price: basePrice,
    cost_price: costPrice,
    retail_price: retailPrice,
    ctv_price: ctvPrice,
    student_price: studentPrice,
    promo_price: promoPrice,
    min_margin_pct: parseFloat(minMarginPct.toFixed(1)),
    max_margin_pct: parseFloat(maxMarginPct.toFixed(1)),
    min_profit_amount: Math.round(minProfitAmount),
    max_profit_amount: Math.round(maxProfitAmount),
    margin: marginStr,
    count: parseInt(r.count || 0, 10),
    is_active: Boolean(r.is_active),
    updated_at: r.updated_at,
  };
};

/**
 * Service lấy danh sách giá sản phẩm (Bảng giá Niêm yết)
 * Bao gồm Giá Gốc, Giá Bán Lẻ, Giá CTV, Giá Sinh Viên, Giá Khuyến Mãi & % Lợi Nhuận
 */
const getProductPrices = async ({
  page = 1, limit = 15, search = "", activeOnly = false, status = "all", editorialStatus = "all", category, grouped = false,
} = {}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(1000, parseInt(limit, 10) || 15));
  const offset = (pageNum - 1) * limitNum;

  let whereClause = "WHERE 1=1";
  const params = [];

  // Lọc theo trạng thái hoạt động (Tabs: all | active | inactive)
  if (activeOnly || status === "active") {
    whereClause += ` AND v.${V_COLS.IS_ACTIVE} = true`;
    if (activeOnly) whereClause += ` AND pkg.${G.IS_ACTIVE} = true AND COALESCE(p.${P_COLS.IS_ACTIVE}, true) = true`;
  } else if (status === "inactive") {
    whereClause += ` AND (v.${V_COLS.IS_ACTIVE} = false OR v.${V_COLS.IS_ACTIVE} IS NULL)`;
  }

  if (editorialStatus === "unstarted") {
    whereClause += ` AND v.${V_COLS.EDITORIAL_STATUS} IS NULL`;
  } else if (["draft", "in_review", "changes_requested", "published"].includes(editorialStatus)) {
    whereClause += ` AND v.${V_COLS.EDITORIAL_STATUS} = ?`;
    params.push(editorialStatus);
  }

  if (search && search.trim()) {
    whereClause += ` AND (${termLabelSql()} ILIKE ? OR REPLACE(${termLabelSql()}, '_', ' ') ILIKE ? OR pkg.${COLS.PRODUCT_PACKAGE.NAME} ILIKE ? OR p.${P_COLS.PACKAGE_NAME} ILIKE ? OR pkg.${G.NAME} ILIKE ?)`;
    const term = `%${search.trim()}%`;
    params.push(term, term, term, term, term);
  }

  if (typeof category === "string" && category.trim()) {
    whereClause += ` AND COALESCE(NULLIF(BTRIM(p.${P_COLS.CATEGORY}), ''), 'Khác') = ?`;
    params.push(category.trim());
  }

  const baseFromSql = `
    FROM ${TABLES.PACKAGE_TERM} v
    JOIN ${TABLES.PRODUCT_PACKAGE} pkg ON pkg.${COLS.PRODUCT_PACKAGE.ID} = v.${V_COLS.PACKAGE_ID}
    LEFT JOIN ${TABLES.PRODUCT} p ON p.${P_COLS.ID} = pkg.${COLS.PRODUCT_PACKAGE.PRODUCT_ID}
  `;

  const selectSql = `
    SELECT
      v.${V_COLS.ID},
      pkg.${COLS.PRODUCT_PACKAGE.PRODUCT_ID} AS product_id,
      v.${V_COLS.PACKAGE_ID} AS package_id, pkg.${G.NAME} AS package_name,
      v.${V_COLS.DURATION_VALUE} AS duration_value, v.${V_COLS.DURATION_UNIT} AS duration_unit,
      ${termLabelSql()} AS san_pham,
      pkg.${G.NAME} AS package_product,
      v.${V_COLS.DESCRIPTION} AS description,
      v.${V_COLS.EDITORIAL_STATUS} AS editorial_status,
      v.${V_COLS.EDITORIAL_VERSION} AS editorial_version,
      COALESCE(v.${V_COLS.DESCRIPTION_PUBLISHED_VERSION},
        CASE WHEN NULLIF(BTRIM(v.${V_COLS.DESCRIPTION}), '') IS NOT NULL THEN 0 END
      ) AS published_version,
      draft_revision.${R_COLS.CREATED_AT} AS editorial_updated_at,
      published_revision.${R_COLS.CREATED_AT} AS published_at,
      p.${P_COLS.PACKAGE_NAME} AS parent_package_name,
      p.${P_COLS.CATEGORY} AS category,
      COALESCE(NULLIF(BTRIM(v.${V_COLS.IMAGE_URL}), ''), NULLIF(BTRIM(p.${P_COLS.IMAGE_URL}), '')) AS image_url,
      v.${V_COLS.BASE_PRICE},
      v.${V_COLS.IS_ACTIVE},
      COALESCE(p_retail.${VP_COLS.PRICE}, v.${V_COLS.BASE_PRICE}, 0) AS retail_price,
      COALESCE(p_ctv.${VP_COLS.PRICE}, 0) AS ctv_price,
      COALESCE(p_student.${VP_COLS.PRICE}, 0) AS student_price,
      COALESCE(p_promo.${VP_COLS.PRICE}, 0) AS promo_price,
      p_retail.${VP_COLS.MARGIN_RATIO} AS retail_margin_ratio,
      p_ctv.${VP_COLS.MARGIN_RATIO} AS ctv_margin_ratio,
      sc.min_cost AS supplier_min_cost,
      COALESCE(v.${V_COLS.COUNT}, 0) AS count,
      v.${V_COLS.UPDATED_AT}
    ${baseFromSql}
    LEFT JOIN ${TABLES.TERM_DESCRIPTION_REVISION} draft_revision
      ON draft_revision.${R_COLS.PACKAGE_TERM_ID} = v.${V_COLS.ID}
      AND draft_revision.${R_COLS.VERSION} = v.${V_COLS.EDITORIAL_VERSION}
      AND v.${V_COLS.EDITORIAL_VERSION} > 0
    LEFT JOIN ${TABLES.TERM_DESCRIPTION_REVISION} published_revision
      ON published_revision.${R_COLS.PACKAGE_TERM_ID} = v.${V_COLS.ID}
      AND published_revision.${R_COLS.VERSION} = v.${V_COLS.DESCRIPTION_PUBLISHED_VERSION}
    LEFT JOIN ${TABLES.TERM_PRICE} p_retail ON p_retail.${VP_COLS.PACKAGE_TERM_ID} = v.${V_COLS.ID} AND p_retail.${VP_COLS.TIER_ID} = 2
    LEFT JOIN ${TABLES.TERM_PRICE} p_ctv ON p_ctv.${VP_COLS.PACKAGE_TERM_ID} = v.${V_COLS.ID} AND p_ctv.${VP_COLS.TIER_ID} = 1
    LEFT JOIN ${TABLES.TERM_PRICE} p_student ON p_student.${VP_COLS.PACKAGE_TERM_ID} = v.${V_COLS.ID} AND p_student.${VP_COLS.TIER_ID} = 4
    LEFT JOIN ${TABLES.TERM_PRICE} p_promo ON p_promo.${VP_COLS.PACKAGE_TERM_ID} = v.${V_COLS.ID} AND p_promo.${VP_COLS.TIER_ID} = 3
    LEFT JOIN LATERAL (
      SELECT MIN(${SC_COLS.PRICE}) AS min_cost
      FROM ${TABLES.SUPPLIER_COST}
      WHERE ${SC_COLS.PACKAGE_TERM_ID} = v.${V_COLS.ID} AND ${SC_COLS.PRICE} > 0
    ) sc ON true
    ${whereClause}
  `;

  const statsSql = `
    SELECT
      COUNT(*) AS total_count,
      COUNT(*) FILTER (WHERE ${V_COLS.IS_ACTIVE} = true) AS active_count,
      COUNT(*) FILTER (WHERE ${V_COLS.IS_ACTIVE} = false OR ${V_COLS.IS_ACTIVE} IS NULL) AS inactive_count
    FROM ${TABLES.PACKAGE_TERM}
  `;

  if (grouped) {
    const groupedSql = `${selectSql} ORDER BY COALESCE(p.${P_COLS.PACKAGE_NAME}, ${termLabelSql()}) ASC, ${termLabelSql()} ASC`;
    const [statsRes, dataRes] = await Promise.all([
      db.raw(statsSql),
      db.raw(groupedSql, params),
    ]);

    const counts = {
      total: parseInt(statsRes.rows[0]?.total_count || 0, 10),
      active: parseInt(statsRes.rows[0]?.active_count || 0, 10),
      inactive: parseInt(statsRes.rows[0]?.inactive_count || 0, 10),
    };

    const allItems = (dataRes.rows || []).map(formatPricingRow);
    const groupMap = new Map();
    for (const item of allItems) {
      if (!groupMap.has(item.group_key)) {
        groupMap.set(item.group_key, {
          group_key: item.group_key,
          group_label: item.group_label,
          hasActive: false,
          activeCount: 0,
          variants: [],
        });
      }
      const grp = groupMap.get(item.group_key);
      if (item.is_active) {
        grp.hasActive = true;
        grp.activeCount += 1;
      }
      grp.variants.push(item);
    }

    const groups = Array.from(groupMap.values());
    for (const grp of groups) {
      grp.variants.sort((a, b) => {
        const unitDiff = a.duration_unit.localeCompare(b.duration_unit);
        if (unitDiff) return unitDiff;
        const durA = a.duration_value;
        const durB = b.duration_value;
        if (durA !== durB) return durA - durB;
        return a.san_pham.localeCompare(b.san_pham, "vi");
      });
    }

    groups.sort((a, b) => {
      if (a.activeCount !== b.activeCount) return b.activeCount - a.activeCount;
      const labelDiff = a.group_label.localeCompare(b.group_label, "vi");
      if (labelDiff !== 0) return labelDiff;
      return a.group_key.localeCompare(b.group_key, "vi");
    });

    const productMap = new Map();
    for (const grp of groups) {
      const firstVar = grp.variants[0];
      const productId = firstVar?.product_id ? Number(firstVar.product_id) : null;
      const productKey = productId ? `p:${productId}` : `u:${grp.group_key}`;
      const productLabel = String(firstVar?.parent_package_name || grp.group_label || "Khác").trim();

      if (!productMap.has(productKey)) {
        productMap.set(productKey, {
          productKey,
          productId,
          productLabel,
          hasActive: false,
          groups: [],
        });
      }
      const bucket = productMap.get(productKey);
      if (grp.hasActive) bucket.hasActive = true;
      bucket.groups.push(grp);
    }

    const productBuckets = Array.from(productMap.values()).sort((a, b) => {
      if (a.hasActive !== b.hasActive) return a.hasActive ? -1 : 1;
      const labelDiff = a.productLabel.localeCompare(b.productLabel, "vi");
      if (labelDiff !== 0) return labelDiff;
      return a.productKey.localeCompare(b.productKey, "vi");
    });

    const total = productBuckets.length;
    const totalPages = Math.ceil(total / limitNum) || 1;
    const pagedBuckets = productBuckets.slice(offset, offset + limitNum);
    const formattedData = pagedBuckets.flatMap((bucket) =>
      bucket.groups.flatMap((g) => g.variants)
    );

    return {
      data: formattedData,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages,
        totalGroups: groups.length,
        totalVariants: allItems.length,
      },
      counts,
    };
  }

  const countSql = `
    SELECT COUNT(*) AS total
    ${baseFromSql}
    ${whereClause}
  `;
  const dataSql = `
    ${selectSql}
    ORDER BY v.${V_COLS.IS_ACTIVE} DESC, COALESCE(p.${P_COLS.PACKAGE_NAME}, ${termLabelSql()}) ASC, ${termLabelSql()} ASC
    LIMIT ? OFFSET ?
  `;

  const [countRes, statsRes, dataRes] = await Promise.all([
    db.raw(countSql, params),
    db.raw(statsSql),
    db.raw(dataSql, [...params, limitNum, offset]),
  ]);

  const total = parseInt(countRes.rows[0]?.total || 0, 10);
  const totalPages = Math.ceil(total / limitNum) || 1;
  const counts = {
    total: parseInt(statsRes.rows[0]?.total_count || 0, 10),
    active: parseInt(statsRes.rows[0]?.active_count || 0, 10),
    inactive: parseInt(statsRes.rows[0]?.inactive_count || 0, 10),
  };

  const formattedData = (dataRes.rows || []).map(formatPricingRow);

  return {
    data: formattedData,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages,
    },
    counts,
  };
};

/**
 * Lấy danh sách Nhà Cung Cấp (NCC) và giá nhập cho 1 biến thể sản phẩm
 */

module.exports = { getProductPrices };
