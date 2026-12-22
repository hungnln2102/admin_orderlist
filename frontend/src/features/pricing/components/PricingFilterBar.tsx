import React from "react";
import {
  Search,
  RefreshCw,
  Download,
  Plus,
  Filter,
  Tag,
  Package,
  CheckCircle2,
  EyeOff,
  GitMerge,
  Boxes,
  ArrowUpDown,
  ChevronsDownUp,
  ChevronsUpDown,
} from "lucide-react";
import { CustomSelect } from "@/shared/components";
import { PricingStatusTab, PricingCounts } from "../types";

export type PricingSortKey = "default" | "orders_desc" | "margin_desc" | "name_asc";

interface PricingFilterBarProps {
  search: string;
  onSearchChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  loading: boolean;
  onRefresh: () => void;
  onExportExcel: () => void;
  onOpenCreateModal: () => void;
  onOpenMergeSplitModal?: () => void;
  onOpenPackageManager?: () => void;
  displayProductCount: number;
  displayVariantCount: number;
  totalCount: number;
  activeTab: PricingStatusTab;
  onTabChange: (tab: PricingStatusTab) => void;
  counts: PricingCounts;
  categories: string[];
  selectedCategory: string;
  onCategoryChange: (cat: string) => void;
  sortBy: PricingSortKey;
  onSortChange: (sort: PricingSortKey) => void;
  isAllExpanded: boolean;
  onToggleExpandAll: () => void;
}

