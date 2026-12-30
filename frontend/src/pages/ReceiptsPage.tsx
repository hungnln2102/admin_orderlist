import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import ReactDOM from "react-dom";
import {
  Receipt,
  Search,
  CheckCircle2,
  AlertCircle,
  TrendingDown,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Eye,
  RefreshCw,
  ArrowUpRight,
  ArrowDownLeft,
  Filter,
  FileSpreadsheet,
  Plus,
  HelpCircle,
  Link2,
  Layers,
  Building2,
  CreditCard,
  Calendar,
  PackagePlus,
  DollarSign,
  ShoppingCart,
  Gift,
} from "lucide-react";
import { useUrlPagination } from "@/shared/hooks/useUrlPagination";
import { CustomSelect, TablePagination } from "@/shared/components";
import { useRealtimeEvent } from "@/shared/context/RealtimeContext";
import { formatCurrency, formatNumber } from "@/shared/utils";
import type { AllocationType } from "../features/invoices/components/AllocateReceiptModal";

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
  OPERATIONAL_EXPENSE: "Chi phí đột xuất",
  EXPENSE: "Chi phí vận hành",
  MONTHLY_EXPENSE: "Chi phí tháng",
  OTHER_INCOME: "Khách tip / Tặng thêm",
  CREDIT: "Ví credit",
  REFUND_CREDIT: "Hoàn credit khách hàng",
  OTHER: "Khác",
};

