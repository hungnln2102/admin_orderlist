import React, { useState, useEffect } from "react";
import { X, Eye, Calendar, User, DollarSign, Clock, ShoppingBag, QrCode, Copy, Check, CreditCard, FileText, Coins, Loader2 } from "lucide-react";
import { useNotification } from "@/shared/context/NotificationContext";
import {
  Order,
  CatalogProduct,
  calculateRemainingDays,
  calculateImportRemainingValue,
  formatDateDisplay,
  getDisplayProductName,
  isPurchaseOrder,
} from "../types";
import { renderStatusBadge } from "./StatusBadge";
import { ORDER_STATUS } from "../constants/orderStatus";
import { getOrderPrefixConfig, ORDER_PREFIX } from "../constants/orderPrefix";

interface OrderDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: Order | null;
  productsCatalog: CatalogProduct[];
  onOrderUpdated?: () => void;
}

export const OrderDetailModal: React.FC<OrderDetailModalProps> = ({
  isOpen,
  onClose,
  order,
  productsCatalog,
  onOrderUpdated,
}) => {
  const notify = useNotification();
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [failedQr, setFailedQr] = useState<{ primary: string; fallbackFailed: boolean } | null>(null);
  const [quotingUsdt, setQuotingUsdt] = useState(false);
  const [usdtQuote, setUsdtQuote] = useState<{
    usdtAmount: number;
    exchangeRate: number;
    rateSource?: string;
    wallet?: { address: string; network: string; label?: string } | null;
  } | null>(null);

  useEffect(() => {
    if (!order) {
      setUsdtQuote(null);
      return;
    }
    if (order.usdt_amount_usd && Number(order.usdt_amount_usd) > 0) {
      setUsdtQuote({
        usdtAmount: Number(order.usdt_amount_usd),
        exchangeRate: Number(order.usdt_exchange_rate || 0),
        wallet: null,
      });
    } else {
      setUsdtQuote(null);
    }
  }, [order?.id, order?.usdt_amount_usd, order?.usdt_exchange_rate]);

  if (!isOpen || !order) return null;

  const handleGenerateUsdtQuote = async () => {
    if (!order?.id || order.has_partial_payment || quotingUsdt) return;
    setQuotingUsdt(true);
    try {
      const res = await fetch(`/api/orders/${order.id}/usdt-quote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh: true }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error || "Không thể quy đổi USDT cho đơn hàng.");
      }
      setUsdtQuote({
        usdtAmount: Number(body.data.usdtAmount),
        exchangeRate: Number(body.data.exchangeRate),
        rateSource: body.data.rateSource,
        wallet: body.data.wallet || null,
      });
      notify.success(`Đã tạo số USDT định danh: ${body.data.usdtAmount} USDT`);
      onOrderUpdated?.();
    } catch (err: any) {
      notify.error(err?.message || "Lỗi quy đổi USDT.");
    } finally {
      setQuotingUsdt(false);
    }
  };

  const isPurchase = isPurchaseOrder(order);
  const prefixConfig = getOrderPrefixConfig(isPurchase ? ORDER_PREFIX.MAVN : order.id_order);
  const displayProduct = getDisplayProductName(order.id_product, productsCatalog, order.variant_name || order.display_name, order.display_name, order);
  const remainingDays = calculateRemainingDays(order);

  const isPaid = order.status === ORDER_STATUS.PAID;
  const isCanceled = order.status === ORDER_STATUS.CANCELED;

  const handleCopy = (text: string, field: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleCopyQrImage = async (url: string) => {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Không tải được ảnh QR.");
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({ [blob.type]: blob })
      ]);
      setCopiedField(url);
      setTimeout(() => setCopiedField(null), 2000);
    } catch (err) {
      try {
        await navigator.clipboard.writeText(url);
        setCopiedField(url);
        setTimeout(() => setCopiedField(null), 2000);
      } catch (e) {
        console.error("Copy QR failed:", e);
      }
    }
  };

  const isPartial = !isPurchase && !isPaid && !isCanceled && order.has_partial_payment;
  const amountToPay = isPartial ? Number(order.remaining_amount)
    : order.bank_info?.type === "supplier" ? Number(order.cost || order.price || 0)
    : Number(order.remaining_amount ?? order.price ?? 0);
  const fallbackAccName = order.bank_info?.account_holder ? `&accountName=${encodeURIComponent(order.bank_info.account_holder)}` : "";
  const bankBin = order.bank_info?.bank_bin?.trim() || (isPartial ? "" : "970422");
  const bankAcc = order.bank_info?.account_number?.trim() || (isPartial ? "" : "0378304963");
  const canShowQr = !order.is_variant_inactive && order.remaining_amount !== 0 && (!isPartial || (
    order.bank_info?.type === "shop" && bankBin && bankAcc && order.id_order &&
    Number.isSafeInteger(amountToPay) && amountToPay > 0
  ));
  const transferNote = isPartial ? encodeURIComponent(order.id_order) : "";
  const generatedQr = `https://img.vietqr.io/image/${bankBin}-${bankAcc}-compact2.png?amount=${amountToPay}${fallbackAccName}${transferNote ? `&addInfo=${transferNote}` : ""}`;
  const vietQrUrl = !canShowQr ? null : (isPartial ? generatedQr : order.vietqr_url || (order.id_order ? generatedQr : null));
  const sepayFallbackUrl = `https://qr.sepay.vn/img?acc=${bankAcc}&bank=${bankBin}&amount=${amountToPay}&template=compact${transferNote ? `&des=${transferNote}` : ""}`;
  const qrUrl = failedQr?.primary === vietQrUrl ? (failedQr.fallbackFailed ? null : sepayFallbackUrl) : vietQrUrl;
  const fmt = (v: number) => new Intl.NumberFormat("vi-VN").format(v);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-[#0a1225] border border-slate-700/50 w-full max-w-[880px] rounded-2xl shadow-2xl shadow-black/40 overflow-hidden flex flex-col max-h-[92vh]">

        {/* ── Header ── */}
        <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between bg-gradient-to-r from-slate-900/80 to-[#0a1225]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 flex items-center justify-center bg-cyan-500/10 text-cyan-400 rounded-xl border border-cyan-500/20">
              <Eye className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white tracking-wide">Chi Tiết Đơn Hàng</h3>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${prefixConfig.badgeBg} ${prefixConfig.badgeText} ${prefixConfig.badgeBorder} font-mono`}
                >
                  #{order.id_order}
                </span>
              </div>
              <p className="text-[10px] text-slate-500 mt-0.5">Thông tin khách hàng, sản phẩm, tài chính & thanh toán</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ── Body (2 Columns Side-by-Side) ── */}
        <div className="px-5 py-4 overflow-y-auto custom-scrollbar text-xs">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start min-w-0">
            
            {/* ─ Left Column: Order Form Details ─ */}
            <div className="md:col-span-7 space-y-3 min-w-0">
              {/* Product Title Banner */}
              {displayProduct && (
                <div className="bg-slate-900/60 px-4 py-2.5 rounded-xl border border-slate-800/80 flex items-center justify-between min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShoppingBag className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span className="text-[10px] text-slate-400 uppercase tracking-widest font-bold shrink-0">Sản Phẩm:</span>
                    <span className="text-cyan-300 font-bold text-[13px] truncate" title={displayProduct}>{displayProduct}</span>
                  </div>
                </div>
              )}

              {/* Customer + Product Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                {/* Customer */}
                <div className="bg-slate-900/40 px-4 py-3 rounded-xl border border-slate-800/60 space-y-2 min-w-0 overflow-hidden">
                  <div className="font-bold text-cyan-400 text-[10px] uppercase tracking-widest flex items-center gap-1.5">
                    <User className="w-3 h-3" /> Khách Hàng
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="text-white font-bold text-[13px] break-words">{order.customer || "Khách Vãng Lai"}</div>
                    <div className="text-slate-400 text-[11px] break-all">{order.contact || "Chưa có liên hệ"}</div>
                  </div>
                </div>

                {/* Product Info & Slot */}
                <div className="bg-slate-900/40 px-4 py-3 rounded-xl border border-slate-800/60 space-y-2 min-w-0 overflow-hidden">
                  <div className="font-bold text-cyan-400 text-[10px] uppercase tracking-widest flex items-center gap-1.5">
                    <ShoppingBag className="w-3 h-3" /> Thông Tin Sản Phẩm
                  </div>
                  <div className="space-y-1 min-w-0">
                    {order.information_order ? (
                      <div className="text-cyan-300 font-bold text-[13px] leading-tight break-all">{order.information_order}</div>
                    ) : (
                      <div className="text-slate-500 text-[11px]">—</div>
                    )}
                    {order.slot && (
                      <div className="inline-flex items-center gap-1 mt-1 max-w-full">
                        <span className="text-[9px] text-slate-500 shrink-0">Slot:</span>
                        <span className="font-mono text-cyan-400 text-[10px] font-bold bg-cyan-500/10 border border-cyan-500/15 px-1.5 py-0.5 rounded truncate max-w-full" title={order.slot}>
                          {order.slot}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Status & Dates */}
              <div className="bg-slate-900/40 px-4 py-3 rounded-xl border border-slate-800/60 space-y-2.5">
                <div className="font-bold text-cyan-400 text-[10px] uppercase tracking-widest flex items-center gap-1.5">
                  <Calendar className="w-3 h-3" /> Trạng Thái & Thời Hạn
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="inline-block">{renderStatusBadge(order.status, order.has_partial_payment)}</div>
                  <div className="text-slate-400 text-[11px]">
                    Thời hạn: <span className="text-white font-bold">{order.days || 365} ngày</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-slate-950/40 px-3 py-2 rounded-lg border border-slate-800/40">
                    <div className="text-[9px] text-slate-500 uppercase tracking-wider">Ngày Đặt</div>
                    <div className="font-bold text-white text-[11px] mt-0.5">{formatDateDisplay(order.order_date || order.created_at)}</div>
                  </div>
                  <div className="bg-slate-950/40 px-3 py-2 rounded-lg border border-slate-800/40">
                    <div className="text-[9px] text-slate-500 uppercase tracking-wider">Hết Hạn</div>
                    <div className="font-bold text-amber-400 text-[11px] mt-0.5">{formatDateDisplay(order.expired_at)}</div>
                  </div>
                </div>
                {remainingDays !== 0 && (
                  <div
                    className={`px-3 py-2 rounded-lg border text-[11px] font-bold flex items-center gap-2 ${
                      remainingDays > 0
                        ? "bg-amber-500/8 border-amber-500/15 text-amber-300"
                        : "bg-rose-500/8 border-rose-500/15 text-rose-300"
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {remainingDays > 0
                        ? `Còn ${remainingDays} ngày sử dụng`
                        : `Quá hạn ${Math.abs(remainingDays)} ngày`}
                    </span>
                  </div>
                )}
              </div>

              {/* Note */}
              {order.note && (
                <div className="bg-slate-900/40 px-4 py-3 rounded-xl border border-slate-800/60 space-y-1.5">
                  <div className="font-bold text-slate-400 text-[10px] uppercase tracking-widest flex items-center gap-1.5">
                    <FileText className="w-3 h-3" /> Ghi Chú
                  </div>
                  <p className="text-slate-300 text-[11px] whitespace-pre-wrap leading-relaxed">{order.note}</p>
                </div>
              )}
            </div>

            {/* ─ Right Column: VietQR Payment Code & Status Panel ─ */}
            <div className="md:col-span-5 h-full flex flex-col gap-3">
              {isPartial && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-950/10 p-4 text-xs text-slate-300 space-y-3">
                  <h4 className="font-bold text-amber-300">Đã thanh toán một phần</h4>
                  <dl className="space-y-2">
                    <div className="flex justify-between gap-2"><dt>Giá đơn</dt><dd className="font-mono">{fmt(Number(order.payment_price))} ₫</dd></div>
                    <div className="flex justify-between gap-2"><dt>Đã thanh toán</dt><dd className="font-mono text-emerald-300">{fmt(Number(order.paid_amount))} ₫</dd></div>
                    <div className="flex justify-between gap-2"><dt>Còn thiếu</dt><dd className="font-mono font-bold text-amber-300">{Number.isSafeInteger(amountToPay) ? `${fmt(amountToPay)} ₫` : "Chưa xác định"}</dd></div>
                  </dl>
                  <p className="leading-relaxed">Khi khách chuyển thêm tiền, vào mục Biên lai và phân bổ giao dịch mới cho đơn #{order.id_order}.</p>
                </div>
              )}
              {isPurchase ? (
                <div className="rounded-xl border border-slate-800/60 bg-slate-900/40 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
                    <span>Giá nhập</span>
                    <span className="font-bold font-mono text-purple-300">{fmt(Number(order.cost || 0))} ₫</span>
                  </div>
                  <div className="flex items-center justify-between gap-3 text-xs text-slate-400">
                    <span>Giá trị còn lại</span>
                    <span className="font-bold font-mono text-cyan-300">{fmt(calculateImportRemainingValue(order))} ₫</span>
                  </div>
                </div>
              ) : isPaid ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-center space-y-2 h-full flex flex-col items-center justify-center">
                  <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                    <Check className="w-6 h-6" />
                  </div>
                  <div className="text-emerald-400 font-bold text-sm">Thanh toán thành công</div>
                  {Number(order.suffix_waived_amount) > 0 && (
                    <p className="text-xs text-slate-300">Đã thu {fmt(Number(order.paid_amount))} ₫, miễn hậu tố {fmt(Number(order.suffix_waived_amount))} ₫.</p>
                  )}
                  <p className="text-xs text-slate-400">Đơn hàng đã hoàn tất thanh toán. Không cần quét QR thu tiền.</p>
                </div>
              ) : isCanceled ? (
                <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-4 text-center space-y-2 h-full flex flex-col items-center justify-center">
                  <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
                    <X className="w-6 h-6" />
                  </div>
                  <div className="text-rose-400 font-bold text-sm">Đơn hàng đã hoàn</div>
                  <p className="text-xs text-slate-400">Đơn hàng này đã được chuyển sang luồng hoàn tiền.</p>
                </div>
              ) : order.is_variant_inactive ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-center space-y-2 h-full flex flex-col items-center justify-center">
                  <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                    <X className="w-6 h-6" />
                  </div>
                  <div className="text-amber-400 font-bold text-sm">Sản phẩm ngưng hoạt động</div>
                  <p className="text-xs text-slate-400">Sản phẩm này hiện đang tạm ngưng kinh doanh trong Catalog. Không khả dụng mã QR thanh toán.</p>
                </div>
              ) : vietQrUrl ? (
                <div className="rounded-xl border border-cyan-500/20 bg-gradient-to-br from-cyan-950/30 to-slate-900/50 overflow-hidden h-full flex flex-col justify-between">
                  <div className="px-4 py-2.5 border-b border-cyan-500/10 flex items-center justify-between">
                    <div className="font-bold text-cyan-400 text-[10px] uppercase tracking-widest flex items-center gap-1.5">
                      <QrCode className="w-3.5 h-3.5" /> Mã QR Thanh Toán (VietQR)
                    </div>
                    <span className="text-[9px] font-semibold bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 px-2 py-0.5 rounded-full">
                      {order.bank_info?.type === "supplier" ? "Thanh toán NCC" : "Khách quét CK"}
                    </span>
                  </div>
                  <div className="p-4 flex-1 flex flex-col items-center justify-center gap-3">
                    {qrUrl ? <>
                    <div className="p-2 bg-white rounded-xl shadow-lg shadow-black/40 border border-slate-700/50">
                      <img
                        key={qrUrl}
                        src={qrUrl}
                        alt={`QR #${order.id_order}`}
                        className="w-[190px] h-[190px] object-contain rounded-lg"
                        onError={() => setFailedQr({ primary: vietQrUrl, fallbackFailed: qrUrl === sepayFallbackUrl })}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyQrImage(qrUrl)}
                      className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-cyan-400 border border-cyan-500/30 hover:border-cyan-400/50 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md active:scale-95"
                    >
                      {copiedField === qrUrl ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-400" />
                          <span className="text-emerald-400">Đã sao chép QR!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4 text-cyan-400" />
                          <span>Sao chép Ảnh QR</span>
                        </>
                      )}
                    </button>
                    </> : (
                      <div className="text-xs text-slate-300">
                        <span role="status">Không tải được ảnh QR.</span>
                        <button type="button" onClick={() => setFailedQr(null)} className="ml-2 p-1 font-bold text-cyan-300 underline">Thử lại</button>
                      </div>
                    )}

                    {/* binance_Provider USDT Payment Box */}
                    {!isPartial && <div className="w-full pt-2 border-t border-cyan-500/15 space-y-2">
                      <button
                        type="button"
                        onClick={handleGenerateUsdtQuote}
                        disabled={quotingUsdt}
                        className="w-full py-2 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {quotingUsdt ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Coins className="w-3.5 h-3.5" />
                        )}
                        <span>{usdtQuote ? "Cập nhật báo giá USDT (binance_Provider)" : "Quy đổi thanh toán USDT (binance_Provider)"}</span>
                      </button>

                      {usdtQuote && (
                        <div className="p-2.5 rounded-xl bg-slate-950/80 border border-amber-500/25 space-y-1.5 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-400">Số USDT chuyển đúng:</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(String(usdtQuote.usdtAmount), "usdt_amount")}
                              className="inline-flex items-center gap-1 font-mono font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
                              title="Sao chép số USDT"
                            >
                              <span>{usdtQuote.usdtAmount} USDT</span>
                              {copiedField === "usdt_amount" ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </div>
                          {usdtQuote.exchangeRate > 0 && (
                            <div className="flex items-center justify-between gap-2 text-slate-400">
                              <span>Tỷ giá áp dụng:</span>
                              <span className="font-mono text-slate-200">{fmt(usdtQuote.exchangeRate)} ₫/USDT</span>
                            </div>
                          )}
                          {usdtQuote.wallet?.address && (
                            <div className="pt-1 border-t border-slate-800 flex items-center justify-between gap-2">
                              <span className="text-slate-400 shrink-0">Ví ({usdtQuote.wallet.network}):</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(usdtQuote.wallet!.address, "usdt_wallet")}
                                className="inline-flex items-center gap-1 font-mono text-cyan-300 truncate max-w-[170px] cursor-pointer"
                                title={usdtQuote.wallet.address}
                              >
                                <span className="truncate">{usdtQuote.wallet.address}</span>
                                {copiedField === "usdt_wallet" ? <Check className="w-3 h-3 text-emerald-400 shrink-0" /> : <Copy className="w-3 h-3 shrink-0" />}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>}
                  </div>
                </div>
              ) : isPartial ? (
                <p role="status" className="rounded-xl border border-slate-700 p-3 text-xs text-slate-300">
                  Chưa đủ thông tin để tạo mã QR cho khoản còn thiếu.
                </p>
              ) : null}
            </div>

          </div>
        </div>

        {/* ── Footer ── */}
        <div className="px-5 py-3 border-t border-slate-800/60 flex justify-end bg-slate-900/40">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
