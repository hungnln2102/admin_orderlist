import { PricingItem, PricingGroup, PricingProductGroup } from "../types";

export function resolveVariantDuration(item: PricingItem) {
  const value = item.duration_value || 0;
  const month = item.duration_unit === "month";
  return {
    durationLabel: `${value} ${month ? "tháng" : "ngày"}`,
    durationTag: `${value}${month ? "T" : "N"}`,
    durationMonths: month ? value : null,
    suffix: "", prefix: item.package_name || "", variantGroup: `pkg:${item.package_id}`,
    groupLabel: item.package_name || "", suffixLocation: null,
  };
}

function comparePricingGroupsByActiveCount(a: PricingGroup, b: PricingGroup): number {
  if (a.activeCount !== b.activeCount) {
    return b.activeCount - a.activeCount;
  }
  const labelDiff = a.groupLabel.localeCompare(b.groupLabel, "vi");
  if (labelDiff !== 0) return labelDiff;
  return a.groupKey.localeCompare(b.groupKey, "vi");
}

/**
 * Gom các PricingItem thành danh sách nhóm theo Product + tiền tố biến thể,
 * ưu tiên nhóm có nhiều biến thể đang active lên trước rồi sắp theo tên A-Z,
 * các mốc thời hạn trong từng nhóm sắp tăng dần.
 */
export function buildPricingGroups(items: PricingItem[]): PricingGroup[] {
  const map = new Map<string, PricingGroup>();

  for (const rawItem of items) {
    const parsed = resolveVariantDuration(rawItem);
    const enriched: PricingItem = {
      ...rawItem,
      group_prefix: rawItem.group_prefix || parsed.prefix,
      group_label: rawItem.group_label || parsed.groupLabel,
      duration_label: rawItem.duration_label ?? parsed.durationLabel,
      duration_tag: rawItem.duration_tag ?? parsed.durationTag,
      duration_months: rawItem.duration_months ?? parsed.durationMonths,
      duration_suffix: rawItem.duration_suffix ?? parsed.suffix,
      suffix_location: rawItem.suffix_location ?? parsed.suffixLocation,
    };

    const key =
      rawItem.group_key ||
      `pkg:${rawItem.package_id}`;

    let group = map.get(key);
    if (!group) {
      group = {
        groupKey: key,
        packageId: Number(rawItem.package_id),
        groupLabel: enriched.group_label || enriched.san_pham,
        groupPrefix: enriched.group_prefix || enriched.san_pham,
        productId: enriched.product_id ?? null,
        parentPackageName: enriched.parent_package_name || enriched.group_label || "",
        category: enriched.category || "Khác",
        variants: [],
        totalOrders: 0,
        activeCount: 0,
        minCtvPrice: 0,
        minRetailPrice: 0,
        minStudentPrice: 0,
        minPromoPrice: 0,
        minMarginPct: 0,
        maxMarginPct: 0,
        minProfitAmount: 0,
        maxProfitAmount: 0,
        existingMonths: [],
      };
      map.set(key, group);
    }

    group.variants.push(enriched);
  }

  const groups = Array.from(map.values());
  for (const grp of groups) {
    grp.variants.sort((a, b) => {
      const unitDiff = (a.duration_unit || "").localeCompare(b.duration_unit || "");
      if (unitDiff) return unitDiff;
      const durA = a.duration_value || 0;
      const durB = b.duration_value || 0;
      if (durA !== durB) return durA - durB;
      return a.san_pham.localeCompare(b.san_pham, "vi");
    });

    grp.totalOrders = grp.variants.reduce((acc, v) => acc + Number(v.count || 0), 0);
    grp.activeCount = grp.variants.filter((v) => v.is_active).length;

    const ctvList = grp.variants.map((v) => Number(v.ctv_price || 0)).filter((p) => p > 0);
    const retailList = grp.variants.map((v) => Number(v.retail_price || 0)).filter((p) => p > 0);
    const studentList = grp.variants.map((v) => Number(v.student_price || 0)).filter((p) => p > 0);
    const promoList = grp.variants.map((v) => Number(v.promo_price || 0)).filter((p) => p > 0);
    grp.minCtvPrice = ctvList.length ? Math.min(...ctvList) : 0;
    grp.minRetailPrice = retailList.length ? Math.min(...retailList) : 0;
    grp.minStudentPrice = studentList.length ? Math.min(...studentList) : 0;
    grp.minPromoPrice = promoList.length ? Math.min(...promoList) : 0;

    const minPcts = grp.variants.map((v) => Number(v.min_margin_pct ?? 0));
    const maxPcts = grp.variants.map((v) => Number(v.max_margin_pct ?? 0));
    grp.minMarginPct = minPcts.length ? Math.min(...minPcts) : 0;
    grp.maxMarginPct = maxPcts.length ? Math.max(...maxPcts) : 0;

    const minProfits = grp.variants.map((v) => Number(v.min_profit_amount ?? 0)).filter((p) => p > 0);
    const maxProfits = grp.variants.map((v) => Number(v.max_profit_amount ?? 0)).filter((p) => p > 0);
    grp.minProfitAmount = minProfits.length ? Math.min(...minProfits) : 0;
    grp.maxProfitAmount = maxProfits.length ? Math.max(...maxProfits) : 0;

    grp.existingMonths = grp.variants
      .map((v) => v.duration_months)
      .filter((m): m is number => typeof m === "number" && Number.isInteger(m) && m > 0);
  }

  groups.sort(comparePricingGroupsByActiveCount);
  return groups;
}

