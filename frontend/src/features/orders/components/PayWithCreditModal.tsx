import React, { useState, useEffect, useMemo } from "react";
import { X, CreditCard, Check, Search } from "lucide-react";
import { Order } from "../types";
import { useNotification } from "@/shared/context/NotificationContext";
import { ToggleSwitch } from "@/shared/components";
import { formatCurrency } from "@/shared/utils";
import { ordersApiClient } from "../api/ordersApiClient";

interface CreditNote {
  id: number;
  credit_code: string;
  customer_name: string;
  available_amount: number;
  status: string;
}

interface PayWithCreditModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: Order | null;
  onSuccess: () => void;
}

function getOrderSuffixInfo(order: Order | null): { fullPrice: number; basePrice: number; suffix: number } {
  const fullPrice = Number(order?.price || 0);
  const gross = Number(order?.gross_selling_price || 0);
  if (fullPrice > 0 && gross > 0 && fullPrice > gross) {
    const diff = Math.round(fullPrice - gross);
    if (diff >= 1 && diff <= 100) {
      return { fullPrice, basePrice: gross, suffix: diff };
    }
  }
  if (fullPrice > 0 && gross <= 0) {
    const rem = Math.round(fullPrice) % 100;
    if (rem >= 1 && rem <= 99) {
      return { fullPrice, basePrice: fullPrice - rem, suffix: rem };
    }
  }
  return { fullPrice, basePrice: fullPrice, suffix: 0 };
}

