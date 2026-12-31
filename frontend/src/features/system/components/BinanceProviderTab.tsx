import React, { useEffect, useState } from "react";
import {
  Key,
  ShieldCheck,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Coins,
  Zap,
  Save,
} from "lucide-react";
import { ToggleSwitch, CustomSelect, CurrencyInputVN } from "@/shared/components";

interface BinanceProviderTabProps {
  onShowToast: (type: "success" | "error", message: string) => void;
}

type RateSource = "BINANCE_P2P" | "COINGECKO" | "FIXED";

interface BinanceProviderConfigData {
  provider: string;
  hasApiKey: boolean;
  hasApiSecret: boolean;
  apiKeyMasked: string;
  isActive: boolean;
  pollIntervalSeconds: number;
  rateSource: RateSource;
  rateSpreadVnd: number;
  networkFilter: string;
  recordOutbound: boolean;
  workerState: string;
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  lastSyncedSummary: {
    inboundScanned?: number;
    inboundApplied?: number;
    inboundMatched?: number;
    outboundScanned?: number;
    outboundApplied?: number;
    rateUsed?: number;
    rateSource?: string;
  } | null;
}

interface OnlineRateInfo {
  baseRate: number;
  spreadVnd: number;
  effectiveRate: number;
  source: string;
  fetchedAt?: string;
}

