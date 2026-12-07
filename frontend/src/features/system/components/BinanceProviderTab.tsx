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
  Activity,
  Zap,
  Save,
  Radio,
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

  const statusBadge =
    workerState === "IDLE" || workerState === "POLLING"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : workerState === "ERROR"
      ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
      : "bg-slate-800 text-slate-400 border-slate-700";

  return (
    <div className="p-6 bg-slate-900/70 rounded-2xl border border-amber-500/25 space-y-5 shadow-xl">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-amber-500/15 text-amber-400 rounded-xl border border-amber-500/30">
            <Coins className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-white tracking-wide font-mono">
                binance_Provider
              </h3>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${statusBadge}`}>
                <Radio className="w-3 h-3" />
                <span>{workerState}</span>
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Provider riêng cho nạp/rút USDT On-chain Binance (biến động ra vào như VPBank), quy đổi tỷ giá online và tự động khớp đơn hàng.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end md:self-center">
          <button
            type="button"
            onClick={() => fetchConfig()}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Tải lại</span>
          </button>
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing || (!hasApiKey && !apiKey.trim())}
            className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-bold border border-amber-500/30 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
            <span>Quét nạp/rút ngay</span>
          </button>
        </div>
      </div>

      {/* Live Online Rate + Worker Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold text-slate-400">
              Tỷ giá quy đổi online ({rateInfo?.source || rateSource})
            </div>
            <div className="text-lg font-extrabold text-amber-300 font-mono mt-0.5">
              {rateInfo ? `1 USDT = ${fmtVnd(rateInfo.effectiveRate)}` : "Đang tải tỷ giá..."}
            </div>
            {rateInfo && (
              <div className="text-[10.5px] text-slate-500 mt-0.5">
                Giá gốc: {fmtVnd(rateInfo.baseRate)} {rateInfo.spreadVnd !== 0 ? `(${rateInfo.spreadVnd > 0 ? "+" : ""}${fmtVnd(rateInfo.spreadVnd)} spread)` : ""}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => fetchRate(true)}
            disabled={loadingRate}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingRate ? "animate-spin" : ""}`} />
            <span>Cập nhật giá</span>
          </button>
        </div>

        <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col justify-center gap-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            <span>Trạng thái đồng bộ gần nhất</span>
          </div>
          <div className="text-xs text-slate-400">
            {lastSuccessAt
              ? `Thành công lúc ${new Date(lastSuccessAt).toLocaleString("vi-VN")}`
              : "Chưa có lượt đồng bộ nào."}
          </div>
          {lastSyncedSummary && (
            <div className="text-[11px] text-cyan-300/90 font-mono">
              Vào: +{lastSyncedSummary.inboundApplied || 0} ({lastSyncedSummary.inboundMatched || 0} khớp đơn) · Ra: -{lastSyncedSummary.outboundApplied || 0}
            </div>
          )}
          {lastErrorMessage && (
            <div className="text-[11px] text-rose-400 truncate" title={lastErrorMessage}>
              Lỗi gần nhất: {lastErrorMessage}
            </div>
          )}
        </div>
      </div>

      {/* Credentials Form */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
            <span>Binance API Key (Read-Only)</span>
            {hasApiKey && (
              <span className="text-[10px] font-mono text-emerald-400">Đã lưu: {apiKeyMasked}</span>
            )}
          </label>
          <div className="relative">
            <Key className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={hasApiKey ? "Để trống để giữ nguyên API Key cũ" : "Nhập API Key Binance"}
              className="w-full pl-9 pr-10 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
            <span>Binance Secret Key</span>
            {hasApiSecret && (
              <span className="text-[10px] font-mono text-emerald-400">Đã mã hóa AES-256-GCM</span>
            )}
          </label>
          <div className="relative">
            <ShieldCheck className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type={showSecret ? "text" : "password"}
              value={apiSecret}
              onChange={(e) => setApiSecret(e.target.value)}
              placeholder={hasApiSecret ? "Để trống để giữ nguyên Secret Key cũ" : "Nhập Secret Key Binance"}
              className="w-full pl-9 pr-10 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-amber-500"
            />
            <button
              type="button"
              onClick={() => setShowSecret((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
            >
              {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Rate & Polling Settings */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 block">Nguồn tỷ giá online</label>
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

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 block">Biên độ cộng thêm (VNĐ)</label>
          <CurrencyInputVN
            value={rateSpreadVnd}
            onChange={setRateSpreadVnd}
            accentColor="amber"
            suffix="VNĐ"
            placeholder="0"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 block">Lọc mạng On-chain</label>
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

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 block">Chu kỳ quét (giây)</label>
          <input
            type="number"
            min={10}
            max={300}
            value={pollIntervalSeconds}
            onChange={(e) => setPollIntervalSeconds(Math.max(10, Math.min(300, Number(e.target.value) || 20)))}
            className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white font-mono focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Toggles */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
        <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3">
          <ToggleSwitch
            checked={isActive}
            onChange={setIsActive}
            variant="emerald"
            size="md"
            label="Kích hoạt binance_Provider"
            description="Tự động quét nạp/rút USDT và khớp đơn thanh toán"
          />
        </div>
        <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3">
          <ToggleSwitch
            checked={recordOutbound}
            onChange={setRecordOutbound}
            variant="amber"
            size="md"
            label="Ghi nhận biến động tiền ra (OUT)"
            description="Lưu biên lai & trừ ví USDT khi có lệnh rút khỏi Binance"
          />
        </div>
      </div>

      {/* Test Result Banner */}
      {testResult && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            testResult.isReadOnlySafe
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
              : "bg-amber-500/10 border-amber-500/30 text-amber-200"
          }`}
        >
          {testResult.isReadOnlySafe ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="font-bold">
              Kết nối Binance thành công ({testResult.latencyMs}ms) · Read-Only:{" "}
              {testResult.enableReading ? "Có" : "Không"} · Khóa IP:{" "}
              {testResult.ipRestrict ? "Đã bật" : "Chưa giới hạn IP"}
            </div>
            {testResult.riskyPermissions.length > 0 && (
              <div className="text-amber-300">
                Cảnh báo: Key đang bật quyền nhạy cảm ({testResult.riskyPermissions.join(", ")}). Bạn nên tắt các quyền này trên Binance, chỉ giữ Enable Reading!
              </div>
            )}
          </div>
        </div>
      )}

      {/* Actions Footer */}
      <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-800/80">
        <button
          type="button"
          onClick={handleTestConnection}
          disabled={testing}
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-bold border border-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
          <span>Kiểm tra kết nối API</span>
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white text-xs font-bold shadow-lg shadow-amber-950/40 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>Lưu Cấu Hình binance_Provider</span>
        </button>
      </div>
    </div>
  );
};
