import React, { lazy, Suspense, useRef } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  Filter,
  Package,
  RefreshCw,
  Tag,
} from "lucide-react";
import {
  CustomSelect,
  SearchInput,
  SegmentedControl,
  StatCard,
  TablePagination,
  type SegmentedOption,
} from "@/shared/components";
import { formatDateDisplay } from "@/shared/utils/format";
import { PRODUCT_CATEGORIES } from "@/features/pricing/types";
import { EDITORIAL_STATUS_LABEL, editorialPlainText } from "../editorialContent";
import { useVariantDescriptions } from "../hooks/useVariantDescriptions";
import type { EditorialStatusFilter, VariantStatusFilter } from "../types";
import { VariantThumbnail } from "./VariantThumbnail";

const VariantEditorialWorkspace = lazy(() =>
  import("./VariantEditorialWorkspace").then((module) => ({
    default: module.VariantEditorialWorkspace,
  }))
);

const editorialOptions = [
  { value: "all", label: "Mọi trạng thái biên tập" },
  { value: "unstarted", label: "Chưa biên tập" },
  ...Object.entries(EDITORIAL_STATUS_LABEL).map(([value, label]) => ({
    value,
    label,
  })),
];

export const VariantDescriptionsTab: React.FC<{
  onWorkspaceChange: (isOpen: boolean) => void;
}> = ({ onWorkspaceChange }) => {
  const searchHeading = useRef<HTMLElement>(null);
  const {
    searchInput,
    setSearchInput,
    activeSearch,
    statusFilter,
    setStatusFilter,
    editorialStatus,
    setEditorialStatus,
    category,
    setCategory,
    knownCategories,
    page,
    pageSize,
    totalItems,
    totalPages,
    counts,
    variants,
    loading,
    error,
    editing,
    clearSearch,
    setPage,
    setPageSize,
    refresh,
    openEditor,
    closeEditor,
  } = useVariantDescriptions();

  const statusOptions: ReadonlyArray<SegmentedOption<VariantStatusFilter>> = [
    { value: "all", label: `Tất cả (${counts.total})`, accent: "sky" },
    { value: "active", label: `Đang bán (${counts.active})`, accent: "emerald" },
    { value: "inactive", label: `Ngừng bán (${counts.inactive})`, accent: "amber" },
  ];

  if (editing) {
    return (
      <Suspense
        fallback={
          <div className="py-12 flex items-center justify-center gap-2.5 text-xs text-slate-300">
            <RefreshCw className="w-4 h-4 animate-spin text-sky-400" />
            <span role="status">Đang mở trình biên tập…</span>
          </div>
        }
      >
        <VariantEditorialWorkspace
          key={editing.id}
          variant={editing}
          onExit={() => {
            closeEditor();
            onWorkspaceChange(false);
            requestAnimationFrame(() => searchHeading.current?.focus());
          }}
        />
      </Suspense>
    );
  }

  return (
    <section
      ref={searchHeading}
      tabIndex={-1}
      aria-label="Nội dung biến thể"
      className="space-y-4 outline-none"
    >
      {/* KPI Strip (C3) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div
          onClick={() => setStatusFilter("all")}
          className={`cursor-pointer rounded-2xl transition ${
            statusFilter === "all" ? "ring-2 ring-sky-400/50" : ""
          }`}
        >
          <StatCard
            title="TỔNG BIẾN THỂ"
            value={counts.total}
            subtitle="Đang đồng bộ lên website"
            icon={Package}
            accent="cyan"
          />
        </div>
        <div
          onClick={() => setStatusFilter("active")}
          className={`cursor-pointer rounded-2xl transition ${
            statusFilter === "active" ? "ring-2 ring-emerald-400/55" : ""
          }`}
        >
          <StatCard
            title="ĐANG BÁN"
            value={counts.active}
            subtitle="Hiển thị công khai cho khách"
            icon={CheckCircle2}
            accent="emerald"
          />
        </div>
        <div
          onClick={() => setStatusFilter("inactive")}
          className={`cursor-pointer rounded-2xl transition ${
            statusFilter === "inactive" ? "ring-2 ring-amber-400/55" : ""
          }`}
        >
          <StatCard
            title="NGỪNG BÁN"
            value={counts.inactive}
            subtitle="Đang ẩn khỏi cửa hàng"
            icon={FileText}
            accent="amber"
          />
        </div>
      </div>

      {/* Main Outer Shell 3D */}
      <div className="outer-shell-3d rounded-3xl p-4 sm:p-5 space-y-4">
        {/* Filter Toolbar */}
        <div className="sub-block-3d rounded-2xl p-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex-1 xl:max-w-sm min-w-0">
            <SearchInput
              placeholder="Tìm tên hoặc mã biến thể..."
              value={searchInput}
              onChange={setSearchInput}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
            <SegmentedControl
              options={statusOptions}
              value={statusFilter}
              onChange={setStatusFilter}
            />

            <CustomSelect
              className="w-full sm:w-48"
              size="sm"
              accent="cyan"
              leadingIcon={<Filter className="w-3.5 h-3.5" />}
              ariaLabel="Lọc theo trạng thái biên tập"
              options={editorialOptions}
              value={editorialStatus}
              onChange={(value) => setEditorialStatus(value as EditorialStatusFilter)}
            />

            <CustomSelect
              className="w-full sm:w-44"
              size="sm"
              accent="cyan"
              leadingIcon={<Tag className="w-3.5 h-3.5" />}
              ariaLabel="Lọc theo danh mục"
              options={[
                { value: "", label: "Mọi danh mục" },
                ...[...new Set([...PRODUCT_CATEGORIES, ...knownCategories])].map(
                  (value) => ({ value, label: value })
                ),
              ]}
              value={category}
              onChange={setCategory}
            />

            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              title="Tải lại danh sách biến thể"
              className="inline-flex items-center justify-center p-2 rounded-xl border border-sky-400/20 bg-white/[0.04] hover:bg-white/[0.09] text-slate-200 hover:text-white transition disabled:opacity-50 cursor-pointer shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin text-sky-400" : ""}`}
              />
            </button>
          </div>
        </div>

        {/* Table / States */}
        {loading ? (
          <div
            role="status"
            aria-label="Đang tải biến thể"
            className="space-y-2.5 p-2"
          >
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="h-16 rounded-xl border border-sky-400/10 bg-[#111C31]/70 animate-pulse"
              />
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            className="sub-block-3d rounded-2xl border-rose-500/35 px-6 py-12 flex flex-col items-center justify-center gap-3 text-center"
          >
            <AlertTriangle className="h-5 w-5 text-rose-400" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-rose-200">
                Không thể tải danh sách biến thể
              </p>
              <p className="text-xs text-slate-300 max-w-md">{error}</p>
            </div>
            <button
              type="button"
              onClick={refresh}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/20 bg-white/[0.05] px-3.5 py-1.5 text-xs font-semibold text-slate-200 hover:text-white transition cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Thử lại
            </button>
          </div>
        ) : variants.length === 0 ? (
          <div className="sub-block-3d rounded-2xl px-6 py-14 flex flex-col items-center justify-center gap-3 text-center">
            <FileText className="h-6 w-6 text-slate-400" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-100">
                Không tìm thấy biến thể phù hợp
              </p>
              <p className="text-xs text-slate-400 max-w-sm">
                {activeSearch || statusFilter !== "all"
                  ? "Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc."
                  : "Chưa có biến thể sản phẩm nào trong hệ thống."}
              </p>
            </div>
            {(activeSearch || statusFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  clearSearch();
                  setStatusFilter("all");
                }}
                className="rounded-xl border border-sky-400/35 bg-sky-500/15 px-3.5 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition cursor-pointer"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop T2 Floating Row Cards Table */}
            <div className="hidden sm:block rounded-2xl bg-[#070C17] border border-sky-400/[0.10] px-3 py-2 overflow-x-auto custom-scrollbar">
              <table className="w-full min-w-[820px] text-left border-separate border-spacing-y-2 text-xs">
                <thead>
                  <tr className="text-[10.5px] font-bold text-slate-400 uppercase tracking-[0.08em] select-none whitespace-nowrap">
                    <th className="bg-[#0B1324] py-3 px-4 rounded-l-xl border-y border-l border-sky-400/[0.08] w-[38%]">
                      BIẾN THỂ SẢN PHẨM
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[15%]">
                      DANH MỤC
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[13%]">
                      TRẠNG THÁI BÁN
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[15%]">
                      BIÊN TẬP MÔ TẢ
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 border-y border-sky-400/[0.08] w-[10%]">
                      CẬP NHẬT
                    </th>
                    <th className="bg-[#0B1324] py-3 px-4 rounded-r-xl border-y border-r border-sky-400/[0.08] w-[9%] text-right">
                      THAO TÁC
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {variants.map((variant) => {
                    const displayName = variant.san_pham || variant.package_product;
                    const description = editorialPlainText(variant.description ?? "");
                    const hasDescription = Boolean(variant.description?.trim());
                    const editorialLabel = variant.editorial_status
                      ? EDITORIAL_STATUS_LABEL[variant.editorial_status]
                      : "Chưa biên tập";
                    const dateRaw =
                      variant.editorial_updated_at ||
                      variant.published_at ||
                      variant.updated_at;
                    const cellBase =
                      "bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35";

                    return (
                      <tr
                        key={variant.id}
                        onClick={() => {
                          openEditor(variant);
                          onWorkspaceChange(true);
                        }}
                        className="group cursor-pointer transition-colors"
                      >
                        <td
                          className={`py-3 px-4 rounded-l-xl border-y border-l align-middle transition-colors ${cellBase}`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <VariantThumbnail src={variant.image_url} alt={displayName} />
                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-white text-[13px] truncate group-hover:text-sky-200 transition-colors">
                                {displayName}
                              </div>
                              <p
                                className={`mt-0.5 truncate text-[11px] ${
                                  hasDescription
                                    ? "text-slate-400"
                                    : "italic text-slate-500"
                                }`}
                              >
                                {hasDescription
                                  ? description || "Mô tả có nội dung hình ảnh."
                                  : "Chưa có mô tả hiển thị trên website"}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td
                          className={`py-3 px-4 border-y align-middle transition-colors ${cellBase}`}
                        >
                          {variant.category ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-500/12 text-sky-200 border border-sky-400/25">
                              {variant.category}
                            </span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>

                        <td
                          className={`py-3 px-4 border-y align-middle transition-colors ${cellBase}`}
                        >
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${
                              variant.is_active
                                ? "bg-emerald-500/12 text-emerald-300 border-emerald-400/30"
                                : "bg-slate-500/10 text-slate-400 border-slate-400/20"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                variant.is_active ? "bg-emerald-400" : "bg-slate-500"
                              }`}
                            />
                            {variant.is_active ? "Đang bán" : "Ngừng bán"}
                          </span>
                        </td>

                        <td
                          className={`py-3 px-4 border-y align-middle transition-colors ${cellBase}`}
                        >
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
                              variant.editorial_status === "published"
                                ? "bg-emerald-500/12 text-emerald-300 border-emerald-400/30"
                                : hasDescription
                                  ? "bg-sky-500/12 text-sky-200 border-sky-400/30"
                                  : "bg-amber-500/12 text-amber-300 border-amber-400/30"
                            }`}
                          >
                            {editorialLabel}
                          </span>
                        </td>

                        <td
                          className={`py-3 px-4 border-y align-middle font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap transition-colors ${cellBase}`}
                        >
                          {dateRaw ? formatDateDisplay(dateRaw) : "—"}
                        </td>

                        <td
                          className={`py-3 px-4 rounded-r-xl border-y border-r align-middle text-right transition-colors ${cellBase}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              openEditor(variant);
                              onWorkspaceChange(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-500/12 hover:bg-sky-500/22 border border-sky-400/30 px-3 py-1.5 text-xs font-semibold text-sky-200 transition cursor-pointer"
                          >
                            <span>Biên tập</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards (< 640px) */}
            <div className="block sm:hidden space-y-3">
              {variants.map((variant) => {
                const displayName = variant.san_pham || variant.package_product;
                const editorialLabel = variant.editorial_status
                  ? EDITORIAL_STATUS_LABEL[variant.editorial_status]
                  : "Chưa biên tập";

                return (
                  <article
                    key={variant.id}
                    onClick={() => {
                      openEditor(variant);
                      onWorkspaceChange(true);
                    }}
                    className="sub-block-3d rounded-2xl p-3.5 space-y-2.5 cursor-pointer"
                  >
                    <div className="flex items-start gap-3">
                      <VariantThumbnail src={variant.image_url} alt={displayName} />
                      <div className="min-w-0 flex-1">
                        <h2 className="text-sm font-bold text-white truncate">
                          {displayName}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-sky-300 font-semibold">
                            {editorialLabel}
                          </span>
                          {variant.category && (
                            <span className="text-slate-400">· {variant.category}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
              <span className="text-xs text-slate-400 tabular-nums">
                Hiển thị{" "}
                <span className="font-mono font-semibold text-slate-200">
                  {totalItems}
                </span>{" "}
                biến thể
                {activeSearch && (
                  <>
                    {" "}
                    cho <span className="text-sky-300">“{activeSearch}”</span>
                  </>
                )}
              </span>
              <TablePagination
                currentPage={page}
                totalPages={totalPages}
                pageSize={pageSize}
                pageSizeOptions={[10, 15, 20, 50]}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                disabled={loading}
              />
            </div>
          </>
        )}
      </div>
    </section>
  );
};
