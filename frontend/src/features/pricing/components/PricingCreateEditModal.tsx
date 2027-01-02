import React, { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Pencil,
  Tag,
  DollarSign,
  TrendingUp,
  AlertTriangle,
  Building2,
  Power,
  Layers,
} from "lucide-react";
import {
  BaseModal,
  CurrencyInputVN,
  CustomSelect,
  SearchableCombobox,
  ToggleSwitch,
} from "@/shared/components";
import {
  CatalogProductOption,
  PricingItem,
  ProductFormData,
  PRODUCT_CATEGORIES,
  Supplier,
} from "../types";
import { apiClient } from "@/shared/api/apiClient";

interface PricingCreateEditModalProps {
  isOpen: boolean;
  editingItem: PricingItem | null;
  onClose: () => void;
  productForm: ProductFormData;
  setProductForm: React.Dispatch<React.SetStateAction<ProductFormData>>;
  catalogProducts: CatalogProductOption[];
  existingVariants: PricingItem[];
  allSuppliers: Supplier[];
  lowestSupplierCost?: number;
  onSubmit: (e: React.FormEvent) => void;
  submitting: boolean;
}

const FORM_ID = "pricing-create-edit-form";

const formatVND = (val: number): string => {
  if (!val || isNaN(val) || val <= 0) return "0 ₫";
  return new Intl.NumberFormat("vi-VN").format(Math.round(val)) + " ₫";
};

