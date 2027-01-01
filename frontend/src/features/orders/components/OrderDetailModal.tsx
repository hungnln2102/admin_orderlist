import React, { useState, useEffect } from "react";
import {
  X,
  Eye,
  Calendar,
  ShoppingBag,
  Copy,
  Check,
  FileText,
  Coins,
  Loader2,
  Edit2,
  Trash2,
  KeyRound,
  Clock,
} from "lucide-react";
import { useNotification } from "@/shared/context/NotificationContext";
import { SlideOverDrawer } from "@/shared/components";
import { UsdtPaymentQrCard, type UsdtWalletOption } from "./UsdtPaymentQrCard";
import {
  Order,
  CatalogProduct,
  CatalogSupplier,
  calculateRemainingDays,
  calculateRemainingValue,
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
  allSuppliersCatalog?: CatalogSupplier[];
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
  allSuppliersCatalog = [],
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
  const [quotingUsdt, setQuotingUsdt] = useState(false);
  const [usdtQuote, setUsdtQuote] = useState<{
    usdtAmount: number;
    exchangeRate: number;
    rateSource?: string;
    wallet?: { address: string; network: string; label?: string } | null;
  } | null>(null);
  const [usdtWallets, setUsdtWallets] = useState<UsdtWalletOption[]>([]);
  const [selectedUsdtWalletId, setSelectedUsdtWalletId] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    fetch("/api/wallets/usdt-wallets", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (cancelled) return;
        const rawList = Array.isArray(body?.items)
          ? body.items
          : Array.isArray(body?.data)
            ? body.data
            : Array.isArray(body)
              ? body
              : [];
        const expandedOptions: UsdtWalletOption[] = [];
        let syntheticId = 1;
        for (const w of rawList) {
          if (!w || w.isActive === false) continue;
          const entries =
            Array.isArray(w.networkAddresses) && w.networkAddresses.length > 0
              ? w.networkAddresses
              : w.walletAddress
                ? [{ network: w.network || "TRC20", address: w.walletAddress }]
                : [];
          for (const entry of entries) {
            const addr = String(entry?.address || "").trim();
            const net = String(entry?.network || "TRC20").trim().toUpperCase();
            if (!addr) continue;
            expandedOptions.push({
              id: Number(w.id) * 100 + syntheticId++,
              label: w.label || "",
              walletAddress: addr,
              network: net,
              isDefault: Boolean(w.isDefault),
              isActive: true,
            });
          }
        }
        setUsdtWallets(expandedOptions);
        setSelectedUsdtWalletId((prev) =>
          prev && expandedOptions.some((w) => w.id === prev)
            ? prev
            : expandedOptions[0]?.id ?? null
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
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

  if (!order) return null;

  const handleGenerateUsdtQuote = async () => {
    if (!order?.id || quotingUsdt) return;
    setQuotingUsdt(true);
    try {
      const res = await fetch(`/api/orders/${order.id}/usdt-quote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh: false }),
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

  const handleCopyQrImage = async (url: string, fallbackUrl?: string) => {
    const loadViaProxyOrDirect = async (targetUrl: string): Promise<Blob> => {
      const proxyUrl = `/api/orders/qr-image?url=${encodeURIComponent(targetUrl)}`;
      try {
        const proxyRes = await fetch(proxyUrl, { credentials: "same-origin" });
        if (proxyRes.ok) {
          const ct = proxyRes.headers.get("content-type") || "";
          if (ct.toLowerCase().startsWith("image/")) {
            return proxyRes.blob();
          }
        }
      } catch {
        // Fallback sang tải trực tiếp nếu proxy chưa sẵn sàng
      }
      const directRes = await fetch(targetUrl, { mode: "cors", cache: "no-store" });
      if (!directRes.ok) throw new Error("Không tải được ảnh QR.");
      return directRes.blob();
    };

    const fetchPngBlob = async (): Promise<Blob> => {
      let rawBlob: Blob;
      try {
        rawBlob = await loadViaProxyOrDirect(url);
      } catch (primaryErr) {
        if (fallbackUrl && fallbackUrl !== url) {
          rawBlob = await loadViaProxyOrDirect(fallbackUrl);
        } else {
          throw primaryErr;
        }
      }

      if (rawBlob.type === "image/png") return rawBlob;

      const objectUrl = URL.createObjectURL(rawBlob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = "anonymous";
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("Không thể đọc dữ liệu ảnh QR."));
          el.src = objectUrl;
        });

        const srcW = img.naturalWidth || 540;
        const srcH = img.naturalHeight || 640;
        const targetW = Math.max(srcW, 600);
        const targetH = Math.round(targetW * (srcH / srcW));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Trình duyệt không hỗ trợ Canvas 2D.");

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        return await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((png) => {
            if (png) resolve(png);
            else reject(new Error("Không thể chuyển đổi ảnh QR sang PNG."));
          }, "image/png");
        });
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    try {
      if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
        throw new Error("Trình duyệt không hỗ trợ sao chép hình ảnh vào Clipboard.");
      }
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": fetchPngBlob() }),
      ]);
      setCopiedField(url);
      notify.success("Đã sao chép hình ảnh QR!");
      setTimeout(() => setCopiedField(null), 2000);
    } catch (e: any) {
      console.error("Copy QR image failed:", e);
      notify.error(e?.message || "Không thể sao chép hình ảnh QR.");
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
  const generatedQr = `https://img.vietqr.io/image/${bankBin}-${bankAcc}-compact2.png?amount=${amountToPay}${fallbackAccName}`;
  const vietQrUrl = !canShowQr
    ? null
    : isPartial
      ? generatedQr
      : order.vietqr_url || (order.id_order ? generatedQr : null);
  const sepayFallbackUrl = `https://qr.sepay.vn/img?acc=${bankAcc}&bank=${bankBin}&amount=${amountToPay}&template=compact2`;
  const qrUrl = failedQr?.primary === vietQrUrl ? (failedQr.fallbackFailed ? null : sepayFallbackUrl) : vietQrUrl;
  const fmt = (v: number) => new Intl.NumberFormat("vi-VN").format(v);

  const salePrice = Number(order.price || 0);
  const costPrice = Number(order.cost || 0);
  const profit = salePrice - costPrice;
  const remainingValue = isPurchase ? calculateImportRemainingValue(order) : calculateRemainingValue(order);
  const rawWebhookAmount = order.webhook_amount ?? (order as any).latest_webhook_amount;
  const webhookAmount =
    rawWebhookAmount != null
      ? Number(rawWebhookAmount)
      : isPaid || Boolean(order.was_paid)
        ? salePrice
        : 0;
  const webhookDelta =
    order.remaining_amount != null
      ? -Number(order.remaining_amount)
      : order.batch_payment
        ? order.batch_payment.received - order.batch_payment.expected
        : Number(webhookAmount) - salePrice;

  const supplierName = (() => {
    if (order.supplier_name && order.supplier_name.trim()) return order.supplier_name;
    if (order.supply_id) {
      const found = allSuppliersCatalog.find(
        (s) => Number(s.id) === Number(order.supply_id) || (s.supplier_name || s.ncc_name) === String(order.supply_id)
      );
      if (found) return found.supplier_name || found.ncc_name || String(order.supply_id);
      return String(order.supply_id);
    }
    return isPurchase ? "Chưa xác định" : "Mavryk";
  })();

  const renderEditDeleteButtons = () => {
    if (isExpired || isCanceled) return null;
    if (!onOpenEdit && !onOpenDelete) return null;
    return (
      <div className="flex items-center gap-1.5 shrink-0">
        {onOpenEdit && (
          <button
            type="button"
            onClick={() => onOpenEdit(order)}
            title="Chỉnh sửa đơn hàng"
            aria-label="Chỉnh sửa đơn hàng"
            className="sub-block-3d px-2.5 py-2 rounded-xl text-slate-300 hover:text-amber-300 hover:border-amber-400/35 transition-colors cursor-pointer inline-flex items-center gap-1 text-xs font-semibold"
          >
            <Edit2 className="w-3.5 h-3.5" />
            <span>Sửa</span>
          </button>
        )}
        {onOpenDelete && (
          <button
            type="button"
            onClick={() => onOpenDelete(order)}
            title="Xóa / Hủy đơn"
            aria-label="Xóa / Hủy đơn"
            className="sub-block-3d px-2.5 py-2 rounded-xl text-slate-300 hover:text-rose-400 hover:border-rose-400/35 transition-colors cursor-pointer inline-flex items-center gap-1 text-xs font-semibold"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Xóa</span>
          </button>
        )}
      </div>
    );
  };

  const renderSmartFooter = () => {
    const editDelete = renderEditDeleteButtons();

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
          {editDelete}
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
          {editDelete}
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
          {editDelete}
          {onPayWithCredit && (
            <button
              type="button"
              onClick={() => onPayWithCredit(order)}
              className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-sky-500/20 text-sky-300 border border-sky-400/25 text-xs font-semibold cursor-pointer shrink-0"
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
      <>
        {editDelete}
        <button
          type="button"
          onClick={onClose}
          className="flex-1 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 text-xs font-semibold cursor-pointer"
        >
          Đóng
        </button>
      </>
    );
  };

  return (
    <SlideOverDrawer
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      hideCloseButton
      bodyClassName="p-3 space-y-2.5"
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
        !isPurchase && salePrice > 0 ? (
          <span
            className={`px-2.5 py-1 rounded-xl border text-xs font-bold font-mono tabular-nums ${
              profit >= 0
                ? "bg-emerald-500/12 border-emerald-500/30 text-emerald-300"
                : "bg-rose-500/12 border-rose-500/30 text-rose-300"
            }`}
          >
            Lãi {profit >= 0 ? "+" : ""}
            {fmt(profit)} ₫
          </span>
        ) : undefined
      }
      footer={renderSmartFooter()}
    >
      {/* ── Block 1: VietQR, USDT & Số liệu thanh toán ── */}
      <div className="sub-block-3d rounded-[14px] p-3 space-y-2 text-xs">

        {/* Partial Payment Notice (Compact 2-line) */}
        {isPartial && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-[11px] space-y-0.5 tabular-nums">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-amber-300">Đã thanh toán một phần</span>
              <span className="font-mono text-slate-300">
                Đã trả <strong className="text-emerald-300">{fmt(Number(order.paid_amount))} ₫</strong> / {fmt(Number(order.payment_price))} ₫
              </span>
            </div>
            <p className="text-[10.5px] text-slate-400">
              Khi khách chuyển thêm, vào mục Biên lai phân bổ giao dịch mới cho đơn #{order.id_order}.
            </p>
          </div>
        )}

        {/* Purchase Order Money Summary (Inline 1-row) */}
        {isPurchase ? (
          <div className="grid grid-cols-2 gap-1.5 tabular-nums text-[11px]">
            <div className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06] flex items-center justify-between gap-1.5">
              <span className="text-slate-400 shrink-0">Giá nhập</span>
              <span className="font-bold font-mono text-amber-300 truncate">{fmt(costPrice)} ₫</span>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06] flex items-center justify-between gap-1.5">
              <span className="text-slate-400 shrink-0">Còn lại</span>
              <span className="font-bold font-mono text-sky-300 truncate">
                {fmt(calculateImportRemainingValue(order))} ₫
              </span>
            </div>
          </div>
        ) : isPaid ? (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-3 py-2.5 flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Check className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                <span className="text-emerald-300 font-bold">Thanh toán thành công</span>
                <span className="text-slate-300">
                  Bán: <strong className="text-white font-mono">{fmt(salePrice)} ₫</strong> · Nhập: <strong className="text-amber-300 font-mono">{fmt(costPrice)} ₫</strong>
                </span>
              </div>
              {Number(order.suffix_waived_amount) > 0 && (
                <p className="text-[10.5px] text-slate-400">
                  Đã thu {fmt(Number(order.paid_amount))} ₫, miễn hậu tố {fmt(Number(order.suffix_waived_amount))} ₫.
                </p>
              )}
            </div>
          </div>
        ) : isCanceled ? (
          <div className="rounded-xl border border-rose-500/25 bg-rose-950/20 px-3 py-2.5 flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
              <X className="w-4 h-4" />
            </div>
            <div>
              <div className="text-rose-300 font-bold text-xs">Đơn hàng đã hoàn</div>
              <p className="text-[11px] text-slate-400">Đơn hàng này đã được chuyển sang luồng hoàn tiền.</p>
            </div>
          </div>
        ) : order.is_variant_inactive ? (
          <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 px-3 py-2.5 flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <X className="w-4 h-4" />
            </div>
            <div>
              <div className="text-amber-300 font-bold text-xs">Sản phẩm ngưng hoạt động</div>
              <p className="text-[11px] text-slate-400">
                Sản phẩm đang tạm ngưng kinh doanh trong Catalog. Không khả dụng mã QR thanh toán.
              </p>
            </div>
          </div>
        ) : vietQrUrl ? (
          <div className="space-y-2">
            {/* 2 cột song song 50/50: VietQR (trái) & QR USDT (phải) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* CỘT TRÁI: VietQR (VND) */}
              <div className="rounded-xl border border-sky-400/20 bg-sky-950/15 p-2.5 flex flex-col justify-between gap-2 min-w-0">
                <div className="flex items-center justify-between gap-1.5 min-h-[24px]">
                  <span className="text-[11px] font-bold text-sky-300">VietQR (VND)</span>
                  <span className="font-mono text-[11px] font-bold text-white tabular-nums truncate">
                    {fmt(amountToPay)} ₫
                  </span>
                </div>

                {qrUrl ? (
                  <div className="bg-white rounded-xl p-1.5 flex items-center justify-center shadow-lg flex-1 min-h-[178px]">
                    <img
                      key={qrUrl}
                      src={qrUrl}
                      alt={`QR #${order.id_order}`}
                      className="w-[164px] h-[164px] object-contain rounded-lg"
                      onError={() =>
                        setFailedQr({ primary: vietQrUrl, fallbackFailed: qrUrl === sepayFallbackUrl })
                      }
                    />
                  </div>
                ) : (
                  <div className="flex-1 min-h-[178px] p-3 rounded-xl bg-black/30 border border-white/[0.08] flex flex-col items-center justify-center text-center text-xs text-slate-300 gap-1.5">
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

                {qrUrl && (
                  <button
                    type="button"
                    onClick={() => handleCopyQrImage(qrUrl, sepayFallbackUrl)}
                    className="w-full py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-sky-200 font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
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
                )}
              </div>

              {/* CỘT PHẢI: QR USDT (TRC20 / BEP20) */}
              {(() => {
                const selectedWallet =
                  usdtWallets.find((w) => w.id === selectedUsdtWalletId) ||
                  usdtWallets[0] ||
                  (usdtQuote?.wallet?.address
                    ? {
                        id: 0,
                        walletAddress: usdtQuote.wallet.address,
                        network: usdtQuote.wallet.network || "TRC20",
                        label: usdtQuote.wallet.label,
                      }
                    : null);

                return (
                  <UsdtPaymentQrCard
                    wallets={usdtWallets}
                    selectedWallet={selectedWallet}
                    onSelectWallet={(walletId) => setSelectedUsdtWalletId(walletId)}
                    usdtAmount={usdtQuote?.usdtAmount ?? null}
                    exchangeRate={usdtQuote?.exchangeRate ?? 0}
                    orderCode={order.id_order}
                    quotingUsdt={quotingUsdt}
                    onGenerateUsdtQuote={handleGenerateUsdtQuote}
                    copiedField={copiedField}
                    onCopyAmount={() => {
                      if (!usdtQuote?.usdtAmount) return;
                      handleCopy(String(usdtQuote.usdtAmount), "usdt_amount");
                      notify.success(`Đã sao chép ${usdtQuote.usdtAmount} USDT!`);
                    }}
                    onCopyQrSuccess={(key) => {
                      setCopiedField(key);
                      notify.success("Đã sao chép hình ảnh QR USDT!");
                      setTimeout(() => setCopiedField(null), 2000);
                    }}
                    onCopyQrError={(msg) => notify.error(msg)}
                  />
                );
              })()}
            </div>

            {/* Dải thông tin tỷ giá chốt + chép nhanh địa chỉ ví đang chọn */}
            {(() => {
              const activeWallet =
                usdtWallets.find((w) => w.id === selectedUsdtWalletId) ||
                usdtWallets[0] ||
                (usdtQuote?.wallet?.address
                  ? {
                      walletAddress: usdtQuote.wallet.address,
                      network: usdtQuote.wallet.network || "TRC20",
                    }
                  : null);
              if (!usdtQuote?.exchangeRate && !activeWallet?.walletAddress) return null;
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06] text-[11px] tabular-nums">
                  {usdtQuote?.exchangeRate ? (
                    <span className="text-slate-400">
                      Tỷ giá chốt:{" "}
                      <strong className="font-mono text-slate-200">
                        {fmt(usdtQuote.exchangeRate)} ₫/USDT
                      </strong>
                    </span>
                  ) : (
                    <span />
                  )}
                  {activeWallet?.walletAddress && (
                    <button
                      type="button"
                      onClick={() => {
                        handleCopy(activeWallet.walletAddress, "usdt_wallet");
                        notify.success(`Đã sao chép địa chỉ ví ${activeWallet.network}!`);
                      }}
                      className="inline-flex items-center gap-1 font-mono text-sky-300 hover:text-sky-200 cursor-pointer max-w-[240px]"
                      title={activeWallet.walletAddress}
                    >
                      <span className="text-amber-300/90 shrink-0">{activeWallet.network}:</span>
                      <span className="truncate">{activeWallet.walletAddress}</span>
                      {copiedField === "usdt_wallet" ? (
                        <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 shrink-0" />
                      )}
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        ) : isPartial ? (
          <p role="status" className="rounded-xl border border-white/10 p-2.5 text-xs text-slate-300">
            Chưa đủ thông tin để tạo mã QR cho khoản còn thiếu.
          </p>
        ) : null}

        {/* Dải tóm tắt Giá bán / Giá nhập / Giá trị còn lại / Còn thiếu (2x2 inline) */}
        {!isPurchase && !isCanceled && (
          <div className="grid grid-cols-2 gap-1.5 tabular-nums text-[11px]">
            <div className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06] flex items-center justify-between gap-1.5 min-w-0">
              <span className="text-[10.5px] text-slate-400 shrink-0">Giá bán</span>
              <span className="font-bold font-mono text-white truncate">{fmt(salePrice)} ₫</span>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06] flex items-center justify-between gap-1.5 min-w-0">
              <span className="text-[10.5px] text-slate-400 shrink-0">Giá nhập</span>
              <span className="font-bold font-mono text-amber-300 truncate">{fmt(costPrice)} ₫</span>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06] flex items-center justify-between gap-1.5 min-w-0">
              <span className="text-[10.5px] text-slate-400 shrink-0">Giá trị còn lại</span>
              <span className="font-bold font-mono text-sky-300 truncate">{fmt(remainingValue)} ₫</span>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06] flex items-center justify-between gap-1.5 min-w-0">
              <span className="text-[10.5px] text-slate-400 shrink-0">{webhookDelta > 0 ? "Tiền dư" : "Còn thiếu"}</span>
              <span
                className={`font-bold font-mono truncate ${
                  webhookDelta < 0
                    ? "text-rose-400"
                    : webhookDelta > 0
                      ? "text-amber-300"
                      : "text-emerald-400"
                }`}
              >
                {fmt(Math.abs(webhookDelta))} ₫
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ── Block 2: Tài khoản, Slot & Cấp Key ── */}
      <div className="sub-block-3d rounded-[14px] p-3 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.07]">
          <div className="flex items-center gap-2">
            <span
              className="icon-3d-pedestal w-6 h-6 rounded-[8px] text-emerald-950"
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
            <span className="font-bold text-white">Tài khoản &amp; Slot</span>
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
          <div className="p-2 rounded-xl bg-black/30 border border-white/[0.06] space-y-0.5">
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

          <div className="p-2 rounded-xl bg-black/30 border border-sky-400/20 space-y-0.5">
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

      {/* ── Block 3: Khách hàng, Thời hạn & Ghi chú (Sub-card đồng bộ Block 2) ── */}
      <div className="sub-block-3d rounded-[14px] p-3 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.07]">
          <div className="flex items-center gap-2">
            <span
              className="icon-3d-pedestal w-6 h-6 rounded-[8px] text-amber-950"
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
            <span className="font-bold text-white">Khách hàng, Thời hạn &amp; Ghi chú</span>
          </div>
          {renderStatusBadge(order.status, order.has_partial_payment)}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
          <div className="p-2 rounded-xl bg-black/30 border border-white/[0.06] space-y-0.5 min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] text-slate-400">Khách hàng &amp; Liên hệ</span>
              {order.contact && (
                <button
                  type="button"
                  onClick={() => handleCopy(order.contact!, "contact")}
                  className="text-sky-300 font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0"
                >
                  {copiedField === "contact" ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedField === "contact" ? "Đã chép" : "Chép"}</span>
                </button>
              )}
            </div>
            <div className="font-semibold text-white truncate" title={order.customer || "Khách Vãng Lai"}>
              {order.customer || "Khách Vãng Lai"}
            </div>
            <div className="text-[10.5px] text-slate-400 truncate tabular-nums" title={order.contact || ""}>
              {order.contact || "Chưa có liên hệ"}
            </div>
          </div>

          <div className="p-2 rounded-xl bg-black/30 border border-white/[0.06] space-y-0.5 min-w-0">
            <span className="text-[10px] text-slate-400 block">{isPurchase ? "Nhà cung cấp" : "Nguồn cung cấp"}</span>
            <div className="font-semibold text-sky-200 truncate" title={supplierName}>
              {supplierName}
            </div>
            <div className="text-[10.5px] text-slate-400 truncate">
              Phân loại: {prefixConfig.shortLabel}
            </div>
          </div>
        </div>

        {/* Ô Thời hạn sử dụng (gom ngày bắt đầu → hết hạn + còn lại + progress bar vào đúng 1 khối) */}
        <div className="px-2.5 py-2 rounded-xl bg-black/30 border border-white/[0.06] space-y-1.5 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[10px] text-slate-400 shrink-0">Thời hạn</span>
              <span className="font-mono font-medium text-sky-300 truncate">
                {formatDateDisplay(order.order_date || order.created_at)} → {formatDateDisplay(order.expired_at)}
              </span>
            </div>
            {!isCanceled && (
              <div
                className={`text-[11px] font-semibold flex items-center gap-1 shrink-0 ${
                  remainingDays === 0
                    ? "text-rose-400"
                    : remainingDays > 0
                      ? "text-amber-300"
                      : "text-rose-300"
                }`}
              >
                <Clock className="w-3 h-3 shrink-0" />
                <span>
                  {remainingDays === 0
                    ? "Hôm nay hết hạn"
                    : remainingDays > 0
                      ? `Còn ${remainingDays}/${totalDays} ngày`
                      : `Quá hạn ${Math.abs(remainingDays)} ngày`}
                </span>
              </div>
            )}
          </div>
          {!isCanceled && (
            <div className="h-1.5 w-full rounded-full bg-black/55 overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${remainingDays <= 0 ? 100 : remainingPct}%`,
                  background:
                    remainingDays > 0
                      ? "linear-gradient(145deg, #38BDF8 0%, #0284C7 55%, #1D4ED8 100%)"
                      : "#f43f5e",
                }}
              />
            </div>
          )}
        </div>

        <div className="px-2.5 py-2 rounded-xl bg-black/30 border border-white/[0.06] space-y-0.5 text-[11px]">
          <div className="text-[10px] font-medium text-slate-400 flex items-center gap-1">
            <FileText className="w-3 h-3 shrink-0" />
            <span>Ghi chú đơn hàng</span>
          </div>
          <p className={`whitespace-pre-wrap leading-snug ${order.note ? "text-slate-200" : "text-slate-500 italic"}`}>
            {order.note && order.note.trim() !== "" ? order.note : "Chưa có ghi chú."}
          </p>
        </div>
      </div>
    </SlideOverDrawer>
  );
};
