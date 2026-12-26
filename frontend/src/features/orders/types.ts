import { ORDER_STATUS } from "./constants/orderStatus";
import { ORDER_PREFIX } from "./constants/orderPrefix";
import { parseDateToMidnight } from "./utils/durationUtils";

export interface OrderPaymentSummary {
  payment_price: number;
  paid_amount: number;
  remaining_amount: number;
  base_remaining_amount?: number | null;
  suffix_waived_amount?: number;
  has_partial_payment: boolean;
}

export interface Order extends Partial<OrderPaymentSummary> {
  duration_value?: number;
  duration_unit?: "day" | "month";
  id: number;
  id_order: string;
  order_kind?: "sales" | "purchase";
  order_prefix?: string;
  id_product?: number | string;
  variant_name?: string;
  display_name?: string;
  customer: string;
  contact: string;
  information_order: string;
  slot?: string;
  price: number;
  gross_selling_price?: number;
  cost?: number;
  supply_id?: number | string;
  supplier_name?: string;
  status: string;
  payment_method?: string;
  usdt_amount_usd?: number | null;
  usdt_exchange_rate?: number | null;
  note?: string;
  created_at?: string;
  order_date?: string;
  expired_at?: string;
  days?: number | string;
  refund?: string;
  transaction?: string;
  vietqr_url?: string;
  was_paid?: boolean;
  webhook_amount?: number;
  batch_payment?: { received: number; expected: number };
  bank_info?: {
    bank_name?: string;
    bank_bin?: string;
    account_number?: string;
    account_holder?: string;
    type?: string;
  };
  is_variant_inactive?: boolean;
  can_issue_key?: boolean;
  active_duplicate_order_code?: string | null;
}

export function isPurchaseOrder(order: Pick<Order, "order_kind">): boolean {
  return order.order_kind === "purchase";
}

export type OrderDatasetKey = "active" | "import" | "expired" | "canceled";

export interface OrdersQuery {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  tab?: string;
  includeStats?: boolean;
}

export interface OrdersPageProps {
  initialTab?: OrderDatasetKey;
}

export interface OrderFormData {
  customer: string;
  contact: string;
  information_order: string;
  slot: string;
  id_product: string;
  variant_name?: string;
  display_name?: string;
  supply_id: string;
  supplier_name?: string; // Tên hiển thị NCC
  price: number;
  gross_selling_price: number;
  cost: number;
  status: string;
  payment_method: string;
  note: string;
  days: number;
  order_date: string;
  expired_at: string;
  order_prefix: string;
  save_to_warehouse?: boolean;
  save_to_package?: boolean;
  package_slots?: number;
  package_match_rule?: string;
  storage_account_username?: string;
  storage_total?: string;
  warehouse_password?: string;
  warehouse_backup_email?: string;
  warehouse_two_fa?: string;
  warehouse_otp_type?: string;
  warehouse_variant_tag?: string;
  is_auto_key?: boolean;
  activation_key?: string;
}

export const DEFAULT_FORM_DATA: OrderFormData = {
  customer: "",
  contact: "",
  information_order: "",
  slot: "",
  id_product: "",
  supply_id: "",
  price: 150000,
  gross_selling_price: 150000,
  cost: 0,
  status: ORDER_STATUS.UNPAID,
  payment_method: "bank",
  note: "",
  days: 365,
  order_date: "",
  expired_at: "",
  order_prefix: ORDER_PREFIX.MAVC,
  save_to_warehouse: false,
  save_to_package: false,
  package_slots: 2,
  package_match_rule: "information",
  warehouse_password: "",
  warehouse_backup_email: "",
  warehouse_two_fa: "",
  warehouse_otp_type: "",
  is_auto_key: false,
  activation_key: "",
};

export interface CatalogProduct {
  id: number;
  package_id: number; package_name: string; duration_value: number; duration_unit: "day" | "month";
  san_pham: string;
  package_product: string;
  base_price: number;
  retail_price: number;
  ctv_price: number;
  student_price: number;
  promo_price: number;
  is_active: boolean;
}

