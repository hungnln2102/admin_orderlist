import React, { useEffect, useState } from "react";
import {
  Mail,
  Key,
  CheckCircle2,
  AlertTriangle,
  Zap,
  Loader2,
  RefreshCw,
  ExternalLink,
  Eye,
  EyeOff,
  Save,
} from "lucide-react";
import { CustomSelect, ToggleSwitch } from "@/shared/components";

interface VpbankMailboxTabProps {
  onShowToast: (type: "success" | "error", message: string) => void;
}

interface MailboxConfigData {
  email: string;
  hasAppPassword: boolean;
  appPasswordMasked?: string;
  host: string;
  port: number;
  tls: boolean;
  syncMode: "IDLE" | "POLLING";
  isActive: boolean;
  workerState?: string;
  lastSuccessAt?: string | null;
  lastErrorCode?: string | null;
  lastErrorMessage?: string | null;
}

export const VpbankMailboxTab: React.FC<VpbankMailboxTabProps> = ({ onShowToast }) => {
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form states
  const [email, setEmail] = useState("");
  const [appPassword, setAppPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [syncMode, setSyncMode] = useState<"IDLE" | "POLLING">("IDLE");
  const [isActive, setIsActive] = useState(true);
  const [host, setHost] = useState("imap.gmail.com");
  const [port, setPort] = useState(993);
  const [hasAppPassword, setHasAppPassword] = useState(false);
  const [workerState, setWorkerState] = useState<string>("STOPPED");
  const [lastSuccessAt, setLastSuccessAt] = useState<string | null>(null);
  const [lastErrorMessage, setLastErrorMessage] = useState<string | null>(null);

  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  const fetchConfig = async () => {
    setLoading(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/finance/vpbank/mailbox-config");
      const body = await res.json();
      if (body.success && body.data) {
        const d: MailboxConfigData = body.data;
        setEmail(d.email || "");
        setSyncMode(d.syncMode || "IDLE");
        setIsActive(Boolean(d.isActive));
        setHost(d.host || "imap.gmail.com");
        setPort(d.port || 993);
        setHasAppPassword(Boolean(d.hasAppPassword));
        setWorkerState(d.workerState || "STOPPED");
        setLastSuccessAt(d.lastSuccessAt || null);
        setLastErrorMessage(d.lastErrorMessage || null);
        setAppPassword(""); // Không nạp mật khẩu thô ra ngoài UI
      }
    } catch (err: any) {
      onShowToast("error", err?.message || "Không thể tải cấu hình Mailbox VPBank");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  const handleTestConnection = async () => {
    if (!email.trim()) {
      onShowToast("error", "Vui lòng nhập Email Gmail trước khi kiểm tra");
      return;
    }
    if (!appPassword.trim() && !hasAppPassword) {
      onShowToast("error", "Vui lòng nhập Mật khẩu ứng dụng (App Password) để kiểm tra");
      return;
    }

    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/finance/vpbank/mailbox-config/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          appPassword: appPassword.trim(),
          host,
          port,
        }),
      });
      const body = await res.json();
      if (body.success) {
        setTestResult({
          success: true,
          message: body.data?.message || "Bắt tay kết nối TLS Socket với Gmail thành công!",
          latencyMs: body.data?.latencyMs,
        });
        onShowToast("success", "Kiểm tra kết nối IMAP thành công!");
      } else {
        setTestResult({
          success: false,
          message: body.error || "Không thể kết nối tới máy chủ IMAP",
        });
        onShowToast("error", body.error || "Kết nối IMAP thất bại");
      }
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : "Lỗi kiểm tra kết nối";
      setTestResult({ success: false, message: msg });
      onShowToast("error", msg);
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      onShowToast("error", "Vui lòng nhập Email Gmail");
      return;
    }
    if (!hasAppPassword && !appPassword.trim()) {
      onShowToast("error", "Vui lòng nhập Mật khẩu ứng dụng (App Password)");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/finance/vpbank/mailbox-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          appPassword: appPassword.trim(),
          host,
          port,
          syncMode,
          isActive,
        }),
      });
      const body = await res.json();
      if (body.success) {
        onShowToast("success", "Đã lưu cấu hình Mailbox VPBank thành công!");
        setAppPassword("");
        await fetchConfig();
      } else {
        onShowToast("error", body.error || "Lưu cấu hình thất bại");
      }
    } catch (err: any) {
      onShowToast("error", err?.message || "Lỗi khi lưu cấu hình Mailbox");
    } finally {
      setSaving(false);
    }
  };

  const isOnline = workerState === "ONLINE" || workerState === "IDLE";

  return (
    <form
      onSubmit={handleSave}
      className="rounded-2xl bg-[#111C31] border border-sky-400/[0.16] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3.5 bg-[#0B1324] border-b border-sky-400/[0.12] flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
            <Mail className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">
              Mailbox VPBank (Gmail IMAP)
            </h3>
            <p className="text-[11px] text-slate-400 truncate">
              Đọc email biến động số dư &amp; sao kê thẻ tín dụng
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
            onClick={fetchConfig}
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
        {/* Gmail */}
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-300 flex items-center justify-between gap-2">
            <span>Địa chỉ Gmail nhận thông báo VPBank</span>
            <span className="text-[10.5px] font-normal text-slate-500 font-mono">
              customercare@vpbank.com.vn
            </span>
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="yourname@gmail.com"
            className="input-m2 w-full px-3 py-2 rounded-xl text-xs font-mono text-slate-100 placeholder:text-slate-500"
          />
        </div>

        {/* App Password */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-bold text-slate-300">
              Mật khẩu ứng dụng (Google App Password 16 ký tự)
            </label>
            {hasAppPassword && (
              <span className="text-[10.5px] font-semibold text-emerald-300 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                Đã lưu trong DB
              </span>
            )}
          </div>
          <div className="relative">
            <Key className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type={showPassword ? "text" : "password"}
              value={appPassword}
              onChange={(e) => setAppPassword(e.target.value)}
              placeholder={
                hasAppPassword
                  ? "•••••••••••••••• (Để trống nếu giữ mật khẩu cũ)"
                  : "Nhập 16 ký tự Google App Password"
              }
              className="input-m2 w-full pl-9 pr-9 py-2 rounded-xl text-xs font-mono text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1 cursor-pointer"
              tabIndex={-1}
            >
              {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* 1 hàng 3 ô: Host, Port, Chế độ */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-5 space-y-1">
            <label className="text-[11px] font-bold text-slate-300 block">Máy chủ IMAP</label>
            <input
              type="text"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              className="input-m2 w-full px-3 py-2 rounded-xl text-xs font-mono text-slate-100"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label className="text-[11px] font-bold text-slate-300 block">Port</label>
            <input
              type="number"
              value={port}
              onChange={(e) => setPort(Number(e.target.value) || 993)}
              className="input-m2 w-full px-2.5 py-2 rounded-xl text-xs font-mono text-slate-100"
            />
          </div>

          <div className="sm:col-span-5 space-y-1">
            <label className="text-[11px] font-bold text-slate-300 block">Chế độ đồng bộ</label>
            <CustomSelect
              value={syncMode}
              onChange={(val) => setSyncMode(val as "IDLE" | "POLLING")}
              size="sm"
              accent="emerald"
              searchable={false}
              options={[
                { value: "IDLE", label: "Realtime IDLE (Khuyên dùng)" },
                { value: "POLLING", label: "Quét định kỳ (60s)" },
              ]}
            />
          </div>
        </div>

        {/* Hướng dẫn thu gọn (details) */}
        <details className="rounded-xl bg-[#070C17]/80 border border-dashed border-sky-400/20 px-3 py-2">
          <summary className="text-[11.5px] font-semibold text-sky-300 cursor-pointer select-none">
            Hướng dẫn tạo Google App Password (bấm để xem)
          </summary>
          <ol className="mt-2 pl-4 list-decimal space-y-1 text-[11px] text-slate-400">
            <li>Bật Xác minh 2 bước (2-Step Verification) trên tài khoản Gmail.</li>
            <li>
              Truy cập{" "}
              <a
                href="https://myaccount.google.com/apppasswords"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 underline font-semibold"
              >
                myaccount.google.com/apppasswords
                <ExternalLink className="w-3 h-3" />
              </a>{" "}
              → tạo app tên <code className="text-emerald-300 font-mono">VPBank Ingestion</code>.
            </li>
            <li>Sao chép chuỗi 16 ký tự và dán vào ô Mật khẩu ứng dụng phía trên rồi bấm Lưu.</li>
          </ol>
        </details>

        {/* Test result & Error */}
        {testResult && (
          <div
            className={`p-2.5 rounded-xl border text-[11.5px] flex items-start gap-2 ${
              testResult.success
                ? "bg-emerald-500/10 border-emerald-400/30 text-emerald-200"
                : "bg-rose-500/10 border-rose-400/30 text-rose-200"
            }`}
          >
            {testResult.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <div className="font-semibold">{testResult.message}</div>
              {testResult.latencyMs !== undefined && (
                <div className="text-[10.5px] text-emerald-300 font-mono">
                  Độ trễ TLS: {testResult.latencyMs} ms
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
        <div className="text-[11px] text-slate-400">
          Đồng bộ:{" "}
          <strong className="text-slate-200 font-mono">
            {lastSuccessAt ? new Date(lastSuccessAt).toLocaleString("vi-VN") : "Chưa có"}
          </strong>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing || saving}
            className="px-3 py-1.5 rounded-xl bg-[#111C31] hover:bg-[#162440] text-slate-200 border border-sky-400/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
            ) : (
              <Zap className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>{testing ? "Đang thử..." : "Kiểm tra"}</span>
          </button>

          <button
            type="submit"
            disabled={saving || testing}
            className="btn-3d-primary px-4 py-1.5 rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{saving ? "Đang lưu..." : "Lưu cấu hình"}</span>
          </button>
        </div>
      </div>
    </form>
  );
};

