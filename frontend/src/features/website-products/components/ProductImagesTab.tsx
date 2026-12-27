import React from "react";
import {
  AlertTriangle,
  ExternalLink,
  ImagePlus,
  Images,
  Maximize2,
  RefreshCcw,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { CopyButton, CustomSelect } from "@/shared/components";
import { formatDateDisplay } from "@/shared/utils/format";
import { useProductImages } from "../hooks/useProductImages";
import { formatFileSize, getImageExtension } from "../utils";
import type { ImageFormatFilter, ImageSortOption } from "../types";
import { ImageActionModal } from "./ImageActionModal";
import { ImagePreviewModal } from "./ImagePreviewModal";

const FORMAT_FILTERS: { id: ImageFormatFilter; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "jpg", label: "JPG" },
  { id: "png", label: "PNG" },
  { id: "webp", label: "WebP" },
];

const SORT_OPTIONS: { value: ImageSortOption; label: string }[] = [
  { value: "newest", label: "Mới cập nhật" },
  { value: "name_asc", label: "Tên tệp A → Z" },
  { value: "size_desc", label: "Dung lượng lớn nhất" },
];

export const ProductImagesTab: React.FC = () => {
  const {
    items,
    filteredItems,
    totalStorageBytes,
    formatCounts,
    loading,
    error,
    saving,
    searchQuery,
    setSearchQuery,
    formatFilter,
    setFormatFilter,
    sortBy,
    setSortBy,
    action,
    selectedFile,
    requiredImageType,
    previewImage,
    setPreviewImage,
    getDisplayUrl,
    openAction,
    closeAction,
    validateAndSelectFile,
    handleSubmitAction,
    refresh,
  } = useProductImages();

  const hasActiveFilter = Boolean(searchQuery.trim()) || formatFilter !== "all";

  return (
    <section aria-label="Quản lý ảnh" className="space-y-4">
      {/* Thanh công cụ 1 dòng đúng tông cool-slate hệ thống */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Lọc theo định dạng ảnh"
            className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/85 p-1"
          >
            {FORMAT_FILTERS.map((fmt) => {
              const active = formatFilter === fmt.id;
              const count = formatCounts[fmt.id];
              return (
                <button
                  key={fmt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFormatFilter(fmt.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                      : "border border-transparent text-slate-300 hover:text-white hover:bg-slate-800/80"
                  }`}
                >
                  <span>{fmt.label}</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? "text-cyan-200" : "text-slate-400"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <span className="text-xs text-slate-300 font-mono tabular-nums">
            {items.length} ảnh · {formatFileSize(totalStorageBytes)}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 xl:justify-end">
          <div className="relative flex-1 sm:max-w-xs min-w-0">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
            />
            <input
              id="website-image-search"
              type="text"
              aria-label="Tìm ảnh theo tên tệp"
              placeholder="Tìm tên tệp ảnh..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900/90 pl-8.5 pr-8 py-2 text-xs text-slate-100 placeholder-slate-400 focus:border-cyan-500 focus:outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Xóa từ khóa tìm ảnh"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="w-full sm:w-44 shrink-0">
            <CustomSelect
              value={sortBy}
              onChange={(val) => setSortBy(val as ImageSortOption)}
              options={SORT_OPTIONS}
              accent="cyan"
              size="sm"
              ariaLabel="Sắp xếp danh sách ảnh"
            />
          </div>

          <button
            type="button"
            disabled={loading || saving}
            onClick={refresh}
            title="Tải lại thư viện ảnh"
            className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-700 bg-slate-800/80 text-slate-200 hover:text-white hover:bg-slate-700/80 transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          </button>

          <button
            type="button"
            disabled={loading || Boolean(error)}
            onClick={() => openAction({ type: "upload" })}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-cyan-500/20 transition-all disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0"
          >
            <ImagePlus aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Tải ảnh lên</span>
          </button>
        </div>
      </div>

      {/* Lưới thư viện ảnh sáng rõ đồng bộ hệ thống */}
      {loading ? (
        <div
          role="status"
          aria-label="Đang tải danh sách ảnh"
          className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
        >
          {Array.from({ length: 10 }).map((_, index) => (
            <div
              key={index}
              className="h-[256px] rounded-2xl border border-slate-700/70 bg-slate-900/80 animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-500/35 bg-slate-900/85 px-6 py-12 flex flex-col items-center gap-3 text-center">
          <AlertTriangle className="h-5 w-5 text-rose-400" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-rose-200">Không thể tải thư viện ảnh</p>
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
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-slate-700/70 bg-slate-900/80 px-6 py-14 flex flex-col items-center gap-3 text-center">
          <Images className="h-6 w-6 text-slate-400" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-100">
              {hasActiveFilter
                ? "Không có ảnh nào khớp bộ lọc"
                : "Thư viện ảnh đang trống"}
            </p>
            <p className="text-xs text-slate-400 max-w-sm">
              {hasActiveFilter
                ? "Thử xóa từ khóa tìm kiếm hoặc chọn định dạng khác."
                : "Tải lên ảnh đầu tiên để sử dụng cho danh mục sản phẩm."}
            </p>
          </div>
          {hasActiveFilter ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setFormatFilter("all");
              }}
              className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 transition-colors cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openAction({ type: "upload" })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-md transition-all cursor-pointer"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Tải ảnh lên
            </button>
          )}
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filteredItems.map((image) => {
            const previewUrl = getDisplayUrl(image);
            const ext = getImageExtension(image.key).toUpperCase();

            return (
              <li key={image.key} className="min-w-0">
                <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-900/75 backdrop-blur-md hover:border-slate-600 hover:bg-slate-800/60 transition-all">
                  {/* Khung trưng bày ảnh */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setPreviewImage(image)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setPreviewImage(image);
                      }
                    }}
                    aria-label={`Xem phóng to ${image.key}`}
                    className="relative flex h-40 items-center justify-center overflow-hidden bg-slate-800/50 p-4 cursor-pointer border-b border-slate-700/60"
                  >
                    <img
                      src={previewUrl}
                      alt={image.key}
                      loading="lazy"
                      className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-105"
                    />

                    <span className="absolute top-2 right-2 rounded-md bg-slate-900/90 border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 tabular-nums">
                      {ext ? `${ext} · ` : ""}
                      {formatFileSize(image.size)}
                    </span>

                    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-end p-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-900/95 border border-slate-700 px-2 py-0.5 text-[10.5px] font-semibold text-slate-100">
                        <Maximize2 className="h-3 w-3 text-cyan-400" />
                        Phóng to
                      </span>
                    </div>
                  </div>

                  {/* Thông tin & Thao tác */}
                  <div className="flex flex-1 flex-col gap-2.5 p-3.5">
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="min-w-0">
                        <h2
                          title={image.key}
                          className="truncate text-xs font-bold text-white"
                        >
                          {image.key}
                        </h2>
                        <div className="mt-0.5 text-[11px] text-slate-400 font-mono tabular-nums">
                          {formatDateDisplay(image.lastModified)}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <CopyButton
                          text={image.url}
                          itemKey={image.key}
                          copiedLabel=""
                          size="xs"
                          variant="subtle"
                          title="Sao chép URL ảnh"
                        />
                        <a
                          href={image.url}
                          target="_blank"
                          rel="noreferrer"
                          title="Mở ảnh trong tab mới"
                          className="p-1 rounded-md text-slate-400 hover:text-cyan-300 hover:bg-slate-700/80 transition-colors"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>

                    <div className="mt-auto grid grid-cols-2 gap-1.5 pt-2.5 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => openAction({ type: "replace", image })}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-[11.5px] font-semibold text-slate-200 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
                      >
                        <RefreshCcw className="h-3 w-3" />
                        <span>Thay</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openAction({ type: "delete", image })}
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/15 px-2 py-1.5 text-[11.5px] font-semibold text-rose-200 hover:bg-rose-500/25 hover:border-rose-400/60 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}

      <ImageActionModal
        action={action}
        selectedFile={selectedFile}
        requiredImageType={requiredImageType}
        currentImagePreviewUrl={
          action && action.type !== "upload" ? getDisplayUrl(action.image) : undefined
        }
        saving={saving}
        onSelectFile={validateAndSelectFile}
        onClose={closeAction}
        onSubmit={handleSubmitAction}
      />

      <ImagePreviewModal
        image={previewImage}
        previewUrl={previewImage ? getDisplayUrl(previewImage) : ""}
        onClose={() => setPreviewImage(null)}
        onReplace={(img) => openAction({ type: "replace", image: img })}
        onDelete={(img) => openAction({ type: "delete", image: img })}
      />
    </section>
  );
};
