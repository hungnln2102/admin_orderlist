import React from "react";
import {
  RefreshCw,
  Plus,
  ShoppingBag,
  DollarSign,
  RotateCcw,
  Clock,
  Building2,
} from "lucide-react";
import {
  CustomSelect,
  PageHeader,
  SearchInput,
  SegmentedControl,
  StatCard,
} from "@/shared/components";
import { formatNumber } from "@/shared/utils";

interface SupplierFilterBarProps {
  stats: {
    totalOrders: number;
    totalImportCost: number;
    totalRefund: number;
    totalUnpaidCost: number;
  };
  totalSuppliersCount: number;
  searchOverview: string;
  onSearchChange: (value: string) => void;
  activeFilter: "" | "active" | "inactive";
  onFilterChange: (value: "" | "active" | "inactive") => void;
  sortBy: string;
  onSortChange: (value: string) => void;
  onlyUnpaid: boolean;
  onOnlyUnpaidChange: (only: boolean) => void;
  displayCount: number;
  unpaidSuppliersCount: number;
  loadingOverview: boolean;
  onRefresh: () => void;
  onOpenCreateModal: () => void;
  formatCurrency: (val: number) => string;
}

export const SupplierFilterBar: React.FC<SupplierFilterBarProps> = ({
  stats,
  totalSuppliersCount,
  searchOverview,
  onSearchChange,
  activeFilter,
  onFilterChange,
  sortBy,
  onSortChange,
  onlyUnpaid,
  onOnlyUnpaidChange,
  displayCount,
  unpaidSuppliersCount,
  loadingOverview,
  onRefresh,
  onOpenCreateModal,
  formatCurrency,
}) => {
  const hasDebt = stats.totalUnpaidCost > 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Flush Page Header (dùng chung PageHeader) */}
      <PageHeader
        title="Nhà Cung Cấp & Công Nợ"
        subtitle="Theo dõi chi tiết danh sách đối tác, công nợ tổng hợp, thanh toán VietQR và nhật ký đơn nhập"
        badge={`Tổng: ${formatNumber(totalSuppliersCount)} NCC`}
        icon={Building2}
        iconAccent="sky"
        actions={
          <>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loadingOverview}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/15 bg-[#0D1628] px-3 py-2 text-xs font-medium text-slate-200 shadow-[inset_0_1px_0_rgba(148,184,242,0.10)] transition hover:border-sky-400/30 hover:bg-[#13203A] active:scale-95 disabled:opacity-50 cursor-pointer"
              title="Làm mới dữ liệu"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-sky-400 ${loadingOverview ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Làm mới</span>
            </button>

            <button
              type="button"
              onClick={onOpenCreateModal}
              className="btn-3d-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm NCC mới</span>
            </button>
          </>
        }
      />

      {/* 2. 4 Static StatCards (dùng chung StatCard) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 sm:gap-4">
        <StatCard
          title="Tổng đơn nhập"
          value={`${formatNumber(stats.totalOrders)} đơn`}
          subtitle="Tổng đơn phát sinh qua NCC"
          accent="cyan"
          icon={ShoppingBag}
        />
        <StatCard
          title="Tổng tiền nhập"
          value={formatCurrency(stats.totalImportCost)}
          subtitle="Tổng giá trị nhập hàng"
          accent="emerald"
          icon={DollarSign}
        />
        <StatCard
          title="Tổng hoàn tiền"
          value={formatCurrency(stats.totalRefund)}
          subtitle="Khoản hủy / hoàn từ NCC"
          accent="purple"
          icon={RotateCcw}
        />
        <StatCard
          title="Còn nợ NCC"
          value={formatCurrency(stats.totalUnpaidCost)}
          subtitle={
            hasDebt
              ? `${unpaidSuppliersCount} NCC đang còn công nợ`
              : "Tất cả công nợ đã tất toán"
          }
          accent={hasDebt ? "amber" : "emerald"}
          icon={Clock}
        />
      </div>

      {/* 3. Filter & Search Bar (dùng chung SearchInput, SegmentedControl, CustomSelect) */}
      <div className="panel-3d p-3 sm:p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <SearchInput
            value={searchOverview}
            onChange={onSearchChange}
            placeholder="Tìm theo tên NCC, STK ngân hàng, chủ TK..."
            className="flex-1 min-w-[220px] max-w-md"
          />

          <SegmentedControl
            value={onlyUnpaid ? "unpaid" : "all"}
            onChange={(val) => onOnlyUnpaidChange(val === "unpaid")}
            options={[
              { value: "all", label: "Tất cả", accent: "sky" },
              {
                value: "unpaid",
                label:
                  unpaidSuppliersCount > 0
                    ? `Đang còn nợ (${unpaidSuppliersCount})`
                    : "Đang còn nợ",
                accent: "rose",
              },
            ]}
          />

          <SegmentedControl
            value={activeFilter || "all"}
            onChange={(val) =>
              onFilterChange(val === "all" ? "" : (val as "active" | "inactive"))
            }
            options={[
              { value: "all", label: "Tất cả TT", accent: "sky" },
              { value: "active", label: "Đang hợp tác", accent: "emerald" },
              { value: "inactive", label: "Ngưng", accent: "amber" },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between xl:justify-end gap-2">
          <div className="min-w-[205px]">
            <CustomSelect
              value={sortBy}
              onChange={onSortChange}
              size="sm"
              accent="cyan"
              searchable={false}
              ariaLabel="Sắp xếp nhà cung cấp"
              options={[
                { value: "priority", label: "Ưu tiên còn nợ lớn nhất" },
                { value: "name", label: "Tên NCC (A-Z)" },
                { value: "orders", label: "Tổng đơn nhập nhiều nhất" },
              ]}
            />
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#070C17] border border-sky-400/[0.12] font-mono text-[11px] text-slate-400 tabular-nums">
            <span>Hiển thị:</span>
            <strong className="text-sky-300 font-bold">{displayCount}</strong>
            <span>NCC</span>
          </span>
        </div>
      </div>
    </div>
  );
};
