import React, { lazy, Suspense, useRef } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  FileText,
  Filter,
  RefreshCw,
  Search,
  Tag,
  X,
} from "lucide-react";
import { CustomSelect, TablePagination } from "@/shared/components";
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

const STATUS_TABS: { id: VariantStatusFilter; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "active", label: "Đang bán" },
  { id: "inactive", label: "Ngừng bán" },
];

const editorialOptions = [
  { value: "all", label: "Mọi trạng thái biên tập" },
  { value: "unstarted", label: "Chưa biên tập" },
  ...Object.entries(EDITORIAL_STATUS_LABEL).map(([value, label]) => ({ value, label })),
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
    submitSearchImmediate,
    clearSearch,
    setPage,
    setPageSize,
    refresh,
    openEditor,
    closeEditor,
  } = useVariantDescriptions();

  const countForTab = (tabId: VariantStatusFilter) => {
    if (tabId === "active") return counts.active;
    if (tabId === "inactive") return counts.inactive;
    return counts.total;
  };

  if (editing) {
    return (
      <Suspense
        fallback={
          <div className="py-12 flex items-center justify-center gap-2.5 text-xs text-slate-300">
            <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
            <span role="status">Đang mở trình soạn thảo…</span>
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
      {/* Thanh công cụ 1 dòng đúng tông cool-slate hệ thống */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Lọc theo trạng thái biến thể"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/85 p-1 self-start"
        >
          {STATUS_TABS.map((item) => {
            const active = statusFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                    : "border border-transparent text-slate-300 hover:text-white hover:bg-slate-800/80"
                }`}
              >
                <span>{item.label}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? "text-cyan-200" : "text-slate-400"
                  }`}
                >
                  {countForTab(item.id)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 xl:justify-end">
          <form
            className="relative flex-1 sm:max-w-xs min-w-0"
            onSubmit={(event) => {
              event.preventDefault();
              submitSearchImmediate();
            }}
          >
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
            />
            <input
              id="website-variant-search"
              type="text"
              aria-label="Tìm biến thể"
              placeholder="Tìm tên hoặc mã biến thể..."
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 pl-8.5 pr-8 py-2 text-xs text-slate-100 placeholder-slate-400 focus:border-cyan-500 focus:outline-none transition-colors"
            />
            {searchInput && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </form>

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
              ...[...new Set([...PRODUCT_CATEGORIES, ...knownCategories])].map((value) => ({
                value,
                label: value,
              })),
            ]}
            value={category}
            onChange={setCategory}
          />

          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            title="Tải lại danh sách biến thể"
            className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-700 bg-slate-800/80 text-slate-200 hover:text-white hover:bg-slate-700/80 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          </button>
        </div>
      </div>

      {/* Lưới card biên tập 2 cột sáng rõ */}
      {loading ? (
        <div
          role="status"
          aria-label="Đang tải biến thể"
          className="grid grid-cols-1 xl:grid-cols-2 gap-4"
        >
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-[140px] rounded-2xl border border-slate-700/70 bg-slate-900/80 animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/35 bg-slate-900/85 px-6 py-12 flex flex-col items-center justify-center gap-3 text-center"
        >
          <AlertTriangle className="h-5 w-5 text-rose-400" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-rose-200">Không thể tải danh sách biến thể</p>
            <p className="text-xs text-slate-300 max-w-md">{error}</p>
          </div>
          <button
            type="button"
            onClick={refresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Thử lại
          </button>
        </div>
      ) : variants.length === 0 ? (
        <div className="rounded-2xl border border-slate-700/70 bg-slate-900/80 px-6 py-14 flex flex-col items-center justify-center gap-3 text-center">
          <FileText className="h-6 w-6 text-slate-400" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-100">Không tìm thấy biến thể phù hợp</p>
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
              className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 transition-colors cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {variants.map((variant) => {
              const displayName = variant.san_pham || variant.package_product;
              const description = editorialPlainText(variant.description ?? "");
              const hasDescription = Boolean(variant.description?.trim());
              const editorialLabel = variant.editorial_status
                ? EDITORIAL_STATUS_LABEL[variant.editorial_status]
                : "Chưa biên tập";
              const dateText = variant.editorial_updated_at
                ? `Biên tập ${formatDateDisplay(variant.editorial_updated_at)}`
                : variant.published_at
                ? `Xuất bản ${formatDateDisplay(variant.published_at)}`
                : variant.updated_at
                ? `Cập nhật ${formatDateDisplay(variant.updated_at)}`
                : "";

              return (
                <article
                  key={variant.id}
                  className="group rounded-2xl border border-slate-700/70 bg-slate-900/75 backdrop-blur-md p-4 flex flex-col justify-between gap-3 hover:border-slate-600 hover:bg-slate-800/60 transition-all"
                >
                  {/* Header thẻ */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <VariantThumbnail src={variant.image_url} alt={displayName} />
                      <div className="min-w-0">
                        <h2 className="text-sm font-bold text-white truncate group-hover:text-cyan-200 transition-colors">
                          {displayName}
                        </h2>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-400">
                          {variant.package_product &&
                            variant.package_product !== displayName && (
                              <span className="font-mono text-slate-300">{variant.package_product}</span>
                            )}
                          {variant.package_product &&
                            variant.package_product !== displayName &&
                            variant.category && <span>·</span>}
                          {variant.category && <span>{variant.category}</span>}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] font-semibold shrink-0 ${
                        variant.is_active ? "text-emerald-300" : "text-slate-400"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          variant.is_active ? "bg-emerald-400" : "bg-slate-500"
                        }`}
                      />
                      {variant.is_active ? "Đang bán" : "Ngừng bán"}
                    </span>
                  </div>

                  {/* Đoạn trích mô tả */}
                  <p
                    className={`line-clamp-2 text-xs leading-relaxed ${
                      hasDescription ? "text-slate-300" : "italic text-slate-400"
                    }`}
                  >
                    {hasDescription
                      ? description || "Mô tả có nội dung hình ảnh."
                      : "Chưa có nội dung mô tả hiển thị trên website."}
                  </p>

                  {/* Footer */}
                  <div className="pt-2.5 border-t border-slate-800 flex items-center justify-between gap-2 text-[11.5px]">
                    <div className="flex flex-wrap items-center gap-2 text-slate-400 min-w-0">
                      <span
                        className={
                          hasDescription ? "text-cyan-300 font-semibold" : "text-amber-300 font-semibold"
                        }
                      >
                        {editorialLabel}
                      </span>
                      {dateText && (
                        <>
                          <span>·</span>
                          <span className="truncate">{dateText}</span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        openEditor(variant);
                        onWorkspaceChange(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/70 px-3 py-1 text-xs font-semibold text-slate-200 hover:text-cyan-200 hover:border-cyan-500/50 hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                    >
                      <span>Biên tập</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-cyan-400" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <span className="text-xs text-slate-400">
              Hiển thị <span className="font-mono font-semibold text-slate-200">{totalItems}</span> biến thể
              {activeSearch && (
                <>
                  {" "}
                  cho <span className="text-cyan-300">“{activeSearch}”</span>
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
    </section>
  );
};
