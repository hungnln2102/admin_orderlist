import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Coins, Loader2 } from "lucide-react";

export interface UsdtWalletOption {
  id: number;
  label?: string;
  walletAddress: string;
  network: string;
  isDefault?: boolean;
  isActive?: boolean;
}

interface UsdtPaymentQrCardProps {
  wallets: UsdtWalletOption[];
  selectedWallet: UsdtWalletOption | null;
  onSelectWallet: (walletId: number) => void;
  usdtAmount: number | null;
  exchangeRate: number;
  orderCode: string;
  quotingUsdt?: boolean;
  onGenerateUsdtQuote?: () => void;
  copiedField: string | null;
  onCopyAmount: () => void;
  onCopyQrSuccess: (key: string) => void;
  onCopyQrError: (msg: string) => void;
}

function normalizeNetworkBadge(network?: string): string {
  const raw = String(network || "").trim().toUpperCase();
  if (!raw) return "USDT";
  if (raw.includes("TRC")) return "TRC20";
  if (raw.includes("BEP") || raw.includes("BSC")) return "BEP20";
  if (raw.includes("ERC")) return "ERC20";
  if (raw.includes("SOL")) return "SOL";
  if (raw.includes("TON")) return "TON";
  if (raw.includes("ARB")) return "ARB";
  return raw.slice(0, 8);
}

