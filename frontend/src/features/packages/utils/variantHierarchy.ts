import { PackageVariantConfigRow } from "../components/PackageVariantEditModal";

const DURATION_SUFFIX_REGEX = /--(\d+)\s*([dmy])$/i;
const VI_DURATION_SUFFIX_REGEX = /(?:\s*[·•\-–—]\s*|\s+)(\d+)\s*(tháng|năm|ngày)\s*$/i;

export type StorageKind = "configured" | "missing" | "unmanaged";

export interface DurationConfigItem {
  row: PackageVariantConfigRow;
  durationTag: string;
  durationLabel: string;
  sortMonths: number;
  storageKind: StorageKind;
}

export interface VariantGroupNode {
  groupKey: string;
  groupPrefix: string;
  groupLabel: string;
  categories: string[];
  items: DurationConfigItem[];
  totalOrders: number;
  configuredCount: number;
  missingCount: number;
  unmanagedCount: number;
}

export interface ProductHierarchyNode {
  productKey: string;
  productName: string;
  variantGroups: VariantGroupNode[];
  categories: string[];
  totalItems: number;
  totalOrders: number;
  configuredCount: number;
  missingCount: number;
  unmanagedCount: number;
}

export function getStorageKind(row: PackageVariantConfigRow): StorageKind {
  if (row.capacityGb != null) return "configured";
  return row.requiresStorage ? "missing" : "unmanaged";
}

function formatDurationUnit(amount: number, unit: string) {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { durationTag: "", durationLabel: "", sortMonths: Number.MAX_SAFE_INTEGER };
  }
  if (unit === "m") {
    return { durationTag: `${amount}T`, durationLabel: `${amount} tháng`, sortMonths: amount };
  }
  if (unit === "y") {
    const months = amount * 12;
    return { durationTag: `${months}T`, durationLabel: `${months} tháng`, sortMonths: months };
  }
  if (unit === "d") {
    return {
      durationTag: `${amount}N`,
      durationLabel: `${amount} ngày`,
      sortMonths: Number((amount / 30).toFixed(4)),
    };
  }
  return { durationTag: "", durationLabel: "", sortMonths: Number.MAX_SAFE_INTEGER };
}

function mapViUnitToCode(unit: string): string {
  const normalized = unit.toLowerCase();
  if (normalized === "tháng") return "m";
  if (normalized === "năm") return "y";
  if (normalized === "ngày") return "d";
  return "";
}

function matchDurationSuffix(value: string): { prefix: string; durationTag: string; durationLabel: string; sortMonths: number } | null {
  const codeMatch = value.match(DURATION_SUFFIX_REGEX);
  if (codeMatch) {
    const unitInfo = formatDurationUnit(Number(codeMatch[1]), codeMatch[2].toLowerCase());
    const prefix = value.slice(0, codeMatch.index).trim() || value;
    return { ...unitInfo, prefix };
  }

  const viMatch = value.match(VI_DURATION_SUFFIX_REGEX);
  if (viMatch) {
    const unitCode = mapViUnitToCode(viMatch[2]);
    const unitInfo = formatDurationUnit(Number(viMatch[1]), unitCode);
    const prefix = value.slice(0, viMatch.index).trim() || value;
    return { ...unitInfo, prefix };
  }

  return null;
}

function parseVariantDuration(row: PackageVariantConfigRow) {
  const rawDisplay = String(row.displayName || "").trim();
  const rawVariant = String(row.variantName || "").trim();

  const displayParsed = matchDurationSuffix(rawDisplay);
  if (displayParsed) {
    return displayParsed;
  }

  const variantParsed = matchDurationSuffix(rawVariant);
  if (variantParsed) {
    return variantParsed;
  }

  return {
    durationTag: "",
    durationLabel: "",
    sortMonths: Number.MAX_SAFE_INTEGER,
    prefix: rawDisplay || rawVariant || `#${row.variantId}`,
  };
}

/**
 * Gom danh sách ConfigRow thành cây 3 cấp:
 * Product chính -> Nhóm biến thể (tiền tố) -> Các mốc biến thể tháng.
 */
export function buildVariantHierarchy(rows: PackageVariantConfigRow[]): ProductHierarchyNode[] {
  const productMap = new Map<string, ProductHierarchyNode>();
  const groupMapsByProduct = new Map<string, Map<string, VariantGroupNode>>();

  for (const row of rows) {
    const productName = String(row.product || "Khác").trim() || "Khác";
    const productKey = productName.toLowerCase();

    let productNode = productMap.get(productKey);
    let groupMap = groupMapsByProduct.get(productKey);
    if (!productNode || !groupMap) {
      productNode = {
        productKey,
        productName,
        variantGroups: [],
        categories: [],
        totalItems: 0,
        totalOrders: 0,
        configuredCount: 0,
        missingCount: 0,
        unmanagedCount: 0,
      };
      groupMap = new Map<string, VariantGroupNode>();
      productMap.set(productKey, productNode);
      groupMapsByProduct.set(productKey, groupMap);
    }

    const parsed = parseVariantDuration(row);
    const prefixKey = parsed.prefix.toLowerCase();
    const groupKey = `${productKey}::${prefixKey}`;

    let groupNode = groupMap.get(groupKey);
    if (!groupNode) {
      const cleanRawVariant = String(row.variantName || "").trim();
      const hasDurationInRawVariant = Boolean(matchDurationSuffix(cleanRawVariant));
      const groupLabel =
        cleanRawVariant && !hasDurationInRawVariant
          ? cleanRawVariant
          : parsed.prefix;
      groupNode = {
        groupKey,
        groupPrefix: parsed.prefix,
        groupLabel,
        categories: [],
        items: [],
        totalOrders: 0,
        configuredCount: 0,
        missingCount: 0,
        unmanagedCount: 0,
      };
      groupMap.set(groupKey, groupNode);
      productNode.variantGroups.push(groupNode);
    }

    const storageKind = getStorageKind(row);
    const orders = Number(row.affectedOrders || 0);

    groupNode.items.push({
      row,
      durationTag: parsed.durationTag,
      durationLabel: parsed.durationLabel,
      sortMonths: parsed.sortMonths,
      storageKind,
    });
    groupNode.totalOrders += orders;
    if (storageKind === "configured") groupNode.configuredCount += 1;
    else if (storageKind === "missing") groupNode.missingCount += 1;
    else groupNode.unmanagedCount += 1;
    if (row.productName && !groupNode.categories.includes(row.productName)) {
      groupNode.categories.push(row.productName);
    }

    productNode.totalItems += 1;
    productNode.totalOrders += orders;
    if (storageKind === "configured") productNode.configuredCount += 1;
    else if (storageKind === "missing") productNode.missingCount += 1;
    else productNode.unmanagedCount += 1;
    if (row.productName && !productNode.categories.includes(row.productName)) {
      productNode.categories.push(row.productName);
    }
  }

  const products = Array.from(productMap.values()).sort((a, b) =>
    a.productName.localeCompare(b.productName, "vi")
  );

  for (const product of products) {
    product.variantGroups.sort((a, b) => a.groupPrefix.localeCompare(b.groupPrefix, "vi"));
    for (const group of product.variantGroups) {
      group.items.sort((a, b) => {
        if (a.sortMonths !== b.sortMonths) return a.sortMonths - b.sortMonths;
        return (a.row.displayName || a.row.variantName).localeCompare(
          b.row.displayName || b.row.variantName,
          "vi"
        );
      });
    }
  }

  return products;
}
