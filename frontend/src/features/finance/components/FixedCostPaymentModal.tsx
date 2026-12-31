import React, { useEffect, useState } from "react";
import { FixedCost } from "../types";
import { CreditCard, CheckCircle2, Wallet, Receipt, AlertCircle, RefreshCw, Banknote } from "lucide-react";
import { formatVND } from "@/shared/utils";
import { CurrencyInputVN, CustomSelect } from "@/shared/components";
import { BaseModal } from "@/shared/components/BaseModal";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  fixedCost: FixedCost | null;
  onSuccess: () => void;
  defaultPeriodMonth?: string;
}

interface LiquidityAccount {
  id: number;
  accountType?: "bank" | "cash";
  label: string;
  detail: string;
  balance?: number;
}

export const FixedCostPaymentModal: React.FC<Props> = ({
  isOpen,
  onClose,
  fixedCost,
  onSuccess,
  defaultPeriodMonth,
}) => {
  const [fundingSource, setFundingSource] = useState<"RECEIPT" | "ACCOUNT" | "CASH">("RECEIPT");
  const [accounts, setAccounts] = useState<LiquidityAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<number | "">("");
  const [unallocatedReceipts, setUnallocatedReceipts] = useState<any[]>([]);
  const [selectedReceiptId, setSelectedReceiptId] = useState<number | "">("");
  const [amount, setAmount] = useState<string>("");
  const [periodMonth, setPeriodMonth] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !fixedCost) return;

    let active = true;
    setFundingSource("RECEIPT");
    setSelectedReceiptId("");
    setAmount("");
    const now = new Date();
    setPeriodMonth(defaultPeriodMonth ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
    setNote(`Thanh toán chi phí "${fixedCost.name}"`);
    setErrorMessage(null);

    setLoading(true);
    Promise.all([
      fetch("/api/wallets/shop-bank-accounts").then((res) => (res.ok ? res.json() : { items: [] })),
      fetch("/api/finance/unallocated-receipts").then((res) => (res.ok ? res.json() : { items: [] })),
    ])
      .then(([bankData, receiptData]) => {
        if (!active) return;
        const banks = (bankData.items || [])
          .filter((a: any) => a.isActive)
          .map((a: any) => {
            const isCashAcc = a.accountType === "cash" || a.bankShortCode === "CASH";
            const scopePrefix = isCashAcc ? "💵 [Tiền mặt]" : a.accountScope === "PERSONAL" ? "💳 [Cá nhân]" : "🏢 [Shop]";
            return {
              id: Number(a.id),
              accountType: isCashAcc ? "cash" : "bank",
              label: `${scopePrefix} ${a.label || a.bankDisplayName || (isCashAcc ? "Ví Tiền Mặt" : "Ngân hàng")}`,
              detail: isCashAcc ? "Ví tiền mặt cá nhân" : `${a.accountNumber} • ${a.accountHolder}`,
              balance: Number(a.balance || 0),
            };
          });
        setAccounts(banks);
        if (banks.length > 0) setSelectedAccountId(banks[0].id);

        const recs = receiptData.items || [];
        // Ưu tiên các biên lai tiền ra
        const outRecs = recs.filter((r: any) => r.transfer_type === "out" || Number(r.amount) > 0);
        setUnallocatedReceipts(outRecs);

        // Tự động tìm biên lai khớp chính xác số tiền
        const matched = outRecs.find(
          (r: any) => Number(r.unallocated_amount ?? r.amount) === Number(fixedCost.amount)
        );
        if (matched) {
          setSelectedReceiptId(Number(matched.id));
          setAmount(String(matched.unallocated_amount ?? matched.amount));
        }
      })
      .catch((err) => console.error("Lỗi nạp dữ liệu thanh toán:", err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [isOpen, fixedCost, defaultPeriodMonth]);

  if (!isOpen || !fixedCost) return null;

  const selectReceipt = (id: number | "") => {
    const receipt = unallocatedReceipts.find((item) => Number(item.id) === id);
    setSelectedReceiptId(id);
    setAmount(receipt ? String(receipt.unallocated_amount ?? receipt.amount) : "");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      setErrorMessage("Số tiền thanh toán phải lớn hơn 0");
      return;
    }

    if (fundingSource === "RECEIPT" && !selectedReceiptId) {
      setErrorMessage("Vui lòng chọn một biên lai tiền ra để khớp");
      return;
    }

    if (fundingSource === "ACCOUNT" && !selectedAccountId) {
      setErrorMessage("Vui lòng chọn tài khoản ngân hàng chi tiền");
      return;
    }

    setSubmitting(true);
    try {
      const payload: any = {
        amount: numAmount,
        periodMonth: periodMonth.trim(),
        note: fundingSource === "CASH"
          ? ["Đã trả bằng tiền mặt", note.trim()].filter(Boolean).join(" · ")
          : note.trim(),
      };

      const defaultCashAccount = accounts.find((a) => a.accountType === "cash");
      if (fundingSource === "RECEIPT") {
        payload.receiptId = Number(selectedReceiptId);
      } else if (fundingSource === "ACCOUNT") {
        payload.financialAccountId = Number(selectedAccountId);
      } else if (fundingSource === "CASH" && defaultCashAccount) {
        payload.financialAccountId = Number(defaultCashAccount.id);
      }

      const res = await fetch(`/api/finance/fixed-costs/${fixedCost.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || "Thanh toán thất bại");
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || "Đã xảy ra lỗi");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      closeOnEsc={!submitting}
      hideCloseButton={submitting}
      size="lg"
      title="Thanh Toán Chi Phí Cố Định"
      subtitle={`${fixedCost.name} • ${formatVND(fixedCost.amount)}/tháng`}
      icon={
        <div className="p-2.5 rounded-xl bg-purple-500/15 text-purple-400 border border-purple-500/30">
          <CreditCard className="w-5 h-5" />
        </div>
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/80 transition-colors cursor-pointer disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            form="fixed-cost-payment-form"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs shadow-lg shadow-purple-900/40 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 active:scale-95"
          >
            {submitting ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Đang xử lý...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Xác Nhận Đã Thanh Toán</span>
              </>
            )}
          </button>
        </>
      }
    >
      <form id="fixed-cost-payment-form" onSubmit={handleSubmit} className="space-y-4">
        {errorMessage && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Funding Source Selector */}
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
            Nguồn tiền thanh toán
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                if (fundingSource === "RECEIPT") return;
                setFundingSource("RECEIPT");
                selectReceipt(selectedReceiptId);
              }}
              className={`p-3 rounded-xl border text-left flex flex-col gap-1.5 transition-all cursor-pointer ${
                fundingSource === "RECEIPT"
                  ? "bg-cyan-500/15 border-cyan-500/50 text-cyan-300 shadow-sm"
                  : "bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-cyan-400 shrink-0" />
                <span className="text-xs font-bold text-slate-100">Gán Biên Lai</span>
              </div>
              <span className="text-[10px] text-slate-400 leading-tight">Tiền ra chưa phân bổ</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (fundingSource === "RECEIPT") setAmount(String(fixedCost.amount || 0));
                setFundingSource("ACCOUNT");
              }}
              className={`p-3 rounded-xl border text-left flex flex-col gap-1.5 transition-all cursor-pointer ${
                fundingSource === "ACCOUNT"
                  ? "bg-purple-500/15 border-purple-500/50 text-purple-300 shadow-sm"
                  : "bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-purple-400 shrink-0" />
                <span className="text-xs font-bold text-slate-100">Trừ Ví / TK</span>
              </div>
              <span className="text-[10px] text-slate-400 leading-tight">Trực tiếp từ ngân hàng</span>
            </button>

            <button
              type="button"
              aria-pressed={fundingSource === "CASH"}
              onClick={() => {
                if (fundingSource === "RECEIPT") setAmount(String(fixedCost.amount || 0));
                setFundingSource("CASH");
              }}
              className={`p-3 rounded-xl border text-left flex flex-col gap-1.5 transition-all cursor-pointer ${
                fundingSource === "CASH"
                  ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-300 shadow-sm"
                  : "bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center gap-2">
                <Banknote className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-xs font-bold text-slate-100">Tiền mặt</span>
              </div>
              <span className="text-[10px] text-slate-400 leading-tight">
                {accounts.some((a) => a.accountType === "cash")
                  ? "Tự trừ vào Ví Tiền Mặt"
                  : "Không trừ ví/ngân hàng"}
              </span>
            </button>
          </div>
        </div>

        {/* If RECEIPT */}
        {fundingSource === "RECEIPT" && (
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Chọn biên lai tiền ra *
            </label>
            {loading ? (
              <div className="p-3 bg-slate-950/60 rounded-xl text-xs text-slate-400">Đang tải biên lai...</div>
            ) : unallocatedReceipts.length === 0 ? (
              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-300">
                Không có biên lai tiền ra nào chưa phân bổ. Bạn có thể chọn "Trừ Ví / TK" hoặc "Tiền mặt".
              </div>
            ) : (
              <CustomSelect
                value={selectedReceiptId ? String(selectedReceiptId) : ""}
                onChange={(val) => selectReceipt(val ? Number(val) : "")}
                size="sm"
                accent="cyan"
                placeholder="-- Chọn biên lai tiền ra --"
                className="bg-slate-950/80 border-slate-800 font-semibold"
                options={unallocatedReceipts.map((r) => ({
                  value: String(r.id),
                  label: `#${r.sepay_transaction_id || r.reference_code || r.id} • ${formatVND(r.unallocated_amount ?? r.amount)} • ${r.note || r.sender || "Tiền ra"}`,
                }))}
              />
            )}
          </div>
        )}

        {/* If ACCOUNT */}
        {fundingSource === "ACCOUNT" && (
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Tài khoản ngân hàng chi tiền *
            </label>
            <CustomSelect
              value={selectedAccountId ? String(selectedAccountId) : ""}
              onChange={(val) => setSelectedAccountId(val ? Number(val) : "")}
              size="sm"
              accent="purple"
              placeholder="-- Chọn tài khoản ngân hàng --"
              className="bg-slate-950/80 border-slate-800 font-semibold"
              options={accounts.map((a) => ({
                value: String(a.id),
                label: `${a.label} (${formatVND(a.balance || 0)})`,
              }))}
            />
          </div>
        )}

        {/* Month & Amount */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Kỳ thanh toán (Tháng) *
            </label>
            <input
              type="text"
              value={periodMonth}
              onChange={(e) => setPeriodMonth(e.target.value)}
              placeholder="YYYY-MM"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Số tiền thanh toán (VNĐ) *
            </label>
            <CurrencyInputVN
              value={Number(amount) || 0}
              onChange={(val) => setAmount(val > 0 ? String(val) : "")}
              accentColor="emerald"
              suffix="₫"
              placeholder="0"
              className="px-3.5 py-2.5 rounded-xl text-xs"
            />
          </div>
        </div>

        {/* Note */}
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
            Ghi chú giao dịch
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="VD: Thanh toán tiền server tháng 12"
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-slate-200 text-xs focus:outline-none focus:border-cyan-500"
          />
        </div>

        <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 text-[11px] text-purple-300 space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
            Chuẩn Hóa Kế Toán &amp; Bảo Toàn Tài Sản Ròng
          </div>
          <p className="text-slate-400">
            Khoản này sau khi thanh toán sẽ đưa nghĩa vụ nợ tháng về 0 ₫, giúp Tài Sản Ròng và Lợi Nhuận không bị trừ lặp.
          </p>
        </div>
      </form>
    </BaseModal>
  );
};

