import React, { useState } from "react";
import { Search, Filter, DollarSign, CheckCircle2, Clock, Calendar, ChevronDown, ChevronUp } from "lucide-react";
import { OrderDatasetKey } from "../types";
import { ORDER_STATUS, ORDER_STATUS_LABELS } from "../constants/orderStatus";
import { CustomSelect } from "@/shared/components";
import { DateRangePicker } from "@/shared/components/DateRangePicker";

interface OrderFilterBarProps {
  activeTab: OrderDatasetKey;
  onTabChange: (tab: OrderDatasetKey) => void;
  tabCounts: { active: number; import: number; expired: number; canceled: number };
  search: string;
  onSearchChange: (val: string) => void;
  statusFilter: string;
  onStatusFilterChange: (val: string) => void;
  startDate: string;
  endDate: string;
  onDateRangeChange: (start: string, end: string) => void;
  totalRevenue: number;
  totalCost?: number;
  paidCount: number;
  pendingCount: number;
  todayCount?: number;
  renewCount?: number;
  processingCount?: number;
  totalOrdersCount?: number;
  totalRemainingValue?: number;
  supplierRemainingValue?: number;
  refundCustomerAmount?: number;
  refundedCustomerAmount?: number;
  refundSupplierAmount?: number;
  pendingRefundCount?: number;
  refundedCount?: number;
  canceledCount?: number;
}

