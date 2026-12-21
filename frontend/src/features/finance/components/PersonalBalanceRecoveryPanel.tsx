import React, { useCallback, useEffect, useRef, useState } from "react";
import { BaseModal, CurrencyInputVN, CustomSelect } from "@/shared/components";
import { formatVND } from "@/shared/utils";
import { useNotification } from "@/shared/context/NotificationContext";
import { useRealtimeEvent } from "@/shared/context/RealtimeContext";
import { apiClient } from "@/shared/api/apiClient";
import type {
  PersonalBalanceRecoveryAllocation,
  PersonalBalanceRecoveryCase,
  PersonalFinancialAccount,
  PersonalSpendingCategory,
} from "../types";

interface Props {
  onClose: () => void;
  initialAccountId: number | null;
  categories: PersonalSpendingCategory[];
  accounts: PersonalFinancialAccount[];
  onChanged: () => Promise<void>;
}

type Action =
  | { type: "allocate"; caseId: number }
  | { type: "reverse"; caseId: number; allocation: PersonalBalanceRecoveryAllocation };

const endpoint = "/api/finance/personal-balance-recoveries";
const pageSize = 50;
const statusLabels = {
  OPEN: "Lịch sử còn thiếu",
  RESOLVED: "Đã đối soát lịch sử",
  REVIEW_REQUIRED: "Cần kiểm tra lại",
};
const observationTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  dateStyle: "short",
  timeStyle: "medium",
});

async function requestRecovery<T>(path: string, options?: Parameters<typeof apiClient>[1]): Promise<T> {
  const response = await apiClient(path, options);
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.success) {
    throw new Error(body?.message || body?.error || "Không thể tải hoặc cập nhật đối soát VPBank");
  }
  return body.data as T;
}

