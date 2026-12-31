import {
  CustomSelect,
  PageHeader,
  SearchInput,
  SegmentedControl,
  SlideOverDrawer,
  StatCard,
  TablePagination,
  TabSwitcher,
} from "@/shared/components";
import React, { useEffect, useState } from "react";
import {
  ShieldCheck,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Activity,
  Database,
  Settings,
  Sliders,
  Copy,
  Check,
  FileJson,
} from "lucide-react";

interface AuditLog {
  id: number;
  event_name: string;
  event_name_vi: string;
  aggregate_type: string;
  aggregate_type_vi: string;
  aggregate_id: string;
  payload: any;
  status: string;
  status_category: "SUCCESS" | "PENDING" | "RETRY" | "ERROR" | "UNKNOWN";
  error_message: string | null;
  created_at: string;
}

interface Stats {
  total: number;
  success: number;
  errors: number;
  todayTotal: number;
  successRate: number;
}

const AGGREGATE_TYPE_VI_FALLBACK: Record<string, string> = {
  ORDER: "Đơn hàng",
  PRODUCT: "Sản phẩm & Bảng giá",
  PRODUCT_CATALOG: "Danh mục sản phẩm",
  PRODUCT_PACKAGE: "Gói sản phẩm",
  SUPPLIER: "Nhà cung cấp",
  SUPPLIER_COST: "Chi phí nhà cung cấp",
  BATCH_PAYMENT: "Thanh toán theo lô",
  BATCH_PAYMENT_REQUEST: "Yêu cầu thanh toán theo lô",
  PAYMENT_RECEIPT: "Biên lai thanh toán",
  WEBHOOK: "Giao dịch SePay",
  SEPAY_WEBHOOK: "Giao dịch SePay",
  SYSTEM: "Cấu hình hệ thống",
  SYSTEM_CONFIG: "Cấu hình hệ thống",
  CRON_JOB: "Tác vụ tự động (Lịch trình)",
  WAREHOUSE: "Kho hàng",
  WAREHOUSE_STOCK: "Tài khoản kho hàng",
  WAREHOUSE_CATALOG: "Danh mục kho hàng",
  PACKAGE: "Gói dịch vụ",
  PACKAGE_CATEGORY: "Danh mục gói dịch vụ",
  PACKAGE_PRODUCT: "Sản phẩm gói dịch vụ",
  PACKAGE_VARIANT_CONFIG: "Cấu hình gói dịch vụ",
  FINANCE: "Tài chính & Dòng tiền",
  FINANCIAL_ACCOUNT: "Tài khoản tài chính",
  FIXED_COST: "Chi phí cố định",
  CREDIT_ACCOUNT: "Tín dụng & Thẻ",
  PERSONAL_DEBT: "Công nợ cá nhân",
  PERSONAL_DEBT_PROFILE: "Hồ sơ công nợ cá nhân",
  FINANCE_PERSONAL_DEBIT: "Giao dịch cá nhân",
  EXTERNAL_IMPORT: "Dữ liệu vận hành ngoài",
};

