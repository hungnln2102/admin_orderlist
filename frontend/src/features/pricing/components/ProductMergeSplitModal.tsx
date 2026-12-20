import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  GitMerge,
  Loader2,
  Package,
  Scissors,
  Search,
} from "lucide-react";
import { apiClient } from "@/shared/api/apiClient";
import { BaseModal, CustomSelect } from "@/shared/components";
import { useNotification } from "@/shared/context/NotificationContext";
import { CatalogProductOption, PRODUCT_CATEGORIES, PricingItem } from "../types";

export interface ProductMergeSplitInitialState {
  mode: "merge" | "split";
  sourceProductId?: number | null;
}

interface ProductMergeSplitModalProps {
  isOpen: boolean;
  initialState?: ProductMergeSplitInitialState | null;
  catalogProducts: CatalogProductOption[];
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}

interface ProductSummaryOption {
  id: number;
  name: string;
  category: string;
  variants: PricingItem[];
}

export const ProductMergeSplitModal: React.FC<ProductMergeSplitModalProps> = ({
  isOpen,
  initialState,
  catalogProducts,
  onClose,
  onSuccess,
}) => {
  const notify = useNotification();
  const [mode, setMode] = useState<"merge" | "split">("merge");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [allVariants, setAllVariants] = useState<PricingItem[]>([]);

  // Merge state
  const [mergeSearch, setMergeSearch] = useState("");
  const [selectedProductIds, setSelectedProductIds] = useState<number[]>([]);
  const [targetName, setTargetName] = useState("");
  const [targetCategory, setTargetCategory] = useState<string>("");

  // Split state
  const [sourceProductId, setSourceProductId] = useState<string>("");
  const [splitSearch, setSplitSearch] = useState("");
  const [selectedVariantIds, setSelectedVariantIds] = useState<number[]>([]);
  const [newProductName, setNewProductName] = useState("");
  const [newProductCategory, setNewProductCategory] = useState<string>("Khác");

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialState?.mode || "merge");
    setMergeSearch("");
    setSelectedProductIds([]);
    setTargetName("");
    setTargetCategory("");
    setSourceProductId(initialState?.sourceProductId ? String(initialState.sourceProductId) : "");
    setSplitSearch("");
    setSelectedVariantIds([]);
    setNewProductName("");
    setNewProductCategory("Khác");

    let active = true;
    setLoading(true);
    void apiClient("/api/products/prices?limit=1000&status=all")
      .then(async (res) => {
        const json = await res.json();
        if (!active) return;
        if (res.ok) {
          setAllVariants(Array.isArray(json.data) ? json.data : []);
        } else {
          notify.error(json.error || "Không thể tải danh sách thời hạn.", "Lỗi Dữ Liệu");
        }
      })
      .catch(() => {
        if (active) notify.error("Không thể kết nối máy chủ.", "Lỗi Hệ Thống");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, initialState]);

  const productOptions = useMemo<ProductSummaryOption[]>(() => {
    const map = new Map<number, ProductSummaryOption>();
    for (const cat of catalogProducts) {
      map.set(Number(cat.id), {
        id: Number(cat.id),
        name: cat.name,
        category: cat.category || "Khác",
        variants: [],
      });
    }
    for (const item of allVariants) {
      const pid = Number(item.product_id || 0);
      if (!pid) continue;
      if (!map.has(pid)) {
        map.set(pid, {
          id: pid,
          name: item.parent_package_name || `Product #${pid}`,
          category: item.category || "Khác",
          variants: [],
        });
      }
      map.get(pid)!.variants.push(item);
    }
    return Array.from(map.values()).sort((a, b) => a.id - b.id);
  }, [catalogProducts, allVariants]);

  const lowestEmptyId = useMemo(() => {
    const usedIds = new Set(productOptions.map((p) => p.id));
    let candidate = 1;
    while (usedIds.has(candidate)) candidate += 1;
    return candidate;
  }, [productOptions]);

  // Auto-fill targetName from lowest-ID selected product
  const sortedSelectedProducts = useMemo(() => {
    const selectedSet = new Set(selectedProductIds);
    return productOptions.filter((p) => selectedSet.has(p.id)).sort((a, b) => a.id - b.id);
  }, [productOptions, selectedProductIds]);

  useEffect(() => {
    if (sortedSelectedProducts.length > 0) {
      const lowest = sortedSelectedProducts[0];
      setTargetName((prev) => (prev.trim() ? prev : lowest.name));
      setTargetCategory((prev) => prev || lowest.category || "Khác");
    } else {
      setTargetName("");
      setTargetCategory("");
    }
  }, [sortedSelectedProducts]);

  const filteredMergeProducts = useMemo(() => {
    const q = mergeSearch.trim().toLowerCase();
    if (!q) return productOptions;
    return productOptions.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        `#${p.id}`.includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [productOptions, mergeSearch]);

  const splitSourceProduct = useMemo(
    () => productOptions.find((p) => String(p.id) === sourceProductId) || null,
    [productOptions, sourceProductId]
  );

  useEffect(() => {
    if (splitSourceProduct) {
      setNewProductCategory(splitSourceProduct.category || "Khác");
    }
    setSelectedVariantIds([]);
  }, [sourceProductId]);

  const filteredSplitVariants = useMemo(() => {
    if (!splitSourceProduct) return [];
    const q = splitSearch.trim().toLowerCase();
    if (!q) return splitSourceProduct.variants;
    return splitSourceProduct.variants.filter(
      (v) =>
        v.san_pham.toLowerCase().includes(q) ||
        v.package_product.toLowerCase().includes(q) ||
        `#${v.id}`.includes(q)
    );
  }, [splitSourceProduct, splitSearch]);

  const toggleMergeProduct = (id: number) => {
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSplitVariant = (id: number) => {
    setSelectedVariantIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmMerge = () => {
    if (sortedSelectedProducts.length < 2) {
      notify.error("Vui lòng chọn ít nhất 2 Product để gộp.", "Thiếu Thông Tin");
      return;
    }
    const trimmedTarget = targetName.trim();
    if (!trimmedTarget) {
      notify.error("Vui lòng nhập tên Product đích sau khi gộp.", "Thiếu Thông Tin");
      return;
    }

    const target = sortedSelectedProducts[0];
    const sources = sortedSelectedProducts.slice(1);
    const totalMovedVariants = sources.reduce((sum, p) => sum + p.variants.length, 0);

    notify.confirm({
      title: "Xác nhận Gộp Product",
      message: `Gộp ${sources.map((s) => `#${s.id} ${s.name}`).join(", ")} vào Product chuẩn #${target.id} (${trimmedTarget})? Toàn bộ ${totalMovedVariants} thời hạn sẽ giữ nguyên ID, giá NCC, giá bán & đơn hàng.`,
      confirmText: "Gộp Ngay",
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const res = await apiClient("/api/products/merge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              productIds: sortedSelectedProducts.map((p) => p.id),
              targetName: trimmedTarget,
              category: targetCategory || target.category,
            }),
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "Gộp Product thất bại.");
          notify.success(
            `Đã gộp thành công về #${json.data.targetId} ${json.data.targetName} (${json.data.movedVariantCount} thời hạn chuyển sang).`,
            "Gộp Thành Công"
          );
          await onSuccess();
          onClose();
        } catch (err) {
          notify.error(err instanceof Error ? err.message : "Không thể gộp Product.", "Lỗi");
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  const handleConfirmSplit = () => {
    if (!splitSourceProduct) {
      notify.error("Vui lòng chọn Product nguồn cần tách.", "Thiếu Thông Tin");
      return;
    }
    if (selectedVariantIds.length === 0) {
      notify.error("Vui lòng chọn ít nhất 1 thời hạn để tách.", "Thiếu Thông Tin");
      return;
    }
    if (selectedVariantIds.length >= splitSourceProduct.variants.length) {
      notify.error(
        "Không thể tách toàn bộ thời hạn khỏi Product gốc; cần giữ lại ít nhất 1 thời hạn.",
        "Không Hợp Lệ"
      );
      return;
    }
    const trimmedNewName = newProductName.trim();
    if (!trimmedNewName) {
      notify.error("Vui lòng nhập tên Product mới.", "Thiếu Thông Tin");
      return;
    }

    notify.confirm({
      title: "Xác nhận Tách Thời Hạn",
      message: `Tách ${selectedVariantIds.length} thời hạn từ #${splitSourceProduct.id} ${splitSourceProduct.name} sang Product mới "${trimmedNewName}" (dự kiến ID trống #${lowestEmptyId})? Toàn bộ giá NCC, giá bán & đơn hàng của các thời hạn giữ nguyên.`,
      confirmText: "Tách Ngay",
      onConfirm: async () => {
        setSubmitting(true);
        try {
          const res = await apiClient("/api/products/split", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sourceProductId: splitSourceProduct.id,
              variantIds: selectedVariantIds,
              newProductName: trimmedNewName,
              category: newProductCategory,
            }),
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "Tách Product thất bại.");
          notify.success(
            `Đã tạo Product #${json.data.newProductId} ${json.data.newProductName} với ${json.data.movedVariantCount} thời hạn.`,
            "Tách Thành Công"
          );
          await onSuccess();
          onClose();
        } catch (err) {
          notify.error(err instanceof Error ? err.message : "Không thể tách Product.", "Lỗi");
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={submitting ? () => {} : onClose}
      size="4xl"
      title="Gộp & Tách Product Bảng Giá"
      subtitle="Giữ nguyên ID thời hạn, giá bán 4 cấp, giá nhập NCC và lịch sử đơn hàng"
      icon={
        <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
          {mode === "merge" ? <GitMerge className="w-5 h-5" /> : <Scissors className="w-5 h-5" />}
        </div>
      }
      footer={
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-800 text-slate-300 text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            Đóng
          </button>
          {mode === "merge" ? (
            <button
              type="button"
              disabled={submitting || loading || sortedSelectedProducts.length < 2 || !targetName.trim()}
              onClick={handleConfirmMerge}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-lg shadow-cyan-500/20 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <GitMerge className="w-4 h-4" />
              <span>{submitting ? "Đang gộp…" : "Gộp Product"}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={
                submitting ||
                loading ||
                !splitSourceProduct ||
                selectedVariantIds.length === 0 ||
                selectedVariantIds.length >= (splitSourceProduct?.variants.length || 0) ||
                !newProductName.trim()
              }
              onClick={handleConfirmSplit}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-lg shadow-indigo-500/20 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Scissors className="w-4 h-4" />
              <span>{submitting ? "Đang tách…" : "Tách ra Product mới"}</span>
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Mode Switcher */}
        <div className="inline-flex p-1 rounded-xl bg-slate-950/80 border border-slate-800 gap-1">
          <button
            type="button"
            onClick={() => setMode("merge")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              mode === "merge"
                ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <GitMerge className="w-3.5 h-3.5" />
            <span>Gộp Product (lấy ID nhỏ nhất)</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("split")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              mode === "split"
                ? "bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Tách Variant ra Product mới</span>
          </button>
        </div>

        {loading ? (
          <div className="py-14 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-6 h-6 text-cyan-400 animate-spin" />
            <span>Đang tải toàn bộ danh sách Product &amp; Variant…</span>
          </div>
        ) : mode === "merge" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: Select >= 2 Products */}
            <div className="lg:col-span-7 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-300">
                  1. Chọn các Product cần gộp ({selectedProductIds.length} đã chọn)
                </label>
                {selectedProductIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedProductIds([])}
                    className="text-[11px] text-cyan-400 hover:underline cursor-pointer"
                  >
                    Bỏ chọn hết
                  </button>
                )}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={mergeSearch}
                  onChange={(e) => setMergeSearch(e.target.value)}
                  placeholder="Tìm Product theo tên hoặc #ID..."
                  className="w-full rounded-xl border border-slate-800 bg-slate-950/70 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="max-h-72 overflow-y-auto custom-scrollbar rounded-xl border border-slate-800 bg-slate-950/50 divide-y divide-slate-800/60">
                {filteredMergeProducts.map((prod) => {
                  const checked = selectedProductIds.includes(prod.id);
                  const isLowestTarget =
                    checked && sortedSelectedProducts[0]?.id === prod.id;
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => toggleMergeProduct(prod.id)}
                      className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                        checked ? "bg-cyan-500/10" : "hover:bg-slate-900/60"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            checked
                              ? "bg-cyan-500 border-cyan-400 text-slate-950"
                              : "border-slate-600 bg-slate-900"
                          }`}
                        >
                          {checked && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400 bg-slate-900 border border-slate-800 px-1.5 py-0.5 rounded shrink-0">
                          #{prod.id}
                        </span>
                        <span className="text-xs font-semibold text-white truncate">
                          {prod.name}
                        </span>
                        {isLowestTarget && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                            ID chuẩn
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                        {prod.variants.length} thời hạn
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Target Product Config */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-4">
              <div className="text-xs font-bold text-slate-200 flex items-center gap-2">
                <Package className="w-4 h-4 text-cyan-400" />
                2. Product đích sau khi gộp
              </div>

              {sortedSelectedProducts.length >= 2 ? (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-200 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5">
                    <span>ID chuẩn giữ lại:</span>
                    <span className="font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/30">
                      #{sortedSelectedProducts[0].id}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-300">
                    {sortedSelectedProducts.slice(1).map((src) => (
                      <span key={src.id} className="inline-flex items-center gap-1">
                        <span className="font-mono text-amber-300">#{src.id}</span>
                        <span>({src.name})</span>
                        <ArrowRight className="w-3 h-3 text-slate-500" />
                      </span>
                    ))}
                    <span className="font-mono text-emerald-300">#{sortedSelectedProducts[0].id}</span>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs text-slate-400">
                  Chọn ít nhất 2 Product ở cột bên trái; hệ thống tự lấy Product có <strong>ID thấp nhất</strong> làm chuẩn.
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Tên Product C (đích) *
                </label>
                <input
                  type="text"
                  value={targetName}
                  onChange={(e) => setTargetName(e.target.value)}
                  placeholder="Ví dụ: GoogleOne"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Danh mục</label>
                <CustomSelect
                  ariaLabel="Danh mục Product sau khi gộp"
                  size="md"
                  accent="cyan"
                  searchable={false}
                  value={targetCategory || "Khác"}
                  onChange={setTargetCategory}
                  options={PRODUCT_CATEGORIES.map((c) => ({ value: c, label: c }))}
                />
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                • Giữ nguyên ID thời hạn, bảng giá 4 cấp, giá NCC, đơn hàng và cấu hình kho gói.<br />
                • Nếu 2 Product trùng cấu hình API OTP cùng provider, giữ cấu hình của ID chuẩn.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: Choose Source Product & Check Variants */}
            <div className="lg:col-span-7 space-y-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300">
                  1. Chọn Product nguồn có thời hạn cần tách
                </label>
                <CustomSelect
                  ariaLabel="Product nguồn cần tách"
                  size="md"
                  accent="indigo"
                  searchable
                  value={sourceProductId}
                  onChange={setSourceProductId}
                  placeholder="Chọn Product nguồn..."
                  options={productOptions
                    .filter((p) => p.variants.length >= 2)
                    .map((p) => ({
                      value: String(p.id),
                      label: `#${p.id} · ${p.name} (${p.variants.length} thời hạn)`,
                      searchText: `${p.id} ${p.name} ${p.category}`,
                    }))}
                />
              </div>

              {splitSourceProduct && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300">
                      Chọn thời hạn tách ({selectedVariantIds.length} / {splitSourceProduct.variants.length})
                    </span>
                    <input
                      type="text"
                      value={splitSearch}
                      onChange={(e) => setSplitSearch(e.target.value)}
                      placeholder="Lọc thời hạn..."
                      className="w-48 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="max-h-64 overflow-y-auto custom-scrollbar rounded-xl border border-slate-800 bg-slate-950/50 divide-y divide-slate-800/60">
                    {filteredSplitVariants.map((variant) => {
                      const checked = selectedVariantIds.includes(variant.id);
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => toggleSplitVariant(variant.id)}
                          className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                            checked ? "bg-indigo-500/15" : "hover:bg-slate-900/60"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                checked
                                  ? "bg-indigo-500 border-indigo-400 text-white"
                                  : "border-slate-600 bg-slate-900"
                              }`}
                            >
                              {checked && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400 bg-slate-900 border border-slate-800 px-1.5 py-0.5 rounded shrink-0">
                              #{variant.id}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-white truncate">
                                {variant.san_pham}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">
                                {variant.package_product}
                              </p>
                            </div>
                          </div>
                          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                            {Number(variant.count || 0)} đơn
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* Right: New Product Info */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-4">
              <div className="text-xs font-bold text-slate-200 flex items-center gap-2">
                <Scissors className="w-4 h-4 text-indigo-400" />
                2. Product mới nhận các thời hạn
              </div>

              <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3 text-xs text-indigo-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <span>ID trống nhỏ nhất sẽ cấp:</span>
                  <span className="font-mono px-1.5 py-0.5 rounded bg-indigo-500/25 border border-indigo-500/40">
                    #{lowestEmptyId}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">
                  Backend tự khóa bảng và cấp đúng ID trống nhỏ nhất tại thời điểm lưu.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Tên Product mới *
                </label>
                <input
                  type="text"
                  value={newProductName}
                  onChange={(e) => setNewProductName(e.target.value)}
                  placeholder="Ví dụ: Gemini Pro"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Danh mục</label>
                <CustomSelect
                  ariaLabel="Danh mục Product mới"
                  size="md"
                  accent="indigo"
                  searchable={false}
                  value={newProductCategory}
                  onChange={setNewProductCategory}
                  options={PRODUCT_CATEGORIES.map((c) => ({ value: c, label: c }))}
                />
              </div>

              {splitSourceProduct &&
                selectedVariantIds.length >= splitSourceProduct.variants.length && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>Cần giữ lại ít nhất 1 thời hạn ở Product gốc.</span>
                  </div>
                )}
            </div>
          </div>
        )}
      </div>
    </BaseModal>
  );
};
