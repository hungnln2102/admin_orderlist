import React, { useMemo } from "react";
import {
  Tag,
  Loader2,
  CheckCircle2,
  XCircle,
  Pencil,
  Trash2,
  ChevronDown,
  ChevronRight,
  Building2,
  PlusCircle,
  Plus,
  ShoppingBag,
  Package,
  Scissors,
} from "lucide-react";
import {
  PricingItem,
  PricingGroup,
  PricingProductGroup,
  SupplierCostItem,
  Supplier,
  EditingSupplierCostState,
} from "../types";
import { buildPricingProductHierarchy } from "../utils/variantGroup";

interface PricingTableProps {
  items: PricingItem[];
  productsOverride?: PricingProductGroup[];
  loading: boolean;
  expandedProductKeys: Record<string, boolean>;
  onToggleProduct: (productKey: string) => void;
  expandedRowId: number | null;
  toggleExpandRow: (id: number) => void;
  expandedGroupKey: string | null;
  highlightedVariantId?: number | null;
  onToggleGroup: (groupKey: string) => void;
  onSelectDurationTag: (groupKey: string, variantId: number) => void;
  onOpenQuickAddModal?: (group: PricingGroup) => void;
  onOpenCreateForProduct?: (product: PricingProductGroup) => void;
  onOpenSplitProductModal?: (productId: number) => void;
  supplierCosts: Record<number, SupplierCostItem[]>;
  loadingSuppliers: Record<number, boolean>;
  allSuppliers: Supplier[];
  formatCurrency: (val: number) => string;
  onOpenEditModal: (item: PricingItem) => void;
  onConfirmDelete: (item: PricingItem) => void;
  onOpenAddSupplierModal: (productId: number) => void;
  onOpenEditSupplierCostModal: (state: EditingSupplierCostState) => void;
  onDeleteSupplierCost: (productId: number, supplierCostId: number) => void;
  onToggleActive?: (item: PricingItem) => void;
  togglingId?: number | null;
}

