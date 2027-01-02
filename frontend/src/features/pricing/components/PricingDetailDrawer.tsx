import React, { useState, useEffect, useMemo } from "react";
import {
  Package,
  Building2,
  PlusCircle,
  Plus,
  Pencil,
  Trash2,
  Loader2,
  CheckCircle2,
  XCircle,
  Scissors,
  Star,
} from "lucide-react";
import { IconPedestal, SlideOverDrawer } from "@/shared/components";
import {
  PricingItem,
  PricingGroup,
  PricingProductGroup,
  SupplierCostItem,
  EditingSupplierCostState,
} from "../types";

interface PricingDetailDrawerProps {
  product: PricingProductGroup | null;
  isOpen: boolean;
  onClose: () => void;
  supplierCosts: Record<number, SupplierCostItem[]>;
  loadingSuppliers: Record<number, boolean>;
  onLoadSupplierCosts: (variantId: number) => void;
  formatCurrency: (val: number) => string;
  usdtRate?: number;
  onOpenManagePackages?: (productId: number | null) => void;
  onOpenCreateForProduct?: (product: PricingProductGroup) => void;
  onOpenSplitProductModal?: (productId: number) => void;
  onOpenQuickAddModal?: (group: PricingGroup) => void;
  onOpenEditModal: (item: PricingItem) => void;
  onConfirmDelete: (item: PricingItem) => void;
  onOpenAddSupplierModal: (productId: number) => void;
  onOpenEditSupplierCostModal: (state: EditingSupplierCostState) => void;
  onDeleteSupplierCost: (productId: number, supplierCostId: number) => void;
  onToggleActive?: (item: PricingItem) => void;
  togglingId?: number | null;
}

