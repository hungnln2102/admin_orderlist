import React, { useState, useEffect } from "react";
import {
  X,
  Eye,
  Calendar,
  ShoppingBag,
  QrCode,
  Copy,
  Check,
  FileText,
  Coins,
  Loader2,
  Edit2,
  Trash2,
  KeyRound,
  Maximize2,
  Minimize2,
  Clock,
} from "lucide-react";
import { useNotification } from "@/shared/context/NotificationContext";
import { SlideOverDrawer } from "@/shared/components";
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
  onOpenEdit?: (order: Order) => void;
  onOpenDelete?: (order: Order) => void;
  onMarkPaid?: (order: Order) => void;
  onCompleteOrder?: (order: Order) => void;
  onPayWithCredit?: (order: Order) => void;
  onRenewOrder?: (order: Order) => void;
  onRecreateOrder?: (order: Order) => void;
  recreatingOrderId?: number | null;
  onIssueKey?: (order: Order) => void;
  issuingKeyOrderId?: number | null;
}

export const OrderDetailModal: React.FC<OrderDetailModalProps> = ({
  isOpen,
  onClose,
  order,
  productsCatalog,
  onOrderUpdated,
  onOpenEdit,
  onOpenDelete,
  onMarkPaid,
  onCompleteOrder,
  onPayWithCredit,
  onRenewOrder,
  onRecreateOrder,
  recreatingOrderId,
  onIssueKey,
  issuingKeyOrderId,
}) => {
  const notify = useNotification();
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [failedQr, setFailedQr] = useState<{ primary: string; fallbackFailed: boolean } | null>(null);
  const [qrExpanded, setQrExpanded] = useState(false);
  const [quotingUsdt, setQuotingUsdt] = useState(false);
  const [usdtQuote, setUsdtQuote] = useState<{
    usdtAmount: number;
    exchangeRate: number;
    rateSource?: string;
    wallet?: { address: string; network: string; label?: string } | null;
  } | null>(null);

  useEffect(() => {
    setQrExpanded(false);
    setFailedQr(null);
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
  const displayProduct = getDisplayProductName(
    order.id_product,
    productsCatalog,
    order.variant_name || order.display_name,
    order.display_name,
    order
  );
  const remainingDays = calculateRemainingDays(order);
  const totalDays = Number(order.days || 365);
  const remainingPct = totalDays > 0 ? Math.max(0, Math.min(100, Math.round((remainingDays / totalDays) * 100))) : 0;

  const isPaid = order.status === ORDER_STATUS.PAID;
  const isCanceled = order.status === ORDER_STATUS.CANCELED;
  const isExpired =
    (order.status === ORDER_STATUS.EXPIRED ||
      order.status === "EXPIRED" ||
      order.status === "Hết Hạn") &&
    !isPaid &&
    !isCanceled;
  const isRenewRequired = order.status === ORDER_STATUS.RENEW_REQUIRED;
  const isProcessing = order.status === ORDER_STATUS.PROCESSING;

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
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      setCopiedField(url);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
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
  const amountToPay = isPartial
    ? Number(order.remaining_amount)
    : order.bank_info?.type === "supplier"
      ? Number(order.cost || order.price || 0)
      : Number(order.remaining_amount ?? order.price ?? 0);
  const fallbackAccName = order.bank_info?.account_holder
    ? `&accountName=${encodeURIComponent(order.bank_info.account_holder)}`
    : "";
  const bankBin = order.bank_info?.bank_bin?.trim() || (isPartial ? "" : "970422");
  const bankAcc = order.bank_info?.account_number?.trim() || (isPartial ? "" : "0378304963");
  const canShowQr =
    !order.is_variant_inactive &&
    order.remaining_amount !== 0 &&
    (!isPartial ||
      (order.bank_info?.type === "shop" &&
        bankBin &&
        bankAcc &&
        order.id_order &&
        Number.isSafeInteger(amountToPay) &&
        amountToPay > 0));
  const transferNote = isPartial ? encodeURIComponent(order.id_order) : "";
  const generatedQr = `https://img.vietqr.io/image/${bankBin}-${bankAcc}-compact2.png?amount=${amountToPay}${fallbackAccName}${transferNote ? `&addInfo=${transferNote}` : ""}`;
  const vietQrUrl = !canShowQr
    ? null
    : isPartial
      ? generatedQr
      : order.vietqr_url || (order.id_order ? generatedQr : null);
  const sepayFallbackUrl = `https://qr.sepay.vn/img?acc=${bankAcc}&bank=${bankBin}&amount=${amountToPay}&template=compact${transferNote ? `&des=${transferNote}` : ""}`;
  const qrUrl = failedQr?.primary === vietQrUrl ? (failedQr.fallbackFailed ? null : sepayFallbackUrl) : vietQrUrl;
  const fmt = (v: number) => new Intl.NumberFormat("vi-VN").format(v);

  const salePrice = Number(order.price || 0);
  const costPrice = Number(order.cost || 0);
  const profit = salePrice - costPrice;

  const renderSmartFooter = () => {
    if (isExpired && !order.active_duplicate_order_code && onRecreateOrder) {
      return (
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-medium cursor-pointer"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={recreatingOrderId === order.id}
            onClick={() => onRecreateOrder(order)}
            className="btn-3d-primary flex-1 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {recreatingOrderId === order.id ? "Đang tạo lại..." : "Tạo lại đơn"}
          </button>
        </>
      );
    }

    if (isRenewRequired && onRenewOrder) {
      return (
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-medium cursor-pointer"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={() => onRenewOrder(order)}
            className="flex-1 px-4 py-2 rounded-xl text-xs font-bold text-amber-950 cursor-pointer transition-transform active:translate-y-0.5"
            style={{
              background: "linear-gradient(145deg, #FBBF24 0%, #D97706 100%)",
              boxShadow: "inset 0 1px 0 rgba(255,255,255,0.4), 0 3px 0 #92400E",
            }}
          >
            Gia hạn ngay
          </button>
        </>
      );
    }

    if (!isPurchase && isProcessing && onCompleteOrder) {
      return (
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-medium cursor-pointer"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={() => onCompleteOrder(order)}
            className="flex-1 px-4 py-2 rounded-xl text-xs font-bold text-emerald-950 cursor-pointer transition-transform active:translate-y-0.5"
            style={{
              background: "linear-gradient(145deg, #34D399 0%, #059669 100%)",
              boxShadow: "inset 0 1px 0 rgba(255,255,255,0.4), 0 3px 0 #065F46",
            }}
          >
            Hoàn thành đơn
          </button>
        </>
      );
    }

    if (!isPurchase && !isPaid && !isCanceled && !order.has_partial_payment && (onPayWithCredit || onMarkPaid)) {
      return (
        <>
          {onPayWithCredit && (
            <button
              type="button"
              onClick={() => onPayWithCredit(order)}
              className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-sky-500/20 text-sky-300 border border-sky-400/25 text-xs font-semibold cursor-pointer"
            >
              TT Credit
            </button>
          )}
          {onMarkPaid && (
            <button
              type="button"
              onClick={() => onMarkPaid(order)}
              className="btn-3d-primary flex-1 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              Xác nhận Thanh Toán
            </button>
          )}
        </>
      );
    }

    return (
      <button
        type="button"
        onClick={onClose}
        className="w-full py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-semibold cursor-pointer"
      >
        Đóng
      </button>
    );
  };

  return (
    <SlideOverDrawer
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      icon={
        <div
          className="icon-3d-pedestal w-9 h-9 rounded-xl text-white"
          style={
            {
              background: "linear-gradient(145deg, #38BDF8 0%, #0284C7 55%, #1D4ED8 100%)",
              "--ic-lip": "#1E3A8A",
              "--ic-shadow": "rgba(14, 165, 233, 0.42)",
            } as React.CSSProperties
          }
        >
          <Eye className="w-4 h-4" />
        </div>
      }
      title={
        <>
          <span className="font-mono text-sky-300">#{order.id_order}</span>
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${prefixConfig.badgeBg} ${prefixConfig.badgeText} ${prefixConfig.badgeBorder} font-mono`}
          >
            {prefixConfig.shortLabel}
          </span>
        </>
      }
      subtitle={displayProduct || "Chi tiết đơn hàng"}
      headerActions={
        <>
          {onOpenEdit && !isExpired && !isCanceled && (
            <button
              type="button"
              onClick={() => onOpenEdit(order)}
              title="Chỉnh sửa đơn hàng"
              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-sky-500/20 text-slate-300 hover:text-sky-300 transition-colors cursor-pointer"
            >
              <Edit2 className="w-3.5 h-3.5" />
            </button>
          )}
          {onOpenDelete && !isExpired && !isCanceled && (
            <button
              type="button"
              onClick={() => onOpenDelete(order)}
              title="Xóa / Hủy đơn"
              className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </>
      }
      footer={renderSmartFooter()}
    >
      {/* ── Block 1: Thanh toán, VietQR (bấm phóng to 1 chạm) & USDT ── */}
      <div className="sub-block-3d rounded-[14px] p-3.5 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
          <div className="flex items-center gap-2">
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
              <QrCode className="w-3.5 h-3.5" />
            </span>
            <span className="font-bold text-white">1. Thanh toán, VietQR & USDT</span>
          </div>
          {!isPurchase && salePrice > 0 && (
            <span className="text-[11px] font-bold text-emerald-300 tabular-nums">
              Lãi {profit >= 0 ? "+" : ""}{fmt(profit)} ₫
            </span>
          )}
        </div>

        {/* Partial Payment Notice */}
        {isPartial && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-slate-200 space-y-2">
            <div className="font-bold text-amber-300">Đã thanh toán một phần</div>
            <dl className="space-y-1 tabular-nums text-[11px]">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Giá đơn</dt>
                <dd className="font-mono">{fmt(Number(order.payment_price))} ₫</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Đã thanh toán</dt>
                <dd className="font-mono text-emerald-300">{fmt(Number(order.paid_amount))} ₫</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Còn thiếu</dt>
                <dd className="font-mono font-bold text-amber-300">
                  {Number.isSafeInteger(amountToPay) ? `${fmt(amountToPay)} ₫` : "Chưa xác định"}
                </dd>
              </div>
            </dl>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Khi khách chuyển thêm tiền, vào mục Biên lai và phân bổ giao dịch mới cho đơn #{order.id_order}.
            </p>
          </div>
        )}

        {/* Purchase Order Money Summary */}
        {isPurchase ? (
          <div className="grid grid-cols-2 gap-2 tabular-nums">
            <div className="p-2.5 rounded-xl bg-black/30 border border-white/[0.06]">
              <div className="text-[10px] text-slate-400">Giá nhập</div>
              <div className="font-bold font-mono text-sky-200 mt-0.5">{fmt(costPrice)} ₫</div>
            </div>
            <div className="p-2.5 rounded-xl bg-black/30 border border-white/[0.06]">
              <div className="text-[10px] text-slate-400">Giá trị còn lại</div>
              <div className="font-bold font-mono text-emerald-300 mt-0.5">
                {fmt(calculateImportRemainingValue(order))} ₫
              </div>
            </div>
          </div>
        ) : isPaid ? (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Check className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="text-emerald-300 font-bold text-xs">Thanh toán thành công</div>
              <div className="text-[11px] text-slate-300 tabular-nums">
                Giá bán: <strong className="text-white">{fmt(salePrice)} ₫</strong> · Giá vốn: {fmt(costPrice)} ₫
              </div>
              {Number(order.suffix_waived_amount) > 0 && (
                <p className="text-[11px] text-slate-400">
                  Đã thu {fmt(Number(order.paid_amount))} ₫, miễn hậu tố {fmt(Number(order.suffix_waived_amount))} ₫.
                </p>
              )}
            </div>
          </div>
        ) : isCanceled ? (
          <div className="rounded-xl border border-rose-500/25 bg-rose-950/20 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
              <X className="w-5 h-5" />
            </div>
            <div>
              <div className="text-rose-300 font-bold text-xs">Đơn hàng đã hoàn</div>
              <p className="text-[11px] text-slate-400">Đơn hàng này đã được chuyển sang luồng hoàn tiền.</p>
            </div>
          </div>
        ) : order.is_variant_inactive ? (
          <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <X className="w-5 h-5" />
            </div>
            <div>
              <div className="text-amber-300 font-bold text-xs">Sản phẩm ngưng hoạt động</div>
              <p className="text-[11px] text-slate-400">
                Sản phẩm đang tạm ngưng kinh doanh trong Catalog. Không khả dụng mã QR thanh toán.
              </p>
            </div>
          </div>
        ) : vietQrUrl ? (
          <div className="space-y-3">
            {qrExpanded && qrUrl ? (
              /* Expanded Big QR Mode (220px centered) */
              <div className="flex flex-col items-center gap-2.5 py-1">
                <div
                  onClick={() => setQrExpanded(false)}
                  title="Bấm để thu gọn mã QR"
                  className="p-2.5 bg-white rounded-2xl shadow-xl cursor-pointer flex flex-col items-center gap-1"
                >
                  <img
                    key={qrUrl}
                    src={qrUrl}
                    alt={`QR #${order.id_order}`}
                    className="w-[216px] h-[216px] object-contain rounded-lg"
                    onError={() =>
                      setFailedQr({ primary: vietQrUrl, fallbackFailed: qrUrl === sepayFallbackUrl })
                    }
                  />
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700">
                    <Minimize2 className="w-3 h-3" /> Bấm để thu gọn
                  </span>
                </div>
                <div className="w-full grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyQrImage(qrUrl)}
                    className="py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedField === qrUrl ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-300">Đã chép QR</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Sao chép QR</span>
                      </>
                    )}
                  </button>
                  {!isPartial && (
                    <button
                      type="button"
                      onClick={handleGenerateUsdtQuote}
                      disabled={quotingUsdt}
                      className="py-2 rounded-xl bg-amber-500/12 hover:bg-amber-500/22 border border-amber-400/30 text-amber-300 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {quotingUsdt ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Coins className="w-3.5 h-3.5" />}
                      <span>{usdtQuote ? "Cập nhật USDT" : "Quy đổi USDT"}</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* Compact Side-by-Side QR (Click QR to zoom 216px!) */
              <div className="flex items-stretch gap-3">
                {qrUrl ? (
                  <div
                    onClick={() => setQrExpanded(true)}
                    title="Bấm vào mã QR để phóng to"
                    className="w-[126px] shrink-0 p-2 bg-white rounded-xl shadow-lg flex flex-col items-center justify-between cursor-pointer hover:scale-[1.02] transition-transform"
                  >
                    <img
                      key={qrUrl}
                      src={qrUrl}
                      alt={`QR #${order.id_order}`}
                      className="w-[106px] h-[106px] object-contain rounded"
                      onError={() =>
                        setFailedQr({ primary: vietQrUrl, fallbackFailed: qrUrl === sepayFallbackUrl })
                      }
                    />
                    <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-sky-700 mt-1">
                      <Maximize2 className="w-2.5 h-2.5" /> Phóng to QR
                    </span>
                  </div>
                ) : (
                  <div className="w-[126px] shrink-0 p-3 rounded-xl bg-black/30 border border-white/[0.08] flex flex-col items-center justify-center text-center text-[11px] text-slate-300 gap-1">
                    <span role="status">Lỗi tải QR</span>
                    <button
                      type="button"
                      onClick={() => setFailedQr(null)}
                      className="text-sky-300 underline font-semibold cursor-pointer"
                    >
                      Thử lại
                    </button>
                  </div>
                )}

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                  <div className="grid grid-cols-2 gap-1.5 tabular-nums">
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.06]">
                      <div className="text-[10px] text-slate-400">Giá bán</div>
                      <div className="font-bold text-white mt-0.5">{fmt(salePrice)} ₫</div>
                    </div>
                    <div className="p-2 rounded-lg bg-black/30 border border-white/[0.06]">
                      <div className="text-[10px] text-slate-400">Giá nhập</div>
                      <div className="font-semibold text-slate-300 mt-0.5">{fmt(costPrice)} ₫</div>
                    </div>
                  </div>

                  <div className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06] flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-slate-400">
                      {order.bank_info?.type === "supplier" ? "Thanh toán NCC" : "USDT Quote"}
                    </span>
                    {usdtQuote ? (
                      <button
                        type="button"
                        onClick={() => handleCopy(String(usdtQuote.usdtAmount), "usdt_amount")}
                        className="inline-flex items-center gap-1 font-mono font-bold text-amber-300 cursor-pointer"
                      >
                        <span>{usdtQuote.usdtAmount} USDT</span>
                        {copiedField === "usdt_amount" ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    ) : (
                      <span className="text-slate-500">Chưa quy đổi</span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    {qrUrl && (
                      <button
                        type="button"
                        onClick={() => handleCopyQrImage(qrUrl)}
                        className="py-1.5 rounded-lg bg-white/[0.07] hover:bg-sky-500/20 text-sky-300 font-semibold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        {copiedField === qrUrl ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedField === qrUrl ? "Đã chép" : "Chép QR"}</span>
                      </button>
                    )}
                    {!isPartial && (
                      <button
                        type="button"
                        onClick={handleGenerateUsdtQuote}
                        disabled={quotingUsdt}
                        className="py-1.5 rounded-lg bg-white/[0.07] hover:bg-amber-500/20 text-amber-300 font-semibold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {quotingUsdt ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Coins className="w-3 h-3" />
                        )}
                        <span>Đổi USDT</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* USDT Exchange Details if available */}
            {usdtQuote && (usdtQuote.exchangeRate > 0 || usdtQuote.wallet?.address) && (
              <div className="p-2.5 rounded-xl bg-black/35 border border-amber-500/20 space-y-1 text-[11px] tabular-nums">
                {usdtQuote.exchangeRate > 0 && (
                  <div className="flex items-center justify-between gap-2 text-slate-400">
                    <span>Tỷ giá áp dụng:</span>
                    <span className="font-mono text-slate-200">{fmt(usdtQuote.exchangeRate)} ₫/USDT</span>
                  </div>
                )}
                {usdtQuote.wallet?.address && (
                  <div className="pt-1 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    <span className="text-slate-400 shrink-0">Ví ({usdtQuote.wallet.network}):</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(usdtQuote.wallet!.address, "usdt_wallet")}
                      className="inline-flex items-center gap-1 font-mono text-sky-300 truncate max-w-[200px] cursor-pointer"
                      title={usdtQuote.wallet.address}
                    >
                      <span className="truncate">{usdtQuote.wallet.address}</span>
                      {copiedField === "usdt_wallet" ? (
                        <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 shrink-0" />
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : isPartial ? (
          <p role="status" className="rounded-xl border border-white/10 p-3 text-xs text-slate-300">
            Chưa đủ thông tin để tạo mã QR cho khoản còn thiếu.
          </p>
        ) : null}
      </div>

      {/* ── Block 2: Sản phẩm, Tài khoản, Slot & Cấp Key ── */}
      <div className="sub-block-3d rounded-[14px] p-3.5 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
          <div className="flex items-center gap-2">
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
              <ShoppingBag className="w-3.5 h-3.5" />
            </span>
            <span className="font-bold text-white">2. Sản phẩm, Tài khoản & Slot</span>
          </div>
          {order.can_issue_key && onIssueKey && (
            <button
              type="button"
              disabled={issuingKeyOrderId === order.id}
              onClick={() => onIssueKey(order)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-semibold text-[11px] cursor-pointer disabled:opacity-50"
            >
              <KeyRound className="w-3 h-3" />
              <span>{issuingKeyOrderId === order.id ? "Đang cấp..." : "Cấp Key"}</span>
            </button>
          )}
        </div>

        {displayProduct && (
          <div className="text-sky-200 font-semibold text-xs">{displayProduct}</div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
          <div className="p-2.5 rounded-xl bg-black/30 border border-white/[0.06] space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-400">Thông tin tài khoản</span>
              {order.information_order && (
                <button
                  type="button"
                  onClick={() => handleCopy(order.information_order!, "info")}
                  className="text-sky-300 font-semibold cursor-pointer inline-flex items-center gap-1"
                >
                  {copiedField === "info" ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedField === "info" ? "Đã chép" : "Chép"}</span>
                </button>
              )}
            </div>
            <div className="font-mono text-white break-all">
              {order.information_order || "—"}
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-black/30 border border-sky-400/20 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-slate-400">Thông tin Slot</span>
              {order.slot && (
                <button
                  type="button"
                  onClick={() => handleCopy(order.slot!, "slot")}
                  className="text-sky-300 font-semibold cursor-pointer inline-flex items-center gap-1"
                >
                  {copiedField === "slot" ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedField === "slot" ? "Đã chép" : "Chép"}</span>
                </button>
              )}
            </div>
            <div className="font-mono text-sky-300 break-all">
              {order.slot || "—"}
            </div>
          </div>
        </div>
      </div>

      {/* ── Block 3: Khách hàng, Trạng thái, Thời hạn & Ghi chú ── */}
      <div className="sub-block-3d rounded-[14px] p-3.5 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
          <div className="flex items-center gap-2">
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
              <Calendar className="w-3.5 h-3.5" />
            </span>
            <span className="font-bold text-white">3. Khách hàng, Thời hạn & Ghi chú</span>
          </div>
          {renderStatusBadge(order.status, order.has_partial_payment)}
        </div>

        <div className="space-y-1.5 text-[11px]">
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Khách hàng</span>
            <span className="font-semibold text-white text-right break-words">
              {order.customer || "Khách Vãng Lai"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Liên hệ</span>
            <span className="text-slate-200 tabular-nums text-right break-all">
              {order.contact || "Chưa có liên hệ"}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Thời hạn ({totalDays} ngày)</span>
            <span className="tabular-nums font-mono text-sky-300 font-medium">
              {formatDateDisplay(order.order_date || order.created_at)} → {formatDateDisplay(order.expired_at)}
            </span>
          </div>
        </div>

        {remainingDays !== 0 && (
          <div className="space-y-1.5 pt-0.5">
            <div className="h-1.5 rounded-full bg-black/45 overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${remainingPct}%`,
                  background:
                    remainingDays > 0
                      ? "linear-gradient(145deg, #38BDF8 0%, #0284C7 55%, #1D4ED8 100%)"
                      : "#f43f5e",
                }}
              />
            </div>
            <div
              className={`text-[11px] font-semibold flex items-center gap-1.5 ${
                remainingDays > 0 ? "text-amber-300" : "text-rose-300"
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>
                {remainingDays > 0
                  ? `Còn ${remainingDays} ngày sử dụng`
                  : `Quá hạn ${Math.abs(remainingDays)} ngày`}
              </span>
            </div>
          </div>
        )}

        {order.note && (
          <div className="pt-2 border-t border-white/[0.06] space-y-1">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <FileText className="w-3 h-3" /> Ghi chú
            </div>
            <p className="text-[11px] text-slate-300 whitespace-pre-wrap leading-relaxed">
              {order.note}
            </p>
          </div>
        )}
      </div>
    </SlideOverDrawer>
  );
};