export const PayWithCreditModal: React.FC<PayWithCreditModalProps> = ({
  isOpen,
  onClose,
  order,
  onSuccess,
}) => {
  const notify = useNotification();
  const [credits, setCredits] = useState<CreditNote[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedCreditIds, setSelectedCreditIds] = useState<number[]>([]);
  const [waiveSuffix, setWaiveSuffix] = useState<boolean>(true);
  const [search, setSearch] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);

  const { fullPrice, basePrice, suffix } = useMemo(() => getOrderSuffixInfo(order), [order]);

  useEffect(() => {
    if (isOpen) {
      fetchAvailableCredits();
      setSelectedCreditIds([]);
      setWaiveSuffix(suffix > 0);
      setSearch("");
    }
  }, [isOpen, order?.id, suffix]);

  const fetchAvailableCredits = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/credits?group=available&limit=50");
      const data = await res.json();
      if (data && data.items) {
        setCredits(data.items);
      }
    } catch (err) {
      console.error("Lỗi tải danh sách credit:", err);
      notify.error("Không thể tải danh sách credit khả dụng.");
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !order) return null;

  const targetPrice = suffix > 0 && waiveSuffix ? basePrice : fullPrice;
  const filteredCredits = credits.filter(
    (c) =>
      c.credit_code.toLowerCase().includes(search.toLowerCase()) ||
      (c.customer_name || "").toLowerCase().includes(search.toLowerCase())
  );

  const selectedCredits = selectedCreditIds
    .map((id) => credits.find((c) => c.id === id))
    .filter((c): c is CreditNote => Boolean(c));
  const totalSelectedCredit = selectedCredits.reduce((sum, c) => sum + Number(c.available_amount || 0), 0);
  const remainingShortfall = Math.max(0, targetPrice - totalSelectedCredit);
  const isEnoughTotal = selectedCredits.length > 0 && totalSelectedCredit >= targetPrice;

  const toggleCreditSelection = (creditId: number) => {
    setSelectedCreditIds((prev) =>
      prev.includes(creditId) ? prev.filter((id) => id !== creditId) : [...prev, creditId]
    );
  };

  const handleSubmit = async () => {
    if (selectedCreditIds.length === 0) {
      notify.warning("Vui lòng chọn ít nhất một mã credit để thanh toán.");
      return;
    }

    if (totalSelectedCredit < targetPrice) {
      notify.warning(
        `Tổng số dư credit đã chọn (${formatCurrency(totalSelectedCredit)}) chưa đủ để thanh toán đơn hàng (${formatCurrency(targetPrice)}).`
      );
      return;
    }

    setSubmitting(true);
    try {
      await ordersApiClient.payOrderWithCredit(order.id, selectedCreditIds, {
        waiveSuffix: suffix > 0 && waiveSuffix,
      });
      const codesText = selectedCredits.map((c) => c.credit_code).join(", ");
      notify.success(`Thanh toán đơn #${order.id_order} bằng credit (${codesText}) thành công!`);
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error("Lỗi thanh toán bằng credit:", err);
      notify.error(err.message || "Lỗi hệ thống khi thanh toán bằng credit.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-[#0a1225] border border-slate-700/50 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-gradient-to-r from-slate-900 to-[#0a1225]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 flex items-center justify-center bg-cyan-500/10 text-cyan-400 rounded-xl border border-cyan-500/20">
              <CreditCard className="w-4.5 h-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Thanh Toán Bằng Credit</h3>
              <p className="text-[11px] text-slate-400">
                Đơn hàng: <span className="text-cyan-300 font-mono font-bold">#{order.id_order}</span>{" "}
                (Cần: <span className="text-emerald-300 font-mono font-semibold">{formatCurrency(targetPrice)}</span>)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto custom-scrollbar flex-1">
          {suffix > 0 && (
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-3">
              <ToggleSwitch
                checked={waiveSuffix}
                onChange={setWaiveSuffix}
                label={`Bỏ qua suffix (+${formatCurrency(suffix)})`}
                description={`Tính theo giá gốc ${formatCurrency(basePrice)} thay vì ${formatCurrency(fullPrice)}`}
                variant="cyan"
                size="sm"
              />
            </div>
          )}

          <div className="relative">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
            <input
              type="text"
              placeholder="Tìm kiếm mã credit hoặc tên khách..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="space-y-2 max-h-[280px] overflow-y-auto custom-scrollbar">
            {loading ? (
              <div className="py-8 text-center text-slate-400 text-xs">Đang tải danh sách credit...</div>
            ) : filteredCredits.length === 0 ? (
              <div className="py-8 text-center text-slate-500 text-xs">Không có credit khả dụng nào.</div>
            ) : (
              filteredCredits.map((c) => {
                const isSelected = selectedCreditIds.includes(c.id);
                const hasBalance = Number(c.available_amount || 0) > 0;

                return (
                  <div
                    key={c.id}
                    onClick={() => hasBalance && toggleCreditSelection(c.id)}
                    className={`p-3 rounded-xl border transition-all flex items-center justify-between ${
                      isSelected
                        ? "bg-cyan-950/40 border-cyan-500 text-white shadow-md shadow-cyan-950 cursor-pointer"
                        : hasBalance
                        ? "bg-slate-900/60 border-slate-800 hover:border-slate-700 text-slate-300 cursor-pointer"
                        : "bg-slate-900/30 border-slate-900 opacity-50 cursor-not-allowed"
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-xs text-cyan-300">{c.credit_code}</span>
                        <span className="text-xs text-slate-400">({c.customer_name || "Khách lẻ"})</span>
                      </div>
                      <div className="text-[11px] text-emerald-400 font-mono font-semibold">
                        Số dư: {formatCurrency(c.available_amount)}
                      </div>
                    </div>
                    <div>
                      {isSelected ? (
                        <div className="w-6 h-6 rounded-full bg-cyan-500 text-slate-950 flex items-center justify-center font-bold">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                      ) : (
                        <div className="w-6 h-6 rounded-full border border-slate-700" />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Selection summary */}
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Đã chọn ({selectedCredits.length} mã credit):</span>
              <span className="font-mono font-bold text-cyan-300">{formatCurrency(totalSelectedCredit)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Cần thanh toán:</span>
              <span className="font-mono font-bold text-slate-100">{formatCurrency(targetPrice)}</span>
            </div>
            {selectedCredits.length > 0 && (
              <div className={`pt-1 text-[11px] font-medium ${isEnoughTotal ? "text-emerald-400" : "text-rose-400"}`}>
                {isEnoughTotal
                  ? `Đủ số dư để thanh toán toàn bộ đơn hàng (trừ ${formatCurrency(targetPrice)}).`
                  : `Còn thiếu ${formatCurrency(remainingShortfall)} — có thể chọn thêm mã credit khác.`}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 flex justify-end gap-2 bg-slate-900/40">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!isEnoughTotal || submitting}
            className="px-5 py-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer flex items-center gap-2"
          >
            {submitting ? "Đang xử lý..." : "Xác nhận Thanh Toán"}
          </button>
        </div>
      </div>
    </div>
  );
};
