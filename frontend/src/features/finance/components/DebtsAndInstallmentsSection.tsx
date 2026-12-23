import React, { lazy, Suspense, useState, useEffect } from "react";
import { GlassCard } from "@/shared/components/GlassCard";
import { CurrencyInputVN } from "@/shared/components";
import { TablePagination } from "@/shared/components/TablePagination";
import { formatVND } from "@/shared/utils";
import { useNotification } from "@/shared/context/NotificationContext";
import { DebtDailyProgress, DebtPaymentLogItem, FixedCostPaymentLog, Installment, PersonalAsset } from "../types";
import {
  Calendar,
  CheckCircle2,
  Clock3,
  CreditCard,
  Edit2,
  History,
  Home,
  Plus,
  PlusCircle,
  RefreshCw,
  Settings2,
  Trash2,
  Wallet,
} from "lucide-react";
import { InstallmentModal } from "./InstallmentModal";
const PersonalAssetsModal = lazy(() => import("./PersonalAssetsModal").then((module) => ({ default: module.PersonalAssetsModal })));
import { DebtPaymentModal } from "./DebtPaymentModal";
import { VpbankInstrumentConfigModal } from "./VpbankInstrumentConfigModal";

/** Chuẩn hóa nhãn và màu sắc cho ô Lũy kế (N ngày) để phân biệt rõ thiếu (-), vượt (+), hay đủ. */
const getDailyCumulativeDisplay = (dailyProgress: DebtDailyProgress) => {
  if (dailyProgress.aheadAmount > 0) {
    return {
      labelClass: "text-emerald-300/85",
      valueClass: "text-emerald-300",
      text: `Vượt +${formatVND(dailyProgress.aheadAmount)}`,
    };
  }
  if (dailyProgress.dueToday > 0) {
    return {
      labelClass: "text-rose-300/85",
      valueClass: "text-rose-400",
      text: `Thiếu -${formatVND(dailyProgress.dueToday)}`,
    };
  }
  return {
    labelClass: "text-emerald-300/85",
    valueClass: "text-emerald-300",
    text: `Đủ ${formatVND(0)}`,
  };
};

interface Props {
  installments: Installment[];
  periodMonth: string;
  personalDebts: PersonalAsset[];
  supplierDebtTotal?: number;
  totalInstallmentsRemainingDebt: number;
  monthlyDebtBurden?: number;
  remainingToBreakEven: number;
  dailyBurden?: number;
  debtLogs?: DebtPaymentLogItem[];
  fixedCostPayments?: FixedCostPaymentLog[];
  hideSummaryCards?: boolean;
  hideInstallments?: boolean;
  onRefresh?: () => Promise<void>;
  onAddInstallment: (payload: any) => Promise<void>;
  onEditInstallment: (id: number, payload: any) => Promise<void>;
  onDeleteInstallment: (id: number) => Promise<void>;
  onAddPersonalDebt: (payload: any) => Promise<void>;
  onEditPersonalDebt: (id: number, payload: any) => Promise<void>;
  onDeletePersonalDebt: (id: number) => Promise<void>;
}

const getDebtSchedule = (item: PersonalAsset) => {
  if (!item.debtEndDate) return null;
  const remainingDays = Math.max(
    1,
    Math.ceil((new Date(`${item.debtEndDate}T23:59:59`).getTime() - Date.now()) / 86400000)
  );
  const remainingMonths = Math.max(1, Math.floor(remainingDays / 30.4375) || 1);
  const rate = item.debtInterestEnabled ? Number(item.debtAnnualInterestRate || 0) : 0;
  const estimatedTotal = item.amount + ((item.amount * rate) / 100) * (remainingDays / 365);
  const dailyAmount = Math.ceil(estimatedTotal / remainingDays);
  // Nguyên tắc an toàn: Thà dôi dư chứ không để thiếu hụt nợ khi tới hạn
  const monthlyAmount = Math.max(
    Math.ceil(dailyAmount * 30.44),
    Math.ceil(estimatedTotal / remainingMonths)
  );
  return { remainingDays, remainingMonths, monthlyAmount };
};

const formatDateVN = (dateStr?: string | null) => {
  if (!dateStr) return "—";
  try {
    const parts = dateStr.slice(0, 10).split("-");
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return dateStr;
  } catch {
    return dateStr;
  }
};

const isDisplayNote = (note?: string | null) => {
  if (!note || !note.trim()) return false;
  const trimmed = note.trim();
  if (trimmed.startsWith("Quẹt thẻ / Vay thanh toán hóa đơn")) return false;
  if (trimmed.startsWith("Trả bớt nợ")) return false;
  if (trimmed.startsWith("Thanh toán trả góp")) return false;
  if (trimmed.startsWith("Thanh toán kỳ")) return false;
  return true;
};

const formatTimeVN = (dateStr?: string | null) => {
  if (!dateStr) return null;
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return null;
  }
};