export const PricingCreateEditModal: React.FC<PricingCreateEditModalProps> = ({
  isOpen,
  editingItem,
  onClose,
  productForm,
  setProductForm,
  catalogProducts,
  allSuppliers,
  lowestSupplierCost = 0,
  onSubmit,
  submitting,
}) => {
  const isEdit = Boolean(editingItem);
  const [packages, setPackages] = useState<{id: number; product_id: number; name: string}[]>([]);
  const [packageError, setPackageError] = useState(false);
  const [isRenamingPackage, setIsRenamingPackage] = useState(false);
  const [supplierInput, setSupplierInput] = useState<string>("");

  // Reset gợi ý NCC và trạng thái đổi tên gói khi mở modal tạo mới hoặc chuyển sang bản ghi sửa khác
  useEffect(() => {
    if (!isOpen && !editingItem) return;
    setIsRenamingPackage(false);
    if (productForm.supplier_id) {
      const matched = allSuppliers.find((s) => s.id === productForm.supplier_id);
      setSupplierInput(matched?.supplier_name || "");
    } else {
      setSupplierInput("");
    }
  }, [isOpen, editingItem?.id]);

  // Danh sách tên Product chính cho combobox (Adobe, YouTube, Canva...)
  const productNameOptions = useMemo(
    () => catalogProducts.map((p) => p.name).filter(Boolean),
    [catalogProducts]
  );

  // Gợi ý variant_name theo Product chính đang chọn + mẫu thời hạn phổ biến
  useEffect(() => {
    if (!isOpen && !editingItem) return;
    const controller = new AbortController();
    setPackageError(false);
    apiClient("/api/products/catalog-packages", { signal: controller.signal })
      .then(async (res) => { if (!res.ok) throw new Error("catalog packages"); return res.json(); })
      .then((body) => { if (!controller.signal.aborted) setPackages((body.data || []).map((p: {id: string | number; product_id: string | number; name: string}) => ({ ...p, id: Number(p.id), product_id: Number(p.product_id) }))); })
      .catch(() => { if (!controller.signal.aborted) setPackageError(true); });
    return () => controller.abort();
  }, [isOpen, editingItem?.id]);

  const supplierOptions = useMemo(
    () => allSuppliers.map((s) => s.supplier_name).filter(Boolean),
    [allSuppliers]
  );

  const autoDisplayName = `${productForm.package_name || ""} · ${productForm.duration_value || 1} ${productForm.duration_unit === "day" ? "ngày" : "tháng"}`;
  const selectedPackages = packages.filter((p) => p.product_id === Number(productForm.product_id));
  const selectedPackage = selectedPackages.find((p) => p.id === Number(productForm.package_id)) || null;
  const handleProductChange = (val: string) => {
    const matched = catalogProducts.find((p) => p.name.trim().toLowerCase() === val.trim().toLowerCase());
    setIsRenamingPackage(false);
    setProductForm((prev) => ({ ...prev, product_id: matched?.id ?? null, product_name: val,
      package_id: null, package_name: "", category: matched?.category || prev.category || "Khác" }));
  };
  const handlePackageChange = (id: string) => {
    const selected = packages.find((p) => p.id === Number(id));
    setIsRenamingPackage(false);
    setProductForm((prev) => ({ ...prev, package_id: selected?.id ?? null, package_name: selected?.name || "" }));
  };
  const handleCancelRenamePackage = () => {
    setIsRenamingPackage(false);
    if (selectedPackage) {
      setProductForm((prev) => ({ ...prev, package_name: selectedPackage.name }));
    }
  };
  const handleVariantChange = (val: string) => setProductForm((prev) => ({ ...prev, package_name: val }));
  const handleDurationChange = (amount: number, unit: "day" | "month") => setProductForm((prev) => ({ ...prev, duration_value: amount, duration_unit: unit }));

  const handleSupplierChange = (val: string) => {
    setSupplierInput(val);
    const trimmed = val.trim().toLowerCase();
    const matched = allSuppliers.find(
      (s) => s.supplier_name.trim().toLowerCase() === trimmed
    );
    setProductForm((prev) => ({
      ...prev,
      supplier_id: matched ? matched.id : 0,
      supplier_price: matched ? prev.supplier_price || 0 : 0,
    }));
  };

  const handleSupplierPriceChange = (val: number) => {
    setProductForm((prev) => ({
      ...prev,
      supplier_price: val,
    }));
  };

  const handleBasePriceChange = (val: number) => {
    setProductForm((prev) => ({
      ...prev,
      base_price: val,
    }));
  };

  // Tính toán lợi nhuận thời gian thực dựa trên Giá nhập NCC (không dùng Giá gốc niêm yết)
  const supplierPrice = Number(productForm.supplier_price || 0);
  const effectiveCost = isEdit
    ? Number(lowestSupplierCost || editingItem?.cost_price || 0)
    : supplierPrice;
  const hasSupplierCost = effectiveCost > 0;
  const retailPrice = Number(productForm.retail_price || 0);
  const ctvPrice = Number(productForm.ctv_price || 0);
  const promoPrice = Number(productForm.promo_price || 0);

  const retailProfit = hasSupplierCost && retailPrice > 0 ? retailPrice - effectiveCost : 0;
  const retailMarginPct =
    hasSupplierCost && retailPrice > 0 ? Math.round((retailProfit / retailPrice) * 100) : 0;

  const ctvProfit = hasSupplierCost && ctvPrice > 0 ? ctvPrice - effectiveCost : 0;
  const ctvMarginPct =
    hasSupplierCost && ctvPrice > 0 ? Math.round((ctvProfit / ctvPrice) * 100) : 0;

  const promoProfit = hasSupplierCost && promoPrice > 0 ? promoPrice - effectiveCost : 0;
  const promoMarginPct =
    hasSupplierCost && promoPrice > 0 ? Math.round((promoProfit / promoPrice) * 100) : 0;

  const isRetailBelowCost = hasSupplierCost && retailPrice > 0 && retailPrice < effectiveCost;
  const isCtvBelowCost = hasSupplierCost && ctvPrice > 0 && ctvPrice < effectiveCost;

  const canSubmit = Boolean(
    !submitting && !packageError && productForm.package_name?.trim() && Number.isInteger(productForm.duration_value) && Number(productForm.duration_value) > 0
  );

  return (
    <BaseModal
      isOpen={isOpen || Boolean(editingItem)}
      onClose={onClose}
      size="5xl"
      borderClassName={isEdit ? "border-amber-500/30" : "border-cyan-500/30"}
      bodyClassName="p-4 sm:p-6"
      icon={
        <div
          className={`p-2.5 rounded-xl border ${
            isEdit
              ? "bg-amber-500/10 text-amber-400 border-amber-500/30 shadow-inner"
              : "bg-cyan-500/10 text-cyan-400 border-cyan-500/30 shadow-inner"
          }`}
        >
          {isEdit ? <Pencil className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
        </div>
      }
      title={isEdit ? "Sửa Mốc Thời Hạn & Giá Niêm Yết" : "Tạo Sản Phẩm & Bảng Giá Mới"}
      subtitle={
        isEdit
          ? "Chỉ điều chỉnh thời hạn, các bậc giá, mô tả và trạng thái của riêng mốc này"
          : "Chọn sản phẩm, gói, thời hạn, cấu hình NCC và các bậc giá bán"
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            form={FORM_ID}
            disabled={!canSubmit}
            className={`px-5 py-2.5 text-slate-950 rounded-xl text-xs font-bold transition-all shadow-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              isEdit
                ? "bg-amber-400 hover:bg-amber-300 shadow-amber-500/20"
                : "bg-cyan-400 hover:bg-cyan-300 shadow-cyan-500/20"
            }`}
          >
            {submitting
              ? "Đang lưu..."
              : isEdit
              ? "Lưu Thay Đổi"
              : "Tạo Sản Phẩm Mới"}
          </button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={onSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start text-xs">
        {/* CỘT TRÁI: ĐỊNH DANH SẢN PHẨM, BIẾN THỂ & NGUỒN NCC */}
        <div className="lg:col-span-6 space-y-4">
          <div className="space-y-3.5 bg-slate-950/60 p-4 rounded-2xl border border-slate-800/90">
            <div className="font-bold text-cyan-400 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-cyan-400" />{" "}
              {isEdit ? "Thông Tin Mốc Thời Hạn" : "Thông Tin Sản phẩm, gói và thời hạn"}
            </div>

            {isEdit ? (
              <div className="space-y-3">
                {/* Tầng 1 khóa cứng (Read-only): không cho sửa nhầm thông tin tổng quan khi sửa mốc */}
                <div className="rounded-xl bg-slate-900/90 border border-sky-400/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-400/30 font-bold">
                      {productForm.product_name || "Sản phẩm"}
                    </span>
                    <span className="text-slate-500">›</span>
                    <span className="font-bold text-white truncate">
                      {productForm.package_name || "Gói sản phẩm"}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-white/[0.06] text-slate-300 text-[10.5px]">
                      {productForm.category || "Khác"}
                    </span>
                  </div>
                  <span className="text-[10.5px] text-slate-400 italic">
                    Khóa tổng quan · Đổi tại nút Sửa tổng quan
                  </span>
                </div>

                {/* Tầng 2: Chỉ sửa Thời hạn của riêng mốc này */}
                <div>
                  <label className="block text-slate-300 mb-1 font-semibold">Thời hạn *</label>
                  <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-2">
                    <input
                      aria-label="Số lượng thời hạn"
                      type="number"
                      min={1}
                      max={2147483647}
                      step={1}
                      required
                      value={productForm.duration_value ?? 1}
                      onChange={(event) =>
                        handleDurationChange(
                          Number(event.target.value),
                          productForm.duration_unit || "month"
                        )
                      }
                      className="w-full min-w-0 bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none rounded-xl px-3 py-2 text-white tabular-nums"
                    />
                    <CustomSelect
                      value={productForm.duration_unit || "month"}
                      onChange={(unit) =>
                        handleDurationChange(
                          productForm.duration_value || 1,
                          unit as "day" | "month"
                        )
                      }
                      options={[
                        { value: "month", label: "Tháng" },
                        { value: "day", label: "Ngày" },
                      ]}
                      size="sm"
                      accent="cyan"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900/90 border border-slate-800 px-3.5 py-2.5">
                  <span className="text-xs text-slate-400">Tên mặt hàng hiển thị</span>
                  <p className="font-bold text-cyan-300">
                    {productForm.package_name?.trim() ? autoDisplayName : "Chọn gói và thời hạn"}
                  </p>
                </div>
              </div>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 1. Chọn Product chính */}
              <div>
                <label className="block text-slate-300 mb-1 font-semibold">
                  Product Chính (Nhóm) *
                </label>
                <SearchableCombobox
                  value={productForm.product_name}
                  onChange={handleProductChange}
                  options={productNameOptions}
                  placeholder="Chọn Adobe, YouTube, Canva..."
                  required
                  accent="cyan"
                  listHeaderLabel="Product chính trong hệ thống"
                  customValuePrefix="Tạo Product chính mới:"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  {productForm.product_id
                    ? `Đã liên kết Product #${productForm.product_id}`
                    : productForm.product_name.trim()
                    ? "Sẽ tự tạo Product chính mới nếu chưa tồn tại"
                    : "Chọn nhóm sản phẩm gốc (Adobe, YouTube, Netflix...)"}
                </span>
              </div>

              {/* Danh mục Public */}
              <div>
                <label className="block text-slate-300 mb-1 font-semibold">
                  Danh Mục (Bảng Giá Public)
                </label>
                <CustomSelect
                  value={productForm.category || "Khác"}
                  onChange={(val) => setProductForm((prev) => ({ ...prev, category: val }))}
                  options={PRODUCT_CATEGORIES.map((cat) => ({ value: cat, label: cat }))}
                  placeholder="Chọn danh mục..."
                  size="sm"
                  accent="cyan"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  Tự điền theo Product chính (có thể đổi)
                </span>
              </div>

              {/* 2. Chọn gói sản phẩm (chỉ hiện ô nhập tên khi Tạo gói mới hoặc bấm Đổi tên) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-slate-300 font-semibold">
                    Gói sản phẩm *
                  </label>
                  {productForm.package_id && (
                    <button
                      type="button"
                      onClick={() => {
                        if (isRenamingPackage) {
                          handleCancelRenamePackage();
                        } else {
                          setIsRenamingPackage(true);
                        }
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                        isRenamingPackage
                          ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                          : "text-cyan-400 hover:text-cyan-300 hover:bg-cyan-500/10"
                      }`}
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{isRenamingPackage ? "Đang đổi tên" : "Đổi tên"}</span>
                    </button>
                  )}
                </div>
                <CustomSelect
                  value={String(productForm.package_id || "")}
                  onChange={handlePackageChange}
                  options={[
                    ...selectedPackages.map((p) => ({ value: String(p.id), label: p.name })),
                    { value: "", label: "+ Tạo gói mới..." },
                  ]}
                  size="sm"
                  accent="cyan"
                />
                {(!productForm.package_id || isRenamingPackage) && (
                  <div className="mt-2 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        aria-label="Tên gói sản phẩm"
                        required
                        value={productForm.package_name || ""}
                        onChange={(event) => handleVariantChange(event.target.value)}
                        placeholder={
                          isRenamingPackage
                            ? "Nhập tên mới cho gói..."
                            : "Nhập tên gói mới (VD: Adobe 1PC)..."
                        }
                        className="w-full min-w-0 bg-slate-900 border border-cyan-500/50 focus:border-cyan-400 focus:outline-none rounded-xl px-3 py-2 text-white"
                      />
                      {isRenamingPackage && (
                        <button
                          type="button"
                          onClick={handleCancelRenamePackage}
                          className="shrink-0 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white font-semibold transition-colors cursor-pointer"
                        >
                          Hủy
                        </button>
                      )}
                    </div>
                    {isRenamingPackage && (
                      <p className="text-[11px] text-amber-300/90">
                        Đổi tên sẽ áp dụng cho mọi thời hạn thuộc gói này.
                      </p>
                    )}
                  </div>
                )}
                {packageError && (
                  <p role="alert" className="text-xs text-rose-300 mt-1">
                    Không tải được gói. Hãy đóng và mở lại biểu mẫu.
                  </p>
                )}
              </div>

              {/* 3. Thời hạn (gộp 1 hàng: Số lượng + Đơn vị) */}
              <div>
                <label className="block text-slate-300 mb-1 font-semibold">Thời hạn *</label>
                <div className="grid grid-cols-[minmax(0,1fr)_104px] gap-2">
                  <input
                    aria-label="Số lượng thời hạn"
                    type="number"
                    min={1}
                    max={2147483647}
                    step={1}
                    required
                    value={productForm.duration_value ?? 1}
                    onChange={(event) =>
                      handleDurationChange(
                        Number(event.target.value),
                        productForm.duration_unit || "month"
                      )
                    }
                    className="w-full min-w-0 bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none rounded-xl px-3 py-2 text-white tabular-nums"
                  />
                  <CustomSelect
                    value={productForm.duration_unit || "month"}
                    onChange={(unit) =>
                      handleDurationChange(
                        productForm.duration_value || 1,
                        unit as "day" | "month"
                      )
                    }
                    options={[
                      { value: "month", label: "Tháng" },
                      { value: "day", label: "Ngày" },
                    ]}
                    size="sm"
                    accent="cyan"
                  />
                </div>
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900/90 border border-slate-800 px-3.5 py-2.5">
                <span className="text-xs text-slate-400">Tên mặt hàng hiển thị</span>
                <p className="font-bold text-cyan-300">
                  {productForm.package_name?.trim() ? autoDisplayName : "Chọn gói và thời hạn"}
                </p>
              </div>
            </div>
            )}
          </div>

          {/* 4 & 5. Chọn NCC & Giá NCC */}
          <div className="space-y-3 bg-slate-950/60 p-4 rounded-2xl border border-slate-800/90">
            <div className="flex items-center justify-between">
              <span className="font-bold text-emerald-400 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-emerald-400" /> Nguồn Nhà Cung Cấp (NCC)
              </span>
              <span className="text-[10px] text-slate-500">Tùy chọn</span>
            </div>

            {isEdit ? (
              <div className="space-y-1.5 text-[11px] text-slate-400 leading-relaxed">
                <p>
                  Giá nhập theo từng Nhà cung cấp của mốc này được quản lý trực tiếp trong ngăn chi tiết sản phẩm ở Bảng giá niêm yết.
                </p>
                {hasSupplierCost && (
                  <p className="font-mono text-emerald-300 font-semibold">
                    Giá nhập NCC thấp nhất hiện tại: {formatVND(effectiveCost)}
                  </p>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-semibold">
                    Chọn Nhà Cung Cấp
                  </label>
                  <SearchableCombobox
                    value={supplierInput}
                    onChange={handleSupplierChange}
                    options={supplierOptions}
                    placeholder="Tìm & chọn NCC (để trống nếu chưa có)..."
                    allowCustomValue={false}
                    accent="emerald"
                    listHeaderLabel="Danh sách Nhà cung cấp"
                    emptyText="Không tìm thấy NCC phù hợp"
                  />
                  <span className="text-[10px] text-slate-500 mt-1 block">
                    {productForm.supplier_id
                      ? `Sẽ lưu ngay vào bảng giá NCC (#${productForm.supplier_id})`
                      : "Có thể bổ sung NCC sau"}
                  </span>
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-semibold">
                    Giá Nhập NCC (VNĐ)
                  </label>
                  <CurrencyInputVN
                    value={productForm.supplier_price || 0}
                    onChange={handleSupplierPriceChange}
                    accentColor="emerald"
                    disabled={!productForm.supplier_id}
                    placeholder={
                      productForm.supplier_id
                        ? "VD: 380.000"
                        : "Chọn NCC trước để nhập giá"
                    }
                  />
                  <span className="text-[10px] text-slate-500 mt-1 block">
                    Tự động điền sang Giá Gốc để tính lãi dự kiến
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Mô tả ngắn & Trạng thái kinh doanh */}
          <div className="space-y-3 bg-slate-950/60 p-4 rounded-2xl border border-slate-800/90">
            {editingItem?.editorial_status ? (
              <p className="text-xs text-slate-400 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                Mô tả của biến thể này đang được quản lý tại Website → Mô tả biến thể.
              </p>
            ) : (
              <div>
                <label className="block text-slate-300 mb-1 font-semibold">
                  Mô Tả Ngắn (Cột Desc Public)
                </label>
                <textarea
                  rows={2}
                  placeholder="VD: Chính chủ nâng cấp trực tiếp, bảo hành trọn thời hạn gói..."
                  value={productForm.description || ""}
                  onChange={(e) => setProductForm((prev) => ({ ...prev, description: e.target.value }))}
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500 text-xs transition-colors resize-none"
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
              <div className="flex items-center gap-2">
                <Power
                  className={`w-4 h-4 ${
                    productForm.is_active !== false ? "text-emerald-400" : "text-slate-500"
                  }`}
                />
                <div>
                  <div className="font-bold text-slate-200 text-xs">Trạng Thái Kinh Doanh</div>
                  <p className="text-[10.5px] text-slate-400">
                    {productForm.is_active !== false
                      ? "Đang mở bán & cho phép tạo đơn mới"
                      : "Tạm ngưng, ẩn khỏi form tạo đơn"}
                  </p>
                </div>
              </div>
              <ToggleSwitch
                checked={productForm.is_active !== false}
                onChange={(checked) => setProductForm((prev) => ({ ...prev, is_active: checked }))}
                label={productForm.is_active !== false ? "Hoạt động" : "Tạm ẩn"}
                variant="emerald"
                size="sm"
              />
            </div>
          </div>
        </div>

        {/* CỘT PHẢI: CẤU HÌNH BẢNG GIÁ NIÊM YẾT & LỢI NHUẬN DỰ KIẾN */}
        <div className="lg:col-span-6 space-y-4">
          <div className="space-y-3.5 bg-slate-950/60 p-4 rounded-2xl border border-slate-800/90">
            <div className="flex items-center justify-between">
              <span className="font-bold text-cyan-400 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5 text-cyan-400" /> Bảng Giá Niêm Yết (Các Bậc Giá)
              </span>
              <span className="text-[10.5px] font-mono text-slate-400 bg-slate-800/60 px-2 py-0.5 rounded border border-slate-700/60">
                Đơn vị: VNĐ
              </span>
            </div>

            {/* Giá Gốc (Giá niêm yết gốc / Giá hãng tham chiếu) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-slate-300 font-semibold text-xs flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-purple-400"></span>
                  Giá Gốc (Giá niêm yết gốc)
                </label>
                <span className="text-[10px] text-slate-500">
                  Giá gốc tham chiếu, không dùng tính lãi
                </span>
              </div>
              <CurrencyInputVN
                value={productForm.base_price}
                onChange={handleBasePriceChange}
                accentColor="purple"
                placeholder="VD: 1.276.000 (Giá gốc hãng / niêm yết)"
              />
            </div>

            {/* 4 Bậc giá bán: Sỉ/CTV trước, Lẻ sau, rồi KM & Sinh viên */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
              {/* Giá Sỉ / CTV */}
              <div className="space-y-1">
                <label className="text-slate-300 font-semibold text-xs flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                  Giá Sỉ / CTV (Đại lý)
                </label>
                <CurrencyInputVN
                  value={productForm.ctv_price}
                  onChange={(val) => setProductForm((prev) => ({ ...prev, ctv_price: val }))}
                  accentColor="emerald"
                  placeholder="VD: 650.000 (Nếu có)"
                />
              </div>

              {/* Giá Bán Lẻ */}
              <div className="space-y-1">
                <label className="text-slate-300 font-semibold text-xs flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
                  Giá Bán Lẻ (Khách lẻ)
                </label>
                <CurrencyInputVN
                  value={productForm.retail_price}
                  onChange={(val) => setProductForm((prev) => ({ ...prev, retail_price: val }))}
                  accentColor="cyan"
                  placeholder="VD: 750.000"
                />
              </div>

              {/* Giá Khuyến Mãi */}
              <div className="space-y-1">
                <label className="text-slate-300 font-semibold text-xs flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-400"></span>
                  Giá Khuyến Mãi (KM)
                </label>
                <CurrencyInputVN
                  value={productForm.promo_price}
                  onChange={(val) => setProductForm((prev) => ({ ...prev, promo_price: val }))}
                  accentColor="rose"
                  placeholder="VD: 690.000 (Nếu có)"
                />
              </div>

              {/* Giá Sinh Viên */}
              <div className="space-y-1">
                <label className="text-slate-300 font-semibold text-xs flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                  Giá Sinh Viên (Ưu đãi)
                </label>
                <CurrencyInputVN
                  value={productForm.student_price}
                  onChange={(val) => setProductForm((prev) => ({ ...prev, student_price: val }))}
                  accentColor="amber"
                  placeholder="VD: 550.000 (Nếu có)"
                />
              </div>
            </div>
          </div>

          {/* Bảng Tính Lợi Nhuận Dự Kiến (dựa trên Giá nhập NCC) */}
          <div className="p-4 rounded-2xl bg-slate-950/70 border border-indigo-500/25 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-200 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-indigo-400" /> Bảng Tính Lợi Nhuận Dự Kiến
              </span>
              {(isRetailBelowCost || isCtvBelowCost) && (
                <span className="flex items-center gap-1 text-[10.5px] font-bold text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">
                  <AlertTriangle className="w-3 h-3" /> Cảnh báo: Giá bán thấp hơn giá nhập NCC!
                </span>
              )}
            </div>

            {!hasSupplierCost ? (
              <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-900/50 px-3.5 py-4 text-center text-[11.5px] text-slate-400">
                Chưa có <strong className="text-slate-200">giá nhập Nhà cung cấp (NCC)</strong> để tính lợi nhuận dự kiến.
                {isEdit
                  ? " Thêm nguồn NCC ở ngăn chi tiết sản phẩm để hệ thống tự tính biên lãi."
                  : " Nhập giá NCC ở cột bên trái để xem trước lợi nhuận."}
              </div>
            ) : (
              <div className={`grid gap-3 ${promoPrice > 0 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2"}`}>
                <div className="bg-slate-900/80 border border-slate-800/80 p-3 rounded-xl">
                  <div className="text-[10px] text-slate-400 font-semibold uppercase">
                    Lãi Sỉ / CTV
                  </div>
                  <div className="flex items-baseline gap-2 mt-1">
                    {ctvPrice > 0 ? (
                      <>
                        <span
                          className={`text-sm font-black font-mono ${
                            ctvProfit >= 0 ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {ctvProfit >= 0 ? `+${formatVND(ctvProfit)}` : `-${formatVND(Math.abs(ctvProfit))}`}
                        </span>
                        <span className="text-[10.5px] font-bold text-slate-400 font-mono">
                          ({ctvMarginPct}%)
                        </span>
                      </>
                    ) : (
                      <span className="text-sm font-mono text-slate-500">—</span>
                    )}
                  </div>
                </div>

                <div className="bg-slate-900/80 border border-slate-800/80 p-3 rounded-xl">
                  <div className="text-[10px] text-slate-400 font-semibold uppercase">
                    Lãi Khách Lẻ
                  </div>
                  <div className="flex items-baseline gap-2 mt-1">
                    {retailPrice > 0 ? (
                      <>
                        <span
                          className={`text-sm font-black font-mono ${
                            retailProfit >= 0 ? "text-cyan-400" : "text-rose-400"
                          }`}
                        >
                          {retailProfit >= 0 ? `+${formatVND(retailProfit)}` : `-${formatVND(Math.abs(retailProfit))}`}
                        </span>
                        <span className="text-[10.5px] font-bold text-slate-400 font-mono">
                          ({retailMarginPct}%)
                        </span>
                      </>
                    ) : (
                      <span className="text-sm font-mono text-slate-500">—</span>
                    )}
                  </div>
                </div>

                {promoPrice > 0 && (
                  <div className="bg-slate-900/80 border border-slate-800/80 p-3 rounded-xl">
                    <div className="text-[10px] text-slate-400 font-semibold uppercase">
                      Lãi Khuyến Mãi
                    </div>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span
                        className={`text-sm font-black font-mono ${
                          promoProfit >= 0 ? "text-rose-300" : "text-rose-400"
                        }`}
                      >
                        {promoProfit >= 0 ? `+${formatVND(promoProfit)}` : `-${formatVND(Math.abs(promoProfit))}`}
                      </span>
                      <span className="text-[10.5px] font-bold text-slate-400 font-mono">
                        ({promoMarginPct}%)
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="text-[10.5px] text-slate-500 flex items-center justify-between pt-1 border-t border-slate-800/70">
              <span>Giá nhập NCC tính lãi:</span>
              <span className="font-mono text-slate-300 font-semibold">
                {hasSupplierCost
                  ? `${formatVND(effectiveCost)} ${isEdit ? "(Giá NCC thấp nhất)" : "(Theo giá NCC)"}`
                  : "Chưa có giá NCC"}
              </span>
            </div>
          </div>
        </div>
      </form>
    </BaseModal>
  );
};
