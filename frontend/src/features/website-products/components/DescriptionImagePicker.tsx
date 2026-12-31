import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ImagePlus, Loader2, Upload } from "lucide-react";
import {
  BaseModal,
  FormSection,
  IconPedestal,
  SearchInput,
  SegmentedControl,
} from "@/shared/components";
import { isSecureImage } from "../editorialContent";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  listImages,
  MAX_IMAGE_SIZE_BYTES,
  saveImage,
} from "../websiteProductsApi";
import type { ProductImage } from "../types";
import type { EditorialImage } from "../editorialExtensions";

interface Props {
  onClose: () => void;
  initialImage?: EditorialImage;
  onInsert: (image: EditorialImage) => void;
}

const ALIGN_OPTIONS = [
  { value: "left", label: "Trái", accent: "sky" },
  { value: "center", label: "Giữa", accent: "sky" },
  { value: "right", label: "Phải", accent: "sky" },
] as const;

export function DescriptionImagePicker({
  initialImage,
  onClose,
  onInsert,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState(initialImage?.src ?? "");
  const [alt, setAlt] = useState(initialImage?.alt ?? "");
  const [title, setTitle] = useState(initialImage?.title ?? "");
  const [caption, setCaption] = useState(initialImage?.caption ?? "");
  const [alignment, setAlignment] = useState<"left" | "center" | "right">(
    (initialImage?.textAlign as "left" | "center" | "right") ?? "center"
  );
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<ProductImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    listImages(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setItems(result.items.filter(({ url: src }) => isSecureImage(src)));
        }
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setLoadError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const handleUploadToR2 = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (
      !ALLOWED_IMAGE_MIME_TYPES.includes(
        file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
      )
    ) {
      setFormError("Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WebP.");
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setFormError("Dung lượng ảnh tối đa 5MB.");
      return;
    }

    setUploading(true);
    setFormError("");
    try {
      const uploaded = await saveImage(file);
      setItems((prev) => [
        uploaded,
        ...prev.filter((item) => item.key !== uploaded.key),
      ]);
      setUrl(uploaded.url);
      if (!alt.trim()) {
        setAlt(uploaded.key.replace(/\.[^.]+$/, ""));
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Không thể tải ảnh lên Storage R2."
      );
    } finally {
      setUploading(false);
    }
  };

  const matching = items.filter(({ key }) =>
    key.toLowerCase().includes(query.toLowerCase().trim())
  );

  const submit = (event?: FormEvent) => {
    if (event) event.preventDefault();
    if (!isSecureImage(url.trim())) {
      setFormError(
        "Chọn ảnh từ thư viện Storage R2, tải ảnh mới lên R2 hoặc nhập link HTTPS hợp lệ."
      );
      return;
    }
    onInsert({
      src: url.trim(),
      alt: alt.trim(),
      title: title.trim(),
      caption: caption.trim(),
      textAlign: alignment,
    });
  };

  return (
    <BaseModal
      isOpen
      onClose={onClose}
      size="4xl"
      title={initialImage ? "Chỉnh sửa ảnh" : "Chèn ảnh từ Storage R2"}
      subtitle="Chọn link tổng hợp từ Cloudflare R2 hoặc tải ảnh mới trực tiếp lên R2 để chèn vào mô tả"
      icon={<IconPedestal icon={ImagePlus} accent="sky" size="md" />}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/[0.045] hover:bg-white/[0.09] border border-white/10 text-xs font-semibold text-slate-300 transition cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => submit()}
            className="btn-3d-primary px-5 py-2 rounded-xl text-xs cursor-pointer disabled:opacity-50"
          >
            {initialImage ? "Lưu thay đổi" : "Chèn ảnh vào bài"}
          </button>
        </>
      }
    >
      <form
        onSubmit={submit}
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start text-xs"
      >
        {/* CỘT TRÁI (7/12): THƯ VIỆN ẢNH CLOUDFLARE R2 + TẢI LÊN TRỰC TIẾP */}
        <div className="lg:col-span-7 space-y-3">
          <FormSection
            title="1. Thư viện ảnh Storage R2"
            badge={
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleUploadToR2}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
                >
                  {uploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{uploading ? "Đang tải lên R2..." : "Tải ảnh lên R2"}</span>
                </button>
              </div>
            }
          >
            <SearchInput
              placeholder="Tìm tên ảnh trong Storage R2..."
              value={query}
              onChange={setQuery}
            />

            {loading && (
              <p role="status" className="text-xs text-slate-400 py-6 text-center">
                Đang tải danh sách ảnh từ Storage R2…
              </p>
            )}
            {loadError && (
              <p role="alert" className="text-xs text-amber-300 py-4">
                {loadError}
              </p>
            )}
            {!loading && !loadError && !matching.length && (
              <p className="text-xs text-slate-400 py-6 text-center">
                Chưa có ảnh phù hợp trong thư viện R2.
              </p>
            )}

            {matching.length > 0 && (
              <div className="grid max-h-72 grid-cols-2 sm:grid-cols-3 gap-2 overflow-y-auto custom-scrollbar pr-1">
                {matching.map((item) => {
                  const selected = url === item.url;
                  return (
                    <button
                      type="button"
                      key={item.key}
                      onClick={() => {
                        setUrl(item.url);
                        setFormError("");
                      }}
                      aria-pressed={selected}
                      className={`min-w-0 rounded-xl border p-1.5 text-left transition cursor-pointer ${
                        selected
                          ? "border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/40"
                          : "border-white/10 bg-[#091120] hover:border-sky-400/35"
                      }`}
                    >
                      <img
                        src={item.url}
                        alt=""
                        loading="lazy"
                        className="aspect-video w-full rounded-lg bg-[#050a14] object-contain"
                      />
                      <span
                        className="mt-1.5 block truncate text-[11px] font-medium text-slate-200"
                        title={item.key}
                      >
                        {item.key}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </FormSection>
        </div>

        {/* CỘT PHẢI (5/12): THUỘC TÍNH & CĂN LỀ ẢNH */}
        <div className="lg:col-span-5 space-y-3">
          <FormSection title="2. Liên kết R2 & Thuộc tính hiển thị">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                Địa chỉ ảnh (URL R2 / HTTPS)
              </label>
              <input
                className="input-m2 w-full px-3 py-2 rounded-xl font-mono text-xs"
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  setFormError("");
                }}
                placeholder="https://..."
                autoFocus
              />
            </div>

            {isSecureImage(url.trim()) && (
              <div className="rounded-xl border border-sky-400/15 bg-[#091120] p-2 flex items-center justify-center h-28 overflow-hidden">
                <img
                  src={url.trim()}
                  alt={alt || "Xem trước ảnh"}
                  className="max-h-full max-w-full object-contain rounded"
                />
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                Mô tả thay thế (Alt SEO)
              </label>
              <input
                className="input-m2 w-full px-3 py-2 rounded-xl text-xs"
                value={alt}
                onChange={(event) => setAlt(event.target.value)}
                placeholder="Mô tả ngắn nội dung ảnh..."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Chú thích dưới ảnh
                </label>
                <input
                  className="input-m2 w-full px-3 py-2 rounded-xl text-xs"
                  value={caption}
                  onChange={(event) => setCaption(event.target.value)}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Tiêu đề ảnh (Title)
                </label>
                <input
                  className="input-m2 w-full px-3 py-2 rounded-xl text-xs"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1.5">
                Căn lề ảnh
              </label>
              <SegmentedControl
                options={ALIGN_OPTIONS}
                value={alignment}
                onChange={setAlignment}
              />
            </div>

            {formError && (
              <p role="alert" className="text-xs text-rose-300 pt-1">
                {formError}
              </p>
            )}
          </FormSection>
        </div>
      </form>
    </BaseModal>
  );
}