export const PricingTable: React.FC<PricingTableProps> = ({
  items,
  productsOverride,
  loading,
  expandedProductKeys,
  onToggleProduct,
  expandedRowId,
  toggleExpandRow,
  expandedGroupKey,
  highlightedVariantId,
  onToggleGroup,
  onSelectDurationTag,
  onOpenQuickAddModal,
  onOpenCreateForProduct,
  onOpenSplitProductModal,
  supplierCosts,
  loadingSuppliers,
  formatCurrency,
  onOpenEditModal,
  onConfirmDelete,
  onOpenAddSupplierModal,
  onOpenEditSupplierCostModal,
  onDeleteSupplierCost,
  onToggleActive,
  togglingId,
}) => {
  const products = useMemo(
    () => productsOverride ?? buildPricingProductHierarchy(items),
    [items, productsOverride]
  );

  const renderOrderBadge = (orderCount: number) => (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold border ${
        orderCount > 0
          ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
          : "bg-slate-800/80 text-slate-500 border-slate-700/60"
      }`}
      title={`Đã hoàn thành ${orderCount} đơn hàng thành công`}
    >
      <ShoppingBag className="w-3 h-3 opacity-70" />
      <span>{orderCount.toLocaleString("vi-VN")}</span>
    </span>
  );

  const renderMarginBlock = (
    minPct: number | undefined,
    maxPct: number | undefined,
    minProfit: number | undefined,
    maxProfit: number | undefined,
    fallbackMargin: string,
    tooltip?: string
  ) => {
    const isZeroMargin =
      (minPct !== undefined && maxPct !== undefined && minPct <= 0 && maxPct <= 0) ||
      (minPct === undefined && fallbackMargin === "0%");

    return (
      <div className="flex flex-col items-center justify-center gap-1" title={tooltip}>
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10.5px] font-bold border whitespace-nowrap shadow-sm ${
            isZeroMargin
              ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
              : "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
          }`}
        >
          {minPct !== undefined && maxPct !== undefined && minPct !== maxPct ? (
            <>
              <span className="text-indigo-300">{minPct}%</span>
              <span className="text-slate-500 font-normal">~</span>
              <span className="text-cyan-300">{maxPct}%</span>
            </>
          ) : (
            <span>{minPct !== undefined ? `${minPct}%` : fallbackMargin}</span>
          )}
        </span>

        {((minProfit || 0) > 0 || (maxProfit || 0) > 0) && (
          <span className="text-[10px] font-semibold text-emerald-400/90 whitespace-nowrap">
            {formatCurrency(minProfit || 0)}
            {minProfit !== maxProfit && (
              <>
                <span className="text-slate-500 font-normal mx-0.5">~</span>
                <span>{formatCurrency(maxProfit || 0)}</span>
              </>
            )}
          </span>
        )}
      </div>
    );
  };

  const renderVariantTag = (
    group: PricingGroup,
    variant: PricingItem,
    onClick?: (e: React.MouseEvent) => void
  ) => {
    if (!variant.duration_tag) return null;
    const cls = variant.is_active
      ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/30 hover:bg-emerald-500/20"
      : "text-slate-500 bg-slate-800/80 border-slate-700/80 hover:text-slate-300";

    return (
      <button
        key={variant.id}
        type="button"
        onClick={onClick}
        className={`px-1.5 py-0 leading-5 rounded border text-[11px] font-bold transition-all cursor-pointer ${cls}`}
        title={`${variant.san_pham}${variant.duration_label ? ` (${variant.duration_label})` : ""} · ${
          variant.is_active ? "Hoạt động" : "Ẩn"
        }`}
      >
        {variant.duration_tag}
      </button>
    );
  };

  const renderVariantPriceAndStatusCells = (item: PricingItem) => {
    const tooltip =
      item.min_profit_amount || item.max_profit_amount
        ? `• Lợi nhuận Min (Giá sỉ): +${formatCurrency(item.min_profit_amount || 0)} (${
            item.min_margin_pct ?? 0
          }%)\n• Lợi nhuận Max (Giá lẻ): +${formatCurrency(item.max_profit_amount || 0)} (${
            item.max_margin_pct ?? 0
          }%)\n• Giá vốn thấp nhất: ${formatCurrency(item.cost_price || 0)}`
        : undefined;

    return (
      <>
        <td className="py-3.5 px-3 text-center whitespace-nowrap">
          {renderOrderBadge(Number(item.count || 0))}
        </td>
        <td className="py-3.5 px-3 text-right font-medium text-slate-400 whitespace-nowrap">
          {formatCurrency(item.base_price)}
        </td>
        <td className="py-3.5 px-3 text-right font-semibold text-emerald-400 whitespace-nowrap">
          {formatCurrency(item.ctv_price)}
        </td>
        <td className="py-3.5 px-3 text-right font-bold text-cyan-300 whitespace-nowrap">
          {formatCurrency(item.retail_price)}
        </td>
        <td className="py-3.5 px-3 text-right font-semibold text-amber-400 whitespace-nowrap">
          {formatCurrency(item.student_price)}
        </td>
        <td className="py-3.5 px-3 text-right font-semibold text-rose-400 whitespace-nowrap">
          {formatCurrency(item.promo_price)}
        </td>
        <td className="py-3.5 px-3 text-center">
          {renderMarginBlock(
            item.min_margin_pct,
            item.max_margin_pct,
            item.min_profit_amount,
            item.max_profit_amount,
            item.margin,
            tooltip
          )}
        </td>
        <td className="py-3.5 px-3 text-center whitespace-nowrap">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onToggleActive) onToggleActive(item);
            }}
            disabled={togglingId === item.id}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10.5px] font-bold border transition-all cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed ${
              item.is_active
                ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/30 hover:bg-emerald-500/20 shadow-sm shadow-emerald-500/10"
                : "text-slate-400 bg-slate-800/80 border-slate-700/80 hover:bg-slate-700 hover:text-slate-200"
            }`}
            title={
              item.is_active
                ? "Bấm để Chuyển sang Ẩn (Ngưng bán)"
                : "Bấm để Kích hoạt (Hoạt động)"
            }
          >
            {togglingId === item.id ? (
              <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />
            ) : item.is_active ? (
              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
            ) : (
              <XCircle className="w-3 h-3 text-slate-400" />
            )}
            <span>{item.is_active ? "Hoạt động" : "Ẩn"}</span>
          </button>
        </td>
      </>
    );
  };

  const renderSupplierPanel = (item: PricingItem) => {
    const costs = supplierCosts[item.id] || [];
    const isLoadingCosts = loadingSuppliers[item.id];
    const lowestSupplierCost =
      costs.length > 0 ? Math.min(...costs.map((c) => Number(c.price))) : null;
    const lowestSupplierObj =
      lowestSupplierCost !== null
        ? costs.find((c) => Number(c.price) === lowestSupplierCost)
        : null;

    return (
      <tr>
        <td colSpan={11} className="p-4 bg-slate-950/85 border-b border-slate-800/80">
          <div className="bg-[#0f172a]/90 border border-indigo-500/20 rounded-xl p-5 shadow-2xl space-y-4">
            <h3 className="text-center text-xs font-bold text-slate-200 tracking-wide uppercase">
              Chi tiết giá sản phẩm · {item.san_pham}
            </h3>

            {/* 4 Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-slate-900/90 border border-slate-800/80 rounded-xl p-3.5 text-center shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  GIÁ NGUỒN THẤP NHẤT
                </div>
                <div className="text-lg font-black text-cyan-400">
                  {lowestSupplierCost !== null ? formatCurrency(lowestSupplierCost) : "-"}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {lowestSupplierObj ? lowestSupplierObj.supplier_name : "Chưa có NCC"}
                </div>
              </div>

              <div className="bg-slate-900/90 border border-slate-800/80 rounded-xl p-3.5 text-center shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  GIÁ SỈ HIỆN TẠI
                </div>
                <div className="text-lg font-black text-emerald-400">
                  {formatCurrency(item.ctv_price)}
                </div>
              </div>

              <div className="bg-slate-900/90 border border-slate-800/80 rounded-xl p-3.5 text-center shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  GIÁ KHÁCH HIỆN TẠI
                </div>
                <div className="text-lg font-black text-sky-400">
                  {formatCurrency(item.retail_price)}
                </div>
              </div>

              <div className="bg-slate-900/90 border border-slate-800/80 rounded-xl p-3.5 text-center shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  GIÁ SINH VIÊN
                </div>
                <div className="text-lg font-black text-amber-400">
                  {formatCurrency(item.student_price)}
                </div>
              </div>
            </div>

            {/* Supplier Sub-Table Header */}
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-cyan-400" />
                Danh Sách Nhà Cung Cấp ({costs.length})
              </span>
              <button
                onClick={() => onOpenAddSupplierModal(item.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-all active:scale-95 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5 text-cyan-400" />
                <span>Thêm nguồn</span>
              </button>
            </div>

            {/* Supplier Sub-Table */}
            <div className="overflow-x-auto rounded-lg border border-slate-800/80 bg-slate-950/60">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900/90 text-slate-400 font-bold uppercase text-[10px] border-b border-slate-800/80">
                  <tr>
                    <th className="py-2.5 px-4">NCC</th>
                    <th className="py-2.5 px-3 text-center">GIÁ NHẬP</th>
                    <th className="py-2.5 px-3 text-center">LỢI NHUẬN</th>
                    <th className="py-2.5 px-4 text-center">THAO TÁC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/40">
                  {isLoadingCosts ? (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-slate-400">
                        <Loader2 className="w-4 h-4 text-cyan-400 animate-spin inline mr-2" />
                        Đang tải giá nguồn từ các NCC...
                      </td>
                    </tr>
                  ) : costs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-4 text-center text-slate-500 italic">
                        Chưa có dữ liệu giá từ Nhà cung cấp nào
                      </td>
                    </tr>
                  ) : (
                    costs.map((c) => {
                      const ctvMargin = item.ctv_price > 0 ? item.ctv_price - c.price : 0;
                      const retailMargin =
                        item.retail_price > 0 ? item.retail_price - c.price : 0;
                      const marginText = `${formatCurrency(ctvMargin)} - ${formatCurrency(
                        retailMargin
                      )}`;

                      return (
                        <tr key={c.id} className="hover:bg-slate-900/40">
                          <td className="py-3 px-4 font-bold text-slate-200">
                            {c.supplier_name}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="px-3 py-1 rounded-md text-xs font-bold bg-slate-900 border border-slate-800 text-cyan-300">
                              {formatCurrency(c.price)}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center font-semibold text-emerald-400">
                            {marginText}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                onClick={() =>
                                  onOpenEditSupplierCostModal({
                                    productId: item.id,
                                    supplierCostId: c.id,
                                    supplierName: c.supplier_name,
                                    price: c.price,
                                    originalPrice: c.price,
                                  })
                                }
                                className="p-1 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition-all cursor-pointer"
                                title="Sửa giá nhập này"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => onDeleteSupplierCost(item.id, c.id)}
                                className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-all cursor-pointer"
                                title="Xóa nhà cung cấp này"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-800/60">
      <table className="w-full text-left text-xs">
        <thead className="bg-slate-950/80 text-slate-400 font-bold uppercase tracking-wider text-[10.5px] border-b border-slate-800/80">
          <tr>
            <th className="py-3.5 px-3 w-8 text-center"></th>
            <th className="py-3.5 px-4 whitespace-nowrap">Product / Variant / Mốc</th>
            <th className="py-3.5 px-3 text-center whitespace-nowrap">Số Đơn</th>
            <th className="py-3.5 px-3 text-right whitespace-nowrap">Giá Gốc</th>
            <th className="py-3.5 px-3 text-right whitespace-nowrap">Giá CTV</th>
            <th className="py-3.5 px-3 text-right whitespace-nowrap">Giá Bán Lẻ</th>
            <th className="py-3.5 px-3 text-right whitespace-nowrap">Giá Sinh Viên</th>
            <th className="py-3.5 px-3 text-right whitespace-nowrap">Giá KM</th>
            <th className="py-3.5 px-3 text-center whitespace-nowrap">Lợi Nhuận</th>
            <th className="py-3.5 px-3 text-center whitespace-nowrap">Trạng Thái</th>
            <th className="py-3.5 px-4 text-center whitespace-nowrap">Thao Tác</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/50 text-slate-300 font-medium">
          {loading ? (
            <tr>
              <td colSpan={11} className="py-12 text-center text-slate-400">
                <div className="flex flex-col items-center justify-center gap-2">
                  <Loader2 className="w-6 h-6 text-cyan-400 animate-spin" />
                  <span className="text-xs">Đang tải dữ liệu bảng giá thực tế...</span>
                </div>
              </td>
            </tr>
          ) : products.length === 0 ? (
            <tr>
              <td colSpan={11} className="py-12 text-center text-slate-400">
                <div className="flex flex-col items-center justify-center gap-2">
                  <Tag className="w-8 h-8 text-slate-600" />
                  <span className="text-xs font-semibold">Không tìm thấy sản phẩm nào</span>
                  <span className="text-[11px] text-slate-500">Thử thay đổi từ khóa tìm kiếm</span>
                </div>
              </td>
            </tr>
          ) : (
            products.map((product) => {
              const isProductExpanded = Boolean(expandedProductKeys[product.productKey]);
              const allProductActive = product.activeCount === product.totalVariants;

              return (
                <React.Fragment key={product.productKey}>
                  {/* CẤP 1: PRODUCT CHÍNH */}
                  <tr
                    onClick={() => onToggleProduct(product.productKey)}
                    className={`transition-colors group cursor-pointer border-l-2 ${
                      isProductExpanded
                        ? "bg-slate-800/65 hover:bg-slate-800/75 border-l-sky-400/70"
                        : "bg-slate-800/45 hover:bg-slate-800/65 border-l-transparent"
                    }`}
                  >
                    <td className="py-3.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleProduct(product.productKey);
                        }}
                        className={`p-1 rounded-md transition-all cursor-pointer ${
                          isProductExpanded
                            ? "bg-cyan-500/20 text-cyan-300"
                            : "text-slate-400 hover:text-white hover:bg-slate-800"
                        }`}
                        title={isProductExpanded ? "Thu gọn các Variant" : "Mở xem các Variant"}
                      >
                        {isProductExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>
                    </td>

                    <td className="py-3.5 px-4 max-w-[320px]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/25 text-indigo-300 shrink-0">
                          <Package className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-extrabold text-sm text-white group-hover:text-cyan-300 transition-colors truncate">
                              {product.productName}
                            </span>
                            {product.productId && (
                              <span className="font-mono text-[10px] text-slate-400 bg-slate-950 border border-slate-800 px-1.5 py-0.5 rounded">
                                #{product.productId}
                              </span>
                            )}
                            <span className="text-[10.5px] font-semibold text-slate-300 bg-slate-800/90 border border-slate-700/70 px-1.5 py-0.5 rounded">
                              {product.groups.length} gói · {product.totalVariants} mốc
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                            {product.category}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-center whitespace-nowrap">
                      {renderOrderBadge(product.totalOrders)}
                    </td>

                    <td className="py-3.5 px-3 text-right text-slate-600">-</td>

                    <td className="py-3.5 px-3 text-right font-semibold text-emerald-400 whitespace-nowrap">
                      {product.minCtvPrice > 0 ? (
                        <>
                          <span className="text-slate-500 font-normal mr-1">Từ</span>
                          {formatCurrency(product.minCtvPrice)}
                        </>
                      ) : (
                        "-"
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-right font-bold text-cyan-300 whitespace-nowrap">
                      {product.minRetailPrice > 0 ? (
                        <>
                          <span className="text-slate-500 font-normal mr-1">Từ</span>
                          {formatCurrency(product.minRetailPrice)}
                        </>
                      ) : (
                        "-"
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-right text-slate-600">-</td>
                    <td className="py-3.5 px-3 text-right text-slate-600">-</td>

                    <td className="py-3.5 px-3 text-center">
                      {renderMarginBlock(
                        product.minMarginPct,
                        product.maxMarginPct,
                        product.minProfitAmount,
                        product.maxProfitAmount,
                        `${product.minMarginPct}%`
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10.5px] font-bold border ${
                          allProductActive
                            ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/30"
                            : product.activeCount > 0
                            ? "text-amber-300 bg-amber-500/10 border-amber-500/30"
                            : "text-slate-400 bg-slate-800/80 border-slate-700/80"
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>
                          {product.activeCount}/{product.totalVariants}
                        </span>
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        {onOpenCreateForProduct && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenCreateForProduct(product);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800/80 border border-slate-800 transition-all cursor-pointer"
                            title={`Thêm gói mới cho ${product.productName}`}
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        )}
                        {onOpenSplitProductModal && product.productId && product.totalVariants >= 2 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenSplitProductModal(product.productId!);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-slate-800/80 border border-slate-800 transition-all cursor-pointer"
                            title={`Tách gói từ ${product.productName} sang Product mới`}
                          >
                            <Scissors className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>

                  {/* CẤP 2: CÁC VARIANT THUỘC PRODUCT */}
                  {isProductExpanded &&
                    product.groups.map((group) => {
              // Variant chỉ có 1 mốc duy nhất -> giữ 1 dòng mở thẳng NCC
              if (group.variants.length === 1) {
                const item = group.variants[0];
                const isExpanded = expandedRowId === item.id;
                return (
                  <React.Fragment key={group.groupKey}>
                    <tr
                      onClick={() => toggleExpandRow(item.id)}
                      className={`transition-colors group cursor-pointer border-l-2 ${
                        isExpanded
                          ? "bg-indigo-950/50 hover:bg-indigo-950/60 border-l-indigo-400/75"
                          : "bg-indigo-950/35 hover:bg-indigo-950/50 border-l-indigo-400/45"
                      }`}
                    >
                      <td className="py-3 px-3 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpandRow(item.id);
                          }}
                          className={`p-1 rounded-md transition-all cursor-pointer ${
                            isExpanded
                              ? "bg-indigo-500/20 text-indigo-400"
                              : "text-slate-500 hover:text-slate-300 hover:bg-slate-800"
                          }`}
                          title={isExpanded ? "Thu gọn danh sách giá NCC" : "Mở rộng danh sách giá NCC"}
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </button>
                      </td>

                      <td className="py-3 px-4 pl-8 max-w-[300px]">
                        <div className="border-l-2 border-indigo-500/35 pl-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="font-bold text-slate-100 group-hover:text-cyan-300 transition-colors truncate"
                              title={item.san_pham}
                            >
                              {group.groupLabel}
                            </span>
                            {item.duration_tag &&
                              renderVariantTag(group, item, (e) => {
                                e.stopPropagation();
                                toggleExpandRow(item.id);
                              })}
                          </div>
                          <div
                            className="text-[11px] text-slate-400 mt-0.5 font-mono truncate"
                            title={item.san_pham}
                          >
                            {group.groupPrefix}
                          </div>
                        </div>
                      </td>

                      {renderVariantPriceAndStatusCells(item)}

                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {onOpenQuickAddModal && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenQuickAddModal(group);
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800/80 border border-slate-800 transition-all cursor-pointer"
                              title="Thêm mốc thời hạn mới cho gói này"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenEditModal(item);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800/80 border border-slate-800 transition-all cursor-pointer"
                            title="Sửa sản phẩm & Giá"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onConfirmDelete(item);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800/80 border border-slate-800 transition-all cursor-pointer"
                            title="Xóa sản phẩm"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {isExpanded && renderSupplierPanel(item)}
                  </React.Fragment>
                );
              }

              // Variant có nhiều mốc (--1m, --3m, --6m, --12m...)
              const isGroupExpanded = expandedGroupKey === group.groupKey;
              const allActive = group.activeCount === group.variants.length;

              return (
                <React.Fragment key={group.groupKey}>
                  <tr
                    onClick={() => onToggleGroup(group.groupKey)}
                    className={`transition-colors group cursor-pointer border-l-2 ${
                      isGroupExpanded
                        ? "bg-indigo-950/50 hover:bg-indigo-950/60 border-l-indigo-400/75"
                        : "bg-indigo-950/35 hover:bg-indigo-950/50 border-l-indigo-400/45"
                    }`}
                  >
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleGroup(group.groupKey);
                        }}
                        className={`p-1 rounded-md transition-all cursor-pointer ${
                          isGroupExpanded
                            ? "bg-indigo-500/20 text-indigo-400"
                            : "text-slate-500 hover:text-slate-300 hover:bg-slate-800"
                        }`}
                        title={isGroupExpanded ? "Thu gọn các mốc thời hạn" : "Mở xem các mốc thời hạn"}
                      >
                        {isGroupExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>
                    </td>

                    {/* Tên Variant + Tag mốc tháng + Prefix */}
                    <td className="py-3 px-4 pl-8 whitespace-nowrap">
                      <div className="border-l-2 border-indigo-500/35 pl-3">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-100 group-hover:text-cyan-300 transition-colors">
                            {group.groupLabel}
                          </span>
                          <div className="flex items-center gap-1">
                            {group.variants.map((v) =>
                              renderVariantTag(group, v, (e) => {
                                e.stopPropagation();
                                onSelectDurationTag(group.groupKey, v.id);
                              })
                            )}
                          </div>
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                          {group.groupPrefix}
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {renderOrderBadge(group.totalOrders)}
                    </td>

                    <td className="py-3 px-3 text-right text-slate-600">-</td>

                    <td className="py-3 px-3 text-right font-semibold text-emerald-400 whitespace-nowrap">
                      {group.minCtvPrice > 0 ? (
                        <>
                          <span className="text-slate-500 font-normal mr-1">Từ</span>
                          {formatCurrency(group.minCtvPrice)}
                        </>
                      ) : (
                        "-"
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-bold text-cyan-300 whitespace-nowrap">
                      {group.minRetailPrice > 0 ? (
                        <>
                          <span className="text-slate-500 font-normal mr-1">Từ</span>
                          {formatCurrency(group.minRetailPrice)}
                        </>
                      ) : (
                        "-"
                      )}
                    </td>

                    <td className="py-3 px-3 text-right text-slate-600">-</td>
                    <td className="py-3 px-3 text-right text-slate-600">-</td>

                    <td className="py-3 px-3 text-center">
                      {renderMarginBlock(
                        group.minMarginPct,
                        group.maxMarginPct,
                        group.minProfitAmount,
                        group.maxProfitAmount,
                        `${group.minMarginPct}%`
                      )}
                    </td>

                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10.5px] font-bold border ${
                          allActive
                            ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/30"
                            : group.activeCount > 0
                            ? "text-amber-300 bg-amber-500/10 border-amber-500/30"
                            : "text-slate-400 bg-slate-800/80 border-slate-700/80"
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>
                          {group.activeCount}/{group.variants.length}
                        </span>
                      </span>
                    </td>

                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      {onOpenQuickAddModal && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenQuickAddModal(group);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800/80 border border-slate-800 transition-all cursor-pointer"
                          title="Thêm mốc thời hạn mới cho gói này"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>

                  {/* CẤP 3: CÁC MỐC BIẾN THỂ THÁNG */}
                  {isGroupExpanded &&
                    group.variants.map((v) => {
                      const isNccExpanded = expandedRowId === v.id;
                      const isHighlighted = highlightedVariantId === v.id;
                      return (
                        <React.Fragment key={v.id}>
                          <tr
                            onClick={() => toggleExpandRow(v.id)}
                            className={`transition-colors cursor-pointer border-l-2 ${
                              isHighlighted || isNccExpanded
                                ? "bg-cyan-950/45 hover:bg-cyan-950/55 border-l-cyan-400/85"
                                : "bg-cyan-950/25 hover:bg-cyan-950/40 border-l-cyan-400/50"
                            }`}
                          >
                            <td className="py-3 px-3 text-center">
                              <span
                                className={`inline-block w-1.5 h-1.5 rounded-full ${
                                  isHighlighted || isNccExpanded ? "bg-cyan-400" : "bg-slate-700"
                                }`}
                              />
                            </td>

                            <td className="py-3 px-4 pl-14 max-w-[280px]">
                              <div
                                className={`pl-3 border-l-2 ${
                                  isHighlighted || isNccExpanded
                                    ? "border-cyan-400"
                                    : "border-cyan-500/35"
                                }`}
                              >
                                <div className="font-bold text-slate-100 truncate">
                                  {v.duration_label || v.san_pham}
                                </div>
                                <div
                                  className="text-[11px] font-mono text-slate-400 mt-0.5 truncate"
                                  title={v.san_pham}
                                >
                                  {v.duration_suffix || v.san_pham}
                                </div>
                              </div>
                            </td>

                            {renderVariantPriceAndStatusCells(v)}

                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleExpandRow(v.id);
                                  }}
                                  className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                                    isNccExpanded
                                      ? "bg-indigo-500/20 text-cyan-300 border-indigo-500/40"
                                      : "text-slate-400 hover:text-cyan-300 hover:bg-slate-800/80 border-slate-800"
                                  }`}
                                  title={isNccExpanded ? "Thu gọn giá NCC" : "Xem giá Nhà Cung Cấp"}
                                >
                                  <Building2 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenEditModal(v);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800/80 border border-slate-800 transition-all cursor-pointer"
                                  title="Sửa gói & Giá"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onConfirmDelete(v);
                                  }}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800/80 border border-slate-800 transition-all cursor-pointer"
                                  title="Xóa gói"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>

                          {isNccExpanded && renderSupplierPanel(v)}
                        </React.Fragment>
                      );
                    })}
                </React.Fragment>
              );
            })}
                </React.Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
};