export interface CatalogSupplierCost {
  id: number;
  variant_id: number;
  supplier_id: number;
  supplier_name: string;
  ncc_name?: string;
  number_bank?: string;
  price: number;
  gia_nhap?: number;
}

export interface CatalogSupplier {
  id: number;
  supplier_name: string;
  ncc_name?: string;
  number_bank?: string;
}

// Global Helper functions for Orders
export function calculateRemainingDays(order: Order): number {
  if (order.status === ORDER_STATUS.CANCELED)
    return 0;

  if (order.expired_at) {
    const expiry = parseDateToMidnight(order.expired_at);
    if (expiry) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return Math.floor((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    }
  }
  return Number(order.days || 0);
}

export function calculateRemainingValue(order: Order): number {
  const remainingDays = calculateRemainingDays(order);
  if (remainingDays <= 0) return 0;
  const price = Number(order.price || 0);
  const totalDays = Number(order.days || 365);
  if (totalDays <= 0) return 0;
  return Math.max(0, Math.round((price / totalDays) * remainingDays));
}

export function calculateImportRemainingValue(order: Order): number {
  if (!order.expired_at || !parseDateToMidnight(order.expired_at)) return 0;

  const remainingDays = calculateRemainingDays(order);
  const totalDays = Math.max(1, Number(order.days) || 365);
  return Math.round((Number(order.cost || 0) / totalDays) * Math.max(0, remainingDays));
}

export function formatDateDisplay(dateStr?: string): string {
  if (!dateStr) return "—";
  const str = String(dateStr).trim();
  if (!str) return "—";

  // Nếu là ISO timestamp có giờ (ví dụ 2026-10-24T17:00:00.000Z)
  if (str.includes("T") || str.includes(":")) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      const day = String(d.getDate()).padStart(2, "0");
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    }
  }

  // Nếu là chuỗi ngày thuần túy YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split("-");
    return `${d}/${m}/${y}`;
  }

  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "—";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function getDisplayProductName(
  idProduct?: number | string,
  productsCatalog: CatalogProduct[] = [],
  fallbackName?: string,
  displayName?: string,
  duration?: { duration_value?: number; duration_unit?: "day" | "month" }
): string {
  if (!idProduct && !fallbackName) return "";
  const str = String(idProduct || "").trim();

  const pId = Number(str);
  let variantName = "";
  let rawName = str;

  if (!isNaN(pId) && pId > 0) {
    const found = productsCatalog.find((p) => Number(p.id) === pId || String(p.id) === str);
    if (found) {
      variantName = found.package_product || found.san_pham;
      rawName = `${found.package_product || found.san_pham} ${found.san_pham !== found.package_product ? found.san_pham : ""}`;
    }
  } else if (str) {
    const found = productsCatalog.find(
      (p) =>
        (p.package_product && p.package_product.toLowerCase() === str.toLowerCase()) ||
        p.san_pham.toLowerCase() === str.toLowerCase()
    );
    if (found) {
      variantName = found.package_product || found.san_pham;
      rawName = `${found.package_product || found.san_pham} ${found.san_pham !== found.package_product ? found.san_pham : ""}`;
    } else {
      variantName = str;
    }
  }

  variantName = fallbackName?.trim() || variantName;

  // Nếu không tìm thấy tên biến thể hoặc kết quả là số thuần túy (ID chưa khớp catalog)
  if (!variantName || /^\d+$/.test(variantName)) {
    if (/^\d+$/.test(str)) return `Sản phẩm #${str}`;
  }

  const term = duration?.duration_value ? duration : productsCatalog.find((p) => Number(p.id) === pId);
  if (term?.duration_value && term.duration_unit) {
    return `${variantName} · ${term.duration_value} ${term.duration_unit === "month" ? "tháng" : "ngày"}`;
  }
  if (displayName?.trim()) return displayName.trim();

  return variantName || fallbackName || str;
}