function renderAllocationLabel(receipt: InvoiceReceipt) {
  const note = receipt.alloc_note?.trim();
  const webhookSupplier = note?.match(/^Tất toán công nợ NCC từ WEBHOOK: (NCC\d+) \| settledDebt=\S+ \| bankPaidAmount=\S+ \| suffixAmount=\S+$/)?.[1];
  const typeLabel = receipt.allocation_type && allocationTypeLabels[receipt.allocation_type];
  const supplierName = receipt.receiver?.trim().replace(/\s+\(\d+\)$/, "").trim();
  const label = webhookSupplier
    ? `Tất toán ${supplierName ? `NCC ${supplierName}` : webhookSupplier}`
    : note || typeLabel || "Chưa phân loại";
  const badgeStyle = !note && !typeLabel
    ? "border-slate-700 bg-slate-800 text-slate-300"
    : receipt.transfer_type === "out"
      ? "border-purple-500/20 bg-purple-500/10 text-purple-300"
      : "border-emerald-500/20 bg-emerald-500/10 text-emerald-300";
  return (
    <span title={label} className={`inline-block max-w-full truncate rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${badgeStyle}`}>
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

interface InvoiceStats {
  totalReceipts: number;
  unmatchedReceipts: number;
  expenseReceipts: number;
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
  { type:'REFUND_CREDIT',label:'Hoàn credit khách hàng',desc:'Gán khoản tiền ra vào credit',colorClass:'text-emerald-400',icon:CreditCard },
  { type: "FIXED_COST", label: "Chi Phí Cố Định", desc: "Server, mặt bằng, tool", colorClass: "text-purple-400", icon: Building2 },
  { type: "PERSONAL_DEBT", label: "Trả Nợ Cá Nhân", desc: "Thẻ tín dụng, nợ ngoài", colorClass: "text-rose-400", icon: CreditCard },
  { type: "INSTALLMENT", label: "Trả Góp Theo Kỳ", desc: "Hợp đồng mua trả góp", colorClass: "text-cyan-400", icon: Calendar },
  { type: "EXTERNAL_IMPORT", label: "Nhập Ngoài Luồng", desc: "Mua nguồn, NCC ngoài", colorClass: "text-amber-400", icon: PackagePlus },
  { type: "SUPPLIER_ORDER", label: "Thanh toán NCC", desc: "Gán theo mã đơn", colorClass: "text-sky-400", icon: Link2 },
  { type: "OPERATIONAL_EXPENSE", label: "Chi Phí Đột Xuất", desc: "Ăn uống, ngoài luồng", colorClass: "text-emerald-400", icon: DollarSign },
];

const IN_DROPDOWN_OPTIONS: DropdownAllocationOption[] = [
  { type: "ORDER", label: "Đơn Khách Hàng", desc: "Gán mã #MAVC, #MAVL", colorClass: "text-cyan-400", icon: ShoppingCart },
  { type: "OTHER_INCOME", label: "Khách Tip / Tặng Thêm", desc: "Thu ngoài luồng đơn", colorClass: "text-pink-400", icon: Gift },
];

type TabType = "orders" | "other" | "unlisted";

export const ReceiptsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabType>("orders");
  const [showMobileStats, setShowMobileStats] = useState(false);
  const [receipts, setReceipts] = useState<InvoiceReceipt[]>([]);
  const [tabCounts, setTabCounts] = useState<TabCounts>({
    orders: 0,
    other: 0,
    unlisted: 0,
    all: 0,
  });
  const [stats, setStats] = useState<InvoiceStats>({
    totalReceipts: 0,
    unmatchedReceipts: 0,
    expenseReceipts: 0,
  });
  const [pagination, setPagination] = useState<InvoicePagination>({
    page: 1,
    limit: 15,
    totalOrders: 0,
    totalPages: 1,
  });

  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<string>("all"); // 'all' | 'in' | 'out'
  const [pageSize, setPageSize] = useState<number>(15);
  const { page, setPage, resetPage } = useUrlPagination(pagination.totalPages);
  const [selectedReceipt, setSelectedReceipt] = useState<InvoiceReceipt | null>(null);
  const [allocatingTarget, setAllocatingTarget] = useState<{
    receipt: InvoiceReceipt;
    initialType?: AllocationType | null;
  } | null>(null);
  const [openAllocMenu, setOpenAllocMenu] = useState<{
    receipt: InvoiceReceipt;
    style: React.CSSProperties;
  } | null>(null);
  const allocTriggerRef = useRef<HTMLButtonElement | null>(null);
  const allocMenuRef = useRef<HTMLDivElement | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [isPendingBatchesOpen, setIsPendingBatchesOpen] = useState<boolean>(false);
  const [expandedReceiptId, setExpandedReceiptId] = useState<number | null>(null);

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
    const estimatedHeight = itemCount * 48 + 42;
    const menuWidth = 268;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedHeight && rect.top > spaceBelow;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));

    setOpenAllocMenu({
      receipt,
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

  const toggleExpand = (id: number) => {
    setExpandedReceiptId((prev) => (prev === id ? null : id));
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

      setReceipts(json.data || []);
      if (json.tabCounts) setTabCounts(json.tabCounts);
      if (json.stats) setStats(json.stats);
      if (json.pagination) setPagination(json.pagination);
    } catch (err) {
      console.error("Lỗi khi tải biên lai:", err);
    } finally {
      setLoading(false);
    }
  }, [page, activeTab, search, typeFilter]);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  // Lắng nghe sự kiện Realtime nạp biên lai tiền về (Chỉ đạo của Master)
  useRealtimeEvent(
    [
      "WEBHOOK_MONEY_IN",
      "ORDER_PAID",
      "ORDER_RENEWED",
      "SUPPLIER_DEBT_PAID",
    ],
    () => {
      fetchInvoices();
    }
  );

  const handleTabChange = (tab: TabType) => {
    setActiveTab(tab);
    resetPage();
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    resetPage();
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "—";
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();
    const hours = String(d.getHours()).padStart(2, "0");
    const mins = String(d.getMinutes()).padStart(2, "0");
    return `${day}/${month}/${year} ${hours}:${mins}`;
  };

  return (
    <div className="space-y-3 sm:space-y-6">
      {/* 1. Header Title & Top Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 bg-slate-900/60 p-3.5 sm:p-6 rounded-2xl border border-slate-800/80 backdrop-blur-xl shadow-xl">
        <div>
          <div className="flex items-center gap-2 text-cyan-400 text-[11px] sm:text-xs font-bold uppercase tracking-wider mb-1">
            <span>Bán Hàng & Đơn Hàng</span>
            <span>•</span>
            <span className="bg-cyan-500/10 text-cyan-300 px-2 py-0.5 rounded-md border border-cyan-500/20">
              Đang Hoạt Động
            </span>
          </div>
          <h1 className="text-lg sm:text-2xl font-bold text-slate-100 flex items-center gap-2">
            <Receipt className="w-5 h-5 sm:w-7 sm:h-7 text-cyan-400 shrink-0" />
            <span>Biên Lai Thanh Toán & Đối Soát</span>
          </h1>
          <p className="hidden sm:block text-slate-400 text-xs mt-1">
            Toàn bộ biên lai ngân hàng, phân loại tự động và đối soát tài chính
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            onClick={() => setIsPendingBatchesOpen(true)}
            className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 sm:py-2.5 bg-slate-800/80 hover:bg-slate-700/80 text-cyan-300 text-xs font-semibold rounded-xl border border-cyan-500/30 hover:border-cyan-500/60 transition-all shadow-sm active:scale-95 cursor-pointer"
            title="Xem danh sách các đợt gộp đơn đang chờ khách chuyển tiền"
          >
            <Layers className="w-4 h-4 text-cyan-400" />
            <span>Đợt Gộp Đang Chờ</span>
          </button>

          <button
            onClick={fetchInvoices}
            className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 sm:py-2.5 bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 text-xs font-medium rounded-xl border border-slate-700/60 transition-all shadow-sm active:scale-95"
          >
            <RefreshCw className={`w-4 h-4 text-cyan-400 ${loading ? "animate-spin" : ""}`} />
            <span>Làm mới</span>
          </button>

          <button
            className="hidden sm:flex items-center gap-2 px-3.5 py-2.5 bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 text-xs font-medium rounded-xl border border-slate-700/60 transition-all shadow-sm active:scale-95"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            <span>Xuất Excel</span>
          </button>

          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold rounded-xl shadow-lg shadow-cyan-600/25 transition-all active:scale-95 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo Mới</span>
          </button>
        </div>
      </div>

      {/* Mobile Collapsible Overview + Compact 3-Tab Switcher (< 768px) */}
      <div className="space-y-2.5 md:hidden">
        <button
          type="button"
          onClick={() => setShowMobileStats((prev) => !prev)}
          className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-900/75 px-3 py-2 text-left text-xs transition active:scale-[0.99]"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300">
              Tổng quan
            </span>
            <span className="truncate font-mono text-[11px] text-slate-200">
              Đơn: {formatNumber(tabCounts.orders)} · Chưa gán: {formatNumber(tabCounts.unlisted)} · Khác: {formatNumber(tabCounts.other)}
            </span>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-cyan-300">
            {showMobileStats ? (
              <>
                Thu gọn <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                Chi tiết <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </span>
        </button>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              {
                key: "orders" as TabType,
                label: "Biên lai đơn",
                count: tabCounts.orders,
                activeCls: "border-emerald-500/50 bg-emerald-500/15 text-emerald-300",
              },
              {
                key: "unlisted" as TabType,
                label: "Chưa liệt kê",
                count: tabCounts.unlisted,
                activeCls: "border-cyan-500/50 bg-cyan-500/15 text-cyan-300",
              },
              {
                key: "other" as TabType,
                label: "Chi phí khác",
                count: tabCounts.other,
                activeCls: "border-purple-500/50 bg-purple-500/15 text-purple-300",
              },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleTabChange(tab.key)}
                className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition ${
                  isActive
                    ? tab.activeCls
                    : "border-slate-800/80 bg-slate-900/55 text-slate-300"
                }`}
              >
                <span className="truncate text-[11px] font-bold">{tab.label}</span>
                <span className="mt-0.5 font-mono text-[10.5px] font-bold opacity-90">
                  {formatNumber(tab.count)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Stats Overview Cards */}
      <div className={`${showMobileStats ? "grid" : "hidden"} md:grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4`}>
        {/* Total Order Receipts */}
        <div
          onClick={() => handleTabChange("orders")}
          className={`p-5 rounded-2xl border backdrop-blur-xl flex items-center justify-between shadow-lg cursor-pointer transition-all ${
            activeTab === "orders"
              ? "bg-emerald-950/30 border-emerald-500/40 ring-1 ring-emerald-500/30"
              : "bg-slate-900/60 border-slate-800/80 hover:border-slate-700"
          }`}
        >
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              TỔNG BIÊN LAI ĐƠN
            </span>
            <div className="text-2xl font-bold text-slate-100 mt-1">
              {formatNumber(tabCounts.orders)}{" "}
              <span className="text-xs text-slate-400 font-normal">biên lai</span>
            </div>
            <div className="text-[11.5px] text-emerald-400 flex items-center gap-1 mt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Khớp thành công 100% với mã đơn</span>
            </div>
          </div>
          <div className="p-3.5 bg-emerald-500/10 text-emerald-400 rounded-2xl border border-emerald-500/20">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>

        {/* Unlisted Receipts */}
        <div
          onClick={() => handleTabChange("unlisted")}
          className={`p-5 rounded-2xl border backdrop-blur-xl flex items-center justify-between shadow-lg cursor-pointer transition-all ${
            activeTab === "unlisted"
              ? "bg-cyan-950/30 border-cyan-500/40 ring-1 ring-cyan-500/30"
              : "bg-slate-900/60 border-slate-800/80 hover:border-slate-700"
          }`}
        >
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              CHƯA ĐƯỢC LIỆT KÊ
            </span>
            <div className="text-2xl font-bold text-cyan-300 mt-1">
              {formatNumber(tabCounts.unlisted)}{" "}
              <span className="text-xs text-slate-400 font-normal">biên lai</span>
            </div>
            <div className="text-[11.5px] text-cyan-400 flex items-center gap-1 mt-1">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Chưa được định danh / tiền tự do</span>
            </div>
          </div>
          <div className="p-3.5 bg-cyan-500/10 text-cyan-400 rounded-2xl border border-cyan-500/20">
            <HelpCircle className="w-6 h-6" />
          </div>
        </div>

        {/* Other / Expense Receipts */}
        <div
          onClick={() => handleTabChange("other")}
          className={`p-5 rounded-2xl border backdrop-blur-xl flex items-center justify-between shadow-lg cursor-pointer transition-all ${
            activeTab === "other"
              ? "bg-purple-950/30 border-purple-500/40 ring-1 ring-purple-500/30"
              : "bg-slate-900/60 border-slate-800/80 hover:border-slate-700"
          }`}
        >
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              CHI PHÍ & NGOÀI LUỒNG
            </span>
            <div className="text-2xl font-bold text-purple-300 mt-1">
              {formatNumber(tabCounts.other)}{" "}
              <span className="text-xs text-slate-400 font-normal">biên lai</span>
            </div>
            <div className="text-[11.5px] text-purple-400 flex items-center gap-1 mt-1">
              <TrendingDown className="w-3.5 h-3.5" />
              <span>Đã xác nhận tài chính & gắn log</span>
            </div>
          </div>
          <div className="p-3.5 bg-purple-500/10 text-purple-400 rounded-2xl border border-purple-500/20">
            <TrendingDown className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* 3. 3-Tab Bar Navigation & Search */}
      <div className="bg-slate-900/60 p-3 sm:p-4 rounded-2xl border border-slate-800/80 backdrop-blur-xl flex flex-col md:flex-row items-center justify-between gap-2.5 sm:gap-4">
        {/* Search Input */}
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={handleSearchChange}
            placeholder="Tìm kiếm thông tin..."
            className="w-full pl-10 pr-4 py-2 sm:py-2.5 bg-slate-950/60 border border-slate-800 rounded-xl text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500/60 transition-colors"
          />
        </div>

        {/* Mobile Quick Filter Pills (< 640px) */}
        <div className="grid w-full grid-cols-3 gap-1.5 sm:hidden">
          {(
            [
              { value: "all", label: "Tất cả" },
              { value: "in", label: "Tiền Vào" },
              { value: "out", label: "Tiền Ra" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                setTypeFilter(opt.value);
                resetPage();
              }}
              className={`rounded-xl border py-1.5 text-xs font-bold transition ${
                typeFilter === opt.value
                  ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-300"
                  : "border-slate-800 bg-slate-950/60 text-slate-400"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Transfer Type Filter (Tablet/Desktop) */}
        <div className="hidden sm:flex items-center gap-3 w-full md:w-auto justify-end">
          <div className="flex items-center gap-1.5 bg-slate-950/60 px-2.5 py-1 rounded-xl border border-slate-800">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <div className="min-w-[185px]">
              <CustomSelect
                value={typeFilter}
                onChange={(val) => {
                  setTypeFilter(val);
                  resetPage();
                }}
                size="sm"
                accent="cyan"
                searchable={false}
                className="border-0 bg-transparent py-1 px-1.5"
                options={[
                  { value: "all", label: "Bộ lọc tất cả" },
                  { value: "in", label: "Tiền Vào (Khách chuyển)" },
                  { value: "out", label: "Tiền Ra (Chi phí / NCC)" },
                ]}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 4. Receipts Table & Mobile Cards */}
      <div className="bg-slate-900/60 rounded-2xl border border-slate-800/80 backdrop-blur-xl shadow-xl overflow-hidden">
        {/* Mobile Card View (< 640px) */}
        <div className="block sm:hidden p-2.5 space-y-2.5">
          {loading ? (
            <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
              <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs">Đang tải biên lai thanh toán...</span>
            </div>
          ) : receipts.length === 0 ? (
            <div className="py-12 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
              <Receipt className="w-9 h-9 text-slate-600 stroke-[1.5]" />
              <span className="text-xs font-medium">Không tìm thấy biên lai nào</span>
              <span className="text-[11px] text-slate-600">Thử chọn tab khác hoặc đổi từ khóa</span>
            </div>
          ) : (
            receipts.map((receipt) => {
              const isOut = receipt.transfer_type === "out";
              const isExpanded = expandedReceiptId === receipt.id;
              const unallocatedAmount = Number(receipt.unallocated_amount || 0);
              const displayAmount =
                activeTab === "unlisted" && receipt.unallocated_amount !== undefined
                  ? unallocatedAmount
                  : receipt.amount;

              const renderMobilePrimaryLabel = () => {
                if (activeTab === "orders") {
                  return receipt.id_order ? (
                    <span className="rounded-md border border-cyan-500/30 bg-cyan-500/12 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-300">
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
                  <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-200">
                    {receipt.sepay_transaction_id || receipt.reference_code || `#REC-${receipt.id}`}
                  </span>
                );
              };

              const primaryParty =
                activeTab === "orders"
                  ? receipt.order_customer || receipt.sender || "Khách Hàng Ngân Hàng"
                  : activeTab === "other"
                    ? receipt.note
                    : receipt.sender || "Giao dịch chuyển khoản";

              return (
                <div
                  key={`mobile-rec-${receipt.id}`}
                  className="rounded-xl border border-slate-800/90 bg-slate-900/85 p-3 shadow-md space-y-2"
                >
                  {/* Line 1: Code / Category | Amount */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5">
                      {renderMobilePrimaryLabel()}
                    </div>
                    <div className="flex shrink-0 items-center gap-1 font-mono text-xs font-extrabold">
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
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-slate-100" title={primaryParty}>{primaryParty}</span>
                    <span className="shrink-0 font-mono text-[10.5px] text-slate-400">
                      {formatDate(receipt.payment_date)}
                    </span>
                  </div>

                  {/* Line 3: Partial allocation info or note */}
                  {activeTab === "unlisted" ? (
                    <div className="text-[11px] text-slate-300 space-y-1">
                      {(receipt.status === "PARTIALLY_ALLOCATED" ||
                        (receipt.allocation_count && receipt.allocation_count > 0)) && (
                        <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-2 py-1 text-[10.5px] text-amber-200">
                          Gốc {formatCurrency(receipt.amount)} • Đã gán{" "}
                          {formatCurrency(receipt.total_allocated || receipt.amount - unallocatedAmount)} ({receipt.allocation_count || 1} mục)
                        </div>
                      )}
                      {receipt.note && (
                        <p className="break-words font-mono text-[11px] text-slate-400">
                          {receipt.note}
                        </p>
                      )}
                    </div>
                  ) : (
                    activeTab !== "other" && (receipt.note || receipt.alloc_note) && (
                      <p className="break-words font-mono text-[11px] text-slate-400">
                        {receipt.alloc_note ? `${receipt.alloc_note} · ` : ""}
                        {receipt.note || ""}
                      </p>
                    )
                  )}

                  {/* Line 4: Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-800/70 pt-2">
                    <div>
                      {activeTab !== "unlisted" && (
                        <button
                          type="button"
                          onClick={() => toggleExpand(receipt.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1 text-[11px] font-bold text-slate-200"
                        >
                          <span>{receipt.allocation_count || 1} mục</span>
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5 text-cyan-400" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                          )}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(activeTab === "unlisted" || unallocatedAmount > 0) && (
                        <button
                          type="button"
                          onClick={(e) => handleToggleAllocMenu(receipt, e.currentTarget)}
                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-bold text-cyan-200 cursor-pointer"
                        >
                          <span>
                            {receipt.status === "PARTIALLY_ALLOCATED" || (receipt.allocation_count && receipt.allocation_count > 0)
                              ? "Phân bổ tiếp"
                              : "Phân bổ"}
                          </span>
                          <ChevronDown
                            className={`h-3 w-3 transition-transform duration-150 ${
                              openAllocMenu?.receipt.id === receipt.id ? "rotate-180" : ""
                            }`}
                          />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(receipt)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-cyan-300"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Xem</span>
                      </button>
                    </div>
                  </div>

                  {/* Expanded Allocations inside Mobile Card */}
                  {isExpanded && activeTab !== "unlisted" && (
                    <div className="mt-1 space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
                      <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-300">
                        <span>Phân bổ Biên lai #{receipt.id}</span>
                        <span className="font-mono text-emerald-300">
                          {formatCurrency(receipt.total_allocated || receipt.amount)} / {formatCurrency(receipt.amount)}
                        </span>
                      </div>
                      {!receipt.allocations || receipt.allocations.length === 0 ? (
                        <div className="py-1 text-center text-[11px] italic text-slate-500">
                          Chưa có lịch sử phân bổ chi tiết.
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {receipt.allocations.map((alloc, aIdx) => (
                            <div
                              key={alloc.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/80 px-2 py-1.5 text-[11px]"
                            >
                              <div className="min-w-0">
                                <div className="font-mono font-bold text-cyan-300 truncate">
                                  #{aIdx + 1} · {alloc.supplier_order_code || alloc.target_code || alloc.allocation_type}
                                </div>
                                {alloc.note && (
                                  <div className="truncate text-[10px] text-slate-400">{alloc.note}</div>
                                )}
                              </div>
                              <div className="shrink-0 text-right font-mono">
                                <div className="font-bold text-emerald-400">{formatCurrency(alloc.amount)}</div>
                                <div className="text-[10px] text-slate-500">Dư: {formatCurrency(alloc.remaining_balance)}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View (>= 640px) */}
        <div className="hidden sm:block overflow-x-auto custom-scrollbar min-h-[380px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-900/90 border-b border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider select-none whitespace-nowrap">
                {activeTab === "orders" && (
                  <>
                    <th className="py-3.5 px-4 min-w-[140px]">MÃ ĐƠN GỐC</th>
                    <th className="py-3.5 px-4 min-w-[140px]">SỐ TIỀN</th>
                    <th className="py-3.5 px-4 min-w-[120px] text-center">SỐ BIÊN LAI GÁN</th>
                    <th className="py-3.5 px-4 min-w-[160px]">NGƯỜI GỬI</th>
                    <th className="py-3.5 px-4 min-w-[150px]">NGÀY THANH TOÁN</th>
                  </>
                )}
                {activeTab === "other" && (
                  <>
                    <th className="py-3.5 px-4 min-w-[160px]">HẠNG MỤC / LOẠI GIAO DỊCH</th>
                    <th className="py-3.5 px-4 min-w-[140px]">SỐ TIỀN</th>
                    <th className="py-3.5 px-4 min-w-[120px] text-center">SỐ BIÊN LAI GÁN</th>
                    <th className="py-3.5 px-4 min-w-[200px]">NỘI DUNG</th>
                    <th className="py-3.5 px-4 min-w-[150px]">NGÀY GIAO DỊCH</th>
                  </>
                )}
                {activeTab === "unlisted" && (
                  <>
                    <th className="py-3.5 px-4 min-w-[160px]">MÃ GIAO DỊCH / REF</th>
                    <th className="py-3.5 px-4 min-w-[140px]">SỐ TIỀN CÒN DƯ</th>
                    <th className="py-3.5 px-4 min-w-[180px]">PHÂN BỔ</th>
                    <th className="py-3.5 px-4 min-w-[200px]">NGƯỜI GỬI / GHI CHÚ</th>
                    <th className="py-3.5 px-4 min-w-[150px]">NGÀY NHẬN TIỀN</th>
                  </>
                )}
                <th className="py-3.5 px-4 w-16 text-right">THAO TÁC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-3">
                      <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
                      <span>Đang tải biên lai thanh toán...</span>
                    </div>
                  </td>
                </tr>
              ) : receipts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center text-slate-500">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Receipt className="w-10 h-10 text-slate-600 stroke-[1.5]" />
                      <span className="text-sm font-medium">Không tìm thấy biên lai nào</span>
                      <span className="text-xs text-slate-600">Thử chọn tab khác hoặc đổi từ khóa</span>
                    </div>
                  </td>
                </tr>
              ) : (
                receipts.map((receipt) => {
                  const isOut = receipt.transfer_type === "out";

                  // Xử lý hiển thị Cột 1 (Label/Code)
                  const renderColumn1 = () => {
                    if (activeTab === "orders") {
                      return receipt.id_order ? (
                        <span className="px-2.5 py-1 rounded-lg bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 shadow-sm font-mono font-bold">
                          {receipt.id_order}
                        </span>
                      ) : (
                        <span className="text-slate-500 italic font-normal">Chưa gán đơn</span>
                      );
                    }

                    if (activeTab === "other") {
                      return renderAllocationLabel(receipt);
                    }

                    // Tab unlisted
                    return (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 border border-slate-700/60 font-mono">
                        {receipt.sepay_transaction_id || receipt.reference_code || `#REC-${receipt.id}`}
                      </span>
                    );
                  };

                  // Xử lý hiển thị Cột 3 (Người gửi / Người nhận / Ghi chú)
                  const renderColumn3 = () => {
                    if (activeTab === "orders") {
                      return (
                        <div className="truncate max-w-[220px]">
                          <div className="font-semibold text-slate-200 truncate">
                            {receipt.order_customer || receipt.sender || "Khách Hàng Ngân Hàng"}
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
                        <div className="max-w-[280px] truncate font-mono text-[11px] text-slate-400" title={receipt.note}>
                          {receipt.note}
                        </div>
                      );
                    }

                    // Tab unlisted
                    return (
                      <div className="truncate max-w-[280px]">
                        <div className="font-semibold text-slate-200 truncate">
                          {receipt.sender || "Giao dịch chuyển khoản"}
                        </div>
                        {receipt.sender_number && (
                          <div className="text-[11px] text-sky-300/80 font-mono truncate">
                            STK: {receipt.sender_number}
                          </div>
                        )}
                        {receipt.note && (
                          <div className="text-[11px] text-slate-400 font-mono truncate">{receipt.note}</div>
                        )}
                      </div>
                    );
                  };

                  const isExpanded = expandedReceiptId === receipt.id;

                  return (
                    <React.Fragment key={receipt.id}>
                      <tr
                        className={`hover:bg-slate-800/50 transition-colors group border-b border-slate-800/40 ${
                          isExpanded ? "bg-slate-800/60" : ""
                        }`}
                      >
                        {/* Column 1 */}
                        <td className="py-3.5 px-4 font-mono">{renderColumn1()}</td>

                        {/* Amount */}
                        <td className="py-3.5 px-4 font-bold font-mono">
                          <div className="flex items-center gap-1.5">
                            {isOut ? (
                              <ArrowDownLeft className="w-3.5 h-3.5 text-rose-400" />
                            ) : (
                              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />
                            )}
                            <span className={isOut ? "text-rose-400" : "text-emerald-400"}>
                              {formatCurrency(
                                activeTab === "unlisted" && receipt.unallocated_amount !== undefined
                                  ? Number(receipt.unallocated_amount)
                                  : receipt.amount
                              )}
                            </span>
                          </div>
                        </td>

                        {/* Column 3: SỐ BIÊN LAI GÁN (tab orders & other) / PHÂN BỔ dropdown (tab unlisted) */}
                        {activeTab === "unlisted" ? (
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {(() => {
                              const isPartial =
                                receipt.status === "PARTIALLY_ALLOCATED" ||
                                Boolean(receipt.allocation_count && receipt.allocation_count > 0);
                              const isMenuOpen = openAllocMenu?.receipt.id === receipt.id;
                              return (
                                <div className="space-y-1">
                                  <button
                                    type="button"
                                    onClick={(e) => handleToggleAllocMenu(receipt, e.currentTarget)}
                                    title="Chọn loại để phân bổ ngay"
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold text-xs transition-all cursor-pointer active:scale-95 ${
                                      isMenuOpen
                                        ? "bg-cyan-500/25 border-cyan-400/60 text-white shadow-sm"
                                        : "bg-cyan-500/12 hover:bg-cyan-500/20 border-cyan-500/35 text-cyan-200"
                                    }`}
                                  >
                                    <span>{isPartial ? "Phân bổ tiếp" : "Phân bổ"}</span>
                                    <ChevronDown
                                      className={`w-3.5 h-3.5 opacity-80 transition-transform duration-150 ${
                                        isMenuOpen ? "rotate-180" : ""
                                      }`}
                                    />
                                  </button>
                                  {isPartial && (
                                    <div className="text-[10.5px] text-amber-300/90 font-mono">
                                      Gốc {formatCurrency(receipt.amount)} • Đã gán{" "}
                                      {formatCurrency(receipt.total_allocated || (receipt.amount - Number(receipt.unallocated_amount || 0)))} ({receipt.allocation_count || 1} mục)
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                        ) : (
                          <td className="py-3.5 px-4 text-center">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpand(receipt.id);
                              }}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                                (receipt.allocation_count || 0) > 1
                                  ? "bg-purple-500/15 text-purple-300 border-purple-500/30 hover:bg-purple-500/25 shadow-sm"
                                  : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700"
                              }`}
                              title="Bấm để xem danh sách các mục đã gán tương tự đơn hàng"
                            >
                              <span>{receipt.allocation_count || 1} mục</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5 text-cyan-400" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                              )}
                            </button>
                          </td>
                        )}

                        {/* Column 4: Người gửi / Đối tác */}
                        <td className="py-3.5 px-4">{renderColumn3()}</td>

                        {/* Payment Date */}
                        <td className="py-3.5 px-4 font-mono text-slate-400 text-[11px]">
                          {formatDate(receipt.payment_date)}
                        </td>

                        {/* Action */}
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {activeTab !== "unlisted" && Number(receipt.unallocated_amount || 0) > 0 && (
                              <button
                                type="button"
                                onClick={(e) => handleToggleAllocMenu(receipt, e.currentTarget)}
                                title="Chọn loại để phân bổ số dư còn lại"
                                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 hover:text-cyan-200 rounded-xl border border-cyan-500/30 hover:border-cyan-500/50 transition-all shadow-sm active:scale-95 font-semibold text-xs cursor-pointer"
                              >
                                <span>Phân bổ</span>
                                <ChevronDown
                                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                                    openAllocMenu?.receipt.id === receipt.id ? "rotate-180" : ""
                                  }`}
                                />
                              </button>
                            )}
                            <button
                              onClick={() => setSelectedReceipt(receipt)}
                              title="Xem chi tiết biên lai"
                              className="inline-flex items-center justify-center p-2 bg-slate-800/80 hover:bg-cyan-500/20 text-cyan-400 hover:text-cyan-300 rounded-xl border border-slate-700/60 hover:border-cyan-500/40 transition-all shadow-sm active:scale-95 cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Dropdown list các lần phân bổ con (tương tự bên Đơn Hàng) */}
                      {isExpanded && (
                        <tr className="bg-slate-950/80 border-b border-slate-800 animate-in fade-in duration-200">
                          <td colSpan={6} className="p-4 sm:p-5">
                            <div className="bg-slate-900/90 rounded-2xl p-4 sm:p-5 border border-slate-800 shadow-2xl space-y-3">
                              {/* Header inside Panel */}
                              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <Receipt className="w-4 h-4 text-cyan-400" />
                                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                                    Chi tiết các lần phân bổ của Biên lai #{receipt.id}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-slate-800 text-slate-300 border border-slate-700">
                                    Tổng gốc: {formatCurrency(receipt.amount)}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                                    Đã phân bổ: {formatCurrency(receipt.total_allocated || receipt.amount)}
                                  </span>
                                </div>

                                {Number(receipt.unallocated_amount || 0) > 0 && (
                                  <div className="flex items-center gap-2.5">
                                    <span className="text-xs text-amber-300 font-medium">
                                      Số dư chưa gán: <strong className="font-mono text-amber-400">{formatCurrency(Number(receipt.unallocated_amount))}</strong>
                                    </span>
                                    <button
                                      onClick={() => setAllocatingTarget({ receipt, initialType: null })}
                                      className="inline-flex items-center gap-1 px-3 py-1 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-xs font-bold transition-all shadow-sm cursor-pointer active:scale-95"
                                    >
                                      <Link2 className="w-3.5 h-3.5" />
                                      <span>Phân bổ tiếp số dư này</span>
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* Table of Allocations */}
                              {(!receipt.allocations || receipt.allocations.length === 0) ? (
                                <div className="text-xs text-slate-500 py-3 text-center italic">
                                  Chưa có lịch sử phân bổ chi tiết cho biên lai này.
                                </div>
                              ) : (
                                <div className="overflow-x-auto custom-scrollbar">
                                  <table className="w-full text-left text-xs">
                                    <thead>
                                      <tr className="text-[10.5px] uppercase font-bold text-slate-400 border-b border-slate-800/80">
                                        <th className="py-2 px-3">Lần</th>
                                        <th className="py-2 px-3">Loại phân bổ</th>
                                        <th className="py-2 px-3">Đối tượng / Mã gán</th>
                                        <th className="py-2 px-3">Số tiền đã gán</th>
                                        <th className="py-2 px-3">Dư còn lại sau gán</th>
                                        <th className="py-2 px-3">Thời gian</th>
                                        <th className="py-2 px-3">Ghi chú</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-800/40">
                                      {receipt.allocations.map((alloc, aIdx) => (
                                        <tr key={alloc.id} className="hover:bg-slate-800/30">
                                          <td className="py-2.5 px-3 font-mono text-slate-500 font-bold">#{aIdx + 1}</td>
                                          <td className="py-2.5 px-3">
                                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 font-mono">
                                              {allocationTypeLabels[alloc.allocation_type] || alloc.allocation_type}
                                            </span>
                                          </td>
                                          <td className="py-2.5 px-3 font-mono font-bold text-slate-200">
                                            {alloc.supplier_order_code || alloc.target_code || "—"}
                                          </td>
                                          <td className="py-2.5 px-3 font-mono font-bold text-emerald-400">
                                            {formatCurrency(alloc.amount)}
                                          </td>
                                          <td className="py-2.5 px-3 font-mono text-slate-400">
                                            {formatCurrency(alloc.remaining_balance)}
                                          </td>
                                          <td className="py-2.5 px-3 font-mono text-slate-400 text-[11px]">
                                            {formatDate(alloc.created_at)}
                                          </td>
                                          <td className="py-2.5 px-3 text-slate-300 max-w-[220px] truncate">
                                            {alloc.note || "—"}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls Chuẩn Master */}
        <div className="p-4 bg-slate-900/90 border-t border-slate-800">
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

      {/* 5. Receipt Detail Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <Receipt className="w-5 h-5 text-cyan-400" />
                Chi Tiết Biên Lai #{selectedReceipt.id}
              </h2>
              <button
                onClick={() => setSelectedReceipt(null)}
                className="text-slate-400 hover:text-slate-200 p-1 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Mã Đơn Gốc:</span>
                <span className="font-mono font-bold text-cyan-300">
                  {selectedReceipt.id_order ? `#${selectedReceipt.id_order}` : "Chưa gán đơn"}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Số Tiền:</span>
                <span className="font-mono font-bold text-emerald-400 text-sm">
                  {formatCurrency(selectedReceipt.amount)}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Người Gửi:</span>
                <div className="text-right">
                  <div className="font-semibold text-slate-200">
                    {selectedReceipt.order_customer || selectedReceipt.sender || "—"}
                  </div>
                  {selectedReceipt.sender_number && (
                    <div className="text-[11px] font-mono text-slate-400">
                      STK: {selectedReceipt.sender_number}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Ngân Hàng:</span>
                <span className="font-medium text-slate-300">{selectedReceipt.gateway || "VPBank"}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Mã Giao Dịch SePay:</span>
                <span className="font-mono text-slate-300">{selectedReceipt.sepay_transaction_id || "—"}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Mã Tham Chiếu Ref:</span>
                <span className="font-mono text-slate-300">{selectedReceipt.reference_code || "—"}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Thời Gian Thanh Toán:</span>
                <span className="font-mono text-slate-300">{formatDate(selectedReceipt.payment_date)}</span>
              </div>
              {selectedReceipt.alloc_note && (
                <div className="pt-2">
                  <span className="text-cyan-400 font-semibold block mb-1">Ghi Chú Log Phân Bổ:</span>
                  <div className="p-3 bg-cyan-950/40 border border-cyan-500/30 text-cyan-200 font-mono text-[11px] leading-relaxed break-all rounded-xl">
                    {selectedReceipt.alloc_note}
                  </div>
                </div>
              )}
              <div className="pt-2">
                <span className="text-slate-400 block mb-1">Nội dung chuyển khoản gốc (Note):</span>
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-slate-300 font-mono text-[11px] leading-relaxed break-all">
                  {selectedReceipt.note || "Không có nội dung"}
                </div>
              </div>
            </div>

            <div className="pt-3 flex justify-between items-center border-t border-slate-800">
              {Number(selectedReceipt.unallocated_amount || 0) > 0 ? (
                <button
                  onClick={() => {
                    const r = selectedReceipt;
                    setSelectedReceipt(null);
                    setAllocatingTarget({ receipt: r, initialType: null });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white rounded-xl font-bold text-xs shadow-md shadow-cyan-950/40 transition-all active:scale-95"
                >
                  <Link2 className="w-4 h-4" />
                  <span>Phân Bổ Ngay</span>
                </button>
              ) : <div />}

              <button
                onClick={() => setSelectedReceipt(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl font-medium text-xs transition-colors"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Portal Dropdown Chọn Loại Phân Bổ */}
      {openAllocMenu &&
        typeof document !== "undefined" &&
        ReactDOM.createPortal(
          <div
            ref={allocMenuRef}
            style={openAllocMenu.style}
            role="menu"
            className="p-1.5 bg-[#0b1222]/98 backdrop-blur-xl border border-slate-700/90 rounded-2xl shadow-2xl shadow-black/80 space-y-1"
          >
            <div className="px-2.5 py-1 border-b border-slate-800/80 flex items-center justify-between text-[10px] uppercase font-bold text-slate-400">
              <span>
                {openAllocMenu.receipt.transfer_type === "out"
                  ? `Chọn loại phân bổ chi (${OUT_DROPDOWN_OPTIONS.length})`
                  : `Chọn loại phân bổ thu (${IN_DROPDOWN_OPTIONS.length})`}
              </span>
              <span className="font-mono text-slate-500">
                #{openAllocMenu.receipt.sepay_transaction_id || openAllocMenu.receipt.reference_code || openAllocMenu.receipt.id}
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
                    className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-slate-800/85 transition-colors flex items-center gap-2.5 cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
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

      {/* Lazy-loaded Modals (FE-08) */}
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
      </Suspense>
    </div>
  );
};