export const DebtsAndInstallmentsSection: React.FC<Props> = ({
  installments,
  periodMonth,
  personalDebts,
  totalInstallmentsRemainingDebt,
  monthlyDebtBurden = 0,
  remainingToBreakEven,
  dailyBurden = 0,
  debtLogs,
  fixedCostPayments = [],
  hideSummaryCards = false,
  hideInstallments = false,
  onRefresh,
  onAddInstallment,
  onEditInstallment,
  onDeleteInstallment,
  onAddPersonalDebt,
  onEditPersonalDebt,
  onDeletePersonalDebt,
}) => {
  const notify = useNotification();

  const [installmentModalOpen, setInstallmentModalOpen] = useState(false);
  const [editingInstallment, setEditingInstallment] = useState<Installment | null>(null);

  const [debtModalOpen, setDebtModalOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<PersonalAsset | null>(null);
  const [vpbankConfig, setVpbankConfig] = useState<{ item: PersonalAsset; kind: "CREDIT_CARD" | "OVERDRAFT" } | null>(null);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [payingInstallment, setPayingInstallment] = useState<Installment | null>(null);

  // --- Nhật Ký Biến Động Nợ State ---
  const [logs, setLogs] = useState<DebtPaymentLogItem[]>(debtLogs || []);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logPage, setLogPage] = useState(1);
  const [logFilter, setLogFilter] = useState<"ALL" | "BORROW" | "PAY" | "INSTALLMENT" | "FIXED_COST">("ALL");

  useEffect(() => {
    if (debtLogs) {
      setLogs(debtLogs);
    }
  }, [debtLogs]);

  const fetchLogs = async () => {
    try {
      setLogsLoading(true);
      const res = await fetch("/api/finance/debt-payment-logs?limit=100");
      const json = await res.json();
      if (json.success && Array.isArray(json.logs)) {
        setLogs(json.logs);
      }
    } catch (err) {
      console.error("Lỗi tải nhật ký nợ:", err);
    } finally {
      setLogsLoading(false);
    }
  };

  const openPaymentModal = (item: Installment) => {
    setPayingInstallment(item);
    setPaymentModalOpen(true);
  };

  const handleConfirmPayment = async (_mode: string, payload: { financialAccountId?: number; amount: number; periodMonth?: string; note: string }) => {
    if (!payingInstallment) return;
    const res = await fetch(`/api/finance/installments/${payingInstallment.id}/pay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || "Lỗi thanh toán");
    }
    notify.success(`Đã thanh toán thành công kỳ ${payload.periodMonth || ""} cho "${payingInstallment.name}"`);
    setPaymentModalOpen(false);
    if (onRefresh) {
      await onRefresh();
    }
    await fetchLogs();
  };

  const [debtActionModalOpen, setDebtActionModalOpen] = useState(false);
  const [activeDebtItem, setActiveDebtItem] = useState<PersonalAsset | null>(null);
  const [editingDailyDebtId, setEditingDailyDebtId] = useState<number | null>(null);
  const [inlineDailyTarget, setInlineDailyTarget] = useState("");
  const [savingInlineDaily, setSavingInlineDaily] = useState(false);

  const openInlineDailyEditor = (item: PersonalAsset) => {
    setEditingDailyDebtId(item.id);
    setInlineDailyTarget(
      item.dailyRepaymentTarget && item.dailyRepaymentTarget > 0
        ? String(item.dailyRepaymentTarget)
        : ""
    );
  };

  const saveInlineDailyTarget = async (item: PersonalAsset, clear = false) => {
    const numeric = clear ? null : Number(inlineDailyTarget.replace(/\D/g, "")) || null;
    try {
      setSavingInlineDaily(true);
      await onEditPersonalDebt(item.id, { dailyRepaymentTarget: numeric });
      notify.success(
        numeric
          ? `Đã đặt định mức ${formatVND(numeric)}/ngày cho "${item.name}"`
          : `Đã chuyển "${item.name}" về chế độ trả linh hoạt`
      );
      setEditingDailyDebtId(null);
      if (onRefresh) await onRefresh();
    } catch (err: any) {
      notify.error(err.message || "Không thể cập nhật định mức ngày");
    } finally {
      setSavingInlineDaily(false);
    }
  };

  const openDebtAction = (item: PersonalAsset) => {
    setActiveDebtItem(item);
    setDebtActionModalOpen(true);
  };

  const handleConfirmDebtAction = async (
    mode: "INSTALLMENT" | "DEBT_PAY" | "DEBT_BORROW",
    payload: {
      financialAccountId?: number;
      receiptId?: number;
      amount: number;
      note: string;
      merchantName?: string;
      referenceCode?: string;
      idempotencyKey?: string;
      directExpense?: boolean;
    }
  ) => {
    if (!activeDebtItem) return;
    const endpoint = mode === "DEBT_PAY"
      ? `/api/finance/personal-assets/${activeDebtItem.id}/pay`
      : `/api/finance/personal-assets/${activeDebtItem.id}/borrow`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || "Lỗi thao tác nợ cá nhân");
    }
    notify.success(mode === "DEBT_PAY" ? `Đã trả bớt nợ cho "${activeDebtItem.name}"` : `Đã ghi nhận phát sinh thêm nợ cho "${activeDebtItem.name}"`);
    setDebtActionModalOpen(false);
    if (onRefresh) {
      await onRefresh();
    }
    await fetchLogs();
  };

  const debtsPayableList = personalDebts.filter((item) => item.type === "DEBT_PAYABLE");
  const debtsReceivableList = personalDebts.filter((item) => item.type === "DEBT_RECEIVABLE");
  const totalPersonalDebt = debtsPayableList.reduce((sum, item) => sum + item.amount, 0);
  const totalAllLiabilities = totalInstallmentsRemainingDebt + totalPersonalDebt;

  const openInstallment = (item: Installment | null = null) => {
    setEditingInstallment(item);
    setInstallmentModalOpen(true);
  };

  const openDebt = (item: PersonalAsset | null = null) => {
    setEditingDebt(item);
    setDebtModalOpen(true);
  };

  const saveInstallment = async (payload: any) => {
    try {
      if (editingInstallment) {
        await onEditInstallment(editingInstallment.id, payload);
        notify.success(`Đã cập nhật khoản trả góp "${payload.name || editingInstallment.name}"`);
      } else {
        await onAddInstallment(payload);
        notify.success(`Đã thêm khoản trả góp "${payload.name}"`);
      }
      if (onRefresh) await onRefresh();
    } catch (err: any) {
      notify.error(err.message || "Lỗi lưu khoản trả góp");
    }
  };

  const saveDebt = async (payload: any) => {
    try {
      if (editingDebt) {
        await onEditPersonalDebt(editingDebt.id, payload);
        notify.success(`Đã cập nhật mục nợ "${payload.name || editingDebt.name}"`);
      } else {
        await onAddPersonalDebt(payload);
        notify.success(`Đã thêm mục nợ "${payload.name}"`);
      }
      if (onRefresh) await onRefresh();
    } catch (err: any) {
      notify.error(err.message || "Lỗi lưu mục nợ");
    }
  };

  const confirmDeleteInstallment = (item: Installment) => {
    notify.confirm({
      title: "Xác Nhận Xóa Khoản Trả Góp",
      message: `Bạn có chắc chắn muốn xóa hợp đồng trả góp "${item.name}"? Thao tác này sẽ cập nhật lại toàn bộ điểm hòa vốn tháng.`,
      confirmText: "Xóa Ngay",
      cancelText: "Giữ Lại",
      onConfirm: async () => {
        try {
          await onDeleteInstallment(item.id);
          notify.success(`Đã xóa khoản trả góp "${item.name}"`);
          if (onRefresh) await onRefresh();
        } catch (err: any) {
          notify.error(err.message || "Xóa thất bại");
        }
      },
    });
  };

  const confirmDeleteDebt = (item: PersonalAsset) => {
    notify.confirm({
      title: "Xác Nhận Xóa Mục Nợ",
      message: `Bạn có chắc chắn muốn xóa mục "${item.name}"?`,
      confirmText: "Xóa Ngay",
      cancelText: "Giữ Lại",
      onConfirm: async () => {
        try {
          await onDeletePersonalDebt(item.id);
          notify.success(`Đã xóa mục "${item.name}"`);
          if (onRefresh) await onRefresh();
        } catch (err: any) {
          notify.error(err.message || "Xóa thất bại");
        }
      },
    });
  };

  const isDebtPayment = (item: DebtPaymentLogItem) =>
    item.targetType === "PERSONAL_DEBT" || item.targetType === "VPBANK_OVERDRAFT_INTEREST_COLLECTION";

  // Gộp nhật ký Nợ/Trả góp + Chi phí cố định thành 1 bảng nhật ký thống nhất
  const mergedLogs: DebtPaymentLogItem[] = [
    ...logs,
    ...(fixedCostPayments || []).map((p): DebtPaymentLogItem => ({
      id: `fixed-cost-${p.id}`,
      targetType: "FIXED_COST",
      targetId: p.targetId,
      targetName: p.targetName || `Chi phí cố định #${p.targetId}`,
      periodMonth: p.periodMonth,
      amount: p.amount,
      paymentDate: p.paymentDate,
      note: p.note || "",
      referenceCode: p.receiptCode ? String(p.receiptCode) : null,
      merchantName: null,
      cardLastDigits: null,
      bankName: null,
      financialAccountName: p.accountLabel || null,
      createdAt: p.paymentDate || "",
    })),
  ].sort((a, b) => {
    const tA = new Date(a.createdAt || a.paymentDate || 0).getTime();
    const tB = new Date(b.createdAt || b.paymentDate || 0).getTime();
    return tB - tA;
  });

  // Lọc nhật ký log
  const filteredLogs = mergedLogs.filter((item) => {
    if (logFilter === "ALL") return true;
    if (logFilter === "BORROW") return item.targetType === "PERSONAL_DEBT_BORROW";
    if (logFilter === "PAY") return isDebtPayment(item);
    if (logFilter === "INSTALLMENT") return item.targetType === "INSTALLMENT";
    if (logFilter === "FIXED_COST") return item.targetType === "FIXED_COST";
    return true;
  });

  const logPageSize = 10;
  const logTotalPages = Math.max(1, Math.ceil(filteredLogs.length / logPageSize));
  const currentLogPage = Math.min(logPage, logTotalPages);
  const logPageOffset = (currentLogPage - 1) * logPageSize;
  const borrowCount = mergedLogs.filter((l) => l.targetType === "PERSONAL_DEBT_BORROW").length;
  const payCount = mergedLogs.filter(isDebtPayment).length;
  const installmentCount = mergedLogs.filter((l) => l.targetType === "INSTALLMENT").length;
  const fixedCostCount = mergedLogs.filter((l) => l.targetType === "FIXED_COST").length;

  return (
    <div className="space-y-6">
      {/* 1. Contextual Stat Cards for Debts & Installments */}
      {!hideSummaryCards && (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <GlassCard className="!p-4 bg-gradient-to-br from-amber-950/40 via-slate-900 to-slate-950 border-amber-500/20 rounded-2xl flex flex-col justify-between">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Tổng Tiền Ngày Hôm Nay Cần Trả</span>
          <span className="text-xl sm:text-2xl font-black font-mono text-amber-300 mt-1 block">{formatVND(dailyBurden)}</span>
          <span className="text-[11px] text-slate-500 mt-1 block">Định mức ngày + Nợ gối đầu từ hôm trước</span>
        </GlassCard>
        <GlassCard className="!p-4 bg-gradient-to-br from-rose-950/40 via-slate-900 to-slate-950 border-rose-500/20 rounded-2xl flex flex-col justify-between">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Tổng Tiền Cần Trả Trong Tháng</span>
          <span className="text-xl sm:text-2xl font-black font-mono text-rose-300 mt-1 block">{formatVND(monthlyDebtBurden)}</span>
          <span className="text-[11px] text-slate-500 mt-1 block">Định mức trả góp & nợ cá nhân tháng này</span>
        </GlassCard>
        <GlassCard className="!p-4 bg-gradient-to-br from-violet-950/40 via-slate-900 to-slate-950 border-violet-500/20 rounded-2xl flex flex-col justify-between">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Tổng Tiền Cần Trả (Tổng Dư Nợ)</span>
          <span className="text-xl sm:text-2xl font-black font-mono text-violet-300 mt-1 block">{formatVND(totalAllLiabilities)}</span>
          <span className="text-[11px] text-slate-500 mt-1 block">Tổng dư nợ trả góp + Nợ cá nhân phải trả</span>
        </GlassCard>
      </div>
      )}

      {/* 2. Sổ Nợ Cá Nhân (& Trả Góp nếu không gộp ở Khối 1) */}
      <div className={hideInstallments ? "space-y-6" : "grid grid-cols-1 lg:grid-cols-2 gap-6 items-start"}>
        {!hideInstallments && (
        <GlassCard className="!p-5 bg-slate-900/90 border-slate-800 rounded-2xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Clock3 className="w-5 h-5 text-amber-400" />
              <h4 className="text-base font-bold text-white">
                1. Hợp Đồng Trả Góp Theo Kỳ ({installments.length})
              </h4>
            </div>

            <button
              type="button"
              onClick={() => openInstallment()}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border border-amber-500/30 flex items-center gap-1.5 transition-all cursor-pointer self-start sm:self-auto shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Thêm Khoản Trả Góp
            </button>
          </div>

          {installments.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-800 rounded-xl space-y-2 bg-slate-950/40">
              <Clock3 className="w-8 h-8 text-slate-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-400">Chưa có khoản trả góp nào</div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Bấm "Thêm Khoản Trả Góp" để khai báo các kỳ thanh toán điện thoại, laptop, xe máy nhằm tự động hạch toán vào điểm hòa vốn.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {installments.map((item) => {
                const isCompleted = item.status === "COMPLETED";
                const percent = Math.min(
                  100,
                  Math.round((item.currentPeriod / Math.max(1, item.totalPeriods)) * 100)
                );

                return (
                  <div
                    key={item.id}
                    className={`p-4 rounded-xl border transition-all duration-200 flex flex-col justify-between ${
                      isCompleted
                        ? "bg-slate-950/40 border-slate-800/60 opacity-60"
                        : "bg-slate-950/80 border-slate-800 hover:border-amber-500/40 hover:shadow-lg hover:shadow-amber-500/5"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h5 className={`text-sm font-bold ${isCompleted ? "text-slate-400 line-through" : "text-white"}`}>
                            {item.name}
                          </h5>
                          <div className="flex items-center gap-2 mt-1">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              isCompleted
                                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                                : "bg-amber-500/10 text-amber-300 border-amber-500/20"
                            }`}>
                              {isCompleted ? "ĐÃ HOÀN THÀNH" : `KỲ ${item.currentPeriod}/${item.totalPeriods}`}
                            </span>
                            {item.dueDay && (
                              <span className="text-[10px] text-slate-400 flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-slate-500" />
                                Hạn ngày {item.dueDay}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openInstallment(item)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-slate-800 transition-colors cursor-pointer"
                            title="Chỉnh sửa"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => confirmDeleteInstallment(item)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                            title="Xóa"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-3.5 pt-3 border-t border-slate-800/80 flex items-baseline justify-between">
                        <div>
                          <span className="text-[10px] text-slate-500 block uppercase">Đóng mỗi tháng</span>
                          <span className="text-base font-bold font-mono text-amber-300">
                            {formatVND(item.monthlyAmount)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-slate-500 block uppercase">Dư nợ còn lại</span>
                          <span className="text-xs font-semibold font-mono text-slate-300">
                            {formatVND(item.remainingDebt)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3">
                        <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                          <span>Tiến độ thanh toán</span>
                          <span className="font-mono font-bold text-slate-300">{percent}%</span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              isCompleted ? "bg-emerald-400" : "bg-gradient-to-r from-amber-500 to-amber-300"
                            }`}
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      </div>

                      {!isCompleted && !item.isPaidThisMonth && (
                        <button
                          type="button"
                          onClick={() => openPaymentModal(item)}
                          className="mt-3.5 w-full py-2 px-3 rounded-xl text-xs font-bold bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border border-emerald-500/30 flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Thanh Toán Kỳ Này
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>
        )}

        {/* Sổ Nợ Cá Nhân — Mẫu 1 (Dải chỉ số 1 hàng mỏng + Thanh hạn mức) */}
        <GlassCard className="!p-4 sm:!p-5 bg-slate-900/85 border-white/[0.07] rounded-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between border-b border-white/[0.06] pb-3.5 gap-3">
            <div>
              <h4 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.7)] shrink-0" />
                <span>
                  2. Sổ Nợ Cá Nhân ({debtsPayableList.length + debtsReceivableList.length})
                </span>
              </h4>
              <p className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span>
                  Phải trả: <span className="font-mono font-bold text-rose-300">{formatVND(totalPersonalDebt)}</span>
                </span>
                <span className="text-slate-600">·</span>
                <span>
                  Phải thu: <span className="font-mono font-bold text-cyan-300">{formatVND(debtsReceivableList.reduce((sum, item) => sum + item.amount, 0))}</span>
                </span>
                <span className="text-slate-600">·</span>
                {remainingToBreakEven > 0 ? (
                  <span>
                    Còn thiếu để hòa vốn: <span className="font-mono font-bold text-amber-300">{formatVND(remainingToBreakEven)}</span>
                  </span>
                ) : (
                  <span className="font-semibold text-emerald-300">Đã hòa vốn tháng</span>
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={() => openDebt()}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-violet-500/15 text-violet-200 hover:bg-violet-500/25 border border-violet-400/35 flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm Nợ
            </button>
          </div>

          {debtsPayableList.length === 0 && debtsReceivableList.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-xl space-y-1">
              <p className="font-semibold text-slate-400">Chưa có khoản nợ vay cá nhân nào ngoài shop.</p>
              <p>Bấm <strong className="text-violet-300">+ Thêm Nợ</strong> để ghi nhận các khoản vay mượn cá nhân cần theo dõi.</p>
            </div>
          ) : (
            <div className={hideInstallments ? "grid grid-cols-1 lg:grid-cols-2 gap-3.5" : "space-y-3"}>
              {[
                ...debtsPayableList.map((item) => ({ ...item, isPayable: true })),
                ...debtsReceivableList.map((item) => ({ ...item, isPayable: false })),
              ].map((item) => {
                const schedule = getDebtSchedule(item);
                const limit = item.debtInitialLimit ?? 0;
                const vpbank = item.vpbankCredit;
                const statement = vpbank?.latestStatement;
                const observedLimit = vpbank?.availableLimit ?? null;
                const overdraft = item.vpbankOverdraft?.appBalanceObservation;
                const reconciliation = overdraft?.reconciliation;
                const vpbankKind = item.isPayable && /^vpbank$/i.test(item.bankName?.trim() ?? "")
                  && (item.debtKind === "CREDIT_CARD" || item.debtKind === "OVERDRAFT")
                  ? item.debtKind : null;
                const hasLimit = item.isPayable && Number.isFinite(limit) && limit > 0;
                const observedUsed = overdraft ? Math.max(0, -overdraft.amount)
                  : hasLimit && observedLimit !== null ? limit - observedLimit : null;
                const limitDifference = observedLimit ?? (limit - (observedUsed ?? item.amount));
                const usedForBar = observedUsed ?? item.amount;
                const usedPct = hasLimit ? Math.min(100, Math.max(0, (usedForBar / limit) * 100)) : 0;

                const dailyProgress = item.dailyProgress;
                const isEditingThisDaily = editingDailyDebtId === item.id;
                const observedDate = overdraft?.observedAt || vpbank?.availableLimitObservedAt || null;

                return (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-slate-950/85 border border-white/[0.08] hover:border-white/[0.14] p-3.5 sm:p-4 flex flex-col justify-between gap-3 transition-colors"
                  >
                    {/* Header Row */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-white truncate">{item.name}</span>
                          <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold border whitespace-nowrap ${
                            item.isPayable
                              ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                              : "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
                          }`}>
                            {item.isPayable ? "PHẢI TRẢ" : "PHẢI THU"}
                          </span>
                          {item.cardLastDigits && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-sky-500/12 text-sky-300 border border-sky-400/25 inline-flex items-center gap-1 whitespace-nowrap">
                              <CreditCard className="w-3 h-3 text-sky-400" />
                              <span>{item.bankName ? `${item.bankName} •••• ` : "•••• "}{item.cardLastDigits}</span>
                            </span>
                          )}
                          {observedDate && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 whitespace-nowrap">
                              Khớp {formatDateVN(observedDate).slice(0, 5)}
                            </span>
                          )}
                        </div>

                        {schedule ? (
                          <div className="text-[11px] text-slate-400 mt-1 font-mono">
                            Trả/tháng: <span className="text-slate-200 font-semibold">{formatVND(schedule.monthlyAmount)}</span> · Còn {schedule.remainingMonths} tháng ({schedule.remainingDays} ngày)
                          </div>
                        ) : item.isPayable ? (
                          <div className="text-[11px] text-slate-400 mt-1">
                            Không thời hạn {dailyProgress?.mode === "CUSTOM_DAILY" ? "· Có định mức ngày" : "· Trả linh hoạt"}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {item.isPayable && (
                          <button
                            type="button"
                            onClick={() => openDebtAction(item)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 hover:bg-emerald-500/25 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                            title="Giao dịch nợ (Trả nợ / Vay thêm)"
                          >
                            <Wallet className="w-3 h-3" />
                            Trả nợ
                          </button>
                        )}
                        {vpbankKind && (
                          <button
                            type="button"
                            onClick={() => setVpbankConfig({ item, kind: vpbankKind })}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/[0.06] transition-colors cursor-pointer"
                            title="Cấu hình VPBank"
                            aria-label={`Cấu hình VPBank cho ${item.name}`}
                          >
                            <Settings2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openDebt(item)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/[0.06] transition-colors cursor-pointer"
                          title="Chỉnh sửa"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => confirmDeleteDebt(item)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/[0.06] transition-colors cursor-pointer"
                          title="Xóa"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Mẫu 1: Dải chỉ số 1 hàng mỏng (Định mức ngày & Cộng dồn) */}
                    {item.isPayable && dailyProgress && (
                      dailyProgress.mode === "AUTO_DATED" ? (
                        <div className="rounded-xl bg-white/[0.025] border border-white/[0.06] px-3 py-2 grid grid-cols-3 divide-x divide-white/[0.07] text-[11px]">
                          <div className="pr-2 min-w-0">
                            <div className="text-slate-500 text-[10px]">Định mức/ngày</div>
                            <div className="font-mono font-bold text-cyan-300 whitespace-nowrap truncate">
                              {formatVND(dailyProgress.dailyTarget ?? 0)}
                            </div>
                          </div>
                          <div className="px-2.5 min-w-0">
                            <div className="text-slate-500 text-[10px]">Đã trả tháng</div>
                            <div className="font-mono font-bold text-slate-200 whitespace-nowrap truncate">
                              {formatVND(dailyProgress.paidThisMonth)}
                            </div>
                          </div>
                          <div className="pl-2.5 min-w-0">
                            {(() => {
                              const cumulative = getDailyCumulativeDisplay(dailyProgress);
                              return (
                                <>
                                  <div className={`text-[10px] ${cumulative.labelClass}`}>
                                    Lũy kế ({dailyProgress.elapsedDays} ngày)
                                  </div>
                                  <div className={`font-mono font-black whitespace-nowrap truncate ${cumulative.valueClass}`}>
                                    {cumulative.text}
                                  </div>
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      ) : isEditingThisDaily ? (
                        <div className="rounded-xl bg-white/[0.03] border border-cyan-400/35 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex-1 min-w-[160px]">
                            <CurrencyInputVN
                              value={inlineDailyTarget ? Number(inlineDailyTarget) : null}
                              onChange={(val) => setInlineDailyTarget(val > 0 ? String(val) : "")}
                              accentColor="cyan"
                              placeholder="Nhập định mức/ngày (VD: 150.000)"
                              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-mono font-bold text-white focus:border-cyan-400 focus:outline-none"
                            />
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={savingInlineDaily}
                              onClick={() => saveInlineDailyTarget(item, false)}
                              className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[11px] font-bold hover:bg-cyan-500/30 cursor-pointer whitespace-nowrap"
                            >
                              Lưu
                            </button>
                            {dailyProgress.mode === "CUSTOM_DAILY" && (
                              <button
                                type="button"
                                disabled={savingInlineDaily}
                                onClick={() => saveInlineDailyTarget(item, true)}
                                className="px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-400/30 text-rose-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                Bỏ định mức
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingDailyDebtId(null)}
                              className="px-2 py-1 rounded-lg bg-white/[0.05] text-slate-400 hover:text-white text-[11px] cursor-pointer"
                            >
                              Hủy
                            </button>
                          </div>
                        </div>
                      ) : dailyProgress.mode === "CUSTOM_DAILY" ? (
                        <div className="rounded-xl bg-white/[0.025] border border-white/[0.06] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-3 flex-wrap">
                            <div>
                              <span className="text-slate-500 text-[10px] block">Định mức tự đặt</span>
                              <span className="font-mono font-bold text-cyan-300 whitespace-nowrap">
                                {formatVND(dailyProgress.dailyTarget ?? 0)}
                              </span>
                            </div>
                            <div className="h-6 w-px bg-white/[0.08]" />
                            <div>
                              <span className="text-slate-500 text-[10px] block">Đã trả tháng</span>
                              <span className="font-mono font-bold text-slate-200 whitespace-nowrap">
                                {formatVND(dailyProgress.paidThisMonth)}
                              </span>
                            </div>
                            <div className="h-6 w-px bg-white/[0.08]" />
                            <div>
                              {(() => {
                                const cumulative = getDailyCumulativeDisplay(dailyProgress);
                                return (
                                  <>
                                    <span className={`text-[10px] block ${cumulative.labelClass}`}>
                                      Lũy kế ({dailyProgress.elapsedDays} ngày)
                                    </span>
                                    <span className={`font-mono font-black whitespace-nowrap ${cumulative.valueClass}`}>
                                      {cumulative.text}
                                    </span>
                                  </>
                                );
                              })()}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openInlineDailyEditor(item)}
                            className="text-[11px] text-cyan-300 hover:text-cyan-200 underline underline-offset-2 cursor-pointer whitespace-nowrap"
                          >
                            Sửa mức
                          </button>
                        </div>
                      ) : (
                        <div className="rounded-xl bg-white/[0.025] border border-white/[0.06] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div>
                            <span className="text-slate-300 font-semibold">Trả linh hoạt</span>
                            <span className="text-slate-500 ml-2">
                              (Không cộng dồn · Đã trả tháng: <span className="text-slate-300 font-mono">{formatVND(dailyProgress.paidThisMonth)}</span>)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => openInlineDailyEditor(item)}
                            className="text-[11px] text-cyan-300 hover:text-cyan-200 underline underline-offset-2 cursor-pointer whitespace-nowrap"
                          >
                            + Đặt định mức/ngày
                          </button>
                        </div>
                      )
                    )}

                    {/* Consolidated Utilization Bar / Amount Footer */}
                    {hasLimit ? (
                      <div className="space-y-1.5 pt-0.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                          <div>
                            <span className="font-mono font-black text-rose-300 whitespace-nowrap">
                              {formatVND(usedForBar)}
                            </span>
                            <span className="font-mono text-slate-500 whitespace-nowrap">
                              {" "}/ {formatVND(limit)}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono font-semibold text-cyan-300 whitespace-nowrap">
                            Còn {formatVND(Math.max(0, limitDifference))}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              usedPct >= 80
                                ? "bg-gradient-to-r from-rose-500 to-amber-400"
                                : "bg-gradient-to-r from-cyan-400 to-indigo-400"
                            }`}
                            style={{ width: `${usedPct}%` }}
                          />
                        </div>
                        {(reconciliation?.status === "REVIEW_REQUIRED" && Number.isFinite(reconciliation.difference) && reconciliation.difference !== 0) || limitDifference < 0 || statement ? (
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10.5px] pt-0.5">
                            {reconciliation?.status === "REVIEW_REQUIRED" && Number.isFinite(reconciliation.difference) && reconciliation.difference !== 0 && (
                              <span className="text-amber-300 font-medium">
                                Chênh lệch đối soát: <span className="font-mono font-bold">{formatVND(reconciliation.difference)}</span>
                              </span>
                            )}
                            {limitDifference < 0 && (
                              <span className="text-amber-300 font-medium">
                                Vượt hạn mức: <span className="font-mono font-bold">{formatVND(-limitDifference)}</span>
                              </span>
                            )}
                            {statement && (
                              <span className="text-slate-400">
                                Sao kê {formatDateVN(statement.cycleCloseDate)}: <span className="font-mono text-slate-300">{formatVND(statement.closingDebt)}</span>
                              </span>
                            )}
                          </div>
                        ) : null}
                      </div>
                    ) : !item.isPayable || observedLimit !== null || statement ? (
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs pt-1 border-t border-white/[0.05]">
                        <span className="text-slate-400">
                          {observedLimit !== null ? "Hạn mức còn lại (VPBank)" : item.isPayable ? "Dư nợ hiện tại" : "Số tiền phải thu"}
                        </span>
                        <span className={`font-mono text-sm font-bold ${item.isPayable && observedLimit === null ? "text-rose-300" : "text-cyan-300"}`}>
                          {formatVND(observedLimit !== null ? observedLimit : item.amount)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-baseline justify-between gap-2 text-xs pt-1 border-t border-white/[0.05]">
                        <span className="text-slate-400">Dư nợ hiện tại</span>
                        <span className="font-mono text-sm font-bold text-rose-300">{formatVND(item.amount)}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>
      </div>

      {/* 3. BẢNG FORM: NHẬT KÝ BIẾN ĐỘNG NỢ & TRẢ GÓP (DEBT TRANSACTION LOGS) */}
      <GlassCard className="!p-5 bg-slate-900/90 border-slate-800 rounded-2xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-cyan-400" />
            <div>
              <h4 className="text-base font-bold text-white flex items-center gap-2">
                3. Nhật Ký Biến Động Nghĩa Vụ &amp; Công Nợ
                <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-cyan-300 border border-slate-700">
                  {filteredLogs.length} giao dịch
                </span>
              </h4>
              <p className="text-[11px] text-slate-400">
                Theo dõi toàn bộ lịch sử thanh toán chi phí cố định, quẹt thẻ, vay thêm, trả bớt nợ và đóng tiền trả góp theo kỳ.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter buttons */}
            <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => { setLogFilter("ALL"); setLogPage(1); }}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  logFilter === "ALL"
                    ? "bg-slate-800 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Tất Cả ({mergedLogs.length})
              </button>
              <button
                type="button"
                onClick={() => { setLogFilter("BORROW"); setLogPage(1); }}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                  logFilter === "BORROW"
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                    : "text-slate-400 hover:text-amber-300"
                }`}
              >
                + Vay/Quẹt ({borrowCount})
              </button>
              <button
                type="button"
                onClick={() => { setLogFilter("PAY"); setLogPage(1); }}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                  logFilter === "PAY"
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    : "text-slate-400 hover:text-emerald-300"
                }`}
              >
                – Trả Nợ ({payCount})
              </button>
              <button
                type="button"
                onClick={() => { setLogFilter("INSTALLMENT"); setLogPage(1); }}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                  logFilter === "INSTALLMENT"
                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30"
                    : "text-slate-400 hover:text-cyan-300"
                }`}
              >
                ⏱ Trả Góp ({installmentCount})
              </button>
              <button
                type="button"
                onClick={() => { setLogFilter("FIXED_COST"); setLogPage(1); }}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                  logFilter === "FIXED_COST"
                    ? "bg-orange-500/20 text-orange-300 border border-orange-500/30"
                    : "text-slate-400 hover:text-orange-300"
                }`}
              >
                <Home className="w-3 h-3" />
                Cố Định ({fixedCostCount})
              </button>
            </div>

            {/* Refresh Button */}
            <button
              type="button"
              onClick={fetchLogs}
              disabled={logsLoading}
              className="p-2 rounded-xl text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-800 border border-slate-700 transition-colors cursor-pointer"
              title="Làm mới danh sách nhật ký"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${logsLoading ? "animate-spin text-cyan-400" : ""}`} />
            </button>
          </div>
        </div>

        {/* Table View */}
        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center border border-dashed border-slate-800 rounded-xl space-y-2 bg-slate-950/40">
            <History className="w-8 h-8 text-slate-600 mx-auto" />
            <div className="text-sm font-semibold text-slate-400">Chưa có giao dịch nợ nào phù hợp bộ lọc</div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Khi bạn thực hiện thao tác trả nợ, vay thêm hoặc thanh toán hợp đồng trả góp, toàn bộ log sẽ xuất hiện tại đây.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/50">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/60 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-3.5 whitespace-nowrap">Ngày</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Loại nhật ký</th>
                  <th className="py-3 px-3.5 whitespace-nowrap text-right">Số Tiền</th>
                  <th className="py-3 px-3.5 whitespace-nowrap">Khoản Nợ / Mục</th>
                  <th className="py-3 px-3.5">Ghi Chú & Chi Tiết Đối Chiếu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredLogs.slice(logPageOffset, logPageOffset + logPageSize).map((item) => {
                  const isBorrow = item.targetType === "PERSONAL_DEBT_BORROW";
                  const isPay = isDebtPayment(item);
                  const isOverdraftInterest = item.targetType === "VPBANK_OVERDRAFT_INTEREST_COLLECTION";
                  const isInstallment = item.targetType === "INSTALLMENT";
                  const isFixedCost = item.targetType === "FIXED_COST";
                  const isStatement = item.targetType === "VPBANK_CREDIT_STATEMENT";

                  const timeStr = formatTimeVN(item.createdAt);

                  return (
                    <tr key={item.id} className="hover:bg-slate-800/30 transition-colors">
                      {/* Cột 1: Ngày */}
                      <td className="py-2.5 px-3.5 whitespace-nowrap font-mono align-top">
                        <div className="font-bold text-slate-200">{formatDateVN(item.paymentDate)}</div>
                        {timeStr && <div className="text-[10px] text-slate-500">{timeStr}</div>}
                      </td>

                      {/* Cột 2: Vay / Trả */}
                      <td className="py-2.5 px-3.5 whitespace-nowrap align-top">
                        {isBorrow && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 inline-flex items-center gap-1 shadow-sm">
                            <PlusCircle className="w-3 h-3 text-amber-400" />
                            + Vay Thêm / Quẹt Thẻ
                          </span>
                        )}
                        {isPay && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1 shadow-sm">
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            {isOverdraftInterest ? "Thanh toán lãi thấu chi" : "– Trả Bớt Nợ"}
                          </span>
                        )}
                        {isInstallment && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 inline-flex items-center gap-1 shadow-sm">
                            <Clock3 className="w-3 h-3 text-cyan-400" />
                            ⏱ Trả Góp {item.periodMonth ? `(Kỳ ${item.periodMonth})` : ""}
                          </span>
                        )}
                        {isFixedCost && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-orange-500/15 text-orange-300 border border-orange-500/30 inline-flex items-center gap-1 shadow-sm">
                            <Home className="w-3 h-3 text-orange-400" />
                            Cố Định {item.periodMonth ? `(${item.periodMonth})` : ""}
                          </span>
                        )}
                        {isStatement && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-violet-500/15 text-violet-300 border border-violet-500/30 inline-flex items-center gap-1">
                            <CreditCard className="w-3 h-3" />
                            Sao kê VPBank
                          </span>
                        )}
                      </td>

                      {/* Cột 3: Số Tiền */}
                      <td className="py-2.5 px-3.5 whitespace-nowrap text-right font-mono font-bold align-top">
                        <span className={`text-sm ${
                          isStatement ? "text-violet-300" : isBorrow ? "text-amber-300" : "text-emerald-400"
                        }`}>
                          {isStatement
                            ? (item.statement?.limitDifference == null ? "—" : formatVND(item.statement.limitDifference))
                            : isBorrow ? `+ ${formatVND(item.amount)}` : `– ${formatVND(item.amount)}`}
                        </span>
                        {isStatement && <div className="text-[10px] font-normal text-slate-400">Chênh lệch hạn mức</div>}
                      </td>

                      {/* Cột 4: Khoản Nợ / Mục */}
                      <td className="py-2.5 px-3.5 align-top">
                        <div className="font-bold text-white text-xs">{item.targetName}</div>
                        {item.cardLastDigits && (
                          <div className="text-[10px] text-cyan-300 font-mono flex items-center gap-1 mt-0.5">
                            <CreditCard className="w-3 h-3 text-cyan-400" />
                            <span>{item.bankName ? `${item.bankName} •••• ` : "•••• "}{item.cardLastDigits}</span>
                          </div>
                        )}
                      </td>

                      {/* Cột 5: Ghi Chú & Chi Tiết Đối Chiếu */}
                      <td className="py-2.5 px-3.5 align-top">
                        {item.statement && (
                          <div className="text-xs text-slate-200">
                            Dư nợ chốt kỳ {formatVND(item.statement.closingDebt)} · Hạn mức quy đổi theo sao kê {formatVND(item.statement.availableLimit)}
                            {item.statement.estimatedInterest != null && (
                              <> · Lãi ước tính {formatVND(item.statement.estimatedInterest)}</>
                            )}
                            {(item.statement.manualRepaymentsAmount ?? 0) > 0 && (
                              <> · Trả nợ đã note {formatVND(item.statement.manualRepaymentsAmount)}</>
                            )}
                            {item.statement.manualRepaymentNeedsReview && (
                              <> · Cần đối chiếu khoản trả nợ cùng ngày</>
                            )}
                            {item.statement.closingDebtDifference != null && item.statement.closingDebtDifference < 0 && (
                              <> · Dư nợ giảm {formatVND(-item.statement.closingDebtDifference)} so với kỳ trước</>
                            )}
                          </div>
                        )}
                        {isDisplayNote(item.note) && (
                          <div className="text-xs text-slate-200 font-medium">{item.note}</div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          {item.merchantName && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-300 border border-amber-500/20 font-medium">
                              🏪 {item.merchantName}
                            </span>
                          )}
                          {item.referenceCode && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300 border border-slate-700 font-mono">
                              Mã REF: {item.referenceCode}
                            </span>
                          )}
                          {item.financialAccountName && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-cyan-300 border border-slate-700 font-medium">
                              🏦 {item.financialAccountName}
                            </span>
                          )}
                          {!item.statement && !isDisplayNote(item.note) && !item.merchantName && !item.referenceCode && !item.financialAccountName && (
                            <span className="text-slate-500 text-xs italic">—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {logTotalPages > 1 && (
          <TablePagination
            currentPage={currentLogPage}
            totalPages={logTotalPages}
            pageSize={logPageSize}
            onPageChange={setLogPage}
            className="mt-3"
          />
        )}
      </GlassCard>

      {/* Modals */}
      {vpbankConfig && (
        <VpbankInstrumentConfigModal
          targetKind={vpbankConfig.kind}
          targetId={vpbankConfig.item.id}
          targetName={vpbankConfig.item.name}
          initialAccountNumber={vpbankConfig.item.debtAccountNumber}
          onClose={() => setVpbankConfig(null)}
          onSaved={() => notify.success("Đã lưu cấu hình VPBank")}
        />
      )}
      <InstallmentModal
        isOpen={installmentModalOpen}
        onClose={() => setInstallmentModalOpen(false)}
        onSave={saveInstallment}
        editingItem={editingInstallment}
      />
      <Suspense fallback={null}>
        <PersonalAssetsModal
        isOpen={debtModalOpen}
        onClose={() => setDebtModalOpen(false)}
        onSave={saveDebt}
        editingItem={editingDebt}
        defaultType="DEBT_PAYABLE"
        />
      </Suspense>
      <DebtPaymentModal
        isOpen={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        onConfirm={handleConfirmPayment}
        item={payingInstallment}
        defaultMode="INSTALLMENT"
        defaultPeriodMonth={periodMonth}
      />
      <DebtPaymentModal
        isOpen={debtActionModalOpen}
        onClose={() => setDebtActionModalOpen(false)}
        onConfirm={handleConfirmDebtAction}
        item={activeDebtItem}
        defaultMode="DEBT_PAY"
      />
    </div>
  );
};