const EVENT_NAME_VI_FALLBACK: Record<string, string> = {
  ORDER_CREATED: "Tạo mới đơn hàng",
  ORDER_UPDATED: "Cập nhật đơn hàng",
  ORDER_DELETED: "Xóa đơn hàng",
  ORDER_PAID: "Xác nhận thanh toán đơn hàng",
  ORDER_RENEWED: "Gia hạn thời hạn đơn hàng",
  ORDER_CANCELED_REFUNDED: "Hủy và hoàn tiền đơn hàng",
  ORDER_PENDING_REFUND: "Đánh dấu chờ hoàn tiền đơn hàng",
  ORDER_EXPIRED: "Đơn hàng đã hết hạn",
  ORDER_IMPORT_CREATED: "Tạo phiếu nhập đơn hàng",
  ORDER_IMPORT_CANCELED: "Hủy phiếu nhập đơn hàng",
  PRODUCT_CREATED: "Thêm mới sản phẩm",
  PRODUCT_UPDATED: "Cập nhật thông tin sản phẩm",
  PRODUCT_DELETED: "Xóa sản phẩm",
  PRODUCT_MERGED: "Gộp sản phẩm",
  PRODUCT_SPLIT: "Tách sản phẩm",
  PRODUCT_CATALOG_CONVERTED: "Chuyển đổi danh mục sản phẩm",
  PRODUCT_CATALOG_CHANGED: "Cập nhật danh mục sản phẩm",
  PRODUCT_PACKAGE_CHANGED: "Cập nhật gói sản phẩm",
  PRODUCT_PACKAGE_DELETED: "Xóa gói sản phẩm",
  VARIANT_DESCRIPTION_EDITORIAL_CHANGED: "Biên tập mô tả sản phẩm website",
  SUPPLIER_CREATED: "Thêm mới nhà cung cấp",
  SUPPLIER_UPDATED: "Cập nhật nhà cung cấp",
  SUPPLIER_DELETED: "Xóa nhà cung cấp",
  SUPPLIER_STATUS_TOGGLED: "Bật/tắt trạng thái nhà cung cấp",
  SUPPLIER_DEBT_PAID: "Thanh toán công nợ nhà cung cấp",
  SUPPLIER_COST_ADDED: "Thêm chi phí nhà cung cấp",
  SUPPLIER_COST_UPDATED: "Cập nhật chi phí nhà cung cấp",
  SUPPLIER_COST_DELETED: "Xóa chi phí nhà cung cấp",
  BATCH_PAYMENT_COMPLETED: "Hoàn tất thanh toán theo lô",
  BATCH_PAYMENT_REQUEST_MUTATED: "Cập nhật yêu cầu thanh toán theo lô",
  PAYMENT_RECEIPT_MUTATED: "Cập nhật biên lai thanh toán",
  SEPAY_WEBHOOK_REVIEW: "Kiểm duyệt giao dịch ngân hàng SePay",
  SEPAY_WEBHOOK_EVIDENCE: "Ghi nhận chứng từ giao dịch SePay",
  WEBHOOK_MONEY_IN: "Nhận tiền chuyển khoản (SePay)",
  WEBHOOK_MONEY_OUT: "Biến động số dư trừ tiền (SePay)",
  SYSTEM_CONFIG_UPDATED: "Thay đổi cấu hình hệ thống",
  CRON_JOB_MUTATED: "Cập nhật lịch tác vụ tự động",
  CRON_JOB_RUN_REQUESTED: "Thực thi tác vụ tự động (Cron)",
  EXTERNAL_API_CONFIG_MUTATED: "Cập nhật cấu hình API bên thứ 3",
  WAREHOUSE_STOCK_CREATED: "Thêm tài khoản vào kho hàng",
  WAREHOUSE_STOCK_UPDATED: "Cập nhật tài khoản kho hàng",
  WAREHOUSE_STOCK_DELETED: "Xóa tài khoản kho hàng",
  WAREHOUSE_CATALOG_CREATED: "Thêm danh mục kho hàng",
  WAREHOUSE_CATALOG_UPDATED: "Cập nhật danh mục kho hàng",
  WAREHOUSE_CATALOG_DELETED: "Xóa danh mục kho hàng",
  PACKAGE_CATEGORY_CREATED: "Thêm danh mục gói dịch vụ",
  PACKAGE_CATEGORY_UPDATED: "Cập nhật danh mục gói dịch vụ",
  PACKAGE_CATEGORY_DELETED: "Xóa danh mục gói dịch vụ",
  PACKAGE_PRODUCT_CREATED: "Thêm sản phẩm gói dịch vụ",
  PACKAGE_PRODUCT_UPDATED: "Cập nhật sản phẩm gói dịch vụ",
  PACKAGE_PRODUCT_DELETED: "Xóa sản phẩm gói dịch vụ",
  PACKAGE_VARIANT_CONFIG_CHANGED: "Cập nhật cấu hình biến thể gói",
  EXTERNAL_IMPORT_CREATED: "Nhập dữ liệu vận hành ngoài",
  EXTERNAL_IMPORT_UPDATED: "Cập nhật dữ liệu vận hành ngoài",
  EXTERNAL_IMPORT_DELETED: "Xóa dữ liệu vận hành ngoài",
  FINANCE_FIXED_COST_MUTATED: "Cập nhật chi phí cố định",
  FINANCE_INSTALLMENT_PAID: "Thanh toán kỳ trả góp",
  FINANCE_INSTALLMENT_MUTATED: "Cập nhật khoản trả góp",
  FINANCE_ASSET_MUTATED: "Cập nhật tài sản / sổ tiết kiệm",
  FINANCE_DEBT_PROFILE_MUTATED: "Cập nhật hồ sơ công nợ cá nhân",
  FINANCE_DEBT_LEDGER_MUTATED: "Cập nhật sổ công nợ cá nhân",
  VPBANK_DEBT_REPAYMENT_REQUESTED: "Đề nghị thanh toán dư nợ VPBank",
  FINANCE_PERSONAL_DEBIT_TRANSACTION_SYNCED: "Đồng bộ giao dịch tài khoản cá nhân",
  FINANCE_CARD_TRANSACTION_SYNCED: "Đồng bộ giao dịch thẻ tín dụng",
  FINANCE_SAVING_GOAL_MUTATED: "Cập nhật mục tiêu tiết kiệm",
  FINANCE_BALANCE_SNAPSHOT_MUTATED: "Cập nhật ảnh chụp số dư",
  FINANCIAL_ACCOUNT_MUTATED: "Cập nhật tài khoản tài chính",
  FINANCIAL_ACCOUNT_WITHDRAWN: "Rút tiền từ tài khoản tài chính",
  STORE_PROFIT_EXPENSE_MUTATED: "Cập nhật chi phí lợi nhuận cửa hàng",
};

const CRON_JOB_NAME_VI: Record<string, string> = {
  task_order_status_0h: "Cập nhật trạng thái đơn hết hạn (0h)",
  task_notify_zero_days_7h: "Cảnh báo đơn hết hạn 0 ngày (7h)",
  task_notify_four_days_7h: "Nhắc gia hạn đơn sắp hết hạn 4 ngày (7h)",
  task_credit_savings_profit: "Tự động cộng lãi đa sổ tiết kiệm",
  task_finalize_daily_summary: "Chốt số liệu doanh thu cuối ngày",
  task_auto_backup_database: "Tự động sao lưu Database lên Google Drive",
  task_credit_overdraft_accrual: "Tính lãi thấu chi định kỳ",
  task_credit_overdraft_statement_close: "Chốt kỳ sao kê thấu chi",
  task_credit_card_due_evaluation: "Đánh giá hạn thanh toán thẻ tín dụng",
};

const CONFIG_KEY_VI: Record<string, string> = {
  TELEGRAM_BOT_TOKEN: "Token Bot Telegram",
  TELEGRAM_CHAT_ID: "ID nhóm chat Telegram",
  TELEGRAM_ENABLED: "Bật/tắt thông báo Telegram",
  TELEGRAM_TOPIC_ZERO_DAYS: "Topic Telegram đơn 0 ngày",
  TELEGRAM_TOPIC_FOUR_DAYS: "Topic Telegram đơn cận hạn",
  TELEGRAM_TOPIC_NEW_ORDER: "Topic Telegram đơn hàng mới",
  TELEGRAM_TOPIC_RENEW: "Topic Telegram gia hạn",
  TELEGRAM_TOPIC_BALANCE: "Topic Telegram biến động số dư",
  VPBANK_MAILBOX_LAST_SYNC: "Mốc đồng bộ hộp thư VPBank",
  SEPAY_LAST_SYNC_AT: "Mốc đồng bộ giao dịch SePay",
  GOOGLE_DRIVE_FOLDER_ID: "Thư mục sao lưu Google Drive",
  BINANCE_RATE_USDT_VND: "Tỷ giá USDT/VND (Binance)",
};

const ACTION_VI_MAP: Record<string, string> = {
  CREATE: "Tạo mới",
  CREATED: "Tạo mới",
  UPDATE: "Cập nhật",
  UPDATED: "Cập nhật",
  DELETE: "Xóa",
  DELETED: "Xóa",
  ALLOCATE: "Phân bổ dòng tiền",
  ALLOCATED: "Phân bổ dòng tiền",
  UNALLOCATE: "Hủy phân bổ",
  APPROVE: "Phê duyệt",
  REJECT: "Từ chối",
  EXECUTION_RECORDED: "Ghi nhận lượt chạy",
  RUN: "Thực thi",
  TOGGLE: "Bật/tắt",
};