function shortAddress(addr: string): string {
  const s = String(addr || "").trim();
  if (s.length <= 16) return s;
  return `${s.slice(0, 7)}...${s.slice(-6)}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const UsdtPaymentQrCard: React.FC<UsdtPaymentQrCardProps> = ({
  wallets,
  selectedWallet,
  onSelectWallet,
  usdtAmount,
  exchangeRate,
  orderCode,
  quotingUsdt = false,
  onGenerateUsdtQuote,
  copiedField,
  onCopyAmount,
  onCopyQrSuccess,
  onCopyQrError,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copyingQr, setCopyingQr] = useState(false);

  const address = selectedWallet?.walletAddress?.trim() || "";
  const networkLabel = normalizeNetworkBadge(selectedWallet?.network);
  const qrCopyKey = `usdt_qr_${selectedWallet?.id || "none"}_${usdtAmount || 0}`;

  useEffect(() => {
    let active = true;
    if (!address) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(address, {
      width: 280,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [address]);

  const handleCopyUsdtQrCard = async () => {
    if (!address || !usdtAmount || copyingQr) return;
    setCopyingQr(true);
    try {
      if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
        throw new Error("Trình duyệt không hỗ trợ sao chép hình ảnh vào Clipboard.");
      }

      const hiResQrUrl = await QRCode.toDataURL(address, {
        width: 360,
        margin: 1,
        errorCorrectionLevel: "M",
        color: { dark: "#0f172a", light: "#ffffff" },
      });

      const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Không thể khởi tạo ảnh QR USDT."));
        el.src = hiResQrUrl;
      });

      const W = 540;
      const H = 690;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Trình duyệt không hỗ trợ Canvas 2D.");

      // White rounded card background
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);

      // Header bar
      ctx.fillStyle = "#10b981";
      ctx.beginPath();
      ctx.arc(54, 52, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 22px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("₮", 54, 53);

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 24px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("USDT Payment", 84, 53);

      // Network badge
      const badgeW = 110;
      const badgeH = 34;
      const badgeX = W - 36 - badgeW;
      const badgeY = 35;
      drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 17);
      ctx.fillStyle = "#fef3c7";
      ctx.fill();
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#92400e";
      ctx.font = "bold 17px monospace";
      ctx.textAlign = "center";
      ctx.fillText(networkLabel, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);

      // Divider
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(36, 90);
      ctx.lineTo(W - 36, 90);
      ctx.stroke();

      // QR Code
      const qrSize = 336;
      const qrX = (W - qrSize) / 2;
      const qrY = 110;
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

      // Exact Amount Box
      const boxX = 36;
      const boxY = 468;
      const boxW = W - 72;
      const boxH = 96;
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 18);
      ctx.fillStyle = "#0f172a";
      ctx.fill();

      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 15px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("CHUYỂN CHÍNH XÁC SỐ TIỀN", W / 2, boxY + 28);

      ctx.fillStyle = "#fcd34d";
      ctx.font = "900 34px monospace";
      ctx.fillText(`${usdtAmount} USDT`, W / 2, boxY + 66);

      // Wallet Address + Order Footer
      ctx.fillStyle = "#334155";
      ctx.font = "600 15px monospace";
      ctx.textAlign = "center";
      ctx.fillText(address, W / 2, 598, W - 56);

      const rateText =
        exchangeRate > 0
          ? ` · Tỷ giá ${new Intl.NumberFormat("vi-VN").format(exchangeRate)} ₫`
          : "";
      ctx.fillStyle = "#64748b";
      ctx.font = "500 15px sans-serif";
      ctx.fillText(`Đơn #${orderCode} · Mạng ${networkLabel}${rateText}`, W / 2, 634, W - 56);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 13px sans-serif";
      ctx.fillText("Mavryk Store · Quét QR để điền đúng địa chỉ ví", W / 2, 662);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((png) => {
          if (png) resolve(png);
          else reject(new Error("Không thể xuất ảnh PNG cho QR USDT."));
        }, "image/png");
      });

      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      onCopyQrSuccess(qrCopyKey);
    } catch (err: any) {
      onCopyQrError(err?.message || "Không thể sao chép ảnh QR USDT.");
    } finally {
      setCopyingQr(false);
    }
  };

  return (
    <div className="rounded-xl border border-amber-400/25 bg-amber-950/15 p-2.5 flex flex-col justify-between gap-2 min-w-0">
      {/* Header + Network Switcher (TRC20 | BEP20) */}
      <div className="flex items-center justify-between gap-1.5 min-h-[24px]">
        <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1 shrink-0">
          <Coins className="w-3.5 h-3.5" />
          <span>USDT</span>
        </span>

        {wallets.length > 1 ? (
          <div className="inline-flex rounded-lg p-0.5 bg-black/50 border border-white/10 max-w-full overflow-x-auto">
            {wallets.map((w) => {
              const badge = normalizeNetworkBadge(w.network);
              const isSelected = selectedWallet?.id === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSelectWallet(w.id)}
                  className={`px-1.5 py-0.5 rounded-md font-mono font-bold text-[10px] cursor-pointer transition-all whitespace-nowrap ${
                    isSelected
                      ? "bg-amber-500/25 text-amber-200 border border-amber-400/40"
                      : "text-slate-400 hover:text-white border border-transparent"
                  }`}
                  title={w.label || `${badge} · ${w.walletAddress}`}
                >
                  {badge}
                </button>
              );
            })}
          </div>
        ) : selectedWallet ? (
          <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-200 border border-amber-400/30 font-mono font-bold text-[10px]">
            {networkLabel}
          </span>
        ) : null}
      </div>

      {/* Body: QR Card hoặc nút Chốt giá USDT (cho đơn cũ) */}
      {usdtAmount && usdtAmount > 0 ? (
        <>
          <div className="bg-white rounded-xl p-2 flex flex-col items-center justify-center text-slate-900 shadow-lg flex-1 min-h-[178px]">
            {qrDataUrl && address ? (
              <>
                <div className="w-full flex items-center justify-between px-0.5">
                  <span className="text-[10px] font-extrabold text-emerald-600">₮ USDT</span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-mono font-bold text-[9px] leading-none">
                    {networkLabel}
                  </span>
                </div>
                <img
                  src={qrDataUrl}
                  alt={`QR USDT ${networkLabel}`}
                  className="w-[126px] h-[126px] object-contain my-1"
                />
                <div className="text-[11px] font-black font-mono text-slate-900 leading-tight">
                  {usdtAmount} USDT
                </div>
                <div className="text-[9px] font-mono text-slate-500 truncate max-w-full">
                  {shortAddress(address)}
                </div>
              </>
            ) : (
              <div className="text-center space-y-1 px-2 py-4">
                <div className="text-sm font-black font-mono text-slate-900">{usdtAmount} USDT</div>
                <div className="text-[10px] text-slate-500">
                  Chưa có ví USDT đang bật trong Ví thanh toán
                </div>
              </div>
            )}
          </div>

          <div className={`grid gap-1.5 ${qrDataUrl && address ? "grid-cols-2" : "grid-cols-1"}`}>
            {qrDataUrl && address && (
              <button
                type="button"
                onClick={handleCopyUsdtQrCard}
                disabled={copyingQr}
                className="py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-amber-200 font-semibold text-[11px] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {copyingQr ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : copiedField === qrCopyKey ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span className="text-emerald-300">Đã chép</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Chép QR</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onCopyAmount}
              className="py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-slate-200 font-semibold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
            >
              {copiedField === "usdt_amount" ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-300">Đã chép</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Chép số</span>
                </>
              )}
            </button>
          </div>
        </>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 py-6 px-2 rounded-xl bg-black/25 border border-dashed border-amber-400/25">
          <Coins className="w-6 h-6 text-amber-400/70" />
          <p className="text-[11px] text-slate-400 leading-snug">
            Đơn cũ chưa chốt giá USDT cố định
          </p>
          {onGenerateUsdtQuote && (
            <button
              type="button"
              onClick={onGenerateUsdtQuote}
              disabled={quotingUsdt}
              className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/35 text-amber-200 font-semibold text-[11px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {quotingUsdt ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Coins className="w-3.5 h-3.5" />}
              <span>Chốt giá USDT</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
