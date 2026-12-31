import React from "react";
import {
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
} from "lucide-react";
import {
  CustomSelect,
  PageHeader,
  SearchInput,
  StatCard,
  TabSwitcher,
  type TabSwitcherItem,
} from "@/shared/components";
import { formatNumber } from "@/shared/utils";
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
}) => {
  const STATUS_TABS: ReadonlyArray<TabSwitcherItem<PricingStatusTab>> = [
    {
      key: "all",
      label: "Tất cả sản phẩm",
      shortLabel: "Tất cả",
      count: counts.total,
      icon: Package,
      accent: "sky",
    },
    {
      key: "active",
      label: "Đang hoạt động",
      shortLabel: "Hoạt động",
      count: counts.active,
      icon: CheckCircle2,
      accent: "emerald",
    },
    {
      key: "inactive",
      label: "Ngừng hoạt động",
      shortLabel: "Ngừng bán",
      count: counts.inactive,
      icon: EyeOff,
      accent: "amber",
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
    <div className="space-y-4 sm:space-y-5">
      {/* 1. Flush Page Header (G1) */}
      <PageHeader
        title="Bảng Giá Niêm Yết"
        subtitle="Điều chỉnh giá bán lẻ, giá CTV, giá Sinh Viên, giá Khuyến Mãi và giá nguồn theo dữ liệu thực tế"
        badge={`Tổng: ${formatNumber(counts.total)} mốc`}
        icon={Tag}
        iconAccent="sky"
        actions={
          <>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center justify-center rounded-xl border border-sky-400/15 bg-[#0D1628] p-2 text-slate-300 shadow-[inset_0_1px_0_rgba(148,184,242,0.10)] transition hover:border-sky-400/30 hover:bg-[#13203A] hover:text-white active:scale-95 disabled:opacity-50 cursor-pointer"
              title="Làm mới bảng giá"
            >
              <RefreshCw className={`h-4 w-4 text-sky-400 ${loading ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={onExportExcel}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/15 bg-[#0D1628] px-3 py-2 text-xs font-semibold text-slate-200 shadow-[inset_0_1px_0_rgba(148,184,242,0.10)] transition hover:border-sky-400/30 hover:bg-[#13203A] active:scale-95 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Xuất Excel</span>
            </button>

            {onOpenPackageManager && (
              <button
                type="button"
                onClick={onOpenPackageManager}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/25 bg-[#101B30] px-3 py-2 text-xs font-semibold text-sky-200 shadow-[inset_0_1px_0_rgba(148,184,242,0.14)] transition hover:border-sky-400/45 hover:bg-[#152440] active:scale-95 cursor-pointer"
                title="Quản lý danh mục gói sản phẩm"
              >
                <Boxes className="h-3.5 w-3.5 text-sky-400" />
                <span>Gói sản phẩm</span>
              </button>
            )}

            {onOpenMergeSplitModal && (
              <button
                type="button"
                onClick={onOpenMergeSplitModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/25 bg-indigo-500/12 px-3 py-2 text-xs font-semibold text-indigo-200 shadow-[inset_0_1px_0_rgba(165,180,252,0.14)] transition hover:border-indigo-400/45 hover:bg-indigo-500/20 active:scale-95 cursor-pointer"
                title="Gộp 2 Product hoặc Tách biến thể sang Product mới"
              >
                <GitMerge className="h-3.5 w-3.5 text-indigo-300" />
                <span>Gộp / Tách</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenCreateModal}
              className="btn-3d-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shrink-0 cursor-pointer"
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
          title="Tổng sản phẩm"
          value={`${formatNumber(counts.total)} mốc`}
          subtitle="Toàn bộ danh mục bảng giá"
          accent="cyan"
          icon={Package}
        />
        <StatCard
          title="Đang hoạt động"
          value={`${formatNumber(counts.active)} mốc`}
          subtitle="Đang mở bán & hiển thị tạo đơn"
          accent="emerald"
          icon={CheckCircle2}
        />
        <StatCard
          title="Ngừng hoạt động"
          value={`${formatNumber(counts.inactive)} mốc`}
          subtitle="Đã ẩn khỏi dropdown tạo đơn"
          accent="amber"
          icon={EyeOff}
        />
      </div>

      {/* 3. Unified 3-Tab Switcher & M2 Filter Bar */}
      <div className="panel-3d p-3 sm:p-4 space-y-3">
        <TabSwitcher tabs={STATUS_TABS} activeTab={activeTab} onChange={onTabChange} />

        {/* Row 2: Search (M2), Category, Sort, Expand/Collapse All & Counter */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <SearchInput
              value={search}
              onChange={(val) =>
                onSearchChange({
                  target: { value: val },
                } as React.ChangeEvent<HTMLInputElement>)
              }
              placeholder="Tìm kiếm sản phẩm, tên gói, danh mục..."
              className="flex-1 min-w-[220px] max-w-md"
            />

            <div className="w-44 sm:w-48">
              <CustomSelect
                value={selectedCategory}
                onChange={onCategoryChange}
                options={categoryOptions}
                size="sm"
                accent="cyan"
                leadingIcon={<Filter className="w-3.5 h-3.5 text-sky-400" />}
                ariaLabel="Lọc theo danh mục"
              />
            </div>

            <div className="w-40 sm:w-44">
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

          <div className="flex flex-wrap items-center justify-between xl:justify-end gap-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#070C17] border border-sky-400/[0.12] font-mono text-[11px] tabular-nums">
              <span>Hiển thị:</span>
              <strong className="text-sky-300 font-bold">{displayProductCount}</strong>
              <span>/ {totalCount} SP</span>
              <span className="text-slate-600">·</span>
              <span className="text-slate-300">{displayVariantCount} mốc</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