/**
 * Gom danh sách PricingItem thành cây 3 cấp cho Bảng giá:
 * Product chính -> Nhóm Variant -> Các mốc biến thể tháng.
 */
export function buildPricingProductHierarchy(items: PricingItem[]): PricingProductGroup[] {
  const variantGroups = buildPricingGroups(items);
  const productMap = new Map<string, PricingProductGroup>();

  for (const grp of variantGroups) {
    const productKey = grp.productId ? `p:${grp.productId}` : `u:${grp.groupKey}`;
    let productGroup = productMap.get(productKey);
    if (!productGroup) {
      productGroup = {
        productKey,
        productId: grp.productId,
        productName: grp.parentPackageName || grp.groupLabel || "Khác",
        category: grp.category || "Khác",
        groups: [],
        totalVariants: 0,
        activeCount: 0,
        totalOrders: 0,
        minCtvPrice: 0,
        minRetailPrice: 0,
        minStudentPrice: 0,
        minPromoPrice: 0,
        minMarginPct: 0,
        maxMarginPct: 0,
        minProfitAmount: 0,
        maxProfitAmount: 0,
      };
      productMap.set(productKey, productGroup);
    }
    productGroup.groups.push(grp);
  }

  const products = Array.from(productMap.values());
  for (const prod of products) {
    prod.groups.sort(comparePricingGroupsByActiveCount);
    const allVariants = prod.groups.flatMap((g) => g.variants);
    prod.totalVariants = allVariants.length;
    prod.activeCount = allVariants.filter((v) => v.is_active).length;
    prod.totalOrders = allVariants.reduce((acc, v) => acc + Number(v.count || 0), 0);

    const ctvList = allVariants.map((v) => Number(v.ctv_price || 0)).filter((p) => p > 0);
    const retailList = allVariants.map((v) => Number(v.retail_price || 0)).filter((p) => p > 0);
    const studentList = allVariants.map((v) => Number(v.student_price || 0)).filter((p) => p > 0);
    const promoList = allVariants.map((v) => Number(v.promo_price || 0)).filter((p) => p > 0);
    prod.minCtvPrice = ctvList.length ? Math.min(...ctvList) : 0;
    prod.minRetailPrice = retailList.length ? Math.min(...retailList) : 0;
    prod.minStudentPrice = studentList.length ? Math.min(...studentList) : 0;
    prod.minPromoPrice = promoList.length ? Math.min(...promoList) : 0;

    const minPcts = allVariants.map((v) => Number(v.min_margin_pct ?? 0));
    const maxPcts = allVariants.map((v) => Number(v.max_margin_pct ?? 0));
    prod.minMarginPct = minPcts.length ? Math.min(...minPcts) : 0;
    prod.maxMarginPct = maxPcts.length ? Math.max(...maxPcts) : 0;

    const minProfits = allVariants.map((v) => Number(v.min_profit_amount ?? 0)).filter((p) => p > 0);
    const maxProfits = allVariants.map((v) => Number(v.max_profit_amount ?? 0)).filter((p) => p > 0);
    prod.minProfitAmount = minProfits.length ? Math.min(...minProfits) : 0;
    prod.maxProfitAmount = maxProfits.length ? Math.max(...maxProfits) : 0;
  }

  return products;
}

/**
 * Tự động ghép variant_name và display_name theo đúng quy ước các biến thể cùng nhóm.
 */