export const PricingDetailDrawer: React.FC<PricingDetailDrawerProps> = ({
  product,
  isOpen,
  onClose,
  supplierCosts,
  loadingSuppliers,
  onLoadSupplierCosts,
  formatCurrency,
  usdtRate = 0,
  onOpenManagePackages,
  onOpenCreateForProduct,
  onOpenSplitProductModal,
  onOpenQuickAddModal,
  onOpenEditModal,
  onConfirmDelete,
  onOpenAddSupplierModal,
  onOpenEditSupplierCostModal,
  onDeleteSupplierCost,
  onToggleActive,
  togglingId,
}) => {
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);

  const activeGroup = useMemo(() => {
    if (!product || product.groups.length === 0) return null;
    return (
      product.groups.find((g) => g.groupKey === selectedGroupKey) ||
      product.groups[0]
    );
  }, [product, selectedGroupKey]);

  const activeVariant = useMemo(() => {
    if (!activeGroup || activeGroup.variants.length === 0) return null;
    return (
      activeGroup.variants.find((v) => v.id === selectedVariantId) ||
      activeGroup.variants[0]
    );
  }, [activeGroup, selectedVariantId]);

  useEffect(() => {
    if (!product) return;
    const firstGroup = product.groups[0] || null;
    setSelectedGroupKey(firstGroup?.groupKey ?? null);
    setSelectedVariantId(firstGroup?.variants[0]?.id ?? null);
  }, [product?.productKey]);

  useEffect(() => {
    if (!isOpen || !activeVariant) return;
    if (!supplierCosts[activeVariant.id]) {
      onLoadSupplierCosts(activeVariant.id);
    }
  }, [isOpen, activeVariant?.id, supplierCosts, onLoadSupplierCosts]);

  if (!product) return null;

  const costs = activeVariant ? supplierCosts[activeVariant.id] || [] : [];
  const isLoadingCosts = activeVariant ? Boolean(loadingSuppliers[activeVariant.id]) : false;

  const lowestSupplierCost =
    costs.length > 0 ? Math.min(...costs.map((c) => Number(c.price))) : null;

  return (
    <SlideOverDrawer
      isOpen={isOpen}
      onClose={onClose}
      size="2xl"
      hideCloseButton
      icon={<IconPedestal icon={Package} accent="sky" size="sm" />}
      title={
        <span className="inline-flex flex-wrap items-center gap-2 min-w-0">
          <span className="truncate font-extrabold text-white">{product.productName}</span>
          <span className="rounded-md border border-sky-400/15 bg-[#0B1324] px-2 py-0.5 text-[10.5px] font-semibold text-slate-300">
            {product.category}
          </span>
          <span className="rounded-full border border-sky-400/25 bg-sky-500/12 px-2 py-0.5 font-mono text-[10.5px] font-bold text-sky-200 tabular-nums">
            {product.totalOrders.toLocaleString("vi-VN")} đơn
          </span>
          <span className="rounded-md border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 font-mono text-[10.5px] font-bold text-emerald-300 tabular-nums">
            {product.activeCount}/{product.totalVariants} đang bán
          </span>
        </span>
      }
      subtitle={`${product.groups.length} gói sản phẩm · Bấm chọn mốc thời hạn để đối chiếu & quản lý nguồn nhập`}
      headerActions={
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenCreateForProduct && (
            <button
              type="button"
              onClick={() => onOpenCreateForProduct(product)}
              className="inline-flex items-center gap-1 rounded-xl border border-sky-400/35 bg-sky-500/10 px-2.5 py-1.5 text-[11.5px] font-bold text-sky-200 transition hover:border-sky-400/55 hover:bg-sky-500/20 active:scale-95 cursor-pointer"
              title={`Thêm gói mới cho ${product.productName}`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm gói</span>
            </button>
          )}
          {onOpenSplitProductModal && product.productId && product.totalVariants >= 2 && (
            <button
              type="button"
              onClick={() => onOpenSplitProductModal(product.productId!)}
              className="inline-flex items-center gap-1 rounded-xl border border-indigo-400/30 bg-indigo-500/10 px-2.5 py-1.5 text-[11.5px] font-bold text-indigo-200 transition hover:border-indigo-400/50 hover:bg-indigo-500/20 active:scale-95 cursor-pointer"
              title={`Tách gói từ ${product.productName} sang Product mới`}
            >
              <Scissors className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Tách</span>
            </button>
          )}
        </div>
      }
      footer={
        <div className="flex items-center justify-end w-full">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-sky-400/15 bg-[#101B30] px-5 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-400/35 hover:bg-[#162440] cursor-pointer"
          >
            Đóng
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* 1. Docked Package Selector Track */}
        <div className="flex flex-wrap gap-1.5 rounded-[14px] border border-sky-400/[0.14] bg-[#070C17] p-1.5">
          {product.groups.map((grp) => {
            const isCur = activeGroup?.groupKey === grp.groupKey;
            return (
              <button
                key={grp.groupKey}
                type="button"
                onClick={() => {
                  setSelectedGroupKey(grp.groupKey);
                  setSelectedVariantId(grp.variants[0]?.id ?? null);
                }}
                className={`inline-flex items-center gap-2 rounded-[10px] border px-3 py-2 text-xs font-bold transition-all cursor-pointer ${
                  isCur
                    ? "border-sky-400/50 bg-gradient-to-b from-sky-500/22 to-sky-600/12 text-white shadow-[inset_0_1px_0_rgba(186,230,253,0.26),0_4px_12px_rgba(14,165,233,0.18)]"
                    : "border-transparent text-slate-400 hover:bg-[#111C31] hover:text-slate-200"
                }`}
              >
                <span>{grp.groupLabel}</span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                    isCur
                      ? "bg-sky-400/20 text-sky-100"
                      : "bg-slate-800/90 text-slate-400"
                  }`}
                >
                  {grp.variants.length} mốc · {grp.totalOrders} đơn
                </span>
              </button>
            );
          })}
          {onOpenManagePackages && product.productId && (
            <button
              type="button"
              onClick={() => onOpenManagePackages(product.productId)}
              className="ml-auto inline-flex items-center gap-1 rounded-[10px] border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 transition hover:border-amber-400/55 hover:bg-amber-500/20 active:scale-95 cursor-pointer shrink-0 self-center"
              title={`Sửa các gói thuộc ${product.productName}`}
            >
              <Pencil className="h-3 w-3" />
              <span>Sửa gói</span>
            </button>
          )}
        </div>

        {/* 2. Floating 3D Duration Comparison Cards */}
        {activeGroup && (
          <div className="sub-block-3d overflow-hidden p-0 rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-400/[0.12] bg-[#0F1B33] px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <strong className="text-xs sm:text-[13px] text-white truncate">
                  Bảng giá các thời hạn · {activeGroup.groupLabel}
                </strong>
                <span className="shrink-0 rounded-md border border-sky-400/15 bg-[#0B1324] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-slate-300 tabular-nums">
                  {activeGroup.variants.length} mốc
                </span>
              </div>

              {onOpenQuickAddModal && (
                <button
                  type="button"
                  onClick={() => onOpenQuickAddModal(activeGroup)}
                  className="inline-flex items-center gap-1 rounded-xl border border-sky-400/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-bold text-sky-200 transition hover:border-sky-400/55 hover:bg-sky-500/20 active:scale-95 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Thêm mốc</span>
                </button>
              )}
            </div>

            <div className="bg-[#070C17] px-2.5 py-2">
              <table className="w-full table-fixed border-separate border-spacing-y-2 text-left text-[11px]">
                <colgroup>
                  <col style={{ width: "11%" }} />
                  <col style={{ width: "11%" }} />
                  <col style={{ width: "11%" }} />
                  <col style={{ width: "11%" }} />
                  <col style={{ width: "10.5%" }} />
                  <col style={{ width: "10.5%" }} />
                  <col style={{ width: "9.5%" }} />
                  <col style={{ width: "14%" }} />
                  <col style={{ width: "11.5%" }} />
                </colgroup>
                <thead>
                  <tr className="text-[9.5px] font-bold uppercase tracking-[0.05em] text-slate-500 select-none whitespace-nowrap">
                    <th className="py-1 px-2">Thời hạn</th>
                    <th className="py-1 px-1.5 text-right">Giá gốc</th>
                    <th className="py-1 px-1.5 text-right">Giá CTV</th>
                    <th className="py-1 px-1.5 text-right">Giá lẻ</th>
                    <th className="py-1 px-1.5 text-right text-amber-300/80">Giá SV</th>
                    <th className="py-1 px-1.5 text-right text-rose-300/80">Giá KM</th>
                    <th className="py-1 px-1.5 text-right text-yellow-300/80">USDT</th>
                    <th className="py-1 px-1 text-center">Trạng thái</th>
                    <th className="py-1 px-1 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {activeGroup.variants.map((v) => {
                    const isAct = activeVariant?.id === v.id;
                    const isRowToggling = togglingId === v.id;
                    const cellBase = isAct
                      ? "bg-[#152746] border-sky-400/50 shadow-[inset_0_1px_0_rgba(148,184,242,0.18)]"
                      : "bg-[#111C31] border-sky-400/[0.13] shadow-[inset_0_1px_0_rgba(148,184,242,0.10)] group-hover:bg-[#162440] group-hover:border-sky-400/35";

                    return (
                      <tr
                        key={v.id}
                        onClick={() => setSelectedVariantId(v.id)}
                        className="group cursor-pointer transition-colors"
                      >
                        <td
                          className={`py-2.5 pl-3 pr-2 rounded-l-xl border-y whitespace-nowrap transition-colors ${cellBase} ${
                            isAct ? "border-l-[3px] border-l-sky-400" : "border-l"
                          }`}
                        >
                          <div className="font-bold text-white truncate">
                            {v.duration_label || v.duration_tag || v.san_pham}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                            {Number(v.count || 0).toLocaleString("vi-VN")} đơn
                          </div>
                        </td>

                        <td
                          className={`py-2.5 px-2 border-y text-right font-mono text-slate-400 whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                        >
                          {formatCurrency(v.base_price)}
                        </td>

                        <td
                          className={`py-2.5 px-2 border-y text-right font-mono font-bold text-emerald-400 whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                        >
                          {formatCurrency(v.ctv_price)}
                        </td>

                        <td
                          className={`py-2.5 px-2 border-y text-right font-mono font-bold text-sky-300 whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                        >
                          {formatCurrency(v.retail_price)}
                        </td>

                        <td
                          className={`py-2.5 px-2 border-y text-right font-mono font-semibold text-amber-300 whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                        >
                          {formatCurrency(v.student_price)}
                        </td>

                        <td
                          className={`py-2.5 px-1.5 border-y text-right font-mono font-semibold text-rose-400 whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                        >
                          {formatCurrency(v.promo_price)}
                        </td>

                        <td
                          className={`py-2.5 px-1.5 border-y text-right font-mono font-bold text-yellow-300 whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                          title={`Quy đổi từ Giá lẻ (${formatCurrency(v.retail_price)})`}
                        >
                          {v.retail_price > 0 && usdtRate > 0
                            ? `${(Math.ceil((v.retail_price / usdtRate) * 100) / 100).toFixed(2)} $`
                            : "—"}
                        </td>

                        <td
                          className={`py-2.5 px-1.5 border-y text-center whitespace-nowrap transition-colors ${cellBase}`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onToggleActive) onToggleActive(v);
                            }}
                            disabled={isRowToggling}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-bold transition cursor-pointer active:scale-95 disabled:opacity-50 ${
                              v.is_active
                                ? "border-emerald-400/35 bg-emerald-500/14 text-emerald-300 hover:bg-emerald-500/24"
                                : "border-slate-700/80 bg-[#0B1324] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                            }`}
                            title={
                              v.is_active
                                ? "Bấm để chuyển sang Ẩn"
                                : "Bấm để kích hoạt Hoạt động"
                            }
                          >
                            {isRowToggling ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : v.is_active ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : (
                              <XCircle className="h-3 w-3" />
                            )}
                            <span>{v.is_active ? "Hoạt động" : "Ẩn"}</span>
                          </button>
                        </td>

                        <td
                          className={`py-2.5 px-1.5 rounded-r-xl border-y border-r text-center whitespace-nowrap transition-colors ${cellBase}`}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenEditModal(v);
                              }}
                              className="rounded-lg border border-sky-400/15 bg-[#0B1324] p-1.5 text-slate-400 transition hover:border-amber-400/40 hover:text-amber-300 cursor-pointer"
                              title={`Sửa mốc ${v.duration_label || v.san_pham}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onConfirmDelete(v);
                              }}
                              className="rounded-lg border border-sky-400/15 bg-[#0B1324] p-1.5 text-slate-400 transition hover:border-rose-400/40 hover:text-rose-400 cursor-pointer"
                              title={`Xóa mốc ${v.duration_label || v.san_pham}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 3. Ultra-clean 1-Line Supplier Cards */}
        {activeVariant && activeGroup && (
          <div className="sub-block-3d rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Building2 className="h-4 w-4 text-sky-400 shrink-0" />
                <span className="text-xs sm:text-[13px] font-bold text-white">
                  Nguồn Nhà cung cấp
                </span>
                <span className="rounded-full border border-sky-400/25 bg-sky-500/12 px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-sky-200">
                  {activeGroup.groupLabel} · {activeVariant.duration_label || activeVariant.duration_tag || activeVariant.san_pham}
                </span>
                <span className="rounded-md border border-sky-400/15 bg-[#0B1324] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-slate-300 tabular-nums">
                  {costs.length} nguồn
                </span>
              </div>

              <button
                type="button"
                onClick={() => onOpenAddSupplierModal(activeVariant.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/10 px-3 py-1.5 text-[11.5px] font-bold text-sky-200 transition hover:border-sky-400/55 hover:bg-sky-500/20 active:scale-95 cursor-pointer"
              >
                <PlusCircle className="h-3.5 w-3.5 text-sky-300" />
                <span>Thêm nguồn NCC</span>
              </button>
            </div>

            {isLoadingCosts ? (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-sky-400/[0.10] bg-[#070C17] py-7 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                <span>Đang tải giá nguồn từ các NCC...</span>
              </div>
            ) : costs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-sky-400/20 bg-[#070C17] py-6 text-center text-xs text-slate-500">
                Chưa có giá nhập từ Nhà cung cấp nào cho mốc{" "}
                <strong className="text-slate-300">
                  {activeVariant.duration_label || activeVariant.san_pham}
                </strong>
                .
              </div>
            ) : (
              <div className="space-y-2">
                {costs.map((c) => {
                  const isBest =
                    lowestSupplierCost !== null && Number(c.price) === lowestSupplierCost;
                  const delta =
                    lowestSupplierCost !== null ? Number(c.price) - lowestSupplierCost : 0;

                  return (
                    <div
                      key={c.id}
                      className={`flex items-center justify-between gap-3 rounded-[13px] border px-4 py-3 transition-colors ${
                        isBest
                          ? "border-sky-400/45 border-l-[3px] border-l-emerald-400 bg-gradient-to-r from-[#132544] to-[#101C34] shadow-[inset_0_1px_0_rgba(148,184,242,0.16)]"
                          : "border-sky-400/[0.12] bg-[#0B1324] shadow-[inset_0_1px_0_rgba(148,184,242,0.08)]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-bold text-[13px] text-white truncate">
                          {c.supplier_name}
                        </span>
                        {isBest ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-bold text-emerald-300">
                            <Star className="h-3 w-3 fill-emerald-300 text-emerald-300" />
                            <span>Giá tốt nhất</span>
                          </span>
                        ) : delta > 0 ? (
                          <span className="rounded-md border border-rose-400/25 bg-rose-500/12 px-2 py-0.5 font-mono text-[10.5px] font-bold text-rose-300 tabular-nums">
                            +{formatCurrency(delta)}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-[15px] font-black text-sky-300 tabular-nums">
                          {formatCurrency(c.price)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenEditSupplierCostModal({
                                productId: activeVariant.id,
                                supplierCostId: c.id,
                                supplierName: c.supplier_name,
                                price: c.price,
                                originalPrice: c.price,
                              })
                            }
                            className="rounded-lg border border-sky-400/15 bg-[#070C17] p-1.5 text-slate-400 transition hover:border-amber-400/40 hover:text-amber-300 cursor-pointer"
                            title="Sửa giá nhập này"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSupplierCost(activeVariant.id, c.id)}
                            className="rounded-lg border border-sky-400/15 bg-[#070C17] p-1.5 text-slate-400 transition hover:border-rose-400/40 hover:text-rose-400 cursor-pointer"
                            title="Xóa nhà cung cấp này"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </SlideOverDrawer>
  );
};
