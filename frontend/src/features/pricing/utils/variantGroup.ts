import { PricingGroup, PricingItem } from "../types";
import { formatAutoDisplayName } from "./displayName";

const DURATION_SUFFIX_REGEX = /--(\d+)\s*([dmy])$/i;

interface ParsedDuration {
  durationLabel: string;
  durationTag: string;
  durationMonths: number | null;
  suffix: string;
  prefix: string;
  variantGroup: string;
  groupLabel: string;
  suffixLocation: "display" | "variant" | null;
}

function formatUnit(amount: number, unit: string) {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { durationLabel: "", durationTag: "", durationMonths: null };
  }
  if (unit === "m") {
    return { durationLabel: `${amount} tháng`, durationTag: `${amount}T`, durationMonths: amount };
  }
  if (unit === "y") {
    const months = amount * 12;
    return { durationLabel: `${months} tháng`, durationTag: `${months}T`, durationMonths: months };
  }
  if (unit === "d") {
    return {
      durationLabel: `${amount} ngày`,
      durationTag: `${amount}N`,
      durationMonths: Number((amount / 30).toFixed(4)),
    };
  }
  return { durationLabel: "", durationTag: "", durationMonths: null };
}

function formatLabelFromPrefix(prefix: string): string {
  const cleaned = prefix.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  return cleaned
    .split(" ")
    .map((w) => (/[A-Z]/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/**
 * Phân giải hậu tố --xm/--xd/--xy từ item khi backend chưa đính kèm sẵn hoặc dùng ở client.
 */
export function resolveVariantDuration(item: PricingItem): ParsedDuration {
  const rawDisplay = String(item.san_pham || "").trim();
  const rawVariant = String(item.package_product || "").trim();
  const rawParent = String(item.parent_package_name || "").trim();

  if (item.group_prefix && item.duration_tag !== undefined) {
    return {
      durationLabel: item.duration_label || "",
      durationTag: item.duration_tag || "",
      durationMonths: item.duration_months ?? null,
      suffix: item.duration_suffix || "",
      prefix: item.group_prefix,
      variantGroup: item.group_prefix.toLowerCase(),
      groupLabel: item.group_label || rawParent || rawDisplay,
      suffixLocation: item.suffix_location ?? null,
    };
  }

  const displayMatch = rawDisplay.match(DURATION_SUFFIX_REGEX);
  const variantMatch = rawVariant.match(DURATION_SUFFIX_REGEX);

  let durationLabel = "";
  let durationTag = "";
  let durationMonths: number | null = null;
  let suffix = "";
  let prefix = rawDisplay || rawVariant;
  let suffixLocation: "display" | "variant" | null = null;

  if (displayMatch) {
    ({ durationLabel, durationTag, durationMonths } = formatUnit(
      Number(displayMatch[1]),
      displayMatch[2].toLowerCase()
    ));
    suffix = displayMatch[0];
    prefix = rawDisplay.slice(0, displayMatch.index).trim();
    suffixLocation = "display";
  } else if (variantMatch) {
    ({ durationLabel, durationTag, durationMonths } = formatUnit(
      Number(variantMatch[1]),
      variantMatch[2].toLowerCase()
    ));
    suffix = variantMatch[0];
    prefix = rawVariant.slice(0, variantMatch.index).trim();
    suffixLocation = "variant";
  }

  const variantGroup = (prefix || rawVariant || rawDisplay).toLowerCase();
  const groupLabel =
    rawVariant && !DURATION_SUFFIX_REGEX.test(rawVariant)
      ? rawVariant
      : formatLabelFromPrefix(prefix) || rawParent || rawDisplay;

  return {
    durationLabel,
    durationTag,
    durationMonths,
    suffix,
    prefix: prefix || rawVariant || rawDisplay,
    variantGroup,
    groupLabel,
    suffixLocation,
  };
}

/**
 * Gom các PricingItem thành danh sách nhóm theo Product + tiền tố biến thể,
 * giữ nguyên thứ tự nhóm và sắp xếp các mốc thời hạn tăng dần trong từng nhóm.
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
      `${rawItem.product_id ? `p:${rawItem.product_id}` : "p:0"}::${parsed.variantGroup}`;

    let group = map.get(key);
    if (!group) {
      group = {
        groupKey: key,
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
      const durA = a.duration_months ?? Number.MAX_SAFE_INTEGER;
      const durB = b.duration_months ?? Number.MAX_SAFE_INTEGER;
      if (durA !== durB) return durA - durB;
      return a.san_pham.localeCompare(b.san_pham, "vi");
    });

    grp.totalOrders = grp.variants.reduce((acc, v) => acc + Number(v.count || 0), 0);
    grp.activeCount = grp.variants.filter((v) => v.is_active).length;

    const ctvList = grp.variants.map((v) => Number(v.ctv_price || 0)).filter((p) => p > 0);
    const retailList = grp.variants.map((v) => Number(v.retail_price || 0)).filter((p) => p > 0);
    grp.minCtvPrice = ctvList.length ? Math.min(...ctvList) : 0;
    grp.minRetailPrice = retailList.length ? Math.min(...retailList) : 0;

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

  return groups;
}

/**
 * Tự động ghép variant_name và display_name theo đúng quy ước các biến thể cùng nhóm.
 */
export function composeVariantNamesForGroup(
  group: PricingGroup,
  months: number
): { variant_name: string; display_name: string } {
  const cleanPrefix = (group.groupPrefix || group.groupLabel || "Product")
    .trim()
    .replace(/\s+/g, "_");
  const codeWithSuffix = `${cleanPrefix}--${months}m`;

  const siblingDisplayStyle = group.variants.find((v) => v.suffix_location === "display");
  if (siblingDisplayStyle) {
    const cleanPackageLabel =
      siblingDisplayStyle.package_product &&
      !DURATION_SUFFIX_REGEX.test(siblingDisplayStyle.package_product)
        ? siblingDisplayStyle.package_product
        : group.groupLabel;
    return {
      variant_name: cleanPackageLabel || codeWithSuffix,
      display_name: codeWithSuffix,
    };
  }

  const siblingVariantStyle = group.variants.find((v) => v.suffix_location === "variant");
  if (siblingVariantStyle) {
    const autoName = formatAutoDisplayName(
      group.parentPackageName || group.groupLabel,
      codeWithSuffix
    );
    return {
      variant_name: codeWithSuffix,
      display_name: autoName || `${group.groupLabel} ${months} Tháng`,
    };
  }

  // Mặc định chuẩn mới: lưu --xm ở display_name hoặc variant_name đồng nhất với bảng giá
  return {
    variant_name: group.groupLabel || cleanPrefix,
    display_name: codeWithSuffix,
  };
}
