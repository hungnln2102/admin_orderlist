import React from "react";
import { Filter, Archive, Layers } from "lucide-react";
import {
  CustomSelect,
  SearchInput,
  SegmentedControl,
  type SegmentedOption,
} from "@/shared/components";

const STATUS_OPTIONS: ReadonlyArray<SegmentedOption<string>> = [
  { value: "all", label: "Tất cả", accent: "sky" },
  { value: "AVAILABLE", label: "Tồn kho", accent: "emerald" },
  { value: "RESERVED", label: "Đang dùng", accent: "sky" },
  { value: "EXPIRED", label: "Hết hạn", accent: "amber" },
];

interface WarehouseFilterBarProps {
  activeTab: "accounts" | "catalog";
  onTabChange: (tab: "accounts" | "catalog") => void;
  hideTabs?: boolean;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  categoryFilter: string;
  onCategoryFilterChange: (val: string) => void;
  statusFilter: string;
  onStatusFilterChange: (val: string) => void;
  accountCount: number;
  catalogCount: number;
  availableCategories?: string[];
}

export const WarehouseFilterBar: React.FC<WarehouseFilterBarProps> = ({
  activeTab,
  onTabChange,
  hideTabs = false,
  searchTerm,
  onSearchChange,
  categoryFilter,
  onCategoryFilterChange,
  statusFilter,
  onStatusFilterChange,
  accountCount,
  catalogCount,
  availableCategories = [],
}) => {
  return (
    <div className="space-y-4">
      {/* NAVIGATION TABS */}
      {!hideTabs && (
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-px">
          <div className="flex items-center gap-2 overflow-x-auto custom-scrollbar pb-1">
            <button
              type="button"
              onClick={() => onTabChange("accounts")}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
                activeTab === "accounts"
                  ? "bg-slate-800/90 text-white shadow-md border border-slate-700/60"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/50"
              }`}
            >
              <Archive className="w-4 h-4 text-sky-400" />
              <span>Tài Khoản Kho</span>
              <span className="px-2 py-0.5 rounded-full text-xs bg-sky-500/20 text-sky-300 font-mono font-semibold tabular-nums">
                {accountCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onTabChange("catalog")}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
                activeTab === "catalog"
                  ? "bg-slate-800/90 text-white shadow-md border border-slate-700/60"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/50"
              }`}
            >
              <Layers className="w-4 h-4 text-purple-400" />
              <span>Danh Mục Tên Dịch Vụ</span>
              <span className="px-2 py-0.5 rounded-full text-xs bg-purple-500/20 text-purple-300 font-mono font-semibold tabular-nums">
                {catalogCount}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* SEARCH & FILTER TOOLBAR FOR ACCOUNTS */}
      {activeTab === "accounts" && (
        <div className="sub-block-3d p-3 rounded-2xl flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="flex-1 lg:max-w-md">
            <SearchInput
              placeholder="Tìm theo email, dịch vụ, tag, ghi chú..."
              value={searchTerm}
              onChange={onSearchChange}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
            <div className="flex items-center gap-2 bg-[#091120]/85 border border-sky-400/15 rounded-xl px-2.5 py-1 text-xs text-slate-300">
              <Filter className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="shrink-0 text-slate-400">Dịch vụ:</span>
              <div className="min-w-[130px] flex-1 sm:flex-initial">
                <CustomSelect
                  value={categoryFilter}
                  onChange={onCategoryFilterChange}
                  size="sm"
                  accent="cyan"
                  className="border-0 bg-transparent py-1 px-1.5"
                  options={[
                    { value: "all", label: "Tất cả" },
                    ...availableCategories.map((cat) => ({
                      value: cat,
                      label: cat,
                    })),
                  ]}
                />
              </div>
            </div>

            <SegmentedControl
              options={STATUS_OPTIONS}
              value={statusFilter}
              onChange={onStatusFilterChange}
            />
          </div>
        </div>
      )}
    </div>
  );
};