export const BinanceProviderTab: React.FC<BinanceProviderTabProps> = ({ onShowToast }) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [loadingRate, setLoadingRate] = useState(false);

  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [hasApiSecret, setHasApiSecret] = useState(false);
  const [apiKeyMasked, setApiKeyMasked] = useState("");

  const [isActive, setIsActive] = useState(false);
  const [pollIntervalSeconds, setPollIntervalSeconds] = useState(20);
  const [rateSource, setRateSource] = useState<RateSource>("BINANCE_P2P");
  const [rateSpreadVnd, setRateSpreadVnd] = useState(0);
  const [networkFilter, setNetworkFilter] = useState("");
  const [recordOutbound, setRecordOutbound] = useState(true);

  const [workerState, setWorkerState] = useState("STOPPED");
  const [lastSuccessAt, setLastSuccessAt] = useState<string | null>(null);
  const [lastErrorMessage, setLastErrorMessage] = useState<string | null>(null);
  const [lastSyncedSummary, setLastSyncedSummary] =
    useState<BinanceProviderConfigData["lastSyncedSummary"]>(null);

  const [rateInfo, setRateInfo] = useState<OnlineRateInfo | null>(null);
  const [testResult, setTestResult] = useState<{
    connected: boolean;
    latencyMs: number;
    enableReading: boolean;
    ipRestrict: boolean;
    isReadOnlySafe: boolean;
    riskyPermissions: string[];
  } | null>(null);

  const fetchRate = async (refresh = false) => {
    setLoadingRate(true);
    try {
      const res = await fetch(`/api/finance/binance-provider/rate${refresh ? "?refresh=true" : ""}`);
      const body = await res.json();
      if (body.success && body.data) {
        setRateInfo(body.data);
      }
    } catch {
      // ignore rate preview failure
    } finally {
      setLoadingRate(false);
    }
  };

  const fetchConfig = async () => {
    setLoading(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/finance/binance-provider/config");
      const body = await res.json();
      if (body.success && body.data) {
        const d: BinanceProviderConfigData = body.data;
        setHasApiKey(Boolean(d.hasApiKey));
        setHasApiSecret(Boolean(d.hasApiSecret));
        setApiKeyMasked(d.apiKeyMasked || "");
        setIsActive(Boolean(d.isActive));
        setPollIntervalSeconds(Number(d.pollIntervalSeconds || 20));
        setRateSource(d.rateSource || "BINANCE_P2P");
        setRateSpreadVnd(Number(d.rateSpreadVnd || 0));
        setNetworkFilter(d.networkFilter || "");
        setRecordOutbound(d.recordOutbound !== false);
        setWorkerState(d.workerState || "STOPPED");
        setLastSuccessAt(d.lastSuccessAt || null);
        setLastErrorMessage(d.lastErrorMessage || null);
        setLastSyncedSummary(d.lastSyncedSummary || null);
        setApiKey("");
        setApiSecret("");
      }
      await fetchRate(false);
    } catch (err: any) {
      onShowToast("error", err?.message || "Không thể tải cấu hình binance_Provider");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchConfig();
  }, []);

  const handleTestConnection = async () => {
    if ((!apiKey.trim() && !hasApiKey) || (!apiSecret.trim() && !hasApiSecret)) {
      onShowToast("error", "Vui lòng nhập đầy đủ API Key và Secret Key để kiểm tra.");
      return;
    }

    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/finance/binance-provider/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
          ...(apiSecret.trim() ? { apiSecret: apiSecret.trim() } : {}),
        }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error || "Kết nối Binance API thất bại.");
      }
      setTestResult(body.data);
      onShowToast(
        "success",
        body.data.isReadOnlySafe
          ? "Kết nối binance_Provider thành công (Read-Only an toàn)!"
          : "Kết nối thành công, nhưng API Key đang bật thêm quyền nhạy cảm!"
      );
    } catch (err: any) {
      onShowToast("error", err?.message || "Không thể kết nối tới Binance API.");
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/finance/binance-provider/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
          ...(apiSecret.trim() ? { apiSecret: apiSecret.trim() } : {}),
          isActive,
          pollIntervalSeconds,
          rateSource,
          rateSpreadVnd,
          networkFilter,
          recordOutbound,
        }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error || "Lưu cấu hình binance_Provider thất bại.");
      }
      onShowToast("success", body.message || "Đã lưu cấu hình binance_Provider!");
      await fetchConfig();
    } catch (err: any) {
      onShowToast("error", err?.message || "Lỗi lưu cấu hình binance_Provider.");
    } finally {
      setSaving(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/finance/binance-provider/sync-now", {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error || "Quét giao dịch binance_Provider thất bại.");
      }
      const d = body.data || {};
      onShowToast(
        "success",
        `Đã quét xong: +${d.inboundApplied || 0} nạp (${d.inboundMatched || 0} khớp đơn), -${d.outboundApplied || 0} rút.`
      );
      await fetchConfig();
    } catch (err: any) {
      onShowToast("error", err?.message || "Lỗi khi quét giao dịch Binance.");
    } finally {
      setSyncing(false);
    }
  };

  const fmtVnd = (v?: number) =>
    new Intl.NumberFormat("vi-VN").format(Math.round(Number(v || 0))) + " ₫";

  const isOnline = workerState === "IDLE" || workerState === "POLLING";

  return (
    <div className="rounded-2xl bg-[#111C31] border border-sky-400/[0.16] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 bg-[#0B1324] border-b border-sky-400/[0.12] flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
            <Coins className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">
              Binance Pay / API Provider
            </h3>
            <p className="text-[11px] text-slate-400 truncate">
              Đồng bộ nạp/rút USDT On-chain (API Read-Only)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {rateInfo && (
            <button
              type="button"
              onClick={() => fetchRate(true)}
              disabled={loadingRate}
              title={`Tỷ giá online (${rateInfo.source}) — Bấm để làm mới`}
              className="px-2 py-0.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-400/30 text-[10.5px] font-bold font-mono inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{fmtVnd(rateInfo.effectiveRate)}</span>
              <RefreshCw className={`w-2.5 h-2.5 ${loadingRate ? "animate-spin" : ""}`} />
            </button>
          )}
          <span
            className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1.5 ${
              isOnline
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                : workerState === "ERROR"
                  ? "bg-rose-500/15 text-rose-300 border-rose-400/30"
                  : "bg-slate-800/80 text-slate-400 border-slate-700"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isOnline
                  ? "bg-emerald-400 animate-pulse"
                  : workerState === "ERROR"
                    ? "bg-rose-400"
                    : "bg-slate-500"
              }`}
            />
            {workerState || "STOPPED"}
          </span>
          <ToggleSwitch
            checked={isActive}
            onChange={setIsActive}
            variant="emerald"
            size="sm"
          />
          <button
            type="button"
            onClick={() => fetchConfig()}
            disabled={loading}
            title="Tải lại cấu hình"
            className="p-1.5 rounded-lg bg-[#111C31] hover:bg-[#162440] text-slate-300 border border-sky-400/20 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-sky-400" : ""}`} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 space-y-3.5 flex-1">
        {/* Hàng 1: API Key & Secret */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-300 flex items-center justify-between gap-1">
              <span>Binance API Key</span>
              {hasApiKey && (
                <span className="text-[10px] font-mono text-emerald-300 truncate max-w-[110px]">
                  {apiKeyMasked || "Đã lưu"}
                </span>
              )}
            </label>
            <div className="relative">
              <Key className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showKey ? "text" : "password"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={hasApiKey ? "Giữ nguyên Key cũ" : "Nhập API Key"}
                className="input-m2 w-full pl-9 pr-8 py-2 rounded-xl text-xs font-mono text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                tabIndex={-1}
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-300 flex items-center justify-between gap-1">
              <span>Binance Secret Key</span>
              {hasApiSecret && (
                <span className="text-[10px] font-semibold text-emerald-300">✓ Đã mã hóa</span>
              )}
            </label>
            <div className="relative">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showSecret ? "text" : "password"}
                value={apiSecret}
                onChange={(e) => setApiSecret(e.target.value)}
                placeholder={hasApiSecret ? "Giữ nguyên Secret cũ" : "Nhập Secret Key"}
                className="input-m2 w-full pl-9 pr-8 py-2 rounded-xl text-xs font-mono text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
                tabIndex={-1}
              >
                {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Hàng 2: Nguồn tỷ giá & Spread */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-300 block">Nguồn tỷ giá USDT</label>
            <CustomSelect
              value={rateSource}
              onChange={(val) => setRateSource(val as RateSource)}
              size="sm"
              accent="amber"
              searchable={false}
              options={[
                { value: "BINANCE_P2P", label: "Binance P2P (Khuyên dùng)" },
                { value: "COINGECKO", label: "CoinGecko Online" },
                { value: "FIXED", label: "Tỷ giá cố định (Hệ thống)" },
              ]}
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-300 block">
              Biên độ cộng thêm (Spread VNĐ)
            </label>
            <CurrencyInputVN
              value={rateSpreadVnd}
              onChange={setRateSpreadVnd}
              accentColor="amber"
              suffix="VNĐ"
              placeholder="0"
            />
          </div>
        </div>

        {/* Hàng 3: Chu kỳ quét, Lọc mạng, Ghi tiền ra */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-3 space-y-1">
            <label className="text-[11px] font-bold text-slate-300 block">Quét (giây)</label>
            <input
              type="number"
              min={10}
              max={300}
              value={pollIntervalSeconds}
              onChange={(e) =>
                setPollIntervalSeconds(Math.max(10, Math.min(300, Number(e.target.value) || 20)))
              }
              className="input-m2 w-full px-2.5 py-2 rounded-xl text-xs font-mono text-slate-100"
            />
          </div>

          <div className="sm:col-span-5 space-y-1">
            <label className="text-[11px] font-bold text-slate-300 block">Lọc mạng On-chain</label>
            <CustomSelect
              value={networkFilter}
              onChange={setNetworkFilter}
              size="sm"
              accent="amber"
              searchable={false}
              options={[
                { value: "", label: "Tất cả mạng" },
                { value: "TRX", label: "TRX (TRC20)" },
                { value: "BSC", label: "BSC (BEP20)" },
                { value: "ETH", label: "ETH (ERC20)" },
                { value: "APT", label: "APT (Aptos)" },
                { value: "SOL", label: "SOL (Solana)" },
              ]}
            />
          </div>

          <div className="sm:col-span-4 space-y-1">
            <label className="text-[11px] font-bold text-slate-300 block">Ghi tiền ra (OUT)</label>
            <div className="h-[34px] px-2.5 rounded-xl bg-[#070C17] border border-sky-400/20 flex items-center justify-between">
              <span className="text-[11.5px] font-semibold text-slate-300">
                {recordOutbound ? "Bật" : "Tắt"}
              </span>
              <ToggleSwitch
                checked={recordOutbound}
                onChange={setRecordOutbound}
                variant="amber"
                size="sm"
              />
            </div>
          </div>
        </div>

        {/* Lưu ý bảo mật gọn */}
        <div className="rounded-xl bg-[#070C17]/80 border border-sky-400/[0.12] px-3 py-2 text-[11px] text-slate-400">
          Chỉ cấp quyền <strong className="text-emerald-300">Enable Reading</strong> cho API Key trên Binance, tuyệt đối không bật quyền rút tiền.
        </div>

        {/* Test Result & Error */}
        {testResult && (
          <div
            className={`p-2.5 rounded-xl border text-[11.5px] flex items-start gap-2 ${
              testResult.isReadOnlySafe
                ? "bg-emerald-500/10 border-emerald-400/30 text-emerald-200"
                : "bg-amber-500/10 border-amber-400/30 text-amber-200"
            }`}
          >
            {testResult.isReadOnlySafe ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5 min-w-0">
              <div className="font-semibold">
                Kết nối OK ({testResult.latencyMs}ms) · Read-Only:{" "}
                {testResult.enableReading ? "Có" : "Không"} · Khóa IP:{" "}
                {testResult.ipRestrict ? "Bật" : "Chưa bật"}
              </div>
              {testResult.riskyPermissions.length > 0 && (
                <div className="text-amber-300 text-[10.5px]">
                  Cảnh báo quyền nhạy cảm: {testResult.riskyPermissions.join(", ")}
                </div>
              )}
            </div>
          </div>
        )}

        {lastErrorMessage && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-400/25 text-[11px] text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="truncate" title={lastErrorMessage}>
              Lỗi gần nhất: <strong>{lastErrorMessage}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-3 bg-[#0B1324] border-t border-sky-400/[0.10] flex flex-wrap items-center justify-between gap-2.5">
        <div className="text-[11px] text-slate-400 min-w-0">
          {lastSuccessAt ? (
            <span>
              Đồng bộ:{" "}
              <strong className="text-slate-200 font-mono">
                {new Date(lastSuccessAt).toLocaleString("vi-VN")}
              </strong>
              {lastSyncedSummary && (
                <span className="text-sky-300 font-mono ml-1.5">
                  (+{lastSyncedSummary.inboundApplied || 0} / -{lastSyncedSummary.outboundApplied || 0})
                </span>
              )}
            </span>
          ) : (
            <span>Chưa có lượt đồng bộ</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing}
            className="px-3 py-1.5 rounded-xl bg-[#111C31] hover:bg-[#162440] text-slate-200 border border-sky-400/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span>Kiểm tra</span>
          </button>

          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing || (!hasApiKey && !apiKey.trim())}
            className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-400/30 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Zap className="w-3.5 h-3.5" />
            )}
            <span>Đồng bộ</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="btn-3d-primary px-4 py-1.5 rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>Lưu cấu hình</span>
          </button>
        </div>
      </div>
    </div>
  );
};
