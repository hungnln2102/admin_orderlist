import { apiClient } from "@/shared/api/apiClient";
import { apiEndpoints } from "@/shared/api/apiEndpoints";
import React, { useState, useEffect, useMemo } from "react";
import {
  Plus,
  Edit2,
  DollarSign,
  Calendar,
  User,
  AlertCircle,
  Archive,
  Package,
  KeyRound,
  Mail,
  ShieldCheck,
  Eye,
  EyeOff,
  Sliders,
} from "lucide-react";
import { SearchableProductDropdown } from "./SearchableProductDropdown";
import { SearchableSupplierDropdown } from "./SearchableSupplierDropdown";
import { DateRangePicker } from "../../../shared/components/DateRangePicker";
import { BaseModal, CurrencyInputVN, CustomSelect, FormSection } from "@/shared/components";
import { CatalogProduct, CatalogSupplierCost, CatalogSupplier, OrderFormData } from "../types";
import { ORDER_PREFIX, ORDER_PREFIX_CONFIGS } from "../constants/orderPrefix";
import { parseDateToMidnight, calculateExpirationDateFromStart, calculateInclusiveDays } from "../utils/durationUtils";

interface OrderCreateEditModalProps {
  isOpen: boolean;
  isEdit: boolean;
  isImportTab?: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent, keyRuleSelection?: { variantId: number; supplierId: number; key: string }) => void;
  formData: OrderFormData;
  setFormData: React.Dispatch<React.SetStateAction<OrderFormData>>;
  productsCatalog: CatalogProduct[];
  allSuppliersCatalog: CatalogSupplier[];
  productSuppliersCatalog: CatalogSupplierCost[];
  loadingSuppliers: boolean;
  selectedProductId: number | null;
  onProductChange: (productIdVal: string) => void;
  onSupplierChange: (supplierVal: string) => void;
  onPrefixChange?: (prefixVal: string) => void;
  isCustomPriceMode: boolean;
  setIsCustomPriceMode: (val: boolean) => void;
  hasPackage?: boolean;
  requiresStorage?: boolean;
}

