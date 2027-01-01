export type PricingStatusTab = "all" | "active" | "inactive";

export interface PricingCounts {
  total: number;
  active: number;
  inactive: number;
}

export const PRODUCT_CATEGORIES = [
  "AI & Trợ lý",
  "Thiết kế & Đồ họa",
  "Video & Âm thanh",
  "Giải trí & Streaming",
  "Học tập & Văn phòng",
  "Bảo mật & Tiện ích",
  "Khác",
] as const;

export interface PricingItem {
  id: number;
  product_id?: number | null;
  package_id?: number | null;
  package_name?: string;
  duration_value?: number;
  duration_unit?: "day" | "month";
  san_pham: string;
  package_product: string;
  parent_package_name?: string;
  group_key?: string;
  group_label?: string;
  group_prefix?: string;
  duration_label?: string;
  duration_tag?: string;
  duration_months?: number | null;
  duration_suffix?: string;
  suffix_location?: "display" | "variant" | null;
  category?: string;
  description?: string;
  editorial_status?: string | null;
  image_url?: string | null;
  base_price: number;
  cost_price?: number;
  retail_price: number;
  ctv_price: number;
  student_price: number;
  promo_price: number;
  min_margin_pct?: number;
  max_margin_pct?: number;
  min_profit_amount?: number;
  max_profit_amount?: number;
  margin: string;
  count?: number;
  is_active: boolean;
  updated_at: string;
}

export interface PricingGroup {
  groupKey: string;
  packageId: number;
  groupLabel: string;
  groupPrefix: string;
  productId: number | null;
  parentPackageName: string;
  category: string;
  variants: PricingItem[];
  totalOrders: number;
  activeCount: number;
  minCtvPrice: number;
  minRetailPrice: number;
  minStudentPrice: number;
  minPromoPrice: number;
  minMarginPct: number;
  maxMarginPct: number;
  minProfitAmount: number;
  maxProfitAmount: number;
  existingMonths: number[];
}

export interface PricingProductGroup {
  productKey: string;
  productId: number | null;
  productName: string;
  category: string;
  groups: PricingGroup[];
  totalVariants: number;
  activeCount: number;
  totalOrders: number;
  minCtvPrice: number;
  minRetailPrice: number;
  minStudentPrice: number;
  minPromoPrice: number;
  minMarginPct: number;
  maxMarginPct: number;
  minProfitAmount: number;
  maxProfitAmount: number;
}

export interface QuickAddVariantPayload {
  group: PricingGroup;
  duration_value: number;
  duration_unit: "day" | "month";
  base_price: number;
  ctv_price: number;
  retail_price: number;
  student_price: number;
  promo_price: number;
}

export interface SupplierCostItem {
  id: number;
  product_variant_id: number;
  supplier_id: number;
  price: number;
  supplier_name: string;
  number_bank?: string;
}

export interface Supplier {
  id: number;
  supplier_name: string;
  number_bank?: string;
}

export interface CatalogProductOption {
  id: number;
  name: string;
  category?: string;
  is_active?: boolean;
}

export interface ProductFormData {
  product_id?: number | null;
  package_id?: number | null;
  package_name?: string;
  duration_value?: number;
  duration_unit?: "day" | "month";
  product_name: string;
  category?: string;
  description?: string;
  supplier_id?: number;
  supplier_price?: number;
  base_price: number;
  retail_price: number;
  ctv_price: number;
  student_price: number;
  promo_price: number;
  is_active?: boolean;
}

export interface EditingSupplierCostState {
  productId: number;
  supplierCostId: number;
  supplierName: string;
  price: number;
  originalPrice?: number;
}