const resolveAggregateTypeVi = (log: AuditLog): string => {
  if (log.aggregate_type_vi && log.aggregate_type_vi !== log.aggregate_type) {
    return log.aggregate_type_vi;
  }
  return AGGREGATE_TYPE_VI_FALLBACK[log.aggregate_type] || log.aggregate_type;
};

const resolveEventNameVi = (log: AuditLog): string => {
  if (log.event_name_vi && log.event_name_vi !== log.event_name) {
    return log.event_name_vi;
  }
  return EVENT_NAME_VI_FALLBACK[log.event_name] || log.event_name;
};

const formatCompactValue = (val: any, maxLen = 48): string => {
  if (val == null || val === "") return "trống";
  if (val === "[REDACTED]") return "đã ẩn bảo mật";
  if (typeof val === "boolean") return val ? "Bật" : "Tắt";
  const str = typeof val === "object" ? JSON.stringify(val) : String(val);
  return str.length > maxLen ? `${str.slice(0, maxLen)}…` : str;
};

const formatMoneyVi = (val: any): string | null => {
  if (val == null || val === "" || isNaN(Number(val))) return null;
  return `${Number(val).toLocaleString("vi-VN")} ₫`;
};

const EVENT_CONFIG_META: Record<string, any> = {
  ORDER_CREATED: {
    label: "Tạo mới đơn hàng",
    module: "Đơn hàng",
    defaultField: "id_order",
    availableFields: [
      { key: "id_order", label: "Mã đơn hàng" },
      { key: "customer", label: "Tên khách hàng" },
      { key: "price", label: "Giá tiền" },
      { key: "information_order", label: "Thông tin đơn hàng" },
      { key: "slot", label: "Slot / Tài khoản" },
      { key: "id_product", label: "Mã sản phẩm" },
      { key: "note", label: "Ghi chú" },
      { key: "status", label: "Trạng thái" },
      { key: "contact", label: "Số liên hệ" },
    ],
  },
  ORDER_UPDATED: {
    label: "Cập nhật đơn hàng",
    module: "Đơn hàng",
    defaultField: "summary",
    availableFields: [
      { key: "summary", label: "📝 Tóm tắt thay đổi (Cũ ➔ Mới)" },
      { key: "id_order", label: "Mã đơn hàng" },
      { key: "customer", label: "Tên khách hàng" },
      { key: "price", label: "Giá tiền" },
      { key: "information_order", label: "Thông tin đơn hàng" },
      { key: "slot", label: "Slot / Tài khoản" },
      { key: "id_product", label: "Mã sản phẩm" },
      { key: "note", label: "Ghi chú" },
      { key: "status", label: "Trạng thái" },
    ],
  },
  ORDER_DELETED: {
    label: "Xóa đơn hàng",
    module: "Đơn hàng",
    defaultField: "id_order",
    availableFields: [
      { key: "id_order", label: "Mã đơn hàng" },
      { key: "customer", label: "Tên khách hàng" },
      { key: "information_order", label: "Thông tin đơn hàng" },
    ],
  },
  ORDER_PAID: {
    label: "Xác nhận thanh toán đơn",
    module: "Đơn hàng",
    defaultField: "id_order",
    availableFields: [
      { key: "id_order", label: "Mã đơn hàng" },
      { key: "price", label: "Số tiền thanh toán" },
      { key: "payment_method", label: "Phương thức" },
    ],
  },
  PRODUCT_CREATED: {
    label: "Thêm mới sản phẩm",
    module: "Sản phẩm",
    defaultField: "name",
    availableFields: [
      { key: "name", label: "Tên sản phẩm" },
      { key: "price", label: "Giá sản phẩm" },
      { key: "category", label: "Danh mục" },
    ],
  },
  SUPPLIER_CREATED: {
    label: "Thêm mới nhà cung cấp",
    module: "Nhà cung cấp",
    defaultField: "supplier_name",
    availableFields: [
      { key: "supplier_name", label: "Tên nhà cung cấp" },
      { key: "contact", label: "Thông tin liên hệ" },
    ],
  },
  WEBHOOK_MONEY_IN: {
    label: "Nhận tiền chuyển khoản",
    module: "Giao dịch SePay",
    defaultField: "description",
    availableFields: [
      { key: "description", label: "Nội dung chuyển khoản" },
      { key: "amount", label: "Số tiền nhận" },
      { key: "reference_number", label: "Mã giao dịch" },
    ],
  },
  WAREHOUSE_STOCK_CREATED: {
    label: "Thêm tài khoản kho",
    module: "Kho hàng",
    defaultField: "account_username",
    availableFields: [
      { key: "account_username", label: "Tên tài khoản kho" },
      { key: "status", label: "Trạng thái" },
    ],
  },
  FINANCE_FIXED_COST_MUTATED: {
    label: "Cập nhật chi phí cố định",
    module: "Tài chính",
    defaultField: "title",
    availableFields: [
      { key: "title", label: "Tiêu đề chi phí" },
      { key: "amount", label: "Số tiền" },
    ],
  },
  SYSTEM_CONFIG_UPDATED: {
    label: "Thay đổi cấu hình hệ thống",
    module: "Cấu hình hệ thống",
    defaultField: "key",
    availableFields: [
      { key: "key", label: "Tên cấu hình & Giá trị thay đổi" },
      { key: "updated_by", label: "Người thực hiện" },
    ],
  },
  CRON_JOB_RUN_REQUESTED: {
    label: "Thực thi tác vụ tự động (Cron)",
    module: "Tác vụ tự động",
    defaultField: "jobId",
    availableFields: [
      { key: "jobId", label: "Tên tác vụ & Nguồn kích hoạt" },
      { key: "triggeredBy", label: "Nguồn kích hoạt" },
    ],
  },
  PAYMENT_RECEIPT_MUTATED: {
    label: "Cập nhật biên lai thanh toán",
    module: "Biên lai thanh toán",
    defaultField: "summary",
    availableFields: [
      { key: "summary", label: "Tóm tắt luồng biên lai" },
      { key: "amount", label: "Số tiền" },
      { key: "note", label: "Nội dung chuyển khoản" },
    ],
  },
};

