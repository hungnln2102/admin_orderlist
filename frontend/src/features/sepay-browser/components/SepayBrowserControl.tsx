import React, { useEffect, useState } from "react";
import { Download, Loader2, LogIn, X } from "lucide-react";

type BrowserState = "closed" | "starting" | "running" | "closing" | "checking" | "unavailable";

export interface SepayBrowserControlProps {
  onToast?: (type: "success" | "error", text: string) => void;
}

export const SepayBrowserControl: React.FC<SepayBrowserControlProps> = ({ onToast }) => {
  const [browserState, setBrowserState] = useState<BrowserState>("closed");
  const [opening, setOpening] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    fetch("/api/sepay-browser/session", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.state) setBrowserState(data.state);
      })
      .catch(() => null);
  }, []);

  const handleOpen = async () => {
    if (opening) return;
    setOpening(true);
    const viewer = window.open("", "_blank");
    if (viewer) viewer.opener = null;

    try {
      const res = await fetch("/api/sepay-browser/session", {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Không thể mở trình duyệt đăng nhập SePay.");
      }

      if (data.mode === "local") {
        viewer?.close();
        setBrowserState(data.state || "running");
        onToast?.("success", "Đã mở cửa sổ Chrome đăng nhập SePay (profile riêng).");
        return;
      }

      const url = new URL(data.viewerUrl, window.location.origin);
      if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/warehouse/browser-viewer/sepay/")) {
        throw new Error("Đường dẫn trình duyệt SePay không hợp lệ.");
      }

      setBrowserState(data.state || "running");
      if (viewer && !viewer.closed) {
        viewer.location.replace(url.href);
      } else {
        window.open(url.href, "_blank", "noopener,noreferrer");
      }
      onToast?.("success", "Đã mở trình duyệt đăng nhập SePay (profile riêng).");
    } catch (err: any) {
      viewer?.close();
      onToast?.("error", err?.message || "Không thể mở trình duyệt đăng nhập SePay.");
    } finally {
      setOpening(false);
    }
  };

  const handleCapture = async () => {
    if (capturing) return;
    setCapturing(true);
    try {
      const res = await fetch("/api/sepay-browser/capture", {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Không thể lấy dữ liệu từ SePay.");
      }
      if (data.status !== "ok") {
        throw new Error(data.message || "Chưa lấy được dữ liệu từ trang SePay.");
      }

      const rows = Array.isArray(data.data) ? data.data : [];
      const jsonText = JSON.stringify(data, null, 2);
      let copied = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(jsonText);
          copied = true;
        }
      } catch {
        copied = false;
      }

      console.log("[SePay Capture] Full response:", data);
      console.table(
        rows.slice(0, 20).map((r: any) => ({
          id: r.id,
          from_account_number: r.from_account_number,
          amount_in: r.amount_in,
          amount_out: r.amount_out,
          transaction_date: r.transaction_date,
        })),
      );

      const updatedSuffix = typeof data.updated === "number" ? ` • Đã cập nhật ${data.updated} phiếu thu` : "";
      onToast?.(
        "success",
        `Đã lấy ${rows.length}/${data.recordsTotal ?? rows.length} giao dịch SePay${updatedSuffix}${copied ? " (đã copy JSON)" : ""}.`,
      );
    } catch (err: any) {
      onToast?.("error", err?.message || "Không thể lấy dữ liệu từ SePay.");
    } finally {
      setCapturing(false);
    }
  };

  const handleClose = async () => {
    if (closing) return;
    setClosing(true);
    try {
      const res = await fetch("/api/sepay-browser/session", {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Không thể đóng trình duyệt SePay.");
      }
      setBrowserState(data.state || "closed");
      onToast?.("success", "Đã đóng trình duyệt SePay. Phiên đăng nhập đã được lưu vào profile riêng.");
    } catch (err: any) {
      onToast?.("error", err?.message || "Không thể đóng trình duyệt SePay.");
    } finally {
      setClosing(false);
    }
  };

  return (
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={handleOpen}
        disabled={opening}
        className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 disabled:opacity-60 text-xs font-bold text-emerald-200 transition-all border border-emerald-500/40 active:scale-95 shadow-md cursor-pointer"
      >
        {opening ? (
          <Loader2 className="w-4 h-4 animate-spin text-emerald-300" />
        ) : (
          <LogIn className="w-4 h-4 text-emerald-300" />
        )}
        {opening ? "Đang mở SePay..." : "Đăng nhập SePay"}
      </button>

      {browserState === "running" && (
        <>
          <button
            type="button"
            onClick={handleCapture}
            disabled={capturing}
            title="Lấy dữ liệu ajax_transactions_v3 từ cửa sổ SePay đang mở"
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 disabled:opacity-60 text-xs font-bold text-cyan-200 transition-all border border-cyan-500/40 active:scale-95 shadow-md cursor-pointer"
          >
            {capturing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
            ) : (
              <Download className="w-3.5 h-3.5 text-cyan-300" />
            )}
            {capturing ? "Đang lấy..." : "Lấy dữ liệu"}
          </button>

          <button
            type="button"
            onClick={handleClose}
            disabled={closing}
            title="Đóng trình duyệt SePay sau khi đã đăng nhập"
            className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-rose-950/70 disabled:opacity-60 text-xs font-bold text-slate-300 hover:text-rose-200 transition-all border border-slate-700 hover:border-rose-500/40 active:scale-95 shadow-md cursor-pointer"
          >
            {closing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <X className="w-3.5 h-3.5" />
            )}
            Đóng
          </button>
        </>
      )}
    </div>
  );
};
