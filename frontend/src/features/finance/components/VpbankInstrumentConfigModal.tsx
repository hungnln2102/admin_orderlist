import React, { useEffect, useState } from "react";
import { BaseModal } from "@/shared/components/BaseModal";
import { formatVND } from "@/shared/utils";
import { activateVpbankBaseline, fetchVpbankInstrumentConfig, saveVpbankInstrumentConfig } from "../api/financeApiClient";
import type { VpbankBaselineInfo, VpbankInstrumentTargetKind } from "../types";

interface Props {
  targetKind: VpbankInstrumentTargetKind;
  targetId: number;
  targetName: string;
  initialAccountNumber?: string | null;
  initialCardNumber?: string | null;
  onClose: () => void;
  onSaved?: () => void;
}

function toLocalDateTimeInput(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const VpbankInstrumentConfigModal: React.FC<Props> = ({
  targetKind, targetId, targetName, initialAccountNumber, initialCardNumber, onClose, onSaved,
}) => {
  const [accountNumber, setAccountNumber] = useState(initialAccountNumber || "");
  const [cardNumber, setCardNumber] = useState(initialCardNumber || "");
  const [currentBalance, setCurrentBalance] = useState<number | null>(null);
  const [baseline, setBaseline] = useState<VpbankBaselineInfo | null>(null);
  const [baselineBalance, setBaselineBalance] = useState("");
  const [observedAtInput, setObservedAtInput] = useState(() => toLocalDateTimeInput());
  const [evidenceId, setEvidenceId] = useState(() => `MANUAL_BASELINE_${new Date().toISOString().slice(0, 10)}`);
  const [activatingBaseline, setActivatingBaseline] = useState(false);
  const [baselineMessage, setBaselineMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchVpbankInstrumentConfig(targetKind, targetId)
      .then((data) => {
        if (!active) return;
        setAccountNumber(data.accountNumber ?? initialAccountNumber ?? "");
        setCardNumber(data.cardNumber ?? initialCardNumber ?? "");
        if (typeof data.currentBalance === "number") {
          setCurrentBalance(data.currentBalance);
          setBaselineBalance(String(Math.round(data.currentBalance)));
        }
        setBaseline(data.baseline ?? null);
        setLoaded(true);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Không thể tải cấu hình VPBank");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [targetKind, targetId, initialAccountNumber, initialCardNumber]);

  const busy = saving || activatingBaseline;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!loaded || busy) return;
    setSaving(true);
    setError(null);
    try {
      await saveVpbankInstrumentConfig(targetKind, targetId, {
        accountNumber: accountNumber.trim() || null,
        cardNumber: cardNumber.trim() || null,
      });
      onSaved?.();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể lưu cấu hình VPBank");
    } finally {
      setSaving(false);
    }
  };

  const handleActivateBaseline = async () => {
    if (!loaded || busy) return;
    const parsedBalance = Number(baselineBalance.replace(/[^\d-]/g, ""));
    if (!Number.isSafeInteger(parsedBalance)) {
      setError("Số dư baseline phải là số nguyên VND hợp lệ.");
      return;
    }
    const parsedDate = new Date(observedAtInput);
    if (!observedAtInput || Number.isNaN(parsedDate.getTime())) {
      setError("Thời điểm đối chiếu không hợp lệ.");
      return;
    }
    if (!evidenceId.trim()) {
      setError("Vui lòng nhập mã bằng chứng đối soát.");
      return;
    }
    setActivatingBaseline(true);
    setError(null);
    setBaselineMessage(null);
    try {
      const activated = await activateVpbankBaseline(targetId, {
        balance: parsedBalance,
        observedAt: parsedDate.toISOString(),
        evidenceId: evidenceId.trim(),
      });
      setBaseline(activated);
      setBaselineMessage("Đã chốt baseline thành công. Từ các biến động sau mốc này số dư sẽ tự động cập nhật.");
      onSaved?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể chốt baseline VPBank");
    } finally {
      setActivatingBaseline(false);
    }
  };

  return <BaseModal isOpen onClose={onClose} closeOnEsc={!busy} hideCloseButton={busy} title={`Cấu hình VPBank · ${targetName}`}>
    <form onSubmit={save} className="space-y-4">
      <label className="block text-sm text-slate-300">Số tài khoản
        <input value={accountNumber} onChange={(event) => setAccountNumber(event.target.value)} disabled={!loaded || busy} className="mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-white" autoComplete="off" inputMode="numeric" />
      </label>
      <label className="block text-sm text-slate-300">Số thẻ
        <input value={cardNumber} onChange={(event) => setCardNumber(event.target.value)} disabled={!loaded || busy} className="mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-white" autoComplete="off" inputMode="numeric" />
      </label>

      {loaded && targetKind === "PERSONAL_BANK_ACCOUNT" && (
        <div className="rounded-xl border border-slate-700/80 bg-slate-900/70 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Mốc số dư ban đầu (Baseline)
            </span>
            {baseline ? (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Đã chốt
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                Chưa chốt
              </span>
            )}
          </div>

          {baseline ? (
            <div className="text-xs text-slate-300 space-y-1">
              <div>Số dư baseline: <span className="font-mono font-bold text-emerald-300">{formatVND(baseline.balance)}</span></div>
              <div>Mốc thời gian: <span className="font-mono text-slate-200">{new Date(baseline.cutoverAt || baseline.observedAt).toLocaleString("vi-VN")}</span></div>
              <div>Bằng chứng: <span className="font-mono text-slate-200">{baseline.evidenceId}</span></div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-400">
                Số dư hiện tại trên hệ thống: <span className="font-mono font-bold text-cyan-300">{currentBalance !== null ? formatVND(currentBalance) : "—"}</span>.
                Hãy chỉnh số dư tài khoản khớp với app VPBank trước khi chốt baseline.
              </p>
              <label className="block text-xs text-slate-300">Số dư xác nhận (VND)
                <input
                  value={baselineBalance}
                  onChange={(event) => setBaselineBalance(event.target.value)}
                  disabled={busy}
                  className="mt-1 w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm text-white font-mono"
                  inputMode="numeric"
                />
              </label>
              <label className="block text-xs text-slate-300">Thời điểm đối chiếu
                <input
                  type="datetime-local"
                  value={observedAtInput}
                  onChange={(event) => setObservedAtInput(event.target.value)}
                  disabled={busy}
                  className="mt-1 w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm text-white"
                />
              </label>
              <label className="block text-xs text-slate-300">Mã bằng chứng / Ghi chú
                <input
                  value={evidenceId}
                  onChange={(event) => setEvidenceId(event.target.value)}
                  disabled={busy}
                  className="mt-1 w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm text-white"
                />
              </label>
              <button
                type="button"
                onClick={handleActivateBaseline}
                disabled={busy}
                className="w-full rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50 cursor-pointer"
              >
                {activatingBaseline ? "Đang chốt baseline…" : "Chốt baseline ngay"}
              </button>
            </div>
          )}
        </div>
      )}

      {loading && <p role="status" className="text-sm text-slate-300">Đang tải cấu hình…</p>}
      {baselineMessage && <p role="status" className="text-sm text-emerald-300">{baselineMessage}</p>}
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={busy} className="rounded-lg px-3 py-2 text-slate-300">Đóng</button>
        <button type="submit" disabled={!loaded || busy} className="rounded-lg bg-cyan-500 px-3 py-2 font-semibold text-slate-950 disabled:opacity-50">
          {saving ? "Đang lưu…" : "Lưu cấu hình"}
        </button>
      </div>
    </form>
  </BaseModal>;
};