export const PricingFilterBar: React.FC<PricingFilterBarProps> = ({
  search,
  onSearchChange,
  loading,
  onRefresh,
  onExportExcel,
  onOpenCreateModal,
  onOpenMergeSplitModal,
  onOpenPackageManager,
  displayProductCount,
  displayVariantCount,
  totalCount,
  activeTab,
  onTabChange,
  counts,
  categories,
  selectedCategory,
  onCategoryChange,
  sortBy,
  onSortChange,
  isAllExpanded,
  onToggleExpandAll,
}) => {
  const PRICING_TABS = [
    {
      key: "all" as PricingStatusTab,
      label: "Tổng Sản Phẩm",
      description: "Toàn bộ danh mục bảng giá",
      count: counts.total,
      icon: <Package className="w-5 h-5 text-cyan-400" />,
      iconBg: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20",
      topBar: "from-cyan-400 via-sky-400 to-blue-500",
      gradient: "from-cyan-500/20 via-sky-500/10 to-transparent",
      borderColor: "border-cyan-500/40",
      ringColor: "ring-cyan-500/30",
      activeText: "text-cyan-300",
      badgeActive: "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 shadow-sm",
    },
    {
      key: "active" as PricingStatusTab,
      label: "Sản Phẩm Đang Hoạt Động",
      description: "Đang mở bán & hiển thị tạo đơn",
      count: counts.active,
      icon: <CheckCircle2 className="w-5 h-5 text-emerald-400" />,
      iconBg: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
      topBar: "from-emerald-400 via-teal-400 to-cyan-500",
      gradient: "from-emerald-500/20 via-teal-500/10 to-transparent",
      borderColor: "border-emerald-500/40",
      ringColor: "ring-emerald-500/30",
      activeText: "text-emerald-300",
      badgeActive: "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm",
    },
    {
      key: "inactive" as PricingStatusTab,
      label: "Sản Phẩm Ngừng Hoạt Động",
      description: "Đã ẩn khỏi dropdown tạo đơn",
      count: counts.inactive,
      icon: <EyeOff className="w-5 h-5 text-amber-400" />,
      iconBg: "bg-amber-500/10 text-amber-400 border-amber-500/20",
      topBar: "from-amber-400 via-orange-400 to-rose-500",
      gradient: "from-amber-500/20 via-slate-500/10 to-transparent",
      borderColor: "border-amber-500/40",
      ringColor: "ring-amber-500/30",
      activeText: "text-amber-300",
      badgeActive: "bg-amber-500/20 text-amber-300 border border-amber-500/30 shadow-sm",
    },
  ];

  const categoryOptions = [
    { value: "ALL", label: "Tất cả danh mục" },
    ...categories.map((c) => ({ value: c, label: c })),
  ];

  const sortOptions = [
    { value: "default", label: "Mặc định" },
    { value: "orders_desc", label: "Bán chạy nhất" },
    { value: "margin_desc", label: "Biên lãi cao nhất" },
    { value: "name_asc", label: "Tên A → Z" },
  ];

  return (
    <div className="space-y-4">
      {/* 1. Header Banner (trên cùng, đồng bộ glassmorphism với Trung Tâm Tài Chính) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-900/80 p-4 sm:p-5 rounded-2xl border border-slate-800/80 backdrop-blur-xl shadow-xl">
        <div className="flex items-center gap-3.5">
          <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/25 text-cyan-400 shrink-0">
            <Tag className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 bg-cyan-500/10 border border-cyan-500/20 px-2 py-0.5 rounded-md">
                DANH MỤC SẢN PHẨM &amp; GIÁ
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Đang Hoạt Động
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              Bảng Giá Niêm Yết
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Điều chỉnh giá bán lẻ, giá CTV, giá Sinh Viên, giá Khuyến Mãi và giá gốc theo dữ liệu thực tế hệ thống.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={onRefresh}
            disabled={loading}
            className="p-2.5 text-slate-300 hover:text-white bg-slate-950/80 hover:bg-slate-800 border border-slate-800 rounded-xl transition-all shadow-sm active:scale-95 disabled:opacity-50 cursor-pointer"
            title="Làm mới bảng giá"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          </button>

          <button
            onClick={onExportExcel}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white bg-slate-950/80 hover:bg-slate-800 border border-slate-800 rounded-xl transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-400" />
            <span>Xuất Excel</span>
          </button>

          {onOpenPackageManager && (
            <button
              type="button"
              onClick={onOpenPackageManager}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-cyan-200 hover:text-white bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 rounded-xl transition-all shadow-sm active:scale-95 cursor-pointer"
              title="Quản lý danh mục gói sản phẩm"
            >
              <Boxes className="w-3.5 h-3.5 text-cyan-300" />
              <span>Gói sản phẩm</span>
            </button>
          )}

          {onOpenMergeSplitModal && (
            <button
              type="button"
              onClick={onOpenMergeSplitModal}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-200 hover:text-white bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 rounded-xl transition-all shadow-sm active:scale-95 cursor-pointer"
              title="Gộp 2 Product hoặc Tách biến thể sang Product mới"
            >
              <GitMerge className="w-3.5 h-3.5 text-indigo-300" />
              <span>Gộp / Tách</span>
            </button>
          )}

          <button
            onClick={onOpenCreateModal}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 rounded-xl transition-all shadow-lg shadow-cyan-500/20 active:scale-95 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo Mới</span>
          </button>
        </div>
      </div>

      {/* 2. 3 Dataset Tabs: Tổng / Đang hoạt động / Ngừng hoạt động */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {PRICING_TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => onTabChange(tab.key)}
              className={`group relative overflow-hidden text-left p-4 rounded-2xl border transition-all duration-200 cursor-pointer ${
                isActive
                  ? `bg-slate-900 ${tab.borderColor} shadow-lg shadow-black/40 ring-1 ${tab.ringColor}`
                  : "bg-slate-900/50 border-slate-800/70 hover:bg-slate-900/80 hover:border-slate-700/80"
              }`}
            >
              <div
                className={`absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r ${tab.topBar} transition-opacity ${
                  isActive ? "opacity-100" : "opacity-30 group-hover:opacity-70"
                }`}
              />
              {isActive && (
                <div
                  className={`absolute inset-0 bg-gradient-to-br ${tab.gradient} pointer-events-none opacity-80`}
                />
              )}
              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl border ${tab.iconBg}`}>
                    {tab.icon}
                  </div>
                  <div>
                    <div
                      className={`text-sm font-black tracking-wide ${
                        isActive ? tab.activeText : "text-slate-200"
                      }`}
                    >
                      {tab.label}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">
                      {tab.description}
                    </div>
                  </div>
                </div>

                <span
                  className={`px-3 py-1 rounded-full text-xs font-black font-mono shrink-0 ${
                    isActive
                      ? tab.badgeActive
                      : "bg-slate-800 text-slate-400 border border-slate-700/50"
                  }`}
                >
                  {new Intl.NumberFormat("vi-VN").format(tab.count)}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. Search, Category Filter, Sort, Expand All & Counter Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-slate-900/50 p-3 rounded-2xl border border-slate-800/70">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm kiếm sản phẩm, tên gói, danh mục..."
              value={search}
              onChange={onSearchChange}
              className="w-full bg-slate-950/70 border border-slate-800/80 rounded-xl pl-10 pr-4 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500/50 transition-all"
            />
          </div>

          <div className="w-48">
            <CustomSelect
              value={selectedCategory}
              onChange={onCategoryChange}
              options={categoryOptions}
              size="sm"
              accent="cyan"
              leadingIcon={<Filter className="w-3.5 h-3.5 text-cyan-400" />}
              ariaLabel="Lọc theo danh mục"
            />
          </div>

          <div className="w-44">
            <CustomSelect
              value={sortBy}
              onChange={(val) => onSortChange(val as PricingSortKey)}
              options={sortOptions}
              size="sm"
              accent="indigo"
              leadingIcon={<ArrowUpDown className="w-3.5 h-3.5 text-indigo-400" />}
              ariaLabel="Sắp xếp danh sách"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between xl:justify-end gap-2.5 text-xs text-slate-400">
          <button
            type="button"
            onClick={onToggleExpandAll}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950/70 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white font-semibold transition-all cursor-pointer"
            title={isAllExpanded ? "Thu gọn tất cả sản phẩm" : "Mở rộng tất cả sản phẩm"}
          >
            {isAllExpanded ? (
              <>
                <ChevronsDownUp className="w-3.5 h-3.5 text-amber-400" />
                <span>Thu gọn tất cả</span>
              </>
            ) : (
              <>
                <ChevronsUpDown className="w-3.5 h-3.5 text-cyan-400" />
                <span>Mở rộng tất cả</span>
              </>
            )}
          </button>

          <span className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800/80 font-mono text-[11px]">
            <span>Hiển thị:</span>
            <strong className="text-cyan-300 font-bold">{displayProductCount}</strong>
            <span>/ {totalCount} SP</span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-300">{displayVariantCount} mốc</span>
          </span>
        </div>
      </div>
    </div>
  );
};