export const OrderFilterBar: React.FC<OrderFilterBarProps> = ({
  activeTab,
  onTabChange,
  tabCounts,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  startDate,
  endDate,
  onDateRangeChange,
  totalRevenue,
  totalCost = 0,
  paidCount,
  pendingCount,
  todayCount = 0,
  renewCount = 0,
  processingCount = 0,
  totalOrdersCount = 0,
  totalRemainingValue = 0,
  supplierRemainingValue = 0,
  refundCustomerAmount = 0,
  refundedCustomerAmount = 0,
  refundSupplierAmount = 0,
  pendingRefundCount = 0,
  refundedCount = 0,
  canceledCount = 0,
}) => {
  const [showMobileStats, setShowMobileStats] = useState(false);

  const DATASET_TABS_CONFIG = [
    {
      key: "active" as OrderDatasetKey,
      label: "Đơn Bán Khách Hàng",
      description: "Danh sách đơn hàng bán lẻ & CTV",
      count: tabCounts.active,
      gradient: "from-cyan-500/20 via-sky-500/10 to-transparent",
      borderColor: "border-cyan-500/40",
      activeText: "text-cyan-300",
    },
    {
      key: "import" as OrderDatasetKey,
      label: "Đơn Nhập Kho & NCC",
      description: "Quản lý đơn vốn nhập kho & nhà cung cấp",
      count: tabCounts.import,
      gradient: "from-purple-500/20 via-indigo-500/10 to-transparent",
      borderColor: "border-purple-500/40",
      activeText: "text-purple-300",
    },
    {
      key: "expired" as OrderDatasetKey,
      label: "Đơn Hết Hạn",
      description: "Danh sách đơn hàng đã hết thời hạn",
      count: tabCounts.expired,
      gradient: "from-amber-500/20 via-orange-500/10 to-transparent",
      borderColor: "border-amber-500/40",
      activeText: "text-amber-300",
    },
    {
      key: "canceled" as OrderDatasetKey,
      label: "Hoàn Tiền",
      description: "Danh sách đơn hàng đã chuyển sang hoàn tiền",
      count: tabCounts.canceled,
      gradient: "from-rose-500/20 via-pink-500/10 to-transparent",
      borderColor: "border-rose-500/40",
      activeText: "text-rose-300",
    },
  ];

  const getCardsConfig = () => {
    const fmt = (num: number) => new Intl.NumberFormat("vi-VN").format(num);

    if (activeTab === "import") {
      return [
        {
          title: "TỔNG ĐƠN ĐÃ NHẬP KHO",
          mainValue: `${totalOrdersCount} đơn`,
          subLabel: "Nhập hôm nay:",
          subValue: `${todayCount} đơn`,
          subColor: "text-purple-300",
          icon: <Calendar className="w-4 h-4" />,
          iconBg: "bg-purple-500/10 text-purple-300 border-purple-500/20",
        },
        {
          title: "TỔNG GIÁ TIỀN ĐÃ NHẬP (VỐN)",
          mainValue: `${fmt(totalCost)} ₫`,
          subLabel: "Tổng giá trị còn lại:",
          subValue: `${fmt(supplierRemainingValue)} ₫`,
          subColor: "text-cyan-300",
          icon: <DollarSign className="w-4 h-4" />,
          iconBg: "bg-purple-500/10 text-purple-300 border-purple-500/20",
        },
      ];
    }

    if (activeTab === "expired") {
      return [
        {
          title: "TỔNG ĐƠN HẾT HẠN",
          mainValue: `${totalOrdersCount} đơn`,
          subLabel: "Hết hạn hôm nay:",
          subValue: `${todayCount} đơn`,
          subColor: "text-amber-300",
          icon: <Clock className="w-4 h-4" />,
          iconBg: "bg-amber-500/10 text-amber-400 border-amber-500/20",
        },
      ];
    }

    if (activeTab === "canceled") {
      return [
        {
          title: "TỔNG ĐƠN HOÀN TIỀN",
          mainValue: `${totalOrdersCount} đơn`,
          subLabel: "Đơn đã hoàn:",
          subValue: `${canceledCount} đơn`,
          subColor: "text-pink-400",
          icon: <Calendar className="w-4 h-4" />,
          iconBg: "bg-rose-500/10 text-rose-400 border-rose-500/20",
        },
        {
          title: "TỔNG GIÁ TRỊ ĐƠN HOÀN",
          mainValue: `${fmt(refundedCustomerAmount)} ₫`,
          subLabel: "Chi phí NCC:",
          subValue: `${fmt(refundSupplierAmount)} ₫`,
          subColor: "text-emerald-400",
          icon: <DollarSign className="w-4 h-4" />,
          iconBg: "bg-rose-500/10 text-rose-400 border-rose-500/20",
        },
      ];
    }

    // Default / Tab "active" (Đơn Bán Khách Hàng)
    return [
      {
        title: "TỔNG GIÁ BÁN",
        mainValue: `${fmt(totalRevenue)} ₫`,
        subLabel: "Giá nhập (Vốn):",
        subValue: `${fmt(totalCost)} ₫`,
        subColor: "text-amber-300",
        icon: <DollarSign className="w-4 h-4" />,
        iconBg: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
      },
      {
        title: "ĐĂNG KÝ HÔM NAY",
        mainValue: `${todayCount} đơn mới`,
        subLabel: "Tổng hệ thống:",
        subValue: `${totalOrdersCount} đơn`,
        subColor: "text-cyan-300",
        icon: <Calendar className="w-4 h-4" />,
        iconBg: "bg-purple-500/10 text-purple-300 border-purple-500/20",
      },
      {
        title: "CẦN GIA HẠN",
        mainValue: `${renewCount || pendingCount} đơn`,
        subLabel: "Đang xử lý:",
        subValue: `${processingCount} đơn`,
        subColor: "text-sky-400",
        icon: <Clock className="w-4 h-4" />,
        iconBg: "bg-amber-500/10 text-amber-400 border-amber-500/20",
      },
      {
        title: "GIÁ TRỊ CÒN LẠI",
        mainValue: `${fmt(totalRemainingValue)} ₫`,
        subLabel: "Đã thanh toán:",
        subValue: `${paidCount} đơn`,
        subColor: "text-emerald-400",
        icon: <CheckCircle2 className="w-4 h-4" />,
        iconBg: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20",
      },
    ];
  };

  const statCards = getCardsConfig();

  const getGridColsClass = () => {
    if (statCards.length === 1) return "grid-cols-1 w-full";
    if (statCards.length === 2) return "grid-cols-1 md:grid-cols-2 w-full";
    return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 w-full";
  };

  return (
    <div className="space-y-3 sm:space-y-6">
      {/* Mobile Collapsible Summary Strip (< 640px) */}
      <div className="sm:hidden">
        <button
          type="button"
          onClick={() => setShowMobileStats((prev) => !prev)}
          className="panel-3d flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition active:scale-[0.99]"
        >
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="shrink-0 rounded-md border border-sky-400/30 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
              Thống kê
            </span>
            <span className="truncate font-mono font-bold tabular-nums text-white">
              {statCards[0]?.mainValue}
            </span>
            {statCards[1] && (
              <span className="truncate text-[11px] tabular-nums text-slate-400">
                · {statCards[1].mainValue}
              </span>
            )}
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-sky-300">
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
      </div>

      {/* Stat Cards Summary — C3 Compact Executive 3D (giữ đủ 100% số liệu chính & phụ) */}
      <div className={`${showMobileStats ? "grid" : "hidden"} sm:grid gap-3 sm:gap-4 ${getGridColsClass()}`}>
        {statCards.map((card, idx) => {
          const pedestalThemes = [
            { bg: "linear-gradient(145deg, #34D399 0%, #059669 100%)", text: "#022c22", lip: "#065F46", sh: "rgba(16,185,129,0.40)" },
            { bg: "linear-gradient(145deg, #38BDF8 0%, #0284C7 55%, #1D4ED8 100%)", text: "#ffffff", lip: "#1E3A8A", sh: "rgba(14,165,233,0.42)" },
            { bg: "linear-gradient(145deg, #FBBF24 0%, #D97706 100%)", text: "#291502", lip: "#92400E", sh: "rgba(245,158,11,0.38)" },
            { bg: "linear-gradient(145deg, #38BDF8 0%, #0284C7 100%)", text: "#ffffff", lip: "#1E3A8A", sh: "rgba(14,165,233,0.40)" },
          ];
          const ped = pedestalThemes[idx % pedestalThemes.length];
          return (
            <div
              key={idx}
              className="card-3d px-4 py-3.5 rounded-[15px] flex items-center gap-3.5 min-w-0"
            >
              <div
                className="icon-3d-pedestal w-9 h-9 rounded-[11px] shrink-0"
                style={
                  {
                    background: ped.bg,
                    color: ped.text,
                    "--ic-lip": ped.lip,
                    "--ic-shadow": ped.sh,
                  } as React.CSSProperties
                }
              >
                {card.icon}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-slate-400 font-medium truncate">
                  {card.title}
                </div>
                <div className="text-lg font-bold text-white tabular-nums tracking-tight truncate mt-0.5">
                  {card.mainValue}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 flex items-center justify-between gap-2">
                  <span className="truncate">{card.subLabel}</span>
                  <span className={`font-semibold tabular-nums shrink-0 ${card.subColor}`}>
                    {card.subValue}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Mobile Horizontal Scroll Dataset Tabs (< 640px) — Unified G1 */}
      <div className="sm:hidden -mx-0.5 flex gap-2 overflow-x-auto px-0.5 pb-1">
        {DATASET_TABS_CONFIG.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => onTabChange(tab.key)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                isActive
                  ? "bg-sky-500/18 border-sky-400/40 text-white shadow-sm"
                  : "border-white/[0.08] bg-white/[0.03] text-slate-400"
              }`}
            >
              <span className="whitespace-nowrap">{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                  isActive
                    ? "bg-sky-400/25 text-sky-200"
                    : "bg-white/[0.06] text-slate-400"
                }`}
              >
                {new Intl.NumberFormat("vi-VN").format(tab.count)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Dataset Tabs (Desktop — Unified G1 Ocean Sapphire, bỏ 4 màu cầu vồng AI) */}
      <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {DATASET_TABS_CONFIG.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => onTabChange(tab.key)}
              className={`text-left px-4 py-3 rounded-[14px] border transition-all duration-200 cursor-pointer ${
                isActive
                  ? "sub-block-3d border-sky-400/45 bg-sky-500/12"
                  : "bg-white/[0.025] border-white/[0.08] hover:bg-white/[0.05] hover:border-sky-400/25"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div
                    className={`text-xs sm:text-sm font-semibold truncate ${
                      isActive ? "text-sky-200" : "text-slate-200"
                    }`}
                  >
                    {tab.label}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                    {tab.description}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-bold tabular-nums shrink-0 ${
                    isActive
                      ? "bg-sky-500/25 text-sky-200 border border-sky-400/35"
                      : "bg-white/[0.06] text-slate-400 border border-white/[0.08]"
                  }`}
                >
                  {new Intl.NumberFormat("vi-VN").format(tab.count)}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter and Search Controls Bar — Input M2 */}
      <div className="panel-3d flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 sm:gap-3.5 p-3 sm:p-3.5 rounded-[16px]">
        {/* Search Input */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Tìm theo Mã đơn, Sản phẩm, Khách hàng, SĐT, Thông tin, Slot, NCC..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="input-m2 w-full rounded-xl pl-10 pr-4 py-2 text-xs placeholder:text-slate-500"
          />
        </div>

        {/* Filters Group */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Status Filter */}
          <div className="min-w-[185px]">
            <CustomSelect
              value={statusFilter}
              onChange={onStatusFilterChange}
              size="sm"
              accent="cyan"
              searchable={false}
              ariaLabel="Lọc theo trạng thái đơn hàng"
              leadingIcon={<Filter className="w-3.5 h-3.5 text-slate-400" />}
              options={[
                { value: "ALL", label: "Tất cả trạng thái" },
                { value: ORDER_STATUS.PROCESSING, label: ORDER_STATUS_LABELS[ORDER_STATUS.PROCESSING] },
                { value: ORDER_STATUS.PAID, label: ORDER_STATUS_LABELS[ORDER_STATUS.PAID] },
                { value: ORDER_STATUS.UNPAID, label: ORDER_STATUS_LABELS[ORDER_STATUS.UNPAID] },
                { value: ORDER_STATUS.RENEW_REQUIRED, label: ORDER_STATUS_LABELS[ORDER_STATUS.RENEW_REQUIRED] },
                { value: ORDER_STATUS.EXPIRED, label: ORDER_STATUS_LABELS[ORDER_STATUS.EXPIRED] },
                { value: ORDER_STATUS.CANCELED, label: ORDER_STATUS_LABELS[ORDER_STATUS.CANCELED] },
              ]}
            />
          </div>

          {/* Date Range Picker */}
          <DateRangePicker
            startDate={startDate}
            endDate={endDate}
            onChange={onDateRangeChange}
          />
        </div>
      </div>
    </div>
  );
};
