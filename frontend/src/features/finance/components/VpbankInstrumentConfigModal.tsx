import React, { useEffect, useState } from "react";
import { BaseModal } from "@/shared/components/BaseModal";
import { fetchVpbankInstrumentConfig, saveVpbankInstrumentConfig } from "../api/financeApiClient";
import type { VpbankInstrumentTargetKind } from "../types";

interface Props {
  targetKind: VpbankInstrumentTargetKind;
  targetId: number;
  targetName: string;
  initialAccountNumber?: string | null;
  initialCardNumber?: string | null;
  onClose: () => void;
  onSaved?: () => void;
}

export const VpbankInstrumentConfigModal: React.FC<Props> = ({
  targetKind, targetId, targetName, initialAccountNumber, initialCardNumber, onClose, onSaved,
}) => {
  const [accountNumber, setAccountNumber] = useState(initialAccountNumber || "");
  const [cardNumber, setCardNumber] = useState(initialCardNumber || "");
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
        setLoaded(true);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Không thể tải cấu hình VPBank");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [targetKind, targetId, initialAccountNumber, initialCardNumber]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!loaded || saving) return;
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

  return <BaseModal isOpen onClose={onClose} closeOnEsc={!saving} hideCloseButton={saving} title={`Cấu hình VPBank · ${targetName}`}>
    <form onSubmit={save} className="space-y-4">
      <label className="block text-sm text-slate-300">Số tài khoản
        <input value={accountNumber} onChange={(event) => setAccountNumber(event.target.value)} disabled={!loaded || saving} className="mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-white" autoComplete="off" inputMode="numeric" />
      </label>
      <label className="block text-sm text-slate-300">Số thẻ
        <input value={cardNumber} onChange={(event) => setCardNumber(event.target.value)} disabled={!loaded || saving} className="mt-1 w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-white" autoComplete="off" inputMode="numeric" />
      </label>
      {loading && <p role="status" className="text-sm text-slate-300">Đang tải cấu hình…</p>}
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={saving} className="rounded-lg px-3 py-2 text-slate-300">Hủy</button>
        <button type="submit" disabled={!loaded || saving} className="rounded-lg bg-cyan-500 px-3 py-2 font-semibold text-slate-950 disabled:opacity-50">
          {saving ? "Đang lưu…" : "Lưu cấu hình"}
        </button>
      </div>
    </form>
  </BaseModal>;
};
