import React, { useMemo } from "react";
import {
  Tag,
  Loader2,
  CheckCircle2,
  ShoppingBag,
  Package,
} from "lucide-react";
import { PricingItem, PricingProductGroup } from "../types";
import { buildPricingProductHierarchy } from "../utils/variantGroup";

interface PricingTableProps {
  items: PricingItem[];
  productsOverride?: PricingProductGroup[];
  loading: boolean;
  selectedProductKey: string | null;
  onSelectProduct: (product: PricingProductGroup) => void;
  formatCurrency: (val: number) => string;
  usdtRate?: number;
}

export const PricingTable: React.FC<PricingTableProps> = ({
  items,
  productsOverride,
  loading,
  selectedProductKey,
  onSelectProduct,
  formatCurrency,
  usdtRate = 0,
}) => {
  const formatUsdtFromRetail = (retailVnd: number): string => {
    if (!retailVnd || retailVnd <= 0 || !usdtRate || usdtRate <= 0) return "—";
    const usdt = Math.ceil((retailVnd / usdtRate) * 100) / 100;
    return `${usdt.toFixed(2)} $`;
  };
  const products = useMemo(
    () => productsOverride ?? buildPricingProductHierarchy(items),
    [items, productsOverride]
  );

  const renderOrderBadge = (orderCount: number) => (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold border tabular-nums ${
        orderCount > 0
          ? "bg-sky-500/12 text-sky-200 border-sky-400/25"
          : "bg-[#0B1324] text-slate-500 border-sky-400/[0.10]"
      }`}
      title={`Đã hoàn thành ${orderCount} đơn hàng thành công`}
    >
      <ShoppingBag className="w-3 h-3 opacity-70" />
      <span>{orderCount.toLocaleString("vi-VN")}</span>
    </span>
  );

  const renderMarginBlock = (
    minPct: number,
    maxPct: number,
    minProfit: number,
    maxProfit: number
  ) => {
    const isZeroMargin = minPct <= 0 && maxPct <= 0;

    return (
      <div className="flex flex-col items-center justify-center gap-0.5">
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold border whitespace-nowrap tabular-nums ${
            isZeroMargin
              ? "bg-amber-500/15 text-amber-300 border-amber-400/35"
              : "bg-indigo-500/15 text-indigo-200 border-indigo-400/30"
          }`}
        >
          {minPct !== maxPct ? (
            <>
              <span className="text-indigo-200">{minPct}%</span>
              <span className="text-slate-500 font-normal">~</span>
              <span className="text-sky-300">{maxPct}%</span>
            </>
          ) : (
            <span>{minPct}%</span>
          )}
        </span>

        {(minProfit > 0 || maxProfit > 0) && (
          <span className="text-[10px] font-mono font-semibold text-emerald-400/90 whitespace-nowrap tabular-nums">
            {formatCurrency(minProfit)}
            {minProfit !== maxProfit && (
              <>
                <span className="text-slate-500 font-normal mx-0.5">~</span>
                <span>{formatCurrency(maxProfit)}</span>
              </>
            )}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="bg-[#070C17]">
      {/* Mobile 3D Card View (< 640px) */}
      <div className="block sm:hidden p-2.5 space-y-2.5">
        {loading ? (
          <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2.5">
            <Loader2 className="w-6 h-6 text-sky-400 animate-spin" />
            <span className="text-xs">Đang tải dữ liệu bảng giá...</span>
          </div>
        ) : products.length === 0 ? (
          <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
            <Tag className="w-8 h-8 text-slate-600" />
            <span className="text-xs font-semibold text-slate-300">
              Không tìm thấy sản phẩm nào
            </span>
          </div>
        ) : (
          products.map((product) => {
            const isSelected = selectedProductKey === product.productKey;
            const allActive = product.activeCount === product.totalVariants;

            return (
              <div
                key={`mobile-prod-${product.productKey}`}
                onClick={() => onSelectProduct(product)}
                className={`rounded-2xl border p-3.5 transition-all active:scale-[0.99] cursor-pointer space-y-2.5 ${
                  isSelected
                    ? "bg-[#162440] border-sky-400/45 shadow-[inset_0_1px_0_rgba(148,184,242,0.18)]"
                    : "bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-sm text-white truncate">
                        {product.productName}
                      </span>
                      {product.productId && (
                        <span className="font-mono text-[10px] text-slate-400 bg-[#070C17] border border-sky-400/15 px-1.5 py-0.5 rounded">
                          #{product.productId}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {product.category} · {product.groups.length} gói · {product.totalVariants} mốc
                    </div>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-bold border tabular-nums ${
                      allActive
                        ? "text-emerald-300 bg-emerald-500/12 border-emerald-400/30"
                        : product.activeCount > 0
                          ? "text-amber-300 bg-amber-500/12 border-amber-400/30"
                          : "text-slate-400 bg-[#0B1324] border-slate-700/80"
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>
                      {product.activeCount}/{product.totalVariants}
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-sky-400/[0.10] pt-2 text-[11px] font-mono tabular-nums">
                  <div>
                    <span className="text-[10px] text-slate-400 font-sans block">Giá CTV</span>
                    <span className="font-semibold text-emerald-400">
                      {product.minCtvPrice > 0 ? `Từ ${formatCurrency(product.minCtvPrice)}` : "—"}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 font-sans block">Giá bán lẻ</span>
                    <span className="font-bold text-sky-300">
                      {product.minRetailPrice > 0
                        ? `Từ ${formatCurrency(product.minRetailPrice)}`
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-sans block">Giá SV</span>
                    <span className="font-semibold text-amber-300">
                      {product.minStudentPrice > 0
                        ? `Từ ${formatCurrency(product.minStudentPrice)}`
                        : "—"}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 font-sans block">Giá KM</span>
                    <span className="font-semibold text-rose-300">
                      {product.minPromoPrice > 0
                        ? `Từ ${formatCurrency(product.minPromoPrice)}`
                        : "—"}
                    </span>
                  </div>
                  <div className="col-span-2 flex items-center justify-between border-t border-white/[0.06] pt-1.5">
                    <span className="text-[10px] text-slate-400 font-sans">Giá USDT (từ giá lẻ)</span>
                    <span className="font-bold text-yellow-300">
                      {product.minRetailPrice > 0
                        ? `Từ ${formatUsdtFromRetail(product.minRetailPrice)}`
                        : "—"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop 9-Column 3D Floating Row Cards Table (>= 640px, 100% vừa khung không thanh trượt ngang) */}
      <div className="hidden sm:block px-3 py-2 min-h-[380px]">
        <table className="w-full table-fixed text-left border-separate border-spacing-y-2 text-[11.5px]">
          <colgroup>
            <col style={{ width: "22%" }} />
            <col style={{ width: "7%" }} />
            <col style={{ width: "10.5%" }} />
            <col style={{ width: "10.5%" }} />
            <col style={{ width: "10%" }} />
            <col style={{ width: "10%" }} />
            <col style={{ width: "9.5%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "7.5%" }} />
          </colgroup>
          <thead>
            <tr className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.06em] select-none whitespace-nowrap">
              <th className="bg-[#0B1324] py-3 px-3 rounded-l-xl border-y border-l border-sky-400/[0.08]">
                SẢN PHẨM &amp; DANH MỤC
              </th>
              <th className="bg-[#0B1324] py-3 px-1.5 border-y border-sky-400/[0.08] text-center">
                ĐƠN
              </th>
              <th className="bg-[#0B1324] py-3 px-2 border-y border-sky-400/[0.08] text-right">
                GIÁ CTV
              </th>
              <th className="bg-[#0B1324] py-3 px-2 border-y border-sky-400/[0.08] text-right">
                GIÁ BÁN LẺ
              </th>
              <th className="bg-[#0B1324] py-3 px-2 border-y border-sky-400/[0.08] text-right text-amber-300/90">
                GIÁ SV
              </th>
              <th className="bg-[#0B1324] py-3 px-2 border-y border-sky-400/[0.08] text-right text-rose-300/90">
                GIÁ KM
              </th>
              <th
                className="bg-[#0B1324] py-3 px-2 border-y border-sky-400/[0.08] text-right text-yellow-300/90"
                title={
                  usdtRate > 0
                    ? `Quy đổi từ Giá bán lẻ theo tỷ giá cấu hình ${new Intl.NumberFormat("vi-VN").format(Math.round(usdtRate))} ₫/USDT`
                    : "Quy đổi từ Giá bán lẻ theo tỷ giá USDT cấu hình"
                }
              >
                GIÁ USDT
              </th>
              <th className="bg-[#0B1324] py-3 px-2 border-y border-sky-400/[0.08] text-center">
                LỢI NHUẬN
              </th>
              <th className="bg-[#0B1324] py-3 px-2 rounded-r-xl border-y border-r border-sky-400/[0.08] text-center">
                TRẠNG THÁI
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} className="py-16 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2.5">
                    <Loader2 className="w-6 h-6 text-sky-400 animate-spin" />
                    <span className="text-xs">Đang tải dữ liệu bảng giá thực tế...</span>
                  </div>
                </td>
              </tr>
            ) : products.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-16 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Tag className="w-8 h-8 text-slate-600" />
                    <span className="text-xs font-semibold text-slate-300">
                      Không tìm thấy sản phẩm nào
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc danh mục
                    </span>
                  </div>
                </td>
              </tr>
            ) : (
              products.map((product) => {
                const isSelected = selectedProductKey === product.productKey;
                const allProductActive = product.activeCount === product.totalVariants;
                const cellBase = isSelected
                  ? "bg-[#162440] border-sky-400/45 shadow-[inset_0_1px_0_rgba(148,184,242,0.18)]"
                  : "bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35";

                return (
                  <tr
                    key={product.productKey}
                    onClick={() => onSelectProduct(product)}
                    className="group cursor-pointer transition-colors"
                  >
                    {/* Col 1: Product & Packages Preview */}
                    <td
                      className={`py-3 px-3 rounded-l-xl border-y border-l transition-colors ${cellBase}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="p-1.5 rounded-xl bg-sky-500/12 border border-sky-400/25 text-sky-300 shrink-0">
                          <Package className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="font-bold text-[13px] text-white group-hover:text-sky-300 transition-colors truncate">
                              {product.productName}
                            </span>
                            {product.productId && (
                              <span className="shrink-0 font-mono text-[9.5px] text-slate-400 bg-[#070C17] border border-sky-400/15 px-1 py-0.5 rounded">
                                #{product.productId}
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-slate-400 mt-0.5 truncate">
                            {product.category} · {product.groups.length} gói · {product.totalVariants} mốc
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Col 2: Orders */}
                    <td
                      className={`py-3 px-1.5 border-y text-center whitespace-nowrap transition-colors ${cellBase}`}
                    >
                      {renderOrderBadge(product.totalOrders)}
                    </td>

                    {/* Col 3: Min CTV Price */}
                    <td
                      className={`py-3 px-2 border-y text-right font-mono font-semibold text-emerald-400 whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                    >
                      {product.minCtvPrice > 0 ? (
                        <>
                          <span className="text-slate-500 font-sans font-normal text-[10px] mr-0.5">Từ</span>
                          {formatCurrency(product.minCtvPrice)}
                        </>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>

                    {/* Col 4: Min Retail Price */}
                    <td
                      className={`py-3 px-2 border-y text-right font-mono font-bold text-sky-300 whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                    >
                      {product.minRetailPrice > 0 ? (
                        <>
                          <span className="text-slate-500 font-sans font-normal text-[10px] mr-0.5">Từ</span>
                          {formatCurrency(product.minRetailPrice)}
                        </>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>

                    {/* Col 5: Min Student Price */}
                    <td
                      className={`py-3 px-2 border-y text-right font-mono font-semibold text-amber-300 whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                    >
                      {product.minStudentPrice > 0 ? (
                        <>
                          <span className="text-slate-500 font-sans font-normal text-[10px] mr-0.5">Từ</span>
                          {formatCurrency(product.minStudentPrice)}
                        </>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>

                    {/* Col 6: Min Promo Price */}
                    <td
                      className={`py-3 px-2 border-y text-right font-mono font-semibold text-rose-300 whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                    >
                      {product.minPromoPrice > 0 ? (
                        <>
                          <span className="text-slate-500 font-sans font-normal text-[10px] mr-0.5">Từ</span>
                          {formatCurrency(product.minPromoPrice)}
                        </>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>

                    {/* Col 7: USDT Price (quy đổi từ Giá bán lẻ) */}
                    <td
                      className={`py-3 px-2 border-y text-right font-mono font-bold text-yellow-300 whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                      title={`Quy đổi từ Giá bán lẻ (${formatCurrency(product.minRetailPrice)})`}
                    >
                      {product.minRetailPrice > 0 ? (
                        <>
                          <span className="text-slate-500 font-sans font-normal text-[10px] mr-0.5">Từ</span>
                          {formatUsdtFromRetail(product.minRetailPrice)}
                        </>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>

                    {/* Col 8: Margin */}
                    <td className={`py-3 px-1.5 border-y text-center transition-colors ${cellBase}`}>
                      {renderMarginBlock(
                        product.minMarginPct,
                        product.maxMarginPct,
                        product.minProfitAmount,
                        product.maxProfitAmount
                      )}
                    </td>

                    {/* Col 9: Active Count */}
                    <td
                      className={`py-3 px-2 rounded-r-xl border-y border-r text-center whitespace-nowrap transition-colors ${cellBase}`}
                    >
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-bold border tabular-nums ${
                          allProductActive
                            ? "text-emerald-300 bg-emerald-500/12 border-emerald-400/30"
                            : product.activeCount > 0
                              ? "text-amber-300 bg-amber-500/12 border-amber-400/30"
                              : "text-slate-400 bg-[#0B1324] border-slate-700/80"
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>
                          {product.activeCount}/{product.totalVariants}
                        </span>
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
