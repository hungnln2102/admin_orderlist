import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import ReactDOM from "react-dom";
import { useSearchParams } from "react-router-dom";
import {
  Receipt,
  CheckCircle2,
  TrendingDown,
  ChevronDown,
  RefreshCw,
  ArrowUpRight,
  ArrowDownLeft,
  Plus,
  HelpCircle,
  Link2,
  Layers,
  Building2,
  CreditCard,
  Calendar,
  PackagePlus,
  DollarSign,
  Banknote,
  ShoppingCart,
  Gift,
  Copy,
  Check,
  FileText,
  Landmark,
  Clock,
  GitBranch,
} from "lucide-react";
import { useUrlPagination } from "@/shared/hooks/useUrlPagination";
import {
  IconPedestal,
  PageHeader,
  SearchInput,
  SegmentedControl,
  SlideOverDrawer,
  StatCard,
  TablePagination,
  TabSwitcher,
  type TabSwitcherItem,
} from "@/shared/components";
import { useRealtimeEvent } from "@/shared/context/RealtimeContext";
import { useNotification } from "@/shared/context/NotificationContext";
import { formatCurrency, formatNumber } from "@/shared/utils";
import type { AllocationType } from "../features/invoices/components/AllocateReceiptModal";
import type {
  ExpenseFormData,
  PaymentAccount,
  StoreExpenseItem,
} from "../features/external-imports/types";

const AllocateReceiptModal = lazy(() =>
  import("../features/invoices/components/AllocateReceiptModal").then((m) => ({
    default: m.AllocateReceiptModal,
  }))
);
const CreateReceiptModal = lazy(() =>
  import("../features/invoices/components/CreateReceiptModal").then((m) => ({
    default: m.CreateReceiptModal,
  }))
);
const PendingBatchesModal = lazy(() =>
  import("../features/invoices/components/PendingBatchesModal").then((m) => ({
    default: m.PendingBatchesModal,
  }))
);
const ExternalImportCreateModal = lazy(() =>
  import("../features/external-imports/components/ExternalImportCreateModal").then((m) => ({
    default: m.ExternalImportCreateModal,
  }))
);
const ExternalImportEditModal = lazy(() =>
  import("../features/external-imports/components/ExternalImportEditModal").then((m) => ({
    default: m.ExternalImportEditModal,
  }))
);
const ExternalImportDetailModal = lazy(() =>
  import("../features/external-imports/components/ExternalImportDetailModal").then((m) => ({
    default: m.ExternalImportDetailModal,
  }))
);

interface InvoiceAllocation {
  id: number;
  receipt_id: number;
  allocation_type: string;
  target_code: string | null;
  supplier_order_code?: string | null;
  amount: number;
  remaining_balance: number;
  note: string | null;
  created_by: string;
  created_at: string;
}

interface InvoiceReceipt {
  id: number;
  entry_source?: "RECEIPT" | "MANUAL_EXPENSE";
  manual_expense?: StoreExpenseItem | null;
  id_order: string | null;
  payment_date: string;
  amount: number;
  unallocated_amount?: string | number;
  status?: string;
  sender: string;
  sender_number?: string | null;
  receiver: string;
  gateway: string;
  reference_code: string;
  sepay_transaction_id: string;
  transfer_type: "in" | "out" | string;
  note: string;
  allocation_type?: string | null;
  alloc_note?: string | null;
  order_customer: string | null;
  order_status: string | null;
  allocations?: InvoiceAllocation[];
  allocation_count?: number;
  total_allocated?: number;
}

const allocationTypeLabels: Readonly<Record<string, string>> = {
  ORDER: "Gán đơn hàng",
  SUPPLIER: "Thanh toán NCC",
  SUPPLIER_ORDER: "Thanh toán NCC",
  FIXED_COST: "Chi phí cố định",
  PERSONAL_DEBT: "Trả nợ cá nhân",
  INSTALLMENT: "Trả góp theo kỳ",
  EXTERNAL_IMPORT: "Nhập ngoài luồng",
  CASH_WITHDRAWAL: "Rút tiền mặt",
  OPERATIONAL_EXPENSE: "Chi phí đột xuất",
  EXPENSE: "Chi phí vận hành",
  MONTHLY_EXPENSE: "Chi phí tháng",
  OTHER_INCOME: "Khách tip / Tặng thêm",
  CREDIT: "Ví credit",
  REFUND_CREDIT: "Hoàn credit khách hàng",
  OTHER: "Khác",
};

function resolveCounterpartyInfo(receipt: InvoiceReceipt) {
  const isOut = receipt.transfer_type === "out";
  const senderText = String(receipt.sender || "").trim();
  const receiverText = String(receipt.receiver || "").trim();
  const stk = String(receipt.sender_number || "").trim();

  // Tránh hiển thị lặp số TK shop (trên tiền ra là sender, trên tiền vào là receiver)
  const isLikelyShopNumber = (val: string) =>
    Boolean(val) && /^\d{8,15}$/.test(val.replace(/\s+/g, ""));

  let name = "";
  if (isOut) {
    if (receiverText && receiverText !== senderText && !isLikelyShopNumber(receiverText)) {
      name = receiverText;
    }
  } else {
    if (receipt.order_customer) {
      name = receipt.order_customer;
    } else if (senderText && senderText !== receiverText && !isLikelyShopNumber(senderText)) {
      name = senderText;
    }
  }

  return {
    isOut,
    directionLabel: isOut ? "Chuyển đến" : "Nhận từ",
    name,
    stk,
  };
}