export const OrderCreateEditModal: React.FC<OrderCreateEditModalProps> = ({
  isOpen,
  isEdit,
  isImportTab = false,
  onClose,
  onSubmit,
  formData,
  setFormData,
  productsCatalog,
  allSuppliersCatalog,
  productSuppliersCatalog,
  loadingSuppliers,
  selectedProductId,
  onProductChange,
  onSupplierChange,
  onPrefixChange,
  hasPackage = true,
  requiresStorage = false,
}) => {
  const currentPrefix = formData.order_prefix || (isImportTab ? ORDER_PREFIX.MAVN : ORDER_PREFIX.MAVC);
  const isImportMode = isImportTab || currentPrefix === ORDER_PREFIX.MAVN;
  const warehouseTagVariantId =
    isOpen && !isEdit && isImportMode && formData.save_to_warehouse !== false
      ? selectedProductId
      : null;
  const [warehouseTags, setWarehouseTags] = useState<{
    variantId: number;
    tags: string[];
    failed?: boolean;
  } | null>(null);
  const currentWarehouseTags =
    warehouseTags?.variantId === warehouseTagVariantId ? warehouseTags : null;

  useEffect(() => {
    setWarehouseTags(null);
    if (!warehouseTagVariantId) return;
    let active = true;
    apiClient(apiEndpoints.purchaseOrderWarehouseTags(warehouseTagVariantId))
      .then(async (response) => {
        if (!response.ok) throw new Error("Không thể tải tag sản phẩm.");
        const tags: string[] = await response.json();
        if (active) setWarehouseTags({ variantId: warehouseTagVariantId, tags });
      })
      .catch(() => {
        if (active) setWarehouseTags({ variantId: warehouseTagVariantId, tags: [], failed: true });
      });
    return () => {
      active = false;
    };
  }, [warehouseTagVariantId]);

  const [showWarehousePassword, setShowWarehousePassword] = useState(false);
  const [keyRuleCheck, setKeyRuleCheck] = useState<{
    selection: string;
    key?: string;
    error?: boolean;
  } | null>(null);
  const [apiMapping, setApiMapping] = useState<{
    byProductId: Record<string, any[]>;
    byVariantId: Record<string, any[]>;
    byDisplayName: Record<string, any[]>;
    byVariantName: Record<string, any[]>;
    byPackageName: Record<string, any[]>;
    allApis: any[];
  } | null>(null);

  const supplier = productSuppliersCatalog.find(
    (item) =>
      item.variant_id === selectedProductId &&
      ((item.supplier_name || item.ncc_name) === formData.supply_id ||
        String(item.supplier_id) === formData.supply_id)
  );
  const fallbackSupplier = allSuppliersCatalog.find(
    (item) =>
      (item.supplier_name || item.ncc_name) === formData.supply_id ||
      String(item.id) === formData.supply_id
  );
  const supplierId = supplier?.supplier_id ?? fallbackSupplier?.id;
  const ruleSelection =
    isOpen && !isImportMode && !isEdit && selectedProductId && supplierId
      ? `${selectedProductId}:${supplierId}`
      : null;
  const currentRuleCheck = keyRuleCheck?.selection === ruleSelection ? keyRuleCheck : null;
  const previewKey = currentRuleCheck?.key;
  const matchedKeyRule = Boolean(previewKey);
  const checkingKeyRule = Boolean(ruleSelection && !currentRuleCheck);

  useEffect(() => {
    setKeyRuleCheck(null);
    if (!ruleSelection) return;

    let active = true;
    apiClient(
      `/api/products/activation-key-rules/check?variantId=${selectedProductId}&supplierId=${supplierId}`
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error("Không thể kiểm tra quy tắc cấp key.");
        if (data.matched && (typeof data.previewKey !== "string" || !data.previewKey)) {
          throw new Error("Không thể lấy mã key.");
        }
        if (active) {
          setKeyRuleCheck({
            selection: ruleSelection,
            key: data.matched ? data.previewKey : undefined,
          });
        }
      })
      .catch(() => {
        if (active) setKeyRuleCheck({ selection: ruleSelection, error: true });
      });

    return () => {
      active = false;
    };
  }, [ruleSelection, selectedProductId, supplierId]);

  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    fetch("/api/system/product-apis/mapping")
      .then((res) => res.json())
      .then((data) => {
        if (isMounted && data.success) {
          setApiMapping(data);
        }
      })
      .catch((err) => console.error("[OrderCreateEditModal] Lỗi nạp mapping API sản phẩm:", err));
    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  const matchedProduct = useMemo(() => {
    return productsCatalog.find(
      (p) =>
        Number(p.id) === Number(formData.id_product) ||
        String(p.id) === String(formData.id_product) ||
        (p.package_product && p.package_product === formData.id_product) ||
        p.san_pham === formData.id_product
    );
  }, [productsCatalog, formData.id_product]);

  const availableOtpApis = useMemo(() => {
    if (!apiMapping) return [];
    const vId = Number(matchedProduct?.id || formData.id_product);
    if (!isNaN(vId) && apiMapping.byVariantId[vId]?.length) {
      return apiMapping.byVariantId[vId];
    }
    const dName = String(matchedProduct?.san_pham || formData.display_name || "")
      .trim()
      .toLowerCase();
    if (dName && apiMapping.byDisplayName[dName]?.length) {
      return apiMapping.byDisplayName[dName];
    }
    const vName = String(matchedProduct?.package_product || formData.variant_name || "")
      .trim()
      .toLowerCase();
    if (vName && apiMapping.byVariantName[vName]?.length) {
      return apiMapping.byVariantName[vName];
    }
    const fullText = `${dName} ${vName}`.toLowerCase();
    for (const [pkgName, apis] of Object.entries(apiMapping.byPackageName || {})) {
      if (apis.length > 0 && fullText.includes(pkgName)) {
        return apis;
      }
    }
    return [];
  }, [apiMapping, matchedProduct, formData.id_product, formData.display_name, formData.variant_name]);

  useEffect(() => {
    if (!availableOtpApis.length) {
      if (formData.warehouse_otp_type) {
        setFormData((prev) => ({ ...prev, warehouse_otp_type: "" }));
      }
      return;
    }
    const exists = availableOtpApis.some((a) => a.service_key === formData.warehouse_otp_type);
    if (!exists) {
      const defaultApi = availableOtpApis.find((a) => a.is_default) || availableOtpApis[0];
      if (defaultApi) {
        setFormData((prev) => ({ ...prev, warehouse_otp_type: defaultApi.service_key }));
      }
    }
  }, [availableOtpApis]);

  if (!isOpen) return null;

  const handleDateRangeChange = (
    start: string,
    end: string,
    changedField?: "start" | "end"
  ) => {
    if (changedField === "end") {
      if (!end) return;
      const startDate = parseDateToMidnight(formData.order_date) || new Date();
      const selectedEndDate = parseDateToMidnight(end) || startDate;
      const expiredAt = selectedEndDate < startDate ? formData.order_date : end;
      const diffDays = calculateInclusiveDays(startDate, expiredAt);
      setFormData({
        ...formData,
        expired_at: expiredAt,
        days: diffDays,
      });
      return;
    }

    if (!start) return;
    const autoCalc = calculateExpirationDateFromStart(start, matchedProduct, formData.days);
    setFormData({
      ...formData,
      order_date: start,
      expired_at: autoCalc.expired_at,
      days: autoCalc.days,
    });
  };

  const priceLabel =
    currentPrefix === "MAVC"
      ? "CTV"
      : currentPrefix === "MAVL"
        ? "Bán Lẻ"
        : currentPrefix === "MAVK"
          ? "Khuyến Mãi"
          : currentPrefix === "MAVS"
            ? "Sinh Viên"
            : currentPrefix === "MAVT"
              ? "Quà Tặng"
              : "Nhập Hàng";

  const formId = "order-create-edit-form";

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      size="4xl"
      icon={
        <div
          className="icon-3d-pedestal w-9 h-9 rounded-xl text-white"
          style={
            {
              background: isEdit
                ? "linear-gradient(145deg, #FBBF24 0%, #D97706 100%)"
                : "linear-gradient(145deg, #38BDF8 0%, #0284C7 55%, #1D4ED8 100%)",
              color: isEdit ? "#291502" : "#ffffff",
              "--ic-lip": isEdit ? "#92400E" : "#1E3A8A",
              "--ic-shadow": isEdit ? "rgba(245,158,11,0.4)" : "rgba(14,165,233,0.42)",
            } as React.CSSProperties
          }
        >
          {isEdit ? <Edit2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
        </div>
      }
      title={
        <span className="flex items-center gap-2 flex-wrap">
          <span>
            {isEdit
              ? isImportMode
                ? "Cập Nhật Thông Tin Đơn Nhập Hàng"
                : "Cập Nhật Thông Tin Đơn Hàng"
              : isImportMode
                ? "Tạo Đơn Nhập Hàng Mới (MAVN)"
                : "Tạo Đơn Bán Hàng Mới"}
          </span>
          <span className="px-2 py-0.5 rounded-md font-mono text-[11px] font-bold bg-sky-500/15 text-sky-300 border border-sky-400/25">
            {currentPrefix}
          </span>
        </span>
      }
      subtitle={
        isImportMode
          ? "Ghi nhận đơn mua hàng từ Nhà Cung Cấp (NCC), tự động ghi nhận số dư & chi phí nhập"
          : isEdit
            ? "Điều chỉnh giá bán, trạng thái, ngày hết hạn hoặc thông tin khách hàng"
            : "Điền đầy đủ thông tin để tạo đơn bán hàng mới vào hệ thống"
      }
      footer={
        <>
          {currentRuleCheck?.error && (
            <span role="alert" className="text-xs text-rose-400 mr-auto">
              Không thể kiểm tra quy tắc cấp key. Hãy chọn lại sản phẩm hoặc NCC.
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="submit"
            form={formId}
            disabled={
              checkingKeyRule ||
              currentRuleCheck?.error ||
              (!selectedProductId && !formData.id_product) ||
              !formData.supply_id
            }
            title={
              !selectedProductId && !formData.id_product
                ? "Vui lòng chọn sản phẩm"
                : !formData.supply_id
                  ? "Vui lòng chọn nhà cung cấp"
                  : ""
            }
            className="btn-3d-primary px-5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isEdit ? "Cập Nhật Đơn Hàng" : "Tạo Đơn Hàng Mới"}
          </button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          if (checkingKeyRule || currentRuleCheck?.error) return;
          if (
            warehouseTagVariantId &&
            !currentWarehouseTags?.tags.includes(formData.warehouse_variant_tag || "")
          ) {
            return;
          }
          onSubmit(
            event,
            previewKey && selectedProductId && supplierId
              ? { variantId: selectedProductId, supplierId, key: previewKey }
              : undefined
          );
        }}
        className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs"
      >
        {/* ── Khối 1 (Trên-Trái): Định danh, Sản phẩm & NCC ── */}
        <FormSection
          title="1. Định danh, Sản phẩm & NCC"
          icon={
            <span
              className="icon-3d-pedestal w-7 h-7 rounded-[9px] text-white"
              style={
                {
                  background: "linear-gradient(145deg, #38BDF8 0%, #0284C7 55%, #1D4ED8 100%)",
                  "--ic-lip": "#1E3A8A",
                  "--ic-shadow": "rgba(14,165,233,0.4)",
                } as React.CSSProperties
              }
            >
              <Package className="w-3.5 h-3.5" />
            </span>
          }
          badge={
            <span className="text-[10px] uppercase tracking-wider text-sky-300 font-semibold">
              Bắt buộc
            </span>
          }
          className="flex flex-col justify-between"
        >
          {!isImportMode && (
            <div className="space-y-1">
              <label className="block text-[11px] text-slate-400 font-medium">
                Loại Mã Đơn (Prefix) *
              </label>
              <CustomSelect
                value={currentPrefix}
                onChange={(val) => {
                  if (onPrefixChange) {
                    onPrefixChange(val);
                  } else {
                    setFormData({ ...formData, order_prefix: val });
                  }
                }}
                size="sm"
                accent="cyan"
                searchable={false}
                className="input-m2 font-bold"
                options={[
                  {
                    value: ORDER_PREFIX.MAVC,
                    label: `${ORDER_PREFIX_CONFIGS[ORDER_PREFIX.MAVC].prefix} — ${ORDER_PREFIX_CONFIGS[ORDER_PREFIX.MAVC].shortLabel}`,
                  },
                  {
                    value: ORDER_PREFIX.MAVL,
                    label: `${ORDER_PREFIX_CONFIGS[ORDER_PREFIX.MAVL].prefix} — ${ORDER_PREFIX_CONFIGS[ORDER_PREFIX.MAVL].shortLabel}`,
                  },
                  {
                    value: ORDER_PREFIX.MAVK,
                    label: `${ORDER_PREFIX_CONFIGS[ORDER_PREFIX.MAVK].prefix} — ${ORDER_PREFIX_CONFIGS[ORDER_PREFIX.MAVK].shortLabel}`,
                  },
                  {
                    value: ORDER_PREFIX.MAVS,
                    label: `${ORDER_PREFIX_CONFIGS[ORDER_PREFIX.MAVS].prefix} — ${ORDER_PREFIX_CONFIGS[ORDER_PREFIX.MAVS].shortLabel}`,
                  },
                  {
                    value: ORDER_PREFIX.MAVT,
                    label: `${ORDER_PREFIX_CONFIGS[ORDER_PREFIX.MAVT].prefix} — ${ORDER_PREFIX_CONFIGS[ORDER_PREFIX.MAVT].shortLabel} (0đ)`,
                  },
                ]}
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-[11px] text-slate-400 font-medium">
              {isEdit ? "Sản Phẩm (Biến Thể)" : "Chọn Sản Phẩm từ Catalog *"}
            </label>
            {isEdit ? (
              <div className="input-m2 w-full rounded-[10px] px-3 py-2 text-sky-200 font-bold flex items-center min-h-[38px]">
                {(() => {
                  const displayVariant =
                    matchedProduct?.package_product ||
                    formData.variant_name ||
                    matchedProduct?.san_pham;
                  const skuBadge = matchedProduct?.san_pham || formData.display_name;
                  if (displayVariant && !/^\d+$/.test(displayVariant)) {
                    return (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-white font-bold">{displayVariant}</span>
                        {skuBadge && skuBadge !== displayVariant && (
                          <span className="text-[10.5px] text-slate-300 font-mono bg-black/35 px-2 py-0.5 rounded border border-white/10">
                            {skuBadge}
                          </span>
                        )}
                      </div>
                    );
                  }
                  return formData.id_product && !/^\d+$/.test(formData.id_product)
                    ? formData.id_product
                    : `Sản phẩm #${formData.id_product || "Không đổi"}`;
                })()}
              </div>
            ) : (
              <SearchableProductDropdown
                products={productsCatalog}
                selectedProductId={selectedProductId}
                onSelectProduct={onProductChange}
              />
            )}
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] text-slate-400 font-medium">
              {isEdit ? "Nhà Cung Cấp (NCC) *" : "Chọn Nhà Cung Cấp (NCC) *"}
            </label>
            <SearchableSupplierDropdown
              productSuppliers={productSuppliersCatalog}
              allSuppliers={allSuppliersCatalog}
              selectedSupplierName={formData.supply_id}
              onSelectSupplier={onSupplierChange}
              loadingSuppliers={loadingSuppliers}
              disabled={!selectedProductId && !formData.id_product}
            />
          </div>
        </FormSection>

        {/* ── Khối 2 (Trên-Phải): Khách hàng, Tài khoản & Thông tin Slot ── */}
        <FormSection
          title={isImportMode ? "2. Tài khoản Nhập & Thông tin Slot" : "2. Khách hàng & Thông tin Slot"}
          icon={
            <span
              className="icon-3d-pedestal w-7 h-7 rounded-[9px] text-emerald-950"
              style={
                {
                  background: "linear-gradient(145deg, #34D399 0%, #059669 100%)",
                  "--ic-lip": "#065F46",
                  "--ic-shadow": "rgba(16,185,129,0.4)",
                } as React.CSSProperties
              }
            >
              <User className="w-3.5 h-3.5" />
            </span>
          }
          badge={
            isImportMode ? (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 bg-black/35 border border-white/10 rounded-lg px-2 py-0.5">
                  <Archive className="w-3 h-3 text-sky-400" />
                  <span className="text-[10px] font-semibold text-slate-300">Kho</span>
                  <button
                    type="button"
                    disabled={formData.save_to_package === true}
                    onClick={() =>
                      setFormData({
                        ...formData,
                        save_to_warehouse: formData.save_to_warehouse === false ? true : false,
                      })
                    }
                    className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      formData.save_to_warehouse !== false ? "bg-sky-500" : "bg-slate-700"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-3 w-3 transform rounded-full bg-white transition ${
                        formData.save_to_warehouse !== false ? "translate-x-3" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
                <div className="flex items-center gap-1 bg-black/35 border border-white/10 rounded-lg px-2 py-0.5">
                  <Package className="w-3 h-3 text-sky-300" />
                  <span className="text-[10px] font-semibold text-slate-300">Gói</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData({
                        ...formData,
                        save_to_package: formData.save_to_package === false ? true : false,
                        save_to_warehouse:
                          formData.save_to_package === false ? true : formData.save_to_warehouse,
                      })
                    }
                    className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      formData.save_to_package !== false ? "bg-sky-500" : "bg-slate-700"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-3 w-3 transform rounded-full bg-white transition ${
                        formData.save_to_package !== false ? "translate-x-3" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>
            ) : undefined
          }
          className="flex flex-col justify-between"
        >
          {!isImportMode && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-400 font-medium">
                  Tên Khách Hàng *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Nguyễn Văn A"
                  value={formData.customer}
                  onChange={(e) => setFormData({ ...formData, customer: e.target.value })}
                  className="input-m2 w-full rounded-[10px] px-3 py-2 text-xs placeholder:text-slate-500"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-400 font-medium">
                  SĐT / Zalo / Facebook
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: 0987654321"
                  value={formData.contact}
                  onChange={(e) => setFormData({ ...formData, contact: e.target.value })}
                  className="input-m2 w-full rounded-[10px] px-3 py-2 text-xs tabular-nums placeholder:text-slate-500"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            <div className="sm:col-span-3 space-y-1">
              <label className="block text-[11px] text-slate-400 font-medium">
                Thông Tin Sản Phẩm (Tài khoản) <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required={!matchedKeyRule}
                readOnly={matchedKeyRule}
                placeholder="Ví dụ: user@mavryk.vn..."
                value={previewKey ?? formData.information_order}
                onChange={(e) => setFormData({ ...formData, information_order: e.target.value })}
                className={`input-m2 w-full rounded-[10px] px-3 py-2 text-xs placeholder:text-slate-500 ${
                  matchedKeyRule ? "border-sky-400/50 text-sky-300 font-mono font-bold" : ""
                }`}
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-[11px] text-slate-400 font-medium">Thông tin Slot</label>
              <input
                type="text"
                readOnly={matchedKeyRule}
                placeholder={matchedKeyRule ? "Tự động khi kích hoạt" : "VD: Slot #1..."}
                value={matchedKeyRule ? "" : formData.slot}
                onChange={(e) => setFormData({ ...formData, slot: e.target.value })}
                className="input-m2 w-full rounded-[10px] px-3 py-2 text-xs font-mono placeholder:text-slate-500"
              />
            </div>
          </div>
        </FormSection>

        {/* Sub-forms chỉ xuất hiện khi ở chế độ Nhập hàng (MAVN) — giữ đủ 100% trường */}
        {isImportMode && formData.save_to_warehouse !== false && (
          <div className="md:col-span-2 sub-block-3d rounded-[14px] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
              <span className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                <Archive className="w-3.5 h-3.5" />
                Thông Tin Tài Khoản Lưu Kho
              </span>
              <span className="text-[11px] text-slate-400">
                Tài khoản:{" "}
                <strong className="text-sky-200 font-mono">
                  {formData.information_order || "(lấy theo Thông tin SP)"}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {!isEdit && (
                <div className="col-span-full space-y-1">
                  <label className="block text-[11px] text-slate-400 font-medium">
                    Tag sản phẩm <span className="text-rose-400">*</span>
                  </label>
                  <CustomSelect
                    value={formData.warehouse_variant_tag || ""}
                    onChange={(tag) =>
                      setFormData((prev) => ({ ...prev, warehouse_variant_tag: tag }))
                    }
                    size="sm"
                    accent="cyan"
                    disabled={
                      !warehouseTagVariantId ||
                      !currentWarehouseTags ||
                      currentWarehouseTags.failed ||
                      currentWarehouseTags.tags.length === 0
                    }
                    placeholder={
                      !warehouseTagVariantId
                        ? "Chọn sản phẩm trước"
                        : !currentWarehouseTags
                          ? "Đang tải tag…"
                          : currentWarehouseTags.failed
                            ? "Không thể tải tag sản phẩm"
                            : currentWarehouseTags.tags.length === 0
                              ? "Sản phẩm chưa có tag"
                              : "Chọn tag sản phẩm"
                    }
                    className="input-m2"
                    options={(currentWarehouseTags?.tags || []).map((tag) => ({
                      value: tag,
                      label: tag,
                    }))}
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 font-medium flex items-center gap-1">
                  <KeyRound className="w-3 h-3 text-amber-400" />
                  <span>Mật Khẩu Kho</span>
                </label>
                <div className="relative">
                  <input
                    type={showWarehousePassword ? "text" : "password"}
                    placeholder="Mật khẩu tài khoản..."
                    value={formData.warehouse_password || ""}
                    onChange={(e) =>
                      setFormData({ ...formData, warehouse_password: e.target.value })
                    }
                    className="input-m2 w-full rounded-[10px] pl-3 pr-8 py-2 font-mono text-xs placeholder:text-slate-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowWarehousePassword(!showWarehousePassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showWarehousePassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 font-medium flex items-center gap-1">
                  <Mail className="w-3 h-3 text-sky-400" />
                  <span>Email Backup</span>
                </label>
                <input
                  type="text"
                  placeholder="backup_email@gmail.com"
                  value={formData.warehouse_backup_email || ""}
                  onChange={(e) =>
                    setFormData({ ...formData, warehouse_backup_email: e.target.value })
                  }
                  className="input-m2 w-full rounded-[10px] px-3 py-2 font-mono text-xs placeholder:text-slate-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 font-medium flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-400" />
                  <span>Mã 2FA Secret Key</span>
                </label>
                <input
                  type="text"
                  placeholder="JBSWY3DPEHPK3PXP"
                  value={formData.warehouse_two_fa || ""}
                  onChange={(e) => setFormData({ ...formData, warehouse_two_fa: e.target.value })}
                  className="input-m2 w-full rounded-[10px] px-3 py-2 font-mono text-xs placeholder:text-slate-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 font-medium flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Sliders className="w-3 h-3 text-sky-400" />
                    <span>Loại OTP</span>
                  </span>
                  {availableOtpApis.length > 0 && (
                    <span className="text-[9.5px] px-1.5 rounded bg-sky-500/15 border border-sky-400/25 text-sky-300 font-mono">
                      {availableOtpApis.length} cổng
                    </span>
                  )}
                </label>
                <CustomSelect
                  value={formData.warehouse_otp_type || ""}
                  onChange={(val) => setFormData({ ...formData, warehouse_otp_type: val })}
                  size="sm"
                  accent="cyan"
                  disabled={availableOtpApis.length === 0}
                  placeholder={
                    availableOtpApis.length === 0 ? "Không có cổng OTP" : "-- Chọn Loại OTP --"
                  }
                  className="input-m2 font-mono"
                  options={availableOtpApis.map((api: any) => ({
                    value: api.service_key,
                    label: `${api.service_name} (${api.service_key})${api.is_default ? " ★ Mặc định" : ""}`,
                  }))}
                />
              </div>
            </div>
          </div>
        )}

        {isImportMode && formData.save_to_package !== false && hasPackage === false && (
          <div className="md:col-span-2 sub-block-3d rounded-[14px] p-4 space-y-3">
            <div className="bg-amber-500/10 border border-amber-500/25 text-amber-300 px-3 py-2 rounded-xl text-[11px] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Sản phẩm này chưa có Gói Sản Phẩm chính trong kho. Cấu hình thông tin tạo gói:
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-400 font-medium">
                  Số Slot Gói (Tổng slot) *
                </label>
                <input
                  type="number"
                  min={1}
                  value={formData.package_slots || 2}
                  onChange={(e) =>
                    setFormData({ ...formData, package_slots: parseInt(e.target.value) || 2 })
                  }
                  className="input-m2 w-full rounded-[10px] px-3 py-2 text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-400 font-medium">
                  Quy Tắc Khớp Đơn *
                </label>
                <CustomSelect
                  value={formData.package_match_rule || "information"}
                  onChange={(val) => setFormData({ ...formData, package_match_rule: val })}
                  size="sm"
                  accent="cyan"
                  searchable={false}
                  className="input-m2 font-semibold"
                  options={[
                    { value: "information", label: "Khớp theo Thông Tin SP" },
                    { value: "slot", label: "Khớp theo Tài khoản / Slot" },
                    { value: "both", label: "Khớp cả hai (Information & Slot)" },
                  ]}
                />
              </div>
            </div>

            {requiresStorage && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] text-slate-400 font-medium">
                    Tài khoản liên kết (Storage Account)
                  </label>
                  <input
                    type="text"
                    placeholder="Ví dụ: storage@gmail.com"
                    value={formData.storage_account_username || ""}
                    onChange={(e) =>
                      setFormData({ ...formData, storage_account_username: e.target.value })
                    }
                    className="input-m2 w-full rounded-[10px] px-3 py-2 font-mono text-xs placeholder:text-slate-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] text-slate-400 font-medium">
                    Dung lượng tổng (Storage Total)
                  </label>
                  <input
                    type="text"
                    placeholder="Ví dụ: 200GB, 2TB"
                    value={formData.storage_total || ""}
                    onChange={(e) => setFormData({ ...formData, storage_total: e.target.value })}
                    className="input-m2 w-full rounded-[10px] px-3 py-2 font-mono text-xs placeholder:text-slate-500"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Khối 3 (Dưới — 1 Khối Lớn bao đúng 4 Khối Nhỏ: 3.1 Thời hạn Calendar, 3.2 Giá nhập, 3.3 Giá bán, 3.4 Ghi chú) ── */}
        <FormSection
          title="3. Thời hạn, Giá nhập/bán & Ghi chú"
          icon={
            <span
              className="icon-3d-pedestal w-7 h-7 rounded-[9px] text-amber-950"
              style={
                {
                  background: "linear-gradient(145deg, #FBBF24 0%, #D97706 100%)",
                  "--ic-lip": "#92400E",
                  "--ic-shadow": "rgba(245,158,11,0.4)",
                } as React.CSSProperties
              }
            >
              <DollarSign className="w-3.5 h-3.5" />
            </span>
          }
          className="md:col-span-2"
        >
          {/* 3.1 Thời hạn (dùng DateRangePicker Calendar hiện tại, không chip +30d/+90d/+1y) */}
          <div className="p-3 rounded-xl bg-black/25 border border-white/[0.07] space-y-2">
            <div className="text-[11px] font-semibold text-sky-300 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>3.1 Thời hạn sử dụng</span>
            </div>
            <DateRangePicker
              label="Khung Thời Gian (Đặt Hàng — Hết Hạn)"
              startDate={formData.order_date}
              endDate={formData.expired_at}
              openDirection="up"
              onChange={handleDateRangeChange}
            />
          </div>

          {/* 3.2 Giá nhập & 3.3 Giá bán */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-black/25 border border-white/[0.07] space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-300">
                3.2 Giá Vốn Nhập NCC (₫) *
              </label>
              <CurrencyInputVN
                value={Number(formData.cost) || 0}
                onChange={() => {}}
                accentColor="purple"
                suffix="₫"
                showZero
                required
                readOnly
                className="input-m2 py-2 text-xs tabular-nums cursor-not-allowed opacity-90 select-none"
              />
            </div>

            <div className="p-3 rounded-xl bg-black/25 border border-sky-400/20 space-y-1.5">
              <label className="block text-[11px] font-semibold text-sky-300">
                3.3 Giá Bán ({priceLabel}) (₫) *
              </label>
              <CurrencyInputVN
                value={Number(formData.price) || 0}
                onChange={() => {}}
                accentColor="emerald"
                suffix="₫"
                showZero
                required
                readOnly
                className="input-m2 py-2 text-xs font-bold tabular-nums cursor-not-allowed opacity-90 select-none"
              />
            </div>
          </div>

          {/* 3.4 Ghi chú nằm cuối */}
          <div className="p-3 rounded-xl bg-black/25 border border-white/[0.07] space-y-1.5">
            <label className="block text-[11px] font-semibold text-slate-300">
              3.4 Ghi Chú Đơn Hàng
            </label>
            <textarea
              rows={2}
              placeholder="Ghi chú thêm thông tin hoặc lưu ý về đơn hàng..."
              value={formData.note}
              onChange={(e) => setFormData({ ...formData, note: e.target.value })}
              className="input-m2 w-full rounded-[10px] px-3 py-2 text-xs placeholder:text-slate-500"
            />
          </div>
        </FormSection>
      </form>
    </BaseModal>
  );
};