export const PersonalBalanceRecoveryPanel: React.FC<Props> = ({
  onClose, initialAccountId, categories, accounts, onChanged,
}) => {
  const notify = useNotification();
  const [accountId, setAccountId] = useState(() => initialAccountId ? String(initialAccountId) : "");
  const [cases, setCases] = useState<PersonalBalanceRecoveryCase[]>([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [action, setAction] = useState<Action | null>(null);
  const [amount, setAmount] = useState(0);
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [saving, setSaving] = useState(false);
  const latestLoad = useRef(0);
  const savingRef = useRef(false);
  const previousSubmission = useRef<{ signature: string; key: string } | null>(null);

  const load = useCallback(async () => {
    const loadId = ++latestLoad.current;
    setLoading(true);
    setLoadError("");
    try {
      const query = new URLSearchParams({ limit: String(pageSize), offset: String(page * pageSize) });
      if (accountId) query.set("accountId", accountId);
      const result = await requestRecovery<{ cases: PersonalBalanceRecoveryCase[] }>(`${endpoint}?${query}`);
      if (loadId === latestLoad.current) setCases(result.cases);
    } catch (error) {
      if (loadId === latestLoad.current) {
        setLoadError(error instanceof Error ? error.message : "Không thể tải chênh lệch VPBank");
      }
    } finally {
      if (loadId === latestLoad.current) setLoading(false);
    }
  }, [accountId, page]);

  useEffect(() => {
    void load();
    return () => { latestLoad.current++; };
  }, [load]);
  useRealtimeEvent("FINANCIAL_ACCOUNT_MUTATED", () => { void load(); });

  const resetAction = (next: Action | null) => {
    setAction(next);
    setAmount(0);
    setDescription("");
    setCategoryId("");
    setSubmitError("");
    previousSubmission.current = null;
  };

  const activeCase = cases.find((item) => item.id === action?.caseId);
  const isReverse = action?.type === "reverse";
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!action || !activeCase || savingRef.current) return;
    const text = description.trim();
    if (!text) {
      setSubmitError(isReverse ? "Nhập lý do hoàn tác." : "Nhập nội dung phân bổ.");
      return;
    }
    const basePath = `${endpoint}/${action.caseId}/allocations`;
    const path = action.type === "reverse" ? `${basePath}/${action.allocation.id}/reverse` : basePath;
    const payload = isReverse
      ? { reason: text }
      : { amount, description: text, categoryId: categoryId ? Number(categoryId) : undefined };
    const signature = JSON.stringify([path, payload]);
    if (!isReverse && previousSubmission.current?.signature !== signature
      && (!Number.isSafeInteger(amount) || amount <= 0 || amount > activeCase.remainingAmount)) {
      setSubmitError("Số tiền phải lớn hơn 0 và không vượt phần chênh lệch còn lại.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSubmitError("");
    try {
      if (previousSubmission.current?.signature !== signature) {
        previousSubmission.current = { signature, key: crypto.randomUUID() };
      }
      await requestRecovery(path, {
        method: "POST",
        body: { ...payload, idempotencyKey: previousSubmission.current.key },
      });
      resetAction(null);
      notify.success(isReverse ? "Đã hoàn tác phân bổ." : "Đã lưu phân bổ chênh lệch.");
      await Promise.all([load(), onChanged()]);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Không thể lưu thay đổi");
      await load();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <BaseModal
      isOpen
      onClose={() => { if (!savingRef.current) onClose(); }}
      title="Đối soát số dư VPBank cá nhân"
      subtitle="Xem mốc đã đồng bộ số dư và phân bổ các khoản còn thiếu trong lịch sử."
      size="3xl"
      bodyClassName="p-4 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1">
          <p className="mb-1 text-xs font-medium text-slate-300">Tài khoản</p>
          <CustomSelect
            value={accountId}
            onChange={(value) => {
              setCases([]);
              resetAction(null);
              setPage(0);
              setAccountId(value);
            }}
            options={[
              { value: "", label: "Tất cả tài khoản VPBank cá nhân" },
              ...accounts.map((account) => ({ value: String(account.id), label: account.name })),
            ]}
            ariaLabel="Tài khoản đối soát"
            disabled={saving}
          />
        </div>
        <button type="button" onClick={() => void load()} disabled={loading || saving} className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 disabled:opacity-50">
          Tải lại
        </button>
      </div>
      {loading && <p role="status" className="text-sm text-slate-400">Đang tải dữ liệu đối soát…</p>}
      {loadError && <p role="alert" className="text-sm text-rose-300">{loadError}</p>}
      {!loading && !loadError && cases.length === 0 && (
        <p className="text-sm text-slate-400">{page ? "Đã hết lịch sử đối soát." : "Chưa có mốc đồng bộ số dư cho tài khoản đã chọn."}</p>
      )}
      {cases.map((item) => (
        <article key={item.id} className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-white">{accounts.find((account) => account.id === item.accountId)?.name || `Tài khoản #${item.accountId}`}</h4>
              <p className="text-xs text-slate-400">Mốc VPBank lúc {observationTime.format(new Date(item.observedAt))}</p>
            </div>
            <span className={`text-xs font-semibold ${item.status === "RESOLVED" ? "text-emerald-300" : "text-amber-300"}`}>
              {statusLabels[item.status]}
            </span>
          </div>
          {item.status === "REVIEW_REQUIRED" && (
            <p className="text-xs text-amber-300">Số dư hoặc thứ tự giao dịch tại mốc đã thay đổi. Kiểm tra các khoản đã phân bổ và hoàn tác khoản cần điều chỉnh.</p>
          )}
          <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            {[
              ["Số dư VPBank tại mốc", formatVND(item.observedBalance)],
              ["Sổ trước đồng bộ", formatVND(item.systemBalanceAtCheckpoint)],
              ["Điều chỉnh số dư", `${item.adjustmentAmount > 0 ? "+" : item.adjustmentAmount < 0 ? "−" : ""}${formatVND(Math.abs(item.adjustmentAmount))}`],
              ["Đã phân bổ", formatVND(item.allocatedAmount)],
              ["Còn lại", item.status === "REVIEW_REQUIRED" ? "Cần xác minh" : formatVND(item.remainingAmount)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-slate-400">{label}</dt>
                <dd className="mt-1 font-semibold text-white">{value}</dd>
              </div>
            ))}
          </dl>
          {item.allocations.length > 0 && (
            <ul className="space-y-2 border-t border-slate-800 pt-2">
              {item.allocations.map((allocation) => (
                <li key={allocation.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 break-words text-slate-300">
                    <span className="font-medium text-white">{allocation.description}</span> · {allocation.direction === "OUTFLOW" ? "−" : "+"}{formatVND(allocation.amount)}
                    {allocation.categoryId != null && (
                      <span> · {categories.find((category) => category.id === allocation.categoryId)?.name || `Danh mục #${allocation.categoryId}`}</span>
                    )}
                    <p>{observationTime.format(new Date(allocation.createdAt))} · {allocation.actorId}</p>
                    {allocation.reversedAt && (
                      <p className="text-rose-300">Đã hoàn tác lúc {observationTime.format(new Date(allocation.reversedAt))} · {allocation.reversedBy} · {allocation.reversalReason}</p>
                    )}
                  </div>
                  {!allocation.reversedAt && (
                    <button type="button" disabled={saving} onClick={() => resetAction({ type: "reverse", caseId: item.id, allocation })} className="rounded px-2 py-1 font-semibold text-rose-300 hover:bg-rose-500/10">
                      Hoàn tác<span className="sr-only"> {allocation.description}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {item.status === "OPEN" && item.remainingAmount > 0 && (
            <button type="button" disabled={saving} onClick={() => resetAction({ type: "allocate", caseId: item.id })} className="rounded px-2 py-1 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/10">
              Phân bổ chênh lệch
            </button>
          )}
          {action?.caseId === item.id && (
            <form key={action.type === "reverse" ? `reverse-${action.allocation.id}` : "allocate"} onSubmit={submit} className="space-y-3 rounded-xl border border-cyan-500/20 bg-cyan-950/20 p-3">
              <p className="text-sm font-medium text-white">
                {action.type === "reverse" ? `Hoàn tác: ${action.allocation.description}` : "Phân bổ vào lịch sử thu chi"}
              </p>
              {action.type === "allocate" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs text-slate-300">
                    <span>Số tiền</span>
                    <CurrencyInputVN autoFocus value={amount} onChange={setAmount} accentColor="cyan" disabled={saving} />
                  </label>
                  <div className="space-y-1 text-xs text-slate-300">
                    <p>Danh mục (tùy chọn)</p>
                    <CustomSelect
                      value={categoryId}
                      onChange={setCategoryId}
                      options={[{ value: "", label: "Không chọn" }, ...categories.filter((category) => category.isActive).map((category) => ({ value: String(category.id), label: category.name }))]}
                      ariaLabel="Danh mục phân bổ"
                      disabled={saving}
                    />
                  </div>
                </div>
              )}
              <label className="block space-y-1 text-xs text-slate-300">
                <span>{isReverse ? "Lý do hoàn tác" : "Nội dung"}</span>
                <input autoFocus={isReverse} value={description} onChange={(event) => setDescription(event.target.value)} disabled={saving} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" maxLength={500} required />
              </label>
              {submitError && <p role="alert" className="text-xs text-rose-300">{submitError}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <button type="submit" disabled={saving} className="rounded-lg bg-cyan-500 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">
                  {saving ? "Đang lưu…" : isReverse ? "Xác nhận hoàn tác" : "Lưu phân bổ"}
                </button>
                <button type="button" onClick={() => resetAction(null)} disabled={saving} className="rounded-lg px-3 py-2 text-xs text-slate-300 hover:bg-slate-800">
                  Hủy
                </button>
                <span className="text-xs text-slate-400">Thao tác chỉ cập nhật lịch sử phân bổ.</span>
              </div>
            </form>
          )}
        </article>
      ))}
      {(page > 0 || cases.length === pageSize) && (
        <nav aria-label="Trang lịch sử đối soát" className="flex items-center justify-between gap-2 text-sm text-slate-300">
          <button type="button" disabled={!page || loading || saving} onClick={() => { resetAction(null); setPage(page - 1); }} className="rounded-lg border border-slate-700 px-3 py-2 disabled:opacity-50">Trang trước</button>
          <span>Trang {page + 1}</span>
          <button type="button" disabled={cases.length < pageSize || loading || saving} onClick={() => { resetAction(null); setPage(page + 1); }} className="rounded-lg border border-slate-700 px-3 py-2 disabled:opacity-50">Trang sau</button>
        </nav>
      )}
    </BaseModal>
  );
};