function renderAllocationLabel(receipt: InvoiceReceipt) {
  if (receipt.entry_source === "MANUAL_EXPENSE" && receipt.manual_expense) {
    const isExternal = ["external_import", "mavn_import"].includes(
      receipt.manual_expense.expenseType
    );
    return (
      <div className="flex items-center gap-1.5 min-w-0">
        <span
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold shrink-0 ${
            isExternal
              ? "border-sky-400/25 bg-sky-500/12 text-sky-200"
              : "border-amber-400/25 bg-amber-500/12 text-amber-200"
          }`}
        >
          {isExternal ? "Nhập ngoài luồng" : "Chi phí tháng"}
        </span>
        {receipt.manual_expense.linkedOrderCode && (
          <span className="rounded-md border border-sky-400/20 bg-[#070C17] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-sky-300 truncate">
            {receipt.manual_expense.linkedOrderCode}
          </span>
        )}
      </div>
    );
  }

  const note = receipt.alloc_note?.trim();
  const webhookSupplier = note?.match(
    /^Tất toán công nợ NCC từ WEBHOOK: (NCC\d+) \| settledDebt=\S+ \| bankPaidAmount=\S+ \| suffixAmount=\S+$/
  )?.[1];
  const typeLabel = receipt.allocation_type && allocationTypeLabels[receipt.allocation_type];
  const supplierName = receipt.receiver?.trim().replace(/\s+\(\d+\)$/, "").trim();
  const label = webhookSupplier
    ? `Tất toán ${supplierName ? `NCC ${supplierName}` : webhookSupplier}`
    : note || typeLabel || "Chưa phân loại";
  const badgeStyle =
    !note && !typeLabel
      ? "border-slate-700/80 bg-slate-800/80 text-slate-300"
      : receipt.transfer_type === "out"
        ? "border-purple-400/25 bg-purple-500/12 text-purple-200"
        : "border-emerald-400/25 bg-emerald-500/12 text-emerald-200";
  return (
    <span
      title={label}
      className={`inline-block max-w-full truncate rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${badgeStyle}`}
    >
      {label}
    </span>
  );
}

interface TabCounts {
  orders: number;
  other: number;
  unlisted: number;
  all: number;
}

interface InvoicePagination {
  page: number;
  limit: number;
  totalOrders: number;
  totalPages: number;
}

interface DropdownAllocationOption {
  type: AllocationType;
  label: string;
  desc: string;
  colorClass: string;
  icon: React.ComponentType<{ className?: string }>;
}

const OUT_DROPDOWN_OPTIONS: DropdownAllocationOption[] = [
  {
    type: "REFUND_CREDIT",
    label: "Hoàn credit khách hàng",
    desc: "Gán khoản tiền ra vào credit",
    colorClass: "text-emerald-400",
    icon: CreditCard,
  },
  {
    type: "FIXED_COST",
    label: "Chi phí cố định",
    desc: "Server, mặt bằng, tool",
    colorClass: "text-purple-400",
    icon: Building2,
  },
  {
    type: "PERSONAL_DEBT",
    label: "Trả nợ cá nhân",
    desc: "Thẻ tín dụng, nợ ngoài",
    colorClass: "text-rose-400",
    icon: CreditCard,
  },
  {
    type: "INSTALLMENT",
    label: "Trả góp theo kỳ",
    desc: "Hợp đồng mua trả góp",
    colorClass: "text-cyan-400",
    icon: Calendar,
  },
  {
    type: "EXTERNAL_IMPORT",
    label: "Nhập ngoài luồng",
    desc: "Mua nguồn, NCC ngoài",
    colorClass: "text-amber-400",
    icon: PackagePlus,
  },
  {
    type: "SUPPLIER_ORDER",
    label: "Thanh toán NCC",
    desc: "Gán theo mã đơn",
    colorClass: "text-sky-400",
    icon: Link2,
  },
  {
    type: "CASH_WITHDRAWAL",
    label: "Rút tiền mặt",
    desc: "Tự cộng vào Ví Tiền Mặt cá nhân",
    colorClass: "text-amber-400",
    icon: Banknote,
  },
  {
    type: "OPERATIONAL_EXPENSE",
    label: "Chi phí đột xuất",
    desc: "Ăn uống, ngoài luồng",
    colorClass: "text-emerald-400",
    icon: DollarSign,
  },
];

const IN_DROPDOWN_OPTIONS: DropdownAllocationOption[] = [
  {
    type: "ORDER",
    label: "Đơn khách hàng",
    desc: "Gán mã #MAVC, #MAVL",
    colorClass: "text-cyan-400",
    icon: ShoppingCart,
  },
  {
    type: "OTHER_INCOME",
    label: "Khách tip / Tặng thêm",
    desc: "Thu ngoài luồng đơn",
    colorClass: "text-pink-400",
    icon: Gift,
  },
];

type TabType = "orders" | "unlisted" | "other";

export const ReceiptsPage: React.FC = () => {
  const notify = useNotification();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const activeTab: TabType =
    rawTab === "unlisted"
      ? "unlisted"
      : rawTab === "other" || rawTab === "expenses"
        ? "other"
        : "orders";
  const [receipts, setReceipts] = useState<InvoiceReceipt[]>([]);
  const [tabCounts, setTabCounts] = useState<TabCounts>({
    orders: 0,
    other: 0,
    unlisted: 0,
    all: 0,
  });
  const [pagination, setPagination] = useState<InvoicePagination>({
    page: 1,
    limit: 15,
    totalOrders: 0,
    totalPages: 1,
  });

  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<"all" | "in" | "out">("all");
  const [pageSize, setPageSize] = useState<number>(15);
  const { page, setPage, resetPage } = useUrlPagination(pagination.totalPages);

  // Slide-Over Drawer state (giữ selectedReceipt khi đóng để chạy mượt animation trượt ra)
  const [selectedReceipt, setSelectedReceipt] = useState<InvoiceReceipt | null>(null);
  const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [allocatingTarget, setAllocatingTarget] = useState<{
    receipt: InvoiceReceipt;
    initialType?: AllocationType | null;
  } | null>(null);
  const [openAllocMenu, setOpenAllocMenu] = useState<{
    receipt: InvoiceReceipt;
    openUpward: boolean;
    style: React.CSSProperties;
  } | null>(null);
  const allocTriggerRef = useRef<HTMLButtonElement | null>(null);
  const allocMenuRef = useRef<HTMLDivElement | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [isPendingBatchesOpen, setIsPendingBatchesOpen] = useState<boolean>(false);

  // Manual expense CRUD state (integrated directly into "Chi phí & ngoài luồng" table)
  const [expenseAccounts, setExpenseAccounts] = useState<PaymentAccount[]>([]);
  const [expenseCreateOpen, setExpenseCreateOpen] = useState<boolean>(false);
  const [expenseEditOpen, setExpenseEditOpen] = useState<boolean>(false);
  const [expenseDetailOpen, setExpenseDetailOpen] = useState<boolean>(false);
  const [activeManualExpense, setActiveManualExpense] = useState<StoreExpenseItem | null>(null);
  const [expenseSubmitting, setExpenseSubmitting] = useState<boolean>(false);
  const [expenseFormData, setExpenseFormData] = useState<ExpenseFormData>({
    amount: "",
    expense_type: "external_import",
    expense_date: new Date().toISOString().split("T")[0],
    reason: "",
    linked_order_code: "",
    shop_bank_account_id: "",
  });

  const fetchExpenseAccounts = useCallback(async () => {
    try {
      const res = await fetch("/api/store-profit-expenses/accounts");
      if (!res.ok) return;
      const json = await res.json();
      if (json.success && json.items) {
        setExpenseAccounts(json.items);
      }
    } catch (err) {
      console.error("Lỗi khi tải danh sách tài khoản chi:", err);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "other" && expenseAccounts.length === 0) {
      void fetchExpenseAccounts();
    }
  }, [activeTab, expenseAccounts.length, fetchExpenseAccounts]);

  useEffect(() => {
    if (!openAllocMenu) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        allocTriggerRef.current?.contains(target) ||
        allocMenuRef.current?.contains(target)
      ) {
        return;
      }
      setOpenAllocMenu(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenAllocMenu(null);
    };

    const handleScroll = () => setOpenAllocMenu(null);

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [openAllocMenu]);

  const handleToggleAllocMenu = (
    receipt: InvoiceReceipt,
    buttonEl: HTMLButtonElement
  ) => {
    if (openAllocMenu?.receipt.id === receipt.id) {
      setOpenAllocMenu(null);
      return;
    }
    allocTriggerRef.current = buttonEl;
    const rect = buttonEl.getBoundingClientRect();
    const isOutReceipt = receipt.transfer_type === "out";
    const itemCount = isOutReceipt ? OUT_DROPDOWN_OPTIONS.length : IN_DROPDOWN_OPTIONS.length;
    const estimatedHeight = itemCount * 48 + 46;
    const menuWidth = 274;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedHeight && rect.top > spaceBelow;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));

    setOpenAllocMenu({
      receipt,
      openUpward,
      style: {
        position: "fixed",
        left,
        width: menuWidth,
        zIndex: 9999,
        ...(openUpward
          ? { bottom: window.innerHeight - rect.top + 6 }
          : { top: rect.bottom + 6 }),
      },
    });
  };

  const handlePickAllocationType = (receipt: InvoiceReceipt, type: AllocationType) => {
    setOpenAllocMenu(null);
    setAllocatingTarget({ receipt, initialType: type });
  };

  const handleOpenDetail = (receipt: InvoiceReceipt) => {
    setOpenAllocMenu(null);
    if (receipt.entry_source === "MANUAL_EXPENSE" && receipt.manual_expense) {
      setActiveManualExpense(receipt.manual_expense);
      setExpenseDetailOpen(true);
      return;
    }
    setSelectedReceipt(receipt);
    setIsDetailDrawerOpen(true);
  };

  const handleCloseDetail = () => {
    setIsDetailDrawerOpen(false);
  };

  const handleCopyText = async (value: string, key: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handlePageSizeChange = (newSize: number) => {
    setPageSize(newSize);
    resetPage();
  };

  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
        tab: activeTab,
        search: search.trim(),
        type: typeFilter,
      });

      const res = await fetch(`/api/invoices?${params.toString()}`);
      if (!res.ok) throw new Error("Không thể tải danh sách biên lai");
      const json = await res.json();

      const rows: InvoiceReceipt[] = json.data || [];
      setReceipts(rows);
      if (json.tabCounts) setTabCounts(json.tabCounts);
      if (json.pagination) setPagination(json.pagination);

      // Đồng bộ biên lai đang mở trong SlideOverDrawer nếu dữ liệu mới cập nhật
      setSelectedReceipt((prev) => {
        if (!prev) return prev;
        const fresh = rows.find(
          (r) => (r.entry_source || "RECEIPT") === "RECEIPT" && r.id === prev.id
        );
        return fresh || prev;
      });
      setActiveManualExpense((prev) => {
        if (!prev) return prev;
        const fresh = rows.find(
          (r) => r.entry_source === "MANUAL_EXPENSE" && r.id === prev.id
        );
        return fresh?.manual_expense || prev;
      });
    } catch (err) {
      console.error("Lỗi khi tải biên lai:", err);
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, activeTab, search, typeFilter]);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  useRealtimeEvent(
    ["WEBHOOK_MONEY_IN", "ORDER_PAID", "ORDER_RENEWED", "SUPPLIER_DEBT_PAID"],
    () => {
      fetchInvoices();
    }
  );

  const handleTabChange = (tab: TabType) => {
    setOpenAllocMenu(null);
    const next = new URLSearchParams(searchParams);
    next.delete("page");
    next.delete("view");
    if (tab === "orders") {
      next.delete("tab");
    } else {
      next.set("tab", tab);
    }
    setSearchParams(next, { replace: true });
  };

  const openManualExpenseCreate = () => {
    if (expenseAccounts.length === 0) {
      void fetchExpenseAccounts();
    }
    const defaultAcc = expenseAccounts.find((a) => a.isDefault);
    setExpenseFormData({
      amount: "",
      expense_type: "external_import",
      expense_date: new Date().toISOString().split("T")[0],
      reason: "",
      linked_order_code: "",
      shop_bank_account_id: defaultAcc ? String(defaultAcc.id) : "",
    });
    setExpenseCreateOpen(true);
  };

  const openManualExpenseEdit = (item: StoreExpenseItem) => {
    if (expenseAccounts.length === 0) {
      void fetchExpenseAccounts();
    }
    setActiveManualExpense(item);
    setExpenseFormData({
      amount: item.amount.toLocaleString("vi-VN"),
      expense_type: ["external_import", "mavn_import"].includes(item.expenseType)
        ? "external_import"
        : "monthly_expense",
      expense_date: item.expenseDate,
      reason: item.reason || "",
      linked_order_code: item.linkedOrderCode || "",
      shop_bank_account_id: item.shopBankAccountId ? String(item.shopBankAccountId) : "",
    });
    setExpenseEditOpen(true);
  };

  const handleManualExpenseCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Number(expenseFormData.amount.replace(/\D/g, "")) || 0;
    if (amountNum <= 0) {
      notify.error("Vui lòng nhập số tiền hợp lệ (> 0 ₫)", "Lỗi Form");
      return;
    }
    if (!expenseFormData.reason.trim()) {
      notify.error("Vui lòng nhập lý do / diễn giải chi phí", "Lỗi Form");
      return;
    }

    setExpenseSubmitting(true);
    try {
      const res = await fetch("/api/store-profit-expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: amountNum,
          expense_type: expenseFormData.expense_type,
          expense_date: expenseFormData.expense_date,
          reason: expenseFormData.reason.trim(),
          linked_order_code: expenseFormData.linked_order_code.trim() || null,
          shop_bank_account_id: expenseFormData.shop_bank_account_id
            ? Number(expenseFormData.shop_bank_account_id)
            : null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Tạo bản ghi thất bại");
      }

      notify.success("Đã ghi nhận khoản chi thủ công thành công!", "Thành Công");
      setExpenseCreateOpen(false);
      void fetchExpenseAccounts();
      void fetchInvoices();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi khi tạo chi phí";
      notify.error(msg, "Thất Bại");
    } finally {
      setExpenseSubmitting(false);
    }
  };

  const handleManualExpenseEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeManualExpense) return;
    const amountNum = Number(expenseFormData.amount.replace(/\D/g, "")) || 0;
    if (amountNum <= 0) {
      notify.error("Số tiền phải lớn hơn 0 ₫", "Lỗi Form");
      return;
    }

    setExpenseSubmitting(true);
    try {
      const res = await fetch(`/api/store-profit-expenses/${activeManualExpense.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: amountNum,
          expense_type: expenseFormData.expense_type,
          expense_date: expenseFormData.expense_date,
          reason: expenseFormData.reason.trim(),
          linked_order_code: expenseFormData.linked_order_code.trim() || null,
          shop_bank_account_id: expenseFormData.shop_bank_account_id
            ? Number(expenseFormData.shop_bank_account_id)
            : null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Cập nhật thất bại");
      }

      notify.success("Đã cập nhật bản ghi chi thủ công!", "Thành Công");
      setExpenseEditOpen(false);
      void fetchExpenseAccounts();
      void fetchInvoices();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi khi cập nhật chi phí";
      notify.error(msg, "Thất Bại");
    } finally {
      setExpenseSubmitting(false);
    }
  };

  const handleManualExpenseDelete = (item: StoreExpenseItem) => {
    notify.confirm({
      title: "Xác Nhận Xóa Chi Phí",
      message: `Xác nhận xóa bản ghi chi phí "${item.reason}" (${item.amount.toLocaleString("vi-VN")} ₫)?`,
      confirmText: "Xóa Bản Ghi",
      danger: true,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/store-profit-expenses/${item.id}`, {
            method: "DELETE",
          });
          const json = await res.json();
          if (!res.ok || !json.success) {
            throw new Error(json.error || "Xóa thất bại");
          }

          notify.success("Đã xóa bản ghi chi phí thành công!", "Đã Xóa");
          if (activeManualExpense?.id === item.id) {
            setExpenseDetailOpen(false);
          }
          void fetchExpenseAccounts();
          void fetchInvoices();
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "Lỗi khi xóa chi phí";
          notify.error(msg, "Thất Bại");
        }
      },
    });
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    resetPage();
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "—";
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      const [y, m, d] = dateStr.split("-");
      return `${d}/${m}/${y}`;
    }
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();
    const hours = String(d.getHours()).padStart(2, "0");
    const mins = String(d.getMinutes()).padStart(2, "0");
    return `${day}/${month}/${year} ${hours}:${mins}`;
  };

  const totalReceiptsCount =
    tabCounts.all || tabCounts.orders + tabCounts.unlisted + tabCounts.other;

  const tabs: ReadonlyArray<TabSwitcherItem<TabType>> = [
    {
      key: "orders",
      label: "Biên lai đơn",
      shortLabel: "Biên lai đơn",
      count: tabCounts.orders,
      icon: CheckCircle2,
      accent: "emerald",
    },
    {
      key: "unlisted",
      label: "Chưa liệt kê",
      shortLabel: "Chưa liệt kê",
      count: tabCounts.unlisted,
      icon: HelpCircle,
      accent: "sky",
    },
    {
      key: "other",
      label: "Chi phí & ngoài luồng",
      shortLabel: "Chi phí khác",
      count: tabCounts.other,
      icon: TrendingDown,
      accent: "purple",
    },
  ];

  // Computed metadata for SlideOverDrawer
  const drawerIsOut = selectedReceipt?.transfer_type === "out";
  const drawerUnallocated = Number(selectedReceipt?.unallocated_amount || 0);
  const drawerAllocated = selectedReceipt
    ? Number(selectedReceipt.total_allocated ?? Math.max(0, selectedReceipt.amount - drawerUnallocated))
    : 0;
  const drawerAllocPct =
    selectedReceipt && selectedReceipt.amount > 0
      ? Math.min(100, Math.round((drawerAllocated / selectedReceipt.amount) * 100))
      : 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Flush Page Header (G1) */}
      <PageHeader
        title="Biên Lai Thanh Toán"
        subtitle="Toàn bộ biên lai ngân hàng, phân loại tự động và đối soát tài chính"
        badge={`Tổng: ${formatNumber(totalReceiptsCount)} biên lai`}
        icon={Receipt}
        iconAccent="sky"
        actions={
          <>
            <button
              type="button"
              onClick={() => setIsPendingBatchesOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/25 bg-[#101B30] px-3 py-2 text-xs font-semibold text-sky-200 shadow-[inset_0_1px_0_rgba(148,184,242,0.14)] transition hover:border-sky-400/45 hover:bg-[#152440] active:scale-95 cursor-pointer"
              title="Xem danh sách các đợt gộp đơn đang chờ khách chuyển tiền"
            >
              <Layers className="h-3.5 w-3.5 text-sky-400" />
              <span>Đợt gộp đang chờ</span>
            </button>

            <button
              type="button"
              onClick={fetchInvoices}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/15 bg-[#0D1628] px-3 py-2 text-xs font-medium text-slate-200 shadow-[inset_0_1px_0_rgba(148,184,242,0.10)] transition hover:border-sky-400/30 hover:bg-[#13203A] active:scale-95 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-sky-400 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>

            <button
              type="button"
              onClick={() => setIsCreateModalOpen(true)}
              className="btn-3d-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo mới</span>
            </button>
          </>
        }
      />

      {/* 2. 3 Static KPI Cards (Display-only, C3) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard
          title="Biên lai đơn"
          value={`${formatNumber(tabCounts.orders)} biên lai`}
          subtitle="Khớp thành công 100% với mã đơn"
          accent="emerald"
          icon={CheckCircle2}
        />
        <StatCard
          title="Chưa được liệt kê"
          value={`${formatNumber(tabCounts.unlisted)} biên lai`}
          subtitle="Chưa được định danh / tiền tự do"
          accent="cyan"
          icon={HelpCircle}
        />
        <StatCard
          title="Chi phí & ngoài luồng"
          value={`${formatNumber(tabCounts.other)} biên lai`}
          subtitle="Đã xác nhận tài chính & gắn log"
          accent="purple"
          icon={TrendingDown}
        />
      </div>

      {/* 3. Main Receipts Workspace Panel (3-Tab Bar + Filter Bar + 3D Floating Table) */}
      <div className="panel-3d overflow-hidden">
        {/* Top Toolbar: 3 Tabs + Search + Flow Filter */}
        <div className="border-b border-sky-400/[0.10] bg-[#0B1324] p-3 sm:p-4 space-y-3">
          <TabSwitcher tabs={tabs} activeTab={activeTab} onChange={handleTabChange} />

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <SearchInput
              value={search}
              onChange={handleSearchChange}
              placeholder="Tìm mã đơn, nội dung chuyển khoản, người gửi, mã SePay..."
              className="w-full sm:max-w-md"
            />

            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              {activeTab === "other" && (
                <button
                  type="button"
                  onClick={openManualExpenseCreate}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:border-amber-400/55 hover:bg-amber-500/25 active:scale-95 cursor-pointer"
                >
                  <PackagePlus className="h-3.5 w-3.5 text-amber-300" />
                  <span>Ghi nhận chi thủ công</span>
                </button>
              )}

              <SegmentedControl
                value={typeFilter}
                onChange={(val) => {
                  setTypeFilter(val);
                  resetPage();
                }}
                options={[
                  { value: "all", label: "Tất cả", accent: "sky" },
                  { value: "in", label: "Tiền vào", accent: "emerald" },
                  { value: "out", label: "Tiền ra", accent: "rose" },
                ]}
              />
            </div>
          </div>
        </div>

        {/* Mobile 3D Card List (< 640px) */}
        <div className="block sm:hidden bg-[#070C17] p-2.5 space-y-2.5">
          {loading ? (
            <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
              <div className="w-7 h-7 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs">Đang tải biên lai thanh toán...</span>
            </div>
          ) : receipts.length === 0 ? (
            <div className="py-12 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
              <Receipt className="w-9 h-9 text-slate-600 stroke-[1.5]" />
              <span className="text-xs font-medium text-slate-300">Không tìm thấy biên lai nào</span>
              <span className="text-[11px] text-slate-500">Thử chọn tab khác hoặc đổi từ khóa</span>
            </div>
          ) : (
            receipts.map((receipt) => {
              const isOut = receipt.transfer_type === "out";
              const unallocatedAmount = Number(receipt.unallocated_amount || 0);
              const isPartial =
                receipt.status === "PARTIALLY_ALLOCATED" ||
                Boolean(receipt.allocation_count && receipt.allocation_count > 0);
              const displayAmount =
                activeTab === "unlisted" && receipt.unallocated_amount !== undefined
                  ? unallocatedAmount
                  : receipt.amount;

              const renderMobilePrimaryLabel = () => {
                if (activeTab === "orders") {
                  return receipt.id_order ? (
                    <span className="rounded-lg border border-sky-400/30 bg-sky-500/12 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-200">
                      {receipt.id_order}
                    </span>
                  ) : (
                    <span className="text-[11px] italic text-slate-500">Chưa gán đơn</span>
                  );
                }

                if (activeTab === "other") {
                  return renderAllocationLabel(receipt);
                }

                return (
                  <span className="rounded-lg border border-slate-700/80 bg-slate-800/80 px-2 py-0.5 font-mono text-[11px] text-slate-200">
                    {receipt.sepay_transaction_id || receipt.reference_code || `#REC-${receipt.id}`}
                  </span>
                );
              };

              const primaryParty =
                activeTab === "orders"
                  ? receipt.order_customer || receipt.sender || "Khách hàng ngân hàng"
                  : activeTab === "other"
                    ? receipt.note || "—"
                    : receipt.sender || "Giao dịch chuyển khoản";

              const isManual = receipt.entry_source === "MANUAL_EXPENSE";
              const isSelected = isManual
                ? expenseDetailOpen && activeManualExpense?.id === receipt.id
                : isDetailDrawerOpen && selectedReceipt?.id === receipt.id;

              return (
                <div
                  key={`mobile-${receipt.entry_source || "RECEIPT"}-${receipt.id}`}
                  onClick={() => handleOpenDetail(receipt)}
                  className={`rounded-2xl border p-3.5 transition-all active:scale-[0.99] cursor-pointer space-y-2.5 ${
                    isSelected
                      ? "bg-[#162440] border-sky-400/45 shadow-[inset_0_1px_0_rgba(148,184,242,0.18)]"
                      : "bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)]"
                  }`}
                >
                  {/* Line 1: Code / Category | Amount */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5">
                      {renderMobilePrimaryLabel()}
                    </div>
                    <div className="flex shrink-0 items-center gap-1 font-mono text-xs font-extrabold tabular-nums">
                      {isOut ? (
                        <ArrowDownLeft className="h-3.5 w-3.5 text-rose-400" />
                      ) : (
                        <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
                      )}
                      <span className={isOut ? "text-rose-400" : "text-emerald-400"}>
                        {formatCurrency(displayAmount)}
                      </span>
                    </div>
                  </div>

                  {/* Line 2: Customer / Partner & Timestamp */}
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-100" title={primaryParty}>
                        {primaryParty}
                      </div>
                      {activeTab !== "other" && receipt.sender_number && (
                        <div className="truncate font-mono text-[10.5px] text-slate-400">
                          STK: {receipt.sender_number}
                        </div>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-[10.5px] text-slate-400 tabular-nums">
                      {formatDate(receipt.payment_date)}
                    </span>
                  </div>

                  {/* Line 3: Partial info or note */}
                  {activeTab === "unlisted" ? (
                    <div className="space-y-1 text-[11px] text-slate-300">
                      {isPartial && (
                        <div className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1 text-[10.5px] text-amber-200 font-mono tabular-nums">
                          Gốc {formatCurrency(receipt.amount)} • Đã gán{" "}
                          {formatCurrency(receipt.total_allocated || receipt.amount - unallocatedAmount)} (
                          {receipt.allocation_count || 1} mục)
                        </div>
                      )}
                      {receipt.note && (
                        <p className="line-clamp-2 break-words font-mono text-[11px] text-slate-400">
                          {receipt.note}
                        </p>
                      )}
                    </div>
                  ) : (
                    activeTab !== "other" &&
                    (receipt.note || receipt.alloc_note) && (
                      <p className="line-clamp-1 break-words font-mono text-[11px] text-slate-400">
                        {receipt.alloc_note ? `${receipt.alloc_note} · ` : ""}
                        {receipt.note || ""}
                      </p>
                    )
                  )}

                  {/* Line 4: Allocation count badge & Quick Allocate button */}
                  <div className="flex items-center justify-between gap-2 border-t border-sky-400/[0.10] pt-2">
                    {isManual ? (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/25 bg-amber-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-amber-200">
                        <PackagePlus className="h-3 w-3 text-amber-300" />
                        <span>
                          Thủ công ·{" "}
                          {receipt.manual_expense?.shopBankAccountId
                            ? receipt.manual_expense.bankAccountScope === "SHOP"
                              ? "TK Shop"
                              : "Ví CN"
                            : "Tiền mặt"}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-sky-400/15 bg-[#0B1324] px-2 py-0.5 text-[10.5px] font-semibold text-slate-300">
                        <GitBranch className="h-3 w-3 text-sky-400" />
                        <span>{receipt.allocation_count || (activeTab === "unlisted" ? 0 : 1)} mục phân bổ</span>
                      </span>
                    )}

                    {(activeTab === "unlisted" || unallocatedAmount > 0) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleAllocMenu(receipt, e.currentTarget);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 cursor-pointer active:scale-95"
                      >
                        <span>{isPartial ? "Phân bổ tiếp" : "Phân bổ"}</span>
                        <ChevronDown
                          className={`h-3 w-3 transition-transform duration-150 ${
                            openAllocMenu?.receipt.id === receipt.id ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop 3D Floating Row Cards Table (>= 640px, T2) */}
        <div className="hidden sm:block bg-[#070C17] px-3 py-2 overflow-x-auto custom-scrollbar min-h-[380px]">
          <table className="w-full text-left border-separate border-spacing-y-2 text-xs">
            <thead>
              <tr className="text-[10.5px] font-bold text-slate-400 uppercase tracking-[0.08em] select-none whitespace-nowrap">
                {activeTab === "orders" && (
                  <>
                    <th className="bg-[#0B1324] py-3 px-4 rounded-l-xl border-y border-l border-sky-400/[0.08] min-w-[150px]">
                      MÃ ĐƠN GỐC
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] min-w-[140px]">
                      SỐ TIỀN
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] min-w-[150px] text-center">
                      PHÂN BỔ / NGUỒN
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] min-w-[180px]">
                      NGƯỜI GỬI
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 rounded-r-xl border-y border-r border-sky-400/[0.08] min-w-[150px] text-right">
                      NGÀY THANH TOÁN
                    </th>
                  </>
                )}
                {activeTab === "unlisted" && (
                  <>
                    <th className="bg-[#0B1324] py-3 px-4 rounded-l-xl border-y border-l border-sky-400/[0.08] min-w-[150px]">
                      MÃ GIAO DỊCH / REF
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] min-w-[135px]">
                      SỐ TIỀN CÒN DƯ
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] min-w-[155px]">
                      PHÂN BỔ NHANH
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] min-w-[200px]">
                      GỬI / NHẬN
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] min-w-[240px]">
                      NỘI DUNG CHUYỂN KHOẢN
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 rounded-r-xl border-y border-r border-sky-400/[0.08] min-w-[130px] text-right">
                      NGÀY NHẬN TIỀN
                    </th>
                  </>
                )}
                {activeTab === "other" && (
                  <>
                    <th className="bg-[#0B1324] py-3 px-4 rounded-l-xl border-y border-l border-sky-400/[0.08] min-w-[180px]">
                      HẠNG MỤC / LOẠI GIAO DỊCH
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] min-w-[140px]">
                      SỐ TIỀN
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] min-w-[150px] text-center">
                      PHÂN BỔ / NGUỒN
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] min-w-[210px]">
                      NỘI DUNG CHUYỂN KHOẢN
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 rounded-r-xl border-y border-r border-sky-400/[0.08] min-w-[150px] text-right">
                      NGÀY GIAO DỊCH
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={activeTab === "unlisted" ? 6 : 5} className="py-16 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-3">
                      <div className="w-8 h-8 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
                      <span>Đang tải biên lai thanh toán...</span>
                    </div>
                  </td>
                </tr>
              ) : receipts.length === 0 ? (
                <tr>
                  <td colSpan={activeTab === "unlisted" ? 6 : 5} className="py-16 text-center text-slate-500">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Receipt className="w-10 h-10 text-slate-600 stroke-[1.5]" />
                      <span className="text-sm font-medium text-slate-300">
                        Không tìm thấy biên lai nào
                      </span>
                      <span className="text-xs text-slate-500">
                        Thử chọn tab khác hoặc thay đổi từ khóa tìm kiếm
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                receipts.map((receipt) => {
                  const isManual = receipt.entry_source === "MANUAL_EXPENSE";
                  const isOut = receipt.transfer_type === "out";
                  const unallocatedAmount = Number(receipt.unallocated_amount || 0);
                  const isPartial =
                    receipt.status === "PARTIALLY_ALLOCATED" ||
                    Boolean(receipt.allocation_count && receipt.allocation_count > 0);
                  const isSelected = isManual
                    ? expenseDetailOpen && activeManualExpense?.id === receipt.id
                    : isDetailDrawerOpen && selectedReceipt?.id === receipt.id;

                  const cellBase = isSelected
                    ? "bg-[#162440] border-sky-400/45 shadow-[inset_0_1px_0_rgba(148,184,242,0.18)]"
                    : "bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35";

                  const renderColumn1 = () => {
                    if (activeTab === "orders") {
                      return receipt.id_order ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-sky-500/12 text-sky-200 border border-sky-400/25 font-mono font-bold">
                          {receipt.id_order}
                        </span>
                      ) : (
                        <span className="text-slate-500 italic font-normal">Chưa gán đơn</span>
                      );
                    }

                    if (activeTab === "other") {
                      return <div className="max-w-[230px]">{renderAllocationLabel(receipt)}</div>;
                    }

                    return (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#0B1324] text-slate-200 border border-sky-400/15 font-mono">
                        {receipt.sepay_transaction_id || receipt.reference_code || `#REC-${receipt.id}`}
                      </span>
                    );
                  };

                  const renderColumn4 = () => {
                    if (activeTab === "orders") {
                      return (
                        <div className="truncate max-w-[240px]">
                          <div className="font-semibold text-slate-100 truncate">
                            {receipt.order_customer || receipt.sender || "Khách hàng ngân hàng"}
                          </div>
                          {receipt.sender_number && (
                            <div className="text-[11px] text-slate-400 font-mono truncate">
                              STK: {receipt.sender_number}
                            </div>
                          )}
                        </div>
                      );
                    }

                    if (activeTab === "other") {
                      return (
                        <div
                          className="max-w-[300px] truncate font-mono text-[11px] text-slate-400"
                          title={receipt.note}
                        >
                          {receipt.note || "—"}
                        </div>
                      );
                    }

                    const party = resolveCounterpartyInfo(receipt);
                    return (
                      <div className="space-y-1 max-w-[230px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${
                              party.isOut
                                ? "bg-rose-500/12 border-rose-400/28 text-rose-300"
                                : "bg-emerald-500/12 border-emerald-400/28 text-emerald-300"
                            }`}
                          >
                            {party.directionLabel}
                          </span>
                          {party.name && (
                            <span
                              className="font-semibold text-slate-100 truncate"
                              title={party.name}
                            >
                              {party.name}
                            </span>
                          )}
                        </div>
                        {party.stk ? (
                          <div
                            className="text-[11.5px] text-sky-300 font-mono font-semibold truncate"
                            title={`STK: ${party.stk}`}
                          >
                            STK: {party.stk}
                          </div>
                        ) : !party.name ? (
                          <div className="text-[11px] text-slate-500">—</div>
                        ) : null}
                      </div>
                    );
                  };

                  return (
                    <tr
                      key={`${receipt.entry_source || "RECEIPT"}-${receipt.id}`}
                      onClick={() => handleOpenDetail(receipt)}
                      className="group cursor-pointer transition-colors"
                    >
                      {/* Column 1 */}
                      <td
                        className={`py-3.5 px-4 rounded-l-xl border-y border-l transition-colors ${cellBase}`}
                      >
                        {renderColumn1()}
                      </td>

                      {/* Column 2: Amount */}
                      <td
                        className={`py-3.5 px-4 border-y font-bold font-mono tabular-nums transition-colors ${cellBase}`}
                      >
                        <div className="flex items-center gap-1.5">
                          {isOut ? (
                            <ArrowDownLeft className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          )}
                          <span className={isOut ? "text-rose-400" : "text-emerald-400"}>
                            {formatCurrency(
                              activeTab === "unlisted" && receipt.unallocated_amount !== undefined
                                ? unallocatedAmount
                                : receipt.amount
                            )}
                          </span>
                        </div>
                      </td>

                      {/* Column 3: Allocation Status / Quick Allocate */}
                      {activeTab === "unlisted" ? (
                        <td
                          className={`py-3.5 px-4 border-y whitespace-nowrap transition-colors ${cellBase}`}
                        >
                          <div className="space-y-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleAllocMenu(receipt, e.currentTarget);
                              }}
                              title="Chọn loại để phân bổ ngay"
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold text-xs transition-all cursor-pointer active:scale-95 ${
                                openAllocMenu?.receipt.id === receipt.id
                                  ? "bg-sky-500/25 border-sky-400/60 text-white shadow-sm"
                                  : "bg-sky-500/12 hover:bg-sky-500/22 border-sky-400/35 text-sky-200"
                              }`}
                            >
                              <span>{isPartial ? "Phân bổ tiếp" : "Phân bổ"}</span>
                              <ChevronDown
                                className={`w-3.5 h-3.5 opacity-80 transition-transform duration-150 ${
                                  openAllocMenu?.receipt.id === receipt.id ? "rotate-180" : ""
                                }`}
                              />
                            </button>
                            {isPartial && (
                              <div className="text-[10.5px] text-amber-300/90 font-mono tabular-nums">
                                Gốc {formatCurrency(receipt.amount)} • Đã gán{" "}
                                {formatCurrency(
                                  receipt.total_allocated || receipt.amount - unallocatedAmount
                                )}{" "}
                                ({receipt.allocation_count || 1} mục)
                              </div>
                            )}
                          </div>
                        </td>
                      ) : (
                        <td
                          className={`py-3.5 px-4 border-y text-center whitespace-nowrap transition-colors ${cellBase}`}
                        >
                          {isManual && receipt.manual_expense ? (
                            <div className="inline-flex items-center justify-center gap-1">
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[10.5px] font-bold ${
                                  receipt.manual_expense.shopBankAccountId &&
                                  receipt.manual_expense.bankAccountScope === "SHOP"
                                    ? "border-indigo-400/30 bg-indigo-500/15 text-indigo-200"
                                    : "border-amber-400/25 bg-amber-500/10 text-amber-200"
                                }`}
                              >
                                {receipt.manual_expense.shopBankAccountId
                                  ? receipt.manual_expense.bankAccountScope === "SHOP"
                                    ? "TK Shop"
                                    : "Ví CN"
                                  : "Tiền mặt"}
                              </span>
                              <span className="rounded-md border border-slate-700/70 bg-[#0B1324] px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                                Thủ công
                              </span>
                            </div>
                          ) : (
                            <div className="inline-flex items-center justify-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                                  (receipt.allocation_count || 0) > 1
                                    ? "bg-purple-500/15 text-purple-200 border-purple-400/30"
                                    : "bg-[#0B1324] text-slate-300 border-sky-400/15"
                                }`}
                              >
                                <span>{receipt.allocation_count || 1} mục</span>
                              </span>
                              {unallocatedAmount > 0 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleAllocMenu(receipt, e.currentTarget);
                                  }}
                                  title="Phân bổ số dư còn lại"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/12 hover:bg-sky-500/22 text-sky-200 border border-sky-400/30 text-[11px] font-semibold transition cursor-pointer active:scale-95"
                                >
                                  <span>+ Dư</span>
                                  <ChevronDown className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      )}

                      {/* Column 4: Party / Content */}
                      <td className={`py-3.5 px-4 border-y transition-colors ${cellBase}`}>
                        {renderColumn4()}
                      </td>

                      {/* Column 5 (Unlisted only): Nội dung chuyển khoản */}
                      {activeTab === "unlisted" && (
                        <td className={`py-3.5 px-4 border-y transition-colors ${cellBase}`}>
                          <div
                            className="max-w-[340px] line-clamp-2 break-words font-mono text-[11.5px] text-slate-300 leading-relaxed"
                            title={receipt.note || ""}
                          >
                            {receipt.note || "—"}
                          </div>
                        </td>
                      )}

                      {/* Last Column: Payment Date */}
                      <td
                        className={`py-3.5 px-4 rounded-r-xl border-y border-r text-right font-mono text-slate-400 text-[11px] tabular-nums whitespace-nowrap transition-colors ${cellBase}`}
                      >
                        {formatDate(receipt.payment_date)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-4 py-3 bg-[#0B1324] border-t border-sky-400/[0.10]">
          <TablePagination
            currentPage={page}
            totalPages={pagination.totalPages}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={handlePageSizeChange}
            disabled={loading}
            className="pt-0 border-t-0"
          />
        </div>
      </div>

      {/* 4. Slide-Over Drawer Chi Tiết Biên Lai & Lịch Sử Phân Bổ */}
      {selectedReceipt && (
        <SlideOverDrawer
          isOpen={isDetailDrawerOpen}
          onClose={handleCloseDetail}
          size="md"
          hideCloseButton
          icon={
            <IconPedestal
              icon={Receipt}
              accent={drawerIsOut ? "rose" : "emerald"}
              size="sm"
            />
          }
          title={
            <span className="inline-flex items-center gap-2">
              <span>Biên lai #{selectedReceipt.id}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${
                  drawerIsOut
                    ? "border-rose-400/30 bg-rose-500/15 text-rose-200"
                    : "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                }`}
              >
                {drawerIsOut ? (
                  <>
                    <ArrowDownLeft className="h-3 w-3" /> Tiền ra
                  </>
                ) : (
                  <>
                    <ArrowUpRight className="h-3 w-3" /> Tiền vào
                  </>
                )}
              </span>
            </span>
          }
          subtitle={`${selectedReceipt.gateway || "VPBank"} · ${formatDate(selectedReceipt.payment_date)}`}
          headerActions={
            <div
              className={`rounded-xl border px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums ${
                drawerIsOut
                  ? "border-rose-400/30 bg-rose-500/12 text-rose-300"
                  : "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
              }`}
            >
              {drawerIsOut ? "-" : "+"}
              {formatCurrency(selectedReceipt.amount)}
            </div>
          }
          footer={
            <div className="flex items-center justify-between gap-2.5 w-full">
              <button
                type="button"
                onClick={handleCloseDetail}
                className="rounded-xl border border-sky-400/15 bg-[#101B30] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-400/30 hover:bg-[#162440] cursor-pointer"
              >
                Đóng
              </button>

              {drawerUnallocated > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedReceipt;
                    handleCloseDetail();
                    setAllocatingTarget({ receipt: target, initialType: null });
                  }}
                  className="btn-3d-primary flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span>
                    {drawerAllocated > 0 ? "Phân bổ tiếp số dư" : "Phân bổ ngay"} (
                    {formatCurrency(drawerUnallocated)})
                  </span>
                </button>
              )}
            </div>
          }
        >
          <div className="space-y-3.5">
            {/* Block 1: Thông tin định danh & giao dịch */}
            <div className="sub-block-3d p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Landmark className="h-4 w-4 text-sky-400" />
                  <span>Thông tin giao dịch</span>
                </div>
                {selectedReceipt.id_order ? (
                  <span className="rounded-lg border border-sky-400/30 bg-sky-500/12 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-200">
                    #{selectedReceipt.id_order}
                  </span>
                ) : (
                  renderAllocationLabel(selectedReceipt)
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-sky-400/[0.10] bg-[#0B1324] px-3 py-2">
                  {(() => {
                    const party = resolveCounterpartyInfo(selectedReceipt);
                    return (
                      <>
                        <div className="text-[10.5px] text-slate-400 flex items-center gap-1.5">
                          <span>Gửi / Nhận</span>
                          <span
                            className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold border ${
                              party.isOut
                                ? "bg-rose-500/12 border-rose-400/25 text-rose-300"
                                : "bg-emerald-500/12 border-emerald-400/25 text-emerald-300"
                            }`}
                          >
                            {party.directionLabel}
                          </span>
                        </div>
                        {party.name && (
                          <div className="mt-0.5 font-semibold text-slate-100 truncate">
                            {party.name}
                          </div>
                        )}
                        <div className="mt-0.5 font-mono text-[11px] text-sky-300 truncate">
                          {party.stk ? `STK: ${party.stk}` : !party.name ? "—" : ""}
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div className="rounded-xl border border-sky-400/[0.10] bg-[#0B1324] px-3 py-2">
                  <div className="text-[10.5px] text-slate-400">Ngân hàng</div>
                  <div className="mt-0.5 font-semibold text-slate-100 truncate">
                    {selectedReceipt.gateway || "VPBank"}
                  </div>
                </div>

                <div className="rounded-xl border border-sky-400/[0.10] bg-[#0B1324] px-3 py-2">
                  <div className="flex items-center justify-between gap-1 text-[10.5px] text-slate-400">
                    <span>Mã SePay</span>
                    {selectedReceipt.sepay_transaction_id && (
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(selectedReceipt.sepay_transaction_id, "sepay")
                        }
                        className="text-sky-400 hover:text-sky-300 cursor-pointer"
                        title="Sao chép mã SePay"
                      >
                        {copiedKey === "sepay" ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-200 truncate">
                    {selectedReceipt.sepay_transaction_id || "—"}
                  </div>
                </div>

                <div className="rounded-xl border border-sky-400/[0.10] bg-[#0B1324] px-3 py-2">
                  <div className="flex items-center justify-between gap-1 text-[10.5px] text-slate-400">
                    <span>Mã tham chiếu Ref</span>
                    {selectedReceipt.reference_code && (
                      <button
                        type="button"
                        onClick={() => handleCopyText(selectedReceipt.reference_code, "ref")}
                        className="text-sky-400 hover:text-sky-300 cursor-pointer"
                        title="Sao chép mã Ref"
                      >
                        {copiedKey === "ref" ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-200 truncate">
                    {selectedReceipt.reference_code || "—"}
                  </div>
                </div>
              </div>

              {/* Thanh tiến độ phân bổ */}
              <div className="rounded-xl border border-sky-400/[0.10] bg-[#0B1324] p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Tiến độ phân bổ</span>
                  <span className="font-mono font-bold text-slate-200 tabular-nums">
                    {drawerAllocPct}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      drawerUnallocated > 0
                        ? "bg-gradient-to-r from-sky-400 to-amber-400"
                        : "bg-gradient-to-r from-emerald-400 to-cyan-400"
                    }`}
                    style={{ width: `${drawerAllocPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                  <span className="text-emerald-300">
                    Đã phân bổ: <strong>{formatCurrency(drawerAllocated)}</strong>
                  </span>
                  <span className={drawerUnallocated > 0 ? "text-amber-300" : "text-slate-400"}>
                    Còn dư: <strong>{formatCurrency(drawerUnallocated)}</strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Block 2: Lịch sử phân bổ (Child Allocations — thay thế Expandable Row) */}
            <div className="sub-block-3d p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <GitBranch className="h-4 w-4 text-purple-400" />
                  <span>Lịch sử phân bổ</span>
                </div>
                <span className="rounded-full border border-purple-400/25 bg-purple-500/12 px-2 py-0.5 font-mono text-[10.5px] font-bold text-purple-200 tabular-nums">
                  {selectedReceipt.allocations?.length || 0} mục
                </span>
              </div>

              {!selectedReceipt.allocations || selectedReceipt.allocations.length === 0 ? (
                <div className="rounded-xl border border-dashed border-sky-400/15 bg-[#0B1324]/70 py-5 text-center text-xs text-slate-500">
                  Chưa có lịch sử phân bổ chi tiết cho biên lai này.
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedReceipt.allocations.map((alloc, idx) => (
                    <div
                      key={alloc.id}
                      className="rounded-xl border border-sky-400/[0.12] bg-[#0B1324] p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-[10.5px] font-bold text-slate-500">
                            #{idx + 1}
                          </span>
                          <span className="rounded-md border border-sky-400/25 bg-sky-500/12 px-1.5 py-0.5 text-[10px] font-bold text-sky-200 truncate">
                            {allocationTypeLabels[alloc.allocation_type] || alloc.allocation_type}
                          </span>
                          {alloc.created_by === "AUTO_STK" && (
                            <span
                              className="rounded-md border border-emerald-400/30 bg-emerald-500/12 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-300 shrink-0"
                              title="Tự động phân bổ theo lịch sử STK đối tác"
                            >
                              Tự động STK
                            </span>
                          )}
                          {(alloc.supplier_order_code || alloc.target_code) && (
                            <span className="font-mono text-[11px] font-bold text-white truncate">
                              {alloc.supplier_order_code || alloc.target_code}
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-xs font-bold text-emerald-400 tabular-nums">
                          {formatCurrency(alloc.amount)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-400">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="h-3 w-3 text-slate-500" />
                          {formatDate(alloc.created_at)}
                        </span>
                        <span className="font-mono tabular-nums">
                          Dư sau gán: {formatCurrency(alloc.remaining_balance)}
                        </span>
                      </div>

                      {alloc.note && (
                        <div className="rounded-lg bg-[#070C17] px-2.5 py-1.5 font-mono text-[10.5px] text-slate-300 break-words">
                          {alloc.note}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Block 3: Ghi chú phân bổ & Nội dung chuyển khoản gốc */}
            <div className="sub-block-3d p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <FileText className="h-4 w-4 text-amber-400" />
                  <span>Nội dung chuyển khoản</span>
                </div>
                {selectedReceipt.note && (
                  <button
                    type="button"
                    onClick={() => handleCopyText(selectedReceipt.note, "note")}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-400/20 bg-sky-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-sky-200 hover:bg-sky-500/20 cursor-pointer"
                  >
                    {copiedKey === "note" ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" /> Đã chép
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Chép nội dung
                      </>
                    )}
                  </button>
                )}
              </div>

              {selectedReceipt.alloc_note && (
                <div>
                  <div className="mb-1 text-[10.5px] font-semibold text-sky-300">
                    Ghi chú log phân bổ
                  </div>
                  <div className="rounded-xl border border-sky-400/25 bg-sky-500/10 p-2.5 font-mono text-[11px] leading-relaxed text-sky-100 break-words">
                    {selectedReceipt.alloc_note}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1 text-[10.5px] font-medium text-slate-400">
                  Nội dung chuyển khoản gốc
                </div>
                <div className="rounded-xl border border-sky-400/[0.10] bg-[#070C17] p-2.5 font-mono text-[11px] leading-relaxed text-slate-300 break-words">
                  {selectedReceipt.note || "Không có nội dung"}
                </div>
              </div>
            </div>
          </div>
        </SlideOverDrawer>
      )}

      {/* Portal Dropdown Chọn Loại Phân Bổ (outer-shell-3d) */}
      {openAllocMenu &&
        typeof document !== "undefined" &&
        ReactDOM.createPortal(
          <div
            ref={allocMenuRef}
            style={openAllocMenu.style}
            role="menu"
            className={`outer-shell-3d p-1.5 rounded-2xl space-y-1 ${
              openAllocMenu.openUpward ? "dropdown-menu-up" : "dropdown-menu-down"
            }`}
          >
            <div className="px-2.5 py-1.5 border-b border-sky-400/[0.12] flex items-center justify-between text-[10px] uppercase font-bold text-slate-400">
              <span>
                {openAllocMenu.receipt.transfer_type === "out"
                  ? `Chọn loại phân bổ chi (${OUT_DROPDOWN_OPTIONS.length})`
                  : `Chọn loại phân bổ thu (${IN_DROPDOWN_OPTIONS.length})`}
              </span>
              <span className="font-mono text-slate-500">
                #
                {openAllocMenu.receipt.sepay_transaction_id ||
                  openAllocMenu.receipt.reference_code ||
                  openAllocMenu.receipt.id}
              </span>
            </div>
            <div className="space-y-0.5 pt-0.5">
              {(openAllocMenu.receipt.transfer_type === "out"
                ? OUT_DROPDOWN_OPTIONS
                : IN_DROPDOWN_OPTIONS
              ).map((opt) => {
                const OptIcon = opt.icon;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    role="menuitem"
                    onClick={() => handlePickAllocationType(openAllocMenu.receipt, opt.type)}
                    className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-[#162440] transition-colors flex items-center gap-2.5 cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-lg bg-[#070C17] border border-sky-400/15 flex items-center justify-center shrink-0">
                      <OptIcon className={`w-3.5 h-3.5 ${opt.colorClass}`} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-100 truncate">{opt.label}</div>
                      <div className="text-[10px] text-slate-400 truncate">{opt.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}

      {/* Lazy-loaded Modals */}
      <Suspense fallback={null}>
        {allocatingTarget && (
          <AllocateReceiptModal
            receipt={allocatingTarget.receipt}
            isOpen={!!allocatingTarget}
            initialAllocationType={allocatingTarget.initialType ?? null}
            onClose={() => setAllocatingTarget(null)}
            onSuccess={fetchInvoices}
          />
        )}

        {isCreateModalOpen && (
          <CreateReceiptModal
            isOpen={isCreateModalOpen}
            onClose={() => setIsCreateModalOpen(false)}
            onSuccess={fetchInvoices}
          />
        )}

        {isPendingBatchesOpen && (
          <PendingBatchesModal
            isOpen={isPendingBatchesOpen}
            onClose={() => setIsPendingBatchesOpen(false)}
            onRefresh={fetchInvoices}
          />
        )}

        {expenseCreateOpen && (
          <ExternalImportCreateModal
            isOpen={expenseCreateOpen}
            onClose={() => setExpenseCreateOpen(false)}
            onSubmit={handleManualExpenseCreateSubmit}
            formData={expenseFormData}
            setFormData={setExpenseFormData}
            accounts={expenseAccounts}
            submitting={expenseSubmitting}
            formatVND={formatCurrency}
          />
        )}

        {expenseEditOpen && (
          <ExternalImportEditModal
            isOpen={expenseEditOpen}
            onClose={() => setExpenseEditOpen(false)}
            onSubmit={handleManualExpenseEditSubmit}
            activeItem={activeManualExpense}
            formData={expenseFormData}
            setFormData={setExpenseFormData}
            accounts={expenseAccounts}
            submitting={expenseSubmitting}
            formatVND={formatCurrency}
          />
        )}

        {expenseDetailOpen && (
          <ExternalImportDetailModal
            isOpen={expenseDetailOpen}
            onClose={() => setExpenseDetailOpen(false)}
            activeItem={activeManualExpense}
            formatVND={formatCurrency}
            onEdit={openManualExpenseEdit}
            onDelete={handleManualExpenseDelete}
          />
        )}
      </Suspense>
    </div>
  );
};
