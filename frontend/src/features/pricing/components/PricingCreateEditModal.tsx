import React, { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Pencil,
  Tag,
  DollarSign,
  TrendingUp,
  AlertTriangle,
  Building2,
  Sparkles,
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
import { formatAutoDisplayName } from "../utils/displayName";

interface PricingCreateEditModalProps {
  isOpen: boolean;
  editingItem: PricingItem | null;
  onClose: () => void;
  productForm: ProductFormData;
  setProductForm: React.Dispatch<React.SetStateAction<ProductFormData>>;
  catalogProducts: CatalogProductOption[];
  existingVariants: PricingItem[];
  allSuppliers: Supplier[];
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
  existingVariants,
  allSuppliers,
  onSubmit,
  submitting,
}) => {
  const isEdit = Boolean(editingItem);
  const [isDisplayNameManual, setIsDisplayNameManual] = useState<boolean>(isEdit);
  const [isBasePriceManual, setIsBasePriceManual] = useState<boolean>(isEdit);
  const [supplierInput, setSupplierInput] = useState<string>("");

  // Reset cờ tự động khi mở modal tạo mới hoặc chuyển sang bản ghi sửa khác
  useEffect(() => {
    if (!isOpen && !editingItem) return;
    setIsDisplayNameManual(Boolean(editingItem));
    setIsBasePriceManual(Boolean(editingItem));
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
  const variantNameOptions = useMemo(() => {
    const selectedProductName = productForm.product_name.trim().toLowerCase();
    const selectedProductId = productForm.product_id || null;
    const seen = new Set<string>();
    const list: string[] = [];

    const addOption = (val?: string | null) => {
      const clean = String(val || "").trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(clean);
      }
    };

    for (const v of existingVariants) {
      const matchById = selectedProductId && v.product_id === selectedProductId;
      const matchByParent =
        selectedProductName &&
        (v.parent_package_name || "").trim().toLowerCase() === selectedProductName;
      const matchByPrefix =
        selectedProductName &&
        (v.package_product || "").trim().toLowerCase().startsWith(selectedProductName);

      if (!selectedProductName || matchById || matchByParent || matchByPrefix) {
        addOption(v.package_product);
      }
    }

    // Bổ sung gợi ý mẫu nhanh nếu đã chọn Product chính
    if (productForm.product_name.trim()) {
      const prefix = productForm.product_name.trim().replace(/\s+/g, "_");
      for (const suffix of ["1m", "3m", "6m", "12m"]) {
        addOption(`${prefix}--${suffix}`);
      }
    }

    return list;
  }, [existingVariants, productForm.product_id, productForm.product_name]);

  const supplierOptions = useMemo(
    () => allSuppliers.map((s) => s.supplier_name).filter(Boolean),
    [allSuppliers]
  );

  const autoDisplayName = useMemo(
    () => formatAutoDisplayName(productForm.product_name, productForm.variant_name),
    [productForm.product_name, productForm.variant_name]
  );

  const handleProductChange = (val: string) => {
    const trimmed = val.trim();
    const matched = catalogProducts.find(
      (p) => p.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    const nextDisplay = !isDisplayNameManual
      ? formatAutoDisplayName(val, productForm.variant_name)
      : productForm.display_name;

    setProductForm((prev) => ({
      ...prev,
      product_id: matched ? matched.id : null,
      product_name: val,
      category: matched?.category || prev.category || "Khác",
      display_name: nextDisplay,
      name: nextDisplay,
    }));
  };

  const handleVariantChange = (val: string) => {
    const nextDisplay = !isDisplayNameManual
      ? formatAutoDisplayName(productForm.product_name, val)
      : productForm.display_name;

    setProductForm((prev) => ({
      ...prev,
      variant_name: val,
      display_name: nextDisplay,
      name: nextDisplay,
    }));
  };

  const handleDisplayNameChange = (val: string) => {
    const isEmpty = !val.trim();
    setIsDisplayNameManual(!isEmpty);
    setProductForm((prev) => ({
      ...prev,
      display_name: val,
      name: val,
    }));
  };

  const handleResetAutoDisplayName = () => {
    setIsDisplayNameManual(false);
    setProductForm((prev) => ({
      ...prev,
      display_name: autoDisplayName,
      name: autoDisplayName,
    }));
  };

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
      base_price: !isBasePriceManual ? val : prev.base_price,
    }));
  };

  const handleBasePriceChange = (val: number) => {
    setIsBasePriceManual(val > 0);
    setProductForm((prev) => ({
      ...prev,
      base_price: val,
    }));
  };

  // Tính toán lợi nhuận thời gian thực
  const supplierPrice = Number(productForm.supplier_price || 0);
  const basePrice = Number(productForm.base_price || 0);
  const effectiveCost = !isEdit && supplierPrice > 0 ? supplierPrice : basePrice;
  const retailPrice = Number(productForm.retail_price || 0);
  const ctvPrice = Number(productForm.ctv_price || 0);
  const promoPrice = Number(productForm.promo_price || 0);

  const retailProfit = retailPrice - effectiveCost;
  const retailMarginPct = retailPrice > 0 ? Math.round((retailProfit / retailPrice) * 100) : 0;

  const ctvProfit = ctvPrice - effectiveCost;
  const ctvMarginPct = ctvPrice > 0 ? Math.round((ctvProfit / ctvPrice) * 100) : 0;

  const promoProfit = promoPrice - effectiveCost;
  const promoMarginPct = promoPrice > 0 ? Math.round((promoProfit / promoPrice) * 100) : 0;

  const isRetailBelowCost = effectiveCost > 0 && retailPrice > 0 && retailPrice < effectiveCost;
  const isCtvBelowCost = effectiveCost > 0 && ctvPrice > 0 && ctvPrice < effectiveCost;

  const canSubmit = Boolean(
    !submitting && productForm.variant_name.trim() && productForm.display_name.trim()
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
      title={isEdit ? "Sửa Sản Phẩm & Bảng Giá Niêm Yết" : "Tạo Sản Phẩm & Bảng Giá Mới"}
      subtitle={
        isEdit
          ? "Điều chỉnh Product chính, biến thể, tên hiển thị và các bậc giá niêm yết"
          : "Chọn Product chính, biến thể, tự điền tên hiển thị, cấu hình NCC và các bậc giá bán"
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
              <Tag className="w-3.5 h-3.5 text-cyan-400" /> Thông Tin Product Chính & Biến Thể
            </div>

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

              {/* 2. Chọn / Nhập variant_name */}
              <div>
                <label className="block text-slate-300 mb-1 font-semibold">
                  Mã Biến Thể (variant_name) *
                </label>
                <SearchableCombobox
                  value={productForm.variant_name}
                  onChange={handleVariantChange}
                  options={variantNameOptions}
                  placeholder="VD: Adobe_Add--3m, Youtube_Fam--12m"
                  required
                  accent="cyan"
                  listHeaderLabel="Biến thể gợi ý theo Product"
                  customValuePrefix="Dùng mã biến thể mới:"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  Hỗ trợ hậu tố thời hạn (--1m, --3m, --6m, --12m, --1y)
                </span>
              </div>

              {/* 3. Tự điền display_name */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-300 font-semibold">
                    Tên Hiển Thị (display_name) *
                  </label>
                  {isDisplayNameManual && autoDisplayName && autoDisplayName !== productForm.display_name && (
                    <button
                      type="button"
                      onClick={handleResetAutoDisplayName}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      Tự điền
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  required
                  placeholder="Tự điền từ Product + variant_name..."
                  value={productForm.display_name}
                  onChange={(e) => handleDisplayNameChange(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700/80 rounded-xl px-3 py-2.5 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500 text-xs transition-colors"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">
                  {!isDisplayNameManual
                    ? "Đang tự động điền theo Product chính & variant_name"
                    : "Đã chỉnh tay (hiện trên hóa đơn & đơn hàng)"}
                </span>
              </div>
            </div>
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
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Giá nhập theo từng Nhà cung cấp của biến thể này được quản lý trực tiếp khi mở rộng dòng sản phẩm ở Bảng giá niêm yết.
              </p>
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

            {/* Giá Gốc (Chi phí vốn tham chiếu) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-slate-300 font-semibold text-xs flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-purple-400"></span>
                  Giá Gốc / Chi Phí Vốn
                </label>
                {!isEdit && supplierPrice > 0 && basePrice === supplierPrice && (
                  <span className="text-[10px] font-medium text-emerald-400">
                    Đồng bộ từ Giá NCC
                  </span>
                )}
              </div>
              <CurrencyInputVN
                value={productForm.base_price}
                onChange={handleBasePriceChange}
                accentColor="purple"
                placeholder="VD: 380.000 (Tự điền nếu có Giá NCC)"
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

          {/* Bảng Tính Lợi Nhuận Dự Kiến */}
          <div className="p-4 rounded-2xl bg-slate-950/70 border border-indigo-500/25 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-200 text-[11px] uppercase tracking-wider flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-indigo-400" /> Bảng Tính Lợi Nhuận Dự Kiến
              </span>
              {(isRetailBelowCost || isCtvBelowCost) && (
                <span className="flex items-center gap-1 text-[10.5px] font-bold text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">
                  <AlertTriangle className="w-3 h-3" /> Cảnh báo: Giá bán thấp hơn giá vốn!
                </span>
              )}
            </div>

            <div className={`grid gap-3 ${promoPrice > 0 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2"}`}>
              <div className="bg-slate-900/80 border border-slate-800/80 p-3 rounded-xl">
                <div className="text-[10px] text-slate-400 font-semibold uppercase">
                  Lãi Sỉ / CTV
                </div>
                <div className="flex items-baseline gap-2 mt-1">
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
                </div>
              </div>

              <div className="bg-slate-900/80 border border-slate-800/80 p-3 rounded-xl">
                <div className="text-[10px] text-slate-400 font-semibold uppercase">
                  Lãi Khách Lẻ
                </div>
                <div className="flex items-baseline gap-2 mt-1">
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

            <div className="text-[10.5px] text-slate-500 flex items-center justify-between pt-1 border-t border-slate-800/70">
              <span>Giá vốn tính lãi:</span>
              <span className="font-mono text-slate-300 font-semibold">
                {formatVND(effectiveCost)}
                {!isEdit && supplierPrice > 0 ? " (Theo giá NCC)" : ""}
              </span>
            </div>
          </div>
        </div>
      </form>
    </BaseModal>
  );
};
