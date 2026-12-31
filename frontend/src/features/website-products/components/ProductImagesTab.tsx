import React from "react";
import {
  AlertTriangle,
  ExternalLink,
  ImagePlus,
  Images,
  Maximize2,
  RefreshCcw,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  CopyButton,
  CustomSelect,
  SearchInput,
  SegmentedControl,
  type SegmentedOption,
} from "@/shared/components";
import { formatDateDisplay } from "@/shared/utils/format";
import { useProductImages } from "../hooks/useProductImages";
import { formatFileSize, getImageExtension } from "../utils";
import type { ImageFormatFilter, ImageSortOption } from "../types";
import { ImageActionModal } from "./ImageActionModal";
import { ImagePreviewModal } from "./ImagePreviewModal";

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

  const formatOptions: ReadonlyArray<SegmentedOption<ImageFormatFilter>> = [
    { value: "all", label: `Tất cả (${formatCounts.all})`, accent: "sky" },
    { value: "webp", label: `WebP (${formatCounts.webp})`, accent: "emerald" },
    { value: "png", label: `PNG (${formatCounts.png})`, accent: "sky" },
    { value: "jpg", label: `JPG (${formatCounts.jpg})`, accent: "amber" },
  ];

  return (
    <section aria-label="Quản lý ảnh R2" className="outer-shell-3d rounded-3xl p-4 sm:p-5 space-y-4">
      {/* Toolbar */}
      <div className="sub-block-3d rounded-2xl p-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            options={formatOptions}
            value={formatFilter}
            onChange={setFormatFilter}
          />
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            {items.length} ảnh · {formatFileSize(totalStorageBytes)} (Storage R2)
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 xl:justify-end">
          <div className="flex-1 sm:max-w-xs min-w-0">
            <SearchInput
              placeholder="Tìm tên tệp ảnh..."
              value={searchQuery}
              onChange={setSearchQuery}
            />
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
            title="Tải lại thư viện ảnh R2"
            className="inline-flex items-center justify-center p-2 rounded-xl border border-sky-400/20 bg-white/[0.04] hover:bg-white/[0.09] text-slate-200 hover:text-white transition disabled:opacity-50 cursor-pointer shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin text-sky-400" : ""}`}
            />
          </button>

          <button
            type="button"
            disabled={loading || Boolean(error)}
            onClick={() => openAction({ type: "upload" })}
            className="btn-3d-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0"
          >
            <ImagePlus aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Tải ảnh lên R2</span>
          </button>
        </div>
      </div>

      {/* Grid / States */}
      {loading ? (
        <div
          role="status"
          aria-label="Đang tải danh sách ảnh"
          className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
        >
          {Array.from({ length: 10 }).map((_, index) => (
            <div
              key={index}
              className="h-[256px] rounded-2xl border border-sky-400/10 bg-[#111C31]/70 animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div className="sub-block-3d rounded-2xl border-rose-500/35 px-6 py-12 flex flex-col items-center gap-3 text-center">
          <AlertTriangle className="h-5 w-5 text-rose-400" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-rose-200">
              Không thể tải thư viện ảnh R2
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
      ) : filteredItems.length === 0 ? (
        <div className="sub-block-3d rounded-2xl px-6 py-14 flex flex-col items-center gap-3 text-center">
          <Images className="h-6 w-6 text-slate-400" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-100">
              {hasActiveFilter
                ? "Không có ảnh nào khớp bộ lọc"
                : "Thư viện ảnh R2 đang trống"}
            </p>
            <p className="text-xs text-slate-400 max-w-sm">
              {hasActiveFilter
                ? "Thử xóa từ khóa tìm kiếm hoặc chọn định dạng khác."
                : "Tải lên ảnh đầu tiên lên Storage R2 để sử dụng cho danh mục sản phẩm."}
            </p>
          </div>
          {hasActiveFilter ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setFormatFilter("all");
              }}
              className="rounded-xl border border-sky-400/35 bg-sky-500/15 px-3.5 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openAction({ type: "upload" })}
              className="btn-3d-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              Tải ảnh lên R2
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
                <article className="card-3d group flex h-full flex-col overflow-hidden rounded-2xl">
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
                    className="relative flex h-40 items-center justify-center overflow-hidden bg-[#091120] p-4 cursor-pointer border-b border-sky-400/12"
                  >
                    <img
                      src={previewUrl}
                      alt={image.key}
                      loading="lazy"
                      className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-105"
                    />

                    <span className="absolute top-2 right-2 rounded-md bg-[#0B1324]/90 border border-sky-400/20 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 tabular-nums">
                      {ext ? `${ext} · ` : ""}
                      {formatFileSize(image.size)}
                    </span>

                    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-end p-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#0B1324]/95 border border-sky-400/25 px-2 py-0.5 text-[10.5px] font-semibold text-slate-100">
                        <Maximize2 className="h-3 w-3 text-sky-400" />
                        Phóng to
                      </span>
                    </div>
                  </div>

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
                          variant="ghost"
                          title="Sao chép URL R2"
                        />
                        <a
                          href={image.url}
                          target="_blank"
                          rel="noreferrer"
                          title="Mở ảnh trong tab mới"
                          className="p-1 rounded-md text-slate-400 hover:text-sky-300 hover:bg-sky-500/12 transition"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>

                    <div className="mt-auto grid grid-cols-2 gap-1.5 pt-2.5 border-t border-white/[0.07]">
                      <button
                        type="button"
                        onClick={() => openAction({ type: "replace", image })}
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0B1324] border border-sky-400/15 hover:border-sky-400/40 px-2 py-1.5 text-[11.5px] font-semibold text-slate-200 hover:text-white transition cursor-pointer"
                      >
                        <RefreshCcw className="h-3 w-3" />
                        <span>Thay</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openAction({ type: "delete", image })}
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0B1324] border border-rose-400/25 hover:bg-rose-500/15 px-2 py-1.5 text-[11.5px] font-semibold text-rose-300 hover:text-rose-200 transition cursor-pointer"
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
