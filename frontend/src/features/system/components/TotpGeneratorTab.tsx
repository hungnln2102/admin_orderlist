import React, { useEffect, useState } from "react";
import { Check, Copy, Eye, EyeOff, KeyRound, RefreshCw, ShieldCheck } from "lucide-react";

interface TotpResult {
  code: string;
  remainingSeconds: number;
  expiresAt: string;
}

interface TotpGeneratorTabProps {
  onShowToast: (type: "success" | "error", text: string) => void;
}

export const TotpGeneratorTab: React.FC<TotpGeneratorTabProps> = ({
  onShowToast,
}) => {
  const [secret, setSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [result, setResult] = useState<TotpResult | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!result) return undefined;

    const timer = window.setInterval(() => {
      setRemainingSeconds((current) => Math.max(0, current - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [result]);

  const handleGenerate = async () => {
    if (!secret.trim()) {
      onShowToast("error", "Vui lòng nhập TOTP secret.");
      return;
    }

    try {
      setLoading(true);
      const response = await fetch("/api/system/totp/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secret }),
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload.error || "Không thể sinh mã TOTP.");
      }

      setResult(payload);
      setRemainingSeconds(payload.remainingSeconds);
      setSecret("");
      setShowSecret(false);
    } catch (error: any) {
      setResult(null);
      setRemainingSeconds(0);
      onShowToast("error", error.message || "Không thể sinh mã TOTP.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!result?.code) return;
    await navigator.clipboard.writeText(result.code);
    onShowToast("success", "Đã sao chép mã TOTP.");
  };

  const formattedCode = result?.code
    ? result.code.replace(/(\d{3})(\d{3})/, "$1 $2")
    : "— — —";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
      {/* Cột trái: Nhập khóa bí mật */}
      <div className="sub-block-3d rounded-2xl p-5 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="flex items-start gap-3 pb-3 border-b border-white/[0.07]">
            <div className="icon-3d-pedestal w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-white shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                Sinh mã Google Authenticator (TOTP)
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Nhập Base32 secret để sinh mã 6 số chuẩn RFC 6238 — không lưu secret vào hệ thống.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="totp-secret"
              className="block text-xs font-semibold text-slate-300"
            >
              TOTP Secret (Base32)
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <input
                  id="totp-secret"
                  type={showSecret ? "text" : "password"}
                  value={secret}
                  onChange={(event) => setSecret(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void handleGenerate();
                  }}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Ví dụ: JBSWY3DPEHPK3PXP"
                  className="input-m2 w-full px-3.5 py-2.5 pr-10 rounded-xl text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((current) => !current)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-sky-300 cursor-pointer"
                  aria-label={showSecret ? "Ẩn secret" : "Hiện secret"}
                >
                  {showSecret ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={loading}
                className="btn-3d-primary px-4 py-2.5 rounded-xl text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
                />
                <span>{loading ? "Đang sinh..." : "Sinh mã OTP"}</span>
              </button>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-500 pt-2 border-t border-white/[0.06]">
          Secret chỉ được dùng trong request hiện tại, tự động xóa khỏi ô nhập sau khi sinh mã.
        </p>
      </div>

      {/* Cột phải: Hiển thị mã 6 số & đếm ngược */}
      <div className="sub-block-3d rounded-2xl p-5 flex flex-col items-center justify-center text-center gap-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Mã OTP hiện tại</span>
          {result && (
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums border ${
                remainingSeconds <= 5
                  ? "bg-rose-500/15 text-rose-300 border-rose-400/30"
                  : "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
              }`}
            >
              Còn {remainingSeconds}s
            </span>
          )}
        </div>

        <div className="font-mono text-4xl sm:text-5xl font-extrabold tracking-[0.18em] text-sky-300 tabular-nums py-2">
          {formattedCode}
        </div>

        {result ? (
          <>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="btn-3d-primary inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs cursor-pointer"
            >
              {remainingSeconds === 0 ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>Sao chép mã OTP</span>
            </button>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
              Hết hạn lúc {new Date(result.expiresAt).toLocaleTimeString("vi-VN")}
            </p>
          </>
        ) : (
          <p className="text-xs text-slate-500">
            Dán khóa Base32 ở cột bên trái và bấm <strong>Sinh mã OTP</strong>.
          </p>
        )}
      </div>
    </div>
  );
};
