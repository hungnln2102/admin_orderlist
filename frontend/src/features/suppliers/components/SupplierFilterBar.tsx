import React from "react";
import {
  Search,
  RefreshCw,
  Plus,
  ShoppingBag,
  DollarSign,
  RotateCcw,
  Clock,
  Building2,
  AlertCircle,
} from "lucide-react";
import { CustomSelect } from "@/shared/components";

interface SupplierFilterBarProps {
  stats: {
    totalOrders: number;
    totalImportCost: number;
    totalRefund: number;
    totalUnpaidCost: number;
  };
  searchOverview: string;
  onSearchChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  activeFilter: string;
  onFilterChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  sortBy: string;
  onSortChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onlyUnpaid: boolean;
  onToggleOnlyUnpaid: () => void;
  displayCount: number;
  unpaidSuppliersCount: number;
  loadingOverview: boolean;
  onRefresh: () => void;
  onOpenCreateModal: () => void;
  formatCurrency: (val: number) => string;
}

export const SupplierFilterBar: React.FC<SupplierFilterBarProps> = ({
  stats,
  searchOverview,
  onSearchChange,
  activeFilter,
  onFilterChange,
  sortBy,
  onSortChange,
  onlyUnpaid,
  onToggleOnlyUnpaid,
  displayCount,
  unpaidSuppliersCount,
  loadingOverview,
  onRefresh,
  onOpenCreateModal,
  formatCurrency,
}) => {
  const hasDebt = stats.totalUnpaidCost > 0;

  return (
    <>
      {/* Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-900/80 p-4 sm:p-5 rounded-2xl border border-slate-800/80 backdrop-blur-xl shadow-xl">
        <div className="flex items-center gap-3.5">
          <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/25 text-cyan-400 shrink-0">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 bg-cyan-500/10 border border-cyan-500/20 px-2 py-0.5 rounded-md">
                HỆ THỐNG ĐỐI TÁC
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Realtime Database
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              Quản Lý Nhà Cung Cấp &amp; Công Nợ
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Theo dõi chi tiết danh sách NCC, công nợ tổng hợp, ngân hàng thanh toán và lịch sử giao dịch.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={onRefresh}
            disabled={loadingOverview}
            className="p-2.5 text-slate-300 hover:text-white bg-slate-950/80 hover:bg-slate-800 border border-slate-800 rounded-xl transition-all shadow-sm active:scale-95 disabled:opacity-50 cursor-pointer"
            title="Làm mới dữ liệu"
          >
            <RefreshCw className={`w-4 h-4 ${loadingOverview ? "animate-spin text-cyan-400" : ""}`} />
          </button>

          <button
            onClick={onOpenCreateModal}
            className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-950 bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 rounded-xl transition-all shadow-lg shadow-cyan-500/20 active:scale-95 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm NCC Mới</span>
          </button>
        </div>
      </div>

      {/* 4 Stat Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="relative overflow-hidden bg-gradient-to-br from-slate-900/90 via-slate-950/85 to-black/90 border border-slate-800/80 rounded-2xl p-4 shadow-xl backdrop-blur-xl flex items-center justify-between">
          <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-cyan-400 to-blue-500 opacity-80" />
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Tổng Đơn Nhập</div>
            <div className="text-2xl font-black font-mono text-white mt-1">
              {stats.totalOrders.toLocaleString("vi-VN")} <span className="text-xs font-sans font-normal text-slate-400">đơn</span>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
            <ShoppingBag className="w-5 h-5" />
          </div>
        </div>

        <div className="relative overflow-hidden bg-gradient-to-br from-slate-900/90 via-slate-950/85 to-black/90 border border-slate-800/80 rounded-2xl p-4 shadow-xl backdrop-blur-xl flex items-center justify-between">
          <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-emerald-400 to-teal-500 opacity-80" />
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Tổng Tiền Nhập</div>
            <div className="text-2xl font-black font-mono text-emerald-400 mt-1">{formatCurrency(stats.totalImportCost)}</div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>

        <div className="relative overflow-hidden bg-gradient-to-br from-slate-900/90 via-slate-950/85 to-black/90 border border-slate-800/80 rounded-2xl p-4 shadow-xl backdrop-blur-xl flex items-center justify-between">
          <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-purple-400 to-indigo-500 opacity-80" />
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Tổng Hoàn Tiền</div>
            <div className="text-2xl font-black font-mono text-purple-400 mt-1">{formatCurrency(stats.totalRefund)}</div>
          </div>
          <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400">
            <RotateCcw className="w-5 h-5" />
          </div>
        </div>

        <div className="relative overflow-hidden bg-gradient-to-br from-slate-900/90 via-slate-950/85 to-black/90 border border-slate-800/80 rounded-2xl p-4 shadow-xl backdrop-blur-xl flex items-center justify-between">
          <div className={`absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r ${hasDebt ? "from-amber-400 to-rose-500" : "from-emerald-400 to-cyan-500"} opacity-85`} />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Còn Nợ NCC</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${hasDebt ? "bg-rose-500/15 text-rose-300 border-rose-500/30" : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"}`}>
                {hasDebt ? `${unpaidSuppliersCount} NCC` : "Đã tất toán"}
              </span>
            </div>
            <div className={`text-2xl font-black font-mono mt-1 ${hasDebt ? "text-amber-400" : "text-emerald-300"}`}>
              {formatCurrency(stats.totalUnpaidCost)}
            </div>
          </div>
          <div className={`p-3 rounded-xl border ${hasDebt ? "bg-amber-500/10 border-amber-500/20 text-amber-400" : "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"}`}>
            <Clock className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-[#0b0f19]/90 border border-slate-800/80 rounded-2xl p-3.5 shadow-xl backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm theo tên NCC, STK bank..."
              value={searchOverview}
              onChange={onSearchChange}
              className="w-full bg-slate-950/60 border border-slate-800/80 rounded-xl pl-10 pr-4 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500/50 transition-all"
            />
          </div>

          <button
            type="button"
            onClick={onToggleOnlyUnpaid}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
              onlyUnpaid
                ? "bg-rose-500/20 text-rose-200 border-rose-500/40 shadow-sm"
                : "bg-slate-950/60 text-slate-300 border-slate-800/80 hover:bg-slate-800 hover:text-white"
            }`}
            title="Lọc nhanh các nhà cung cấp đang có công nợ > 0"
          >
            <AlertCircle className={`w-3.5 h-3.5 ${onlyUnpaid ? "text-rose-400" : "text-amber-400"}`} />
            <span>Đang còn nợ</span>
            {unpaidSuppliersCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-rose-500/20 text-rose-300">
                {unpaidSuppliersCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="min-w-[205px]">
            <CustomSelect
              value={sortBy}
              onChange={(val) =>
                onSortChange({
                  target: { value: val },
                } as React.ChangeEvent<HTMLSelectElement>)
              }
              size="sm"
              accent="cyan"
              searchable={false}
              ariaLabel="Sắp xếp nhà cung cấp"
              className="bg-slate-950/60 border-slate-800/80"
              options={[
                { value: "priority", label: "Ưu tiên còn nợ lớn nhất" },
                { value: "name", label: "Tên NCC (A-Z)" },
                { value: "orders", label: "Tổng đơn nhập nhiều nhất" },
              ]}
            />
          </div>

          <div className="min-w-[160px]">
            <CustomSelect
              value={activeFilter}
              onChange={(val) =>
                onFilterChange({
                  target: { value: val },
                } as React.ChangeEvent<HTMLSelectElement>)
              }
              size="sm"
              accent="cyan"
              searchable={false}
              ariaLabel="Lọc trạng thái hợp tác"
              className="bg-slate-950/60 border-slate-800/80"
              options={[
                { value: "", label: "Tất cả trạng thái" },
                { value: "active", label: "Đang hợp tác" },
                { value: "inactive", label: "Ngưng hợp tác" },
              ]}
            />
          </div>

          <span className="px-3 py-2 rounded-xl bg-slate-950/60 border border-slate-800/80 text-[11px] font-mono text-slate-400">
            Hiển thị: <strong className="text-cyan-300 font-bold">{displayCount}</strong> NCC
          </span>
        </div>
      </div>
    </>
  );
};