export const SystemLogsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<"logs" | "settings">("logs");
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);

  // Field Mappings Configuration State (persisted in localStorage)
  const [fieldMappings, setFieldMappings] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem("admin_orderlist_log_field_mappings");
      return saved ? JSON.parse(saved) : {
        ORDER_CREATED: "id_order",
        ORDER_UPDATED: "summary",
        ORDER_DELETED: "id_order",
        ORDER_PAID: "id_order",
        PRODUCT_CREATED: "name",
        SUPPLIER_CREATED: "supplier_name",
        WEBHOOK_MONEY_IN: "description",
        WAREHOUSE_STOCK_CREATED: "account_username",
        FINANCE_FIXED_COST_MUTATED: "title",
      };
    } catch {
      return {};
    }
  });

  const saveFieldMapping = (eventName: string, fieldKey: string) => {
    const updated = { ...fieldMappings, [eventName]: fieldKey };
    setFieldMappings(updated);
    localStorage.setItem("admin_orderlist_log_field_mappings", JSON.stringify(updated));
  };

  // Filters
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [totalPages, setTotalPages] = useState(1);
  const [aggregateType, setAggregateType] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [copiedPayload, setCopiedPayload] = useState(false);

  const handleCopyPayload = (payload: any) => {
    void navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
    setCopiedPayload(true);
    setTimeout(() => setCopiedPayload(false), 1800);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchStats = async () => {
    try {
      const res = await fetch("/api/system/audit-logs/stats");
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error("Lỗi tải thống kê nhật ký:", err);
    }
  };

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        limit: limit.toString(),
        ...(aggregateType && { aggregate_type: aggregateType }),
        ...(status && { status }),
        ...(debouncedSearch && { search: debouncedSearch }),
      });

      const res = await fetch(`/api/system/audit-logs?${params}`);
      if (res.ok) {
        const json = await res.json();
        setLogs(json.data || []);
        setTotalPages(json.pagination?.totalPages || 1);
      }
    } catch (err) {
      console.error("Lỗi tải danh sách nhật ký:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [page, aggregateType, status, debouncedSearch]);

  const ORDER_DIFF_FIELD_LABELS: Record<string, string> = {
    customer: "Khách hàng",
    contact: "Liên hệ",
    information_order: "Thông tin đơn hàng",
    slot: "Slot / Tài khoản",
    id_product: "Mã sản phẩm",
    price: "Giá bán",
    gross_selling_price: "Giá bán gộp",
    cost: "Giá nhập",
    status: "Trạng thái",
    payment_method: "Thanh toán",
    note: "Ghi chú",
    days: "Thời hạn",
    expired_at: "Ngày hết hạn",
  };

  const formatDiffVal = (key: string, val: any) => {
    if (val == null || val === "") return "(trống)";
    if (["price", "gross_selling_price", "cost"].includes(key) && !isNaN(Number(val))) {
      return Number(val).toLocaleString("vi-VN") + " ₫";
    }
    return String(val);
  };

  const extractMeaningfulDiffs = (log: AuditLog) => {
    const p = log.payload || {};
    if (p.changes && typeof p.changes === "object") {
      return Object.entries(p.changes)
        .map(([field, diff]: [string, any]) => ({
          field,
          label: ORDER_DIFF_FIELD_LABELS[field] || field,
          oldStr: formatDiffVal(field, diff?.old),
          newStr: formatDiffVal(field, diff?.new),
        }))
        .filter((item) => item.oldStr !== item.newStr);
    }
    if (log.event_name === "SYSTEM_CONFIG_UPDATED" && (p.old_value !== undefined || p.new_value !== undefined)) {
      const configKey = p.key || p.config_key || "";
      const label = CONFIG_KEY_VI[configKey] || configKey || "Giá trị cấu hình";
      const oldStr = formatCompactValue(p.old_value, 120);
      const newStr = formatCompactValue(p.new_value, 120);
      if (oldStr !== newStr) {
        return [{ field: configKey || "config_value", label, oldStr, newStr }];
      }
    }
    return [];
  };

  const renderContentSummary = (log: AuditLog) => {
    const p = log.payload || {};
    const eventName = log.event_name;
    const selectedField = fieldMappings[eventName] || (eventName === "ORDER_UPDATED" ? "summary" : "");

    // 1. PA 1: Gọn 2 dòng chuẩn Ledger cho ORDER_UPDATED (lọc bỏ trường không đổi, không hiện chú thích ẩn)
    if (
      (selectedField === "summary" || (!selectedField && eventName === "ORDER_UPDATED")) &&
      p.changes &&
      typeof p.changes === "object" &&
      Object.keys(p.changes).length > 0
    ) {
      const diffs = extractMeaningfulDiffs(log);
      const orderCode = p.id_order || log.aggregate_id;

      if (diffs.length === 0) {
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {orderCode && (
              <span className="font-mono text-xs font-semibold text-sky-300 bg-sky-500/10 px-2 py-0.5 rounded-md border border-sky-400/25">
                Đơn #{orderCode}
              </span>
            )}
            <span className="text-xs text-slate-400">Lưu cập nhật thông tin đơn</span>
          </div>
        );
      }

      const first = diffs[0];
      const extraCount = diffs.length - 1;

      return (
        <div className="space-y-1 max-w-xl">
          <div className="flex flex-wrap items-center gap-1.5">
            {orderCode && (
              <span className="font-mono text-[11.5px] font-bold text-sky-300 bg-sky-500/10 px-2 py-0.5 rounded-md border border-sky-400/25">
                Đơn #{orderCode}
              </span>
            )}
            <span className="text-[11px] font-semibold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-400/25">
              Đổi {diffs.length} trường
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
            <span className="font-semibold text-slate-400">{first.label}:</span>
            <span
              className="line-through text-rose-300 font-mono text-[11px] bg-rose-500/10 px-1.5 py-0.5 rounded max-w-[180px] truncate inline-block align-middle"
              title={first.oldStr}
            >
              {first.oldStr}
            </span>
            <span className="text-slate-500 font-bold">→</span>
            <span
              className="text-emerald-300 font-mono font-semibold text-[11px] bg-emerald-500/10 px-1.5 py-0.5 rounded max-w-[200px] truncate inline-block align-middle"
              title={first.newStr}
            >
              {first.newStr}
            </span>
            {extraCount > 0 && (
              <span className="text-[11px] font-semibold text-slate-300 bg-[#0B1324] px-2 py-0.5 rounded-md border border-sky-400/[0.15]">
                +{extraCount} trường khác
              </span>
            )}
          </div>
        </div>
      );
    }

    // 2. Luồng thay đổi cấu hình hệ thống (SYSTEM_CONFIG_UPDATED)
    if (eventName === "SYSTEM_CONFIG_UPDATED") {
      const configKey = p.key || p.config_key || "";
      const keyLabel = CONFIG_KEY_VI[configKey] || configKey || `Cấu hình #${log.aggregate_id}`;
      const isRedacted = p.old_value === "[REDACTED]" || p.new_value === "[REDACTED]";
      const hasDiff = p.old_value !== undefined || p.new_value !== undefined;
      return (
        <div className="space-y-1 max-w-xl">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-sky-200">{keyLabel}</span>
            {configKey && CONFIG_KEY_VI[configKey] && (
              <span className="text-[10.5px] font-mono text-slate-400 bg-[#0B1324] px-1.5 py-0.5 rounded border border-sky-400/[0.10]">
                {configKey}
              </span>
            )}
          </div>
          {isRedacted ? (
            <div className="text-[11px] text-amber-300/90">
              Cập nhật giá trị bảo mật (đã mã hóa){p.updated_by ? ` · Bởi ${p.updated_by}` : ""}
            </div>
          ) : hasDiff ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-rose-300/90 line-through font-mono bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/20">
                {formatCompactValue(p.old_value, 32)}
              </span>
              <span className="text-slate-500 font-bold">➔</span>
              <span className="text-emerald-300 font-mono bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                {formatCompactValue(p.new_value, 32)}
              </span>
              {p.updated_by && (
                <span className="text-slate-400 ml-1">· {p.updated_by}</span>
              )}
            </div>
          ) : null}
        </div>
      );
    }

    // 3. Luồng Tác vụ tự động (CRON_JOB_RUN_REQUESTED / CRON_JOB_MUTATED)
    if (eventName.startsWith("CRON_JOB_") || log.aggregate_type === "CRON_JOB") {
      const jobId = p.jobId || p.job_id || log.aggregate_id || "";
      const jobLabel = CRON_JOB_NAME_VI[jobId] || p.name || jobId || "Tác vụ định kỳ";
      const triggerRaw = String(p.triggeredBy || p.triggered_by || "").toLowerCase();
      const triggerLabel =
        triggerRaw === "manual" || triggerRaw === "admin"
          ? "Chạy thủ công"
          : triggerRaw
            ? "Lịch tự động"
            : null;
      const actionLabel = p.action ? ACTION_VI_MAP[String(p.action).toUpperCase()] || p.action : null;

      return (
        <div className="space-y-1 max-w-xl">
          <div className="font-semibold text-slate-100">{jobLabel}</div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
            {triggerLabel && (
              <span className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-300 border border-sky-400/20 font-medium">
                {triggerLabel}
              </span>
            )}
            {actionLabel && (
              <span className="px-2 py-0.5 rounded-md bg-[#0B1324] text-slate-300 border border-sky-400/[0.12]">
                {actionLabel}
              </span>
            )}
            {p.executionId && (
              <span className="font-mono text-slate-400">Lượt #{p.executionId}</span>
            )}
          </div>
        </div>
      );
    }

    // 4. Luồng Biên lai thanh toán (PAYMENT_RECEIPT_MUTATED)
    if (eventName === "PAYMENT_RECEIPT_MUTATED" || log.aggregate_type === "PAYMENT_RECEIPT") {
      const actionLabel = p.action ? ACTION_VI_MAP[String(p.action).toUpperCase()] || p.action : "Cập nhật";
      const money = formatMoneyVi(p.amount ?? p.total_amount);
      const note = p.note || p.description || p.allocation_type || p.reference_code;
      return (
        <div className="space-y-1 max-w-xl">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-sky-200">
              Biên lai #{p.receiptId || p.receipt_id || log.aggregate_id || "—"}
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#0B1324] text-slate-300 border border-sky-400/[0.12]">
              {actionLabel}
            </span>
            {money && (
              <span className="text-[11px] font-mono font-semibold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-400/20">
                {money}
              </span>
            )}
          </div>
          {note && (
            <div className="text-[11px] text-slate-400 truncate max-w-md" title={String(note)}>
              Ghi chú: {formatCompactValue(note, 70)}
            </div>
          )}
        </div>
      );
    }

    // 5. Luồng Giao dịch Ngân hàng SePay (WEBHOOK_*)
    if (eventName.startsWith("WEBHOOK_") || eventName.startsWith("SEPAY_WEBHOOK_")) {
      const money = formatMoneyVi(p.amount ?? p.transferAmount);
      const isOut = eventName === "WEBHOOK_MONEY_OUT";
      const desc = p.description || p.content || p.note || p.reference_number;
      return (
        <div className="space-y-1 max-w-xl">
          <div className="flex flex-wrap items-center gap-1.5">
            {money && (
              <span
                className={`font-mono font-bold text-xs px-2 py-0.5 rounded-md border ${
                  isOut
                    ? "bg-rose-500/10 text-rose-300 border-rose-400/25"
                    : "bg-emerald-500/10 text-emerald-300 border-emerald-400/25"
                }`}
              >
                {isOut ? `-${money}` : `+${money}`}
              </span>
            )}
            {p.reference_number && (
              <span className="text-[10.5px] font-mono text-slate-400">
                Ref: {p.reference_number}
              </span>
            )}
          </div>
          {desc && (
            <div className="text-[11px] text-slate-300 truncate max-w-md" title={String(desc)}>
              {formatCompactValue(desc, 75)}
            </div>
          )}
        </div>
      );
    }

    // 6. Luồng Đơn hàng (ORDER_*)
    if (eventName.startsWith("ORDER_") || log.aggregate_type === "ORDER") {
      if (p.summary) {
        return (
          <div className="text-xs font-medium text-amber-200 bg-amber-500/10 border border-amber-400/25 px-3 py-1.5 rounded-lg max-w-xl">
            {p.summary}
          </div>
        );
      }
      const orderCode = p.id_order || log.aggregate_id;
      const money = formatMoneyVi(p.price ?? p.gross_selling_price ?? p.amount);
      return (
        <div className="space-y-1 max-w-xl">
          <div className="flex flex-wrap items-center gap-1.5">
            {orderCode && (
              <span className="font-mono text-xs font-semibold text-sky-300 bg-sky-500/10 px-2 py-0.5 rounded-md border border-sky-400/25">
                Đơn #{orderCode}
              </span>
            )}
            {p.customer && <span className="text-xs font-medium text-slate-200">{p.customer}</span>}
            {money && (
              <span className="font-mono text-[11px] font-semibold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-400/20">
                {money}
              </span>
            )}
          </div>
          {(p.information_order || p.note) && (
            <div className="text-[11px] text-slate-400 truncate max-w-md">
              {formatCompactValue(p.information_order || p.note, 70)}
            </div>
          )}
        </div>
      );
    }

    // 7. Nếu người dùng có cấu hình trường hiển thị cụ thể ở Tab 2
    if (selectedField && p[selectedField] !== undefined && p[selectedField] !== null && p[selectedField] !== "") {
      const rawVal = p[selectedField];
      const formatted =
        ["price", "amount", "cost"].includes(selectedField) && !isNaN(Number(rawVal))
          ? `${Number(rawVal).toLocaleString("vi-VN")} ₫`
          : formatCompactValue(rawVal, 75);
      return (
        <span className="font-medium text-xs text-sky-200 bg-sky-500/10 px-2.5 py-1 rounded-lg border border-sky-400/25 inline-block max-w-md truncate">
          {formatted}
        </span>
      );
    }

    // 8. Fallback thông minh theo ngữ cảnh nghiệp vụ (tránh hiện số ID trơ trọi)
    const primaryLabel =
      p.summary ||
      p.title ||
      p.name ||
      p.supplier_name ||
      p.account_username ||
      p.email ||
      p.product_name ||
      p.variant_name ||
      p.description ||
      p.note ||
      p.key;
    const actionLabel = p.action ? ACTION_VI_MAP[String(p.action).toUpperCase()] || p.action : null;
    const money = formatMoneyVi(p.amount ?? p.price ?? p.cost);

    if (primaryLabel || money || actionLabel) {
      return (
        <div className="flex flex-wrap items-center gap-1.5 max-w-xl">
          {actionLabel && (
            <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#0B1324] text-slate-300 border border-sky-400/[0.12]">
              {actionLabel}
            </span>
          )}
          {primaryLabel && (
            <span className="text-xs font-medium text-slate-200 truncate max-w-sm" title={String(primaryLabel)}>
              {formatCompactValue(primaryLabel, 65)}
            </span>
          )}
          {money && (
            <span className="font-mono text-[11px] font-semibold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-400/20">
              {money}
            </span>
          )}
        </div>
      );
    }

    return (
      <span className="text-xs text-slate-400 font-mono">
        {log.aggregate_id ? `Mã bản ghi #${log.aggregate_id}` : "—"}
      </span>
    );
  };

  return (
    <div className="w-full space-y-5 animate-fade-in">
      {/* Flush PageHeader (G1) */}
      <PageHeader
        icon={ShieldCheck}
        iconAccent="sky"
        title="Nhật Ký Hoạt Động"
        subtitle="Ghi nhận 100% mọi thao tác và thay đổi dữ liệu trên toàn bộ hệ thống theo thời gian thực."
        actions={
          <button
            type="button"
            onClick={() => {
              fetchStats();
              fetchLogs();
            }}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#111C31] hover:bg-[#162440] text-slate-200 border border-sky-400/20 hover:border-sky-400/40 transition-all cursor-pointer disabled:opacity-50"
            title="Làm mới nhật ký"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới</span>
          </button>
        }
      />

      {/* 4 StatCards (C3) */}
      {stats && activeTab === "logs" && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            title="Tổng sự kiện"
            value={stats.total.toLocaleString("vi-VN")}
            subtitle="Bản ghi toàn hệ thống"
            icon={Database}
            accent="cyan"
          />
          <StatCard
            title="Hoạt động hôm nay"
            value={stats.todayTotal.toLocaleString("vi-VN")}
            subtitle="Thao tác ghi nhận trong ngày"
            icon={Activity}
            accent="purple"
          />
          <StatCard
            title="Tỷ lệ thành công"
            value={`${stats.successRate}%`}
            subtitle="Sự kiện xử lý hoàn tất"
            icon={CheckCircle2}
            accent="emerald"
          />
          <StatCard
            title="Sự kiện lỗi"
            value={stats.errors.toLocaleString("vi-VN")}
            subtitle={stats.errors > 0 ? "Cần kiểm tra chi tiết" : "Hệ thống vận hành ổn định"}
            icon={AlertTriangle}
            accent={stats.errors > 0 ? "rose" : "amber"}
          />
        </div>
      )}

      {/* Main G1 Outer Shell */}
      <div className="outer-shell-3d rounded-3xl p-4 sm:p-5 space-y-5">
        {/* SSOT TabSwitcher */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <TabSwitcher
            tabs={[
              { key: "logs", label: "Danh sách Log", icon: Activity },
              { key: "settings", label: "Tùy chỉnh hiển thị log", icon: Sliders },
            ]}
            activeTab={activeTab}
            onChange={(key) => setActiveTab(key)}
          />

          {activeTab === "logs" && (
            <div className="text-xs text-slate-400 whitespace-nowrap">
              Trang <span className="font-semibold text-slate-100">{page}</span> /{" "}
              <span className="font-semibold text-slate-100">{totalPages}</span>
            </div>
          )}
        </div>

        {/* TAB 1: LOGS TABLE */}
        {activeTab === "logs" && (
          <div className="space-y-4">
            {/* Filters Toolbar (sub-block-3d) */}
            <div className="sub-block-3d rounded-2xl p-3.5 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 flex-1">
                <SearchInput
                  value={search}
                  onChange={setSearch}
                  placeholder="Tìm theo mã ID, sự kiện..."
                  className="min-w-[240px] flex-1 sm:max-w-xs"
                />

                <div className="min-w-[210px]">
                  <CustomSelect
                    value={aggregateType}
                    onChange={(val) => {
                      setAggregateType(val);
                      setPage(1);
                    }}
                    size="sm"
                    accent="cyan"
                    ariaLabel="Lọc theo phân hệ"
                    options={[
                      { value: "", label: "Tất cả phân hệ nghiệp vụ" },
                      { value: "ORDER", label: "Đơn hàng" },
                      { value: "PAYMENT_RECEIPT", label: "Biên lai thanh toán" },
                      { value: "WEBHOOK", label: "Giao dịch SePay" },
                      { value: "PRODUCT", label: "Sản phẩm & Bảng giá" },
                      { value: "SUPPLIER", label: "Nhà cung cấp" },
                      { value: "WAREHOUSE", label: "Kho hàng" },
                      { value: "FINANCE", label: "Tài chính & Dòng tiền" },
                      { value: "SYSTEM_CONFIG", label: "Cấu hình hệ thống" },
                      { value: "CRON_JOB", label: "Tác vụ tự động (Lịch trình)" },
                    ]}
                  />
                </div>
              </div>

              <SegmentedControl
                value={status}
                onChange={(val) => {
                  setStatus(val);
                  setPage(1);
                }}
                options={[
                  { value: "", label: "Tất cả", accent: "sky" },
                  { value: "SUCCESS", label: "Thành công", accent: "emerald" },
                  { value: "PENDING", label: "Chờ xử lý", accent: "amber" },
                  { value: "ERROR", label: "Lỗi", accent: "rose" },
                ]}
              />
            </div>

            {/* T2 Floating Row Cards Table */}
            <div className="rounded-2xl bg-[#070C17] border border-sky-400/[0.10] px-3 py-2 overflow-x-auto custom-scrollbar">
              <table className="w-full min-w-[860px] text-left border-separate border-spacing-y-2 text-xs">
                <thead>
                  <tr>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-l rounded-l-xl border-sky-400/[0.08] text-[10.5px] font-bold text-slate-400 uppercase tracking-[0.08em] w-44">
                      Thời gian
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] text-[10.5px] font-bold text-slate-400 uppercase tracking-[0.08em] w-72">
                      Phân hệ &amp; Nghiệp vụ
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] text-[10.5px] font-bold text-slate-400 uppercase tracking-[0.08em]">
                      Nội dung tóm tắt (Luồng &amp; Ghi chú)
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] text-[10.5px] font-bold text-slate-400 uppercase tracking-[0.08em] w-32">
                      Trạng thái
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-r rounded-r-xl border-sky-400/[0.08] text-[10.5px] font-bold text-slate-400 uppercase tracking-[0.08em] text-right w-32">
                      Chi tiết
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="bg-[#111C31] rounded-xl border border-sky-400/[0.12] py-12 text-center text-slate-400"
                      >
                        <div className="flex items-center justify-center gap-2">
                          <RefreshCw className="w-4 h-4 animate-spin text-sky-400" />
                          <span>Đang tải dữ liệu nhật ký...</span>
                        </div>
                      </td>
                    </tr>
                  ) : logs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="bg-[#111C31] rounded-xl border border-sky-400/[0.12] py-12 text-center text-slate-400"
                      >
                        Không có bản ghi nhật ký nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    logs.map((log) => (
                      <tr
                        key={log.id}
                        onClick={() => setSelectedLog(log)}
                        className="group cursor-pointer transition-colors"
                      >
                        <td className="bg-[#111C31] py-3 px-4 rounded-l-xl border-y border-l border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35 whitespace-nowrap text-slate-300">
                          <div className="flex items-center gap-1.5 font-mono text-[11.5px]">
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            {new Date(log.created_at).toLocaleString("vi-VN")}
                          </div>
                        </td>
                        <td className="bg-[#111C31] py-3 px-4 border-y border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35">
                          <div className="space-y-1">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-[#0B1324] text-sky-300 border border-sky-400/20">
                              {resolveAggregateTypeVi(log)}
                            </span>
                            <div className="font-semibold text-slate-100 leading-snug">
                              {resolveEventNameVi(log)}
                            </div>
                          </div>
                        </td>
                        <td className="bg-[#111C31] py-3 px-4 border-y border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35">
                          {renderContentSummary(log)}
                        </td>
                        <td className="bg-[#111C31] py-3 px-4 border-y border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35 whitespace-nowrap">
                          {log.status_category === "SUCCESS" ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Thành công
                            </span>
                          ) : log.status_category === "ERROR" ? (
                            <span
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-300 border border-rose-400/30"
                              title={log.error_message || ""}
                            >
                              <AlertTriangle className="w-3.5 h-3.5" /> Lỗi
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-400/30"
                              title={log.error_message || log.status}
                            >
                              <Clock className="w-3.5 h-3.5" />
                              {log.status_category === "PENDING"
                                ? "Chờ xử lý"
                                : log.status_category === "RETRY"
                                  ? "Chờ thử lại"
                                  : "Chưa xác định"}
                            </span>
                          )}
                        </td>
                        <td className="bg-[#111C31] py-3 px-4 rounded-r-xl border-y border-r border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedLog(log);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B1324] hover:bg-sky-500/15 text-slate-300 hover:text-sky-200 border border-sky-400/20 hover:border-sky-400/40 rounded-lg text-[11.5px] font-semibold transition-all cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" /> Xem luồng
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Chuẩn Master */}
            <div className="sub-block-3d rounded-2xl px-4 py-3">
              <TablePagination
                currentPage={page}
                totalPages={totalPages}
                pageSize={limit}
                onPageChange={setPage}
                onPageSizeChange={(newSize: number) => {
                  setLimit(newSize);
                  setPage(1);
                }}
                disabled={loading}
                className="pt-0 border-t-0"
              />
            </div>
          </div>
        )}

        {/* TAB 2: LOG CUSTOMIZATION SETTINGS */}
        {activeTab === "settings" && (
          <div className="space-y-5 animate-fade-in">
            <div className="sub-block-3d rounded-2xl p-4 sm:p-5 space-y-1.5">
              <h2 className="text-sm sm:text-base font-bold text-slate-100 flex items-center gap-2">
                <Settings className="w-4 h-4 text-sky-400" />
                Tùy chỉnh trường hiển thị ngắn gọn cho từng loại sự kiện
              </h2>
              <p className="text-xs text-slate-400">
                Chọn trường dữ liệu từ payload mà bạn muốn hiển thị ngắn gọn ra cột tóm tắt ở danh sách nhật ký hệ thống.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Object.entries(EVENT_CONFIG_META).map(([eventName, meta]: [string, any]) => {
                const currentField = fieldMappings[eventName] || meta.defaultField || "id_order";
                return (
                  <div
                    key={eventName}
                    className="sub-block-3d rounded-2xl p-4 flex flex-col justify-between space-y-4 hover:border-sky-400/30 transition-all"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-400/25 font-mono">
                          {eventName}
                        </span>
                        <span className="text-[11px] font-medium text-slate-400">{meta.module}</span>
                      </div>
                      <h3 className="font-bold text-slate-100 text-sm">{meta.label}</h3>
                    </div>

                    <div className="space-y-2 pt-3 border-t border-sky-400/[0.10]">
                      <label className="block text-[11px] font-semibold text-slate-400">
                        Trường hiển thị trong bảng:
                      </label>
                      <CustomSelect
                        value={currentField}
                        onChange={(val) => saveFieldMapping(eventName, val)}
                        size="sm"
                        accent="cyan"
                        ariaLabel={`Chọn trường hiển thị cho ${eventName}`}
                        options={meta.availableFields.map((f: { key: string; label: string }) => ({
                          value: f.key,
                          label: `${f.label} (${f.key})`,
                        }))}
                      />
                    </div>

                    <div className="text-[11px] text-slate-400 bg-[#070C17] px-3 py-2 rounded-xl border border-sky-400/[0.10] flex items-center justify-between">
                      <span>
                        Đang chọn:{" "}
                        <strong className="text-sky-300 font-mono">{currentField}</strong>
                      </span>
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]" />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* L-YT4 Slide-Over Drawer xem chi tiết Payload */}
      <SlideOverDrawer
        isOpen={Boolean(selectedLog)}
        onClose={() => {
          setSelectedLog(null);
          setCopiedPayload(false);
        }}
        size="lg"
        icon={<ShieldCheck className="w-5 h-5 text-sky-400" />}
        title={selectedLog ? resolveEventNameVi(selectedLog) : "Chi tiết sự kiện"}
        subtitle={selectedLog ? `${resolveAggregateTypeVi(selectedLog)} • ${selectedLog.event_name}` : ""}
        footer={
          selectedLog ? (
            <div className="flex items-center justify-between gap-3 w-full">
              <button
                type="button"
                onClick={() => handleCopyPayload(selectedLog.payload)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-400/30 transition-all cursor-pointer"
              >
                {copiedPayload ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Đã sao chép JSON</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Sao chép JSON</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#111C31] hover:bg-[#162440] text-slate-200 border border-sky-400/20 transition-all cursor-pointer"
              >
                Đóng
              </button>
            </div>
          ) : undefined
        }
      >
        {selectedLog && (
          <div className="space-y-4">
            {/* Metadata cards */}
            <div className="grid grid-cols-2 gap-3">
              <div className="sub-block-3d rounded-xl p-3 space-y-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 block">
                  Mã đối tượng (Aggregate ID)
                </span>
                <strong className="text-xs text-slate-100 font-mono break-all">
                  {selectedLog.aggregate_id || "—"}
                </strong>
              </div>
              <div className="sub-block-3d rounded-xl p-3 space-y-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 block">
                  Thời điểm thực hiện
                </span>
                <strong className="text-xs text-slate-100 font-mono">
                  {new Date(selectedLog.created_at).toLocaleString("vi-VN")}
                </strong>
              </div>
            </div>

            {selectedLog.error_message && (
              <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-200 text-xs leading-relaxed">
                <div className="font-bold text-rose-300 mb-1 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Chi tiết lỗi hệ thống
                </div>
                <div className="font-mono break-words">{selectedLog.error_message}</div>
              </div>
            )}

            {/* Bảng đối chiếu thay đổi Trước / Sau (nếu có) */}
            {(() => {
              const drawerDiffs = extractMeaningfulDiffs(selectedLog);
              if (drawerDiffs.length === 0) return null;
              return (
                <div className="rounded-xl border border-sky-400/[0.16] bg-[#0B1324] overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-sky-500/10 border-b border-sky-400/[0.12] text-xs font-bold text-sky-300">
                    Bảng đối chiếu thay đổi ({drawerDiffs.length} trường)
                  </div>
                  <div className="divide-y divide-sky-400/[0.08]">
                    {drawerDiffs.map((item) => (
                      <div key={item.field} className="p-3 space-y-1.5">
                        <div className="text-[11.5px] font-bold text-slate-200">{item.label}</div>
                        <div className="space-y-1">
                          <div className="font-mono text-[11.5px] px-2.5 py-1.5 rounded-lg bg-rose-500/10 text-rose-300 border border-rose-500/20 line-through break-all">
                            Trước: {item.oldStr}
                          </div>
                          <div className="font-mono text-[11.5px] font-semibold px-2.5 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 break-all">
                            Sau: {item.newStr}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <FileJson className="w-3.5 h-3.5 text-sky-400" />
                  Dữ liệu thao tác chi tiết (JSON Payload)
                </span>
                <span className="text-[10.5px] font-mono text-slate-500">ID #{selectedLog.id}</span>
              </div>
              <pre className="p-4 bg-[#070C17] border border-sky-400/[0.14] text-emerald-300 rounded-xl font-mono text-[11.5px] leading-relaxed overflow-x-auto custom-scrollbar max-h-[55vh]">
                {JSON.stringify(selectedLog.payload, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
};
