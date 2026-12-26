import React, { useState, useMemo } from "react";
import { GlassCard } from "@/shared/components/GlassCard";
import { ToggleSwitch } from "@/shared/components";
import { formatVND } from "@/shared/utils";
import { useNotification } from "@/shared/context/NotificationContext";
import {
  FixedCost,
  FixedCostCategory,
  FixedCostPaymentLog,
  Installment,
} from "../types";
import { FixedCostPaymentHistory } from "./FixedCostPaymentHistory";
import {
  Calendar,
  CheckCircle2,
  Clock3,
  CreditCard,
  Edit2,
  Home,
  Plus,
  Trash2,
} from "lucide-react";
import { FixedCostModal } from "./FixedCostModal";
import { FixedCostPaymentModal } from "./FixedCostPaymentModal";
import { InstallmentModal } from "./InstallmentModal";
import { DebtPaymentModal } from "./DebtPaymentModal";

interface Props {
  items: FixedCost[];
  installments?: Installment[];
  payments?: FixedCostPaymentLog[];
  periodMonth: string;
  onAdd: (payload: any) => Promise<void>;
  onEdit: (id: number, payload: any) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onAddInstallment?: (payload: any) => Promise<void>;
  onEditInstallment?: (id: number, payload: any) => Promise<void>;
  onDeleteInstallment?: (id: number) => Promise<void>;
  onRefresh?: () => Promise<void> | void;
  hidePaymentHistory?: boolean;
  hideSummaryCards?: boolean;
}

type RecurringFilter = "ALL" | FixedCostCategory | "INSTALLMENT";

export const FixedCostList: React.FC<Props> = ({
  items,
  installments = [],
  payments = [],
  periodMonth,
  onAdd,
  onEdit,
  onDelete,
  onAddInstallment,
  onEditInstallment,
  onDeleteInstallment,
  onRefresh,
  hidePaymentHistory = false,
  hideSummaryCards = false,
}) => {
  const notify = useNotification();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FixedCost | null>(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payingItem, setPayingItem] = useState<FixedCost | null>(null);

  const [installmentModalOpen, setInstallmentModalOpen] = useState(false);
  const [editingInstallment, setEditingInstallment] = useState<Installment | null>(null);
  const [installmentPayModalOpen, setInstallmentPayModalOpen] = useState(false);
  const [payingInstallment, setPayingInstallment] = useState<Installment | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<RecurringFilter>("ALL");

  const hasInstallmentFeature = Boolean(onAddInstallment && onEditInstallment && onDeleteInstallment);
  const totalRecurringCount = items.length + (hasInstallmentFeature ? installments.length : 0);

  const handleOpenAdd = () => {
    setEditingItem(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (item: FixedCost) => {
    setEditingItem(item);
    setModalOpen(true);
  };

  const handleSave = async (payload: any) => {
    try {
      if (editingItem) {
        await onEdit(editingItem.id, payload);
        notify.success(`Đã cập nhật chi phí "${payload.name || editingItem.name}"`);
      } else {
        await onAdd(payload);
        notify.success(`Đã thêm chi phí "${payload.name}"`);
      }
      if (onRefresh) await onRefresh();
    } catch (err: any) {
      notify.error(err.message || "Lỗi lưu chi phí");
    }
  };

  const handleToggleActive = async (item: FixedCost) => {
    try {
      await onEdit(item.id, { isActive: !item.isActive });
      notify.info(
        `Đã ${!item.isActive ? "bật" : "tắt"} chi phí "${item.name}" trong tính toán hòa vốn`
      );
      if (onRefresh) await onRefresh();
    } catch (err: any) {
      notify.error(err.message || "Lỗi cập nhật trạng thái");
    }
  };

  const confirmDelete = (item: FixedCost) => {
    notify.confirm({
      title: "Xác Nhận Xóa Chi Phí Cố Định",
      message: `Bạn có chắc muốn xóa chi phí "${item.name}" (${formatVND(item.amount)}/tháng)? Thao tác này sẽ cập nhật lại điểm hòa vốn.`,
      confirmText: "Xóa Ngay",
      cancelText: "Hủy",
      onConfirm: async () => {
        try {
          await onDelete(item.id);
          notify.success(`Đã xóa chi phí "${item.name}"`);
          if (onRefresh) await onRefresh();
        } catch (err: any) {
          notify.error(err.message || "Xóa thất bại");
        }
      },
    });
  };

  const handleOpenInstallment = (item: Installment | null = null) => {
    setEditingInstallment(item);
    setInstallmentModalOpen(true);
  };

  const handleSaveInstallment = async (payload: any) => {
    if (!onAddInstallment || !onEditInstallment) return;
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

  const confirmDeleteInstallment = (item: Installment) => {
    if (!onDeleteInstallment) return;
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

  const handleConfirmInstallmentPayment = async (
    _mode: string,
    payload: { financialAccountId?: number; amount: number; periodMonth?: string; note: string }
  ) => {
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
    notify.success(
      `Đã thanh toán thành công kỳ ${payload.periodMonth || ""} cho "${payingInstallment.name}"`
    );
    setInstallmentPayModalOpen(false);
    setPayingInstallment(null);
    if (onRefresh) await onRefresh();
  };

  const totalActive = useMemo(() => {
    const fixedSum = items.filter((i) => i.isActive).reduce((sum, i) => sum + i.amount, 0);
    const installmentSum = hasInstallmentFeature
      ? installments.filter((i) => i.isEffective && i.status !== "COMPLETED").reduce((sum, i) => sum + i.monthlyAmount, 0)
      : 0;
    return fixedSum + installmentSum;
  }, [items, installments, hasInstallmentFeature]);

  const filteredFixedItems = useMemo(() => {
    if (selectedCategory === "INSTALLMENT") return [];
    if (selectedCategory === "ALL") return items;
    return items.filter((i) => i.category === selectedCategory);
  }, [items, selectedCategory]);

  const filteredInstallments = useMemo(() => {
    if (!hasInstallmentFeature) return [];
    if (selectedCategory === "ALL" || selectedCategory === "INSTALLMENT") return installments;
    return [];
  }, [installments, selectedCategory, hasInstallmentFeature]);

  const categoryBadgeMap: Record<FixedCostCategory, { label: string; color: string }> = {
    LIVING: { label: "Sinh hoạt gia đình", color: "bg-purple-500/15 text-purple-300 border-purple-500/30" },
    SHOP_OPERATIONS: { label: "Vận hành Shop", color: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30" },
    SOFTWARE: { label: "Phần mềm / Dịch vụ", color: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
    OTHER: { label: "Khoản chi khác", color: "bg-slate-500/15 text-slate-300 border-slate-500/30" },
  };

  return (
    <>
    <GlassCard className="!p-4 sm:!p-5 bg-slate-900/85 border-white/[0.07] rounded-2xl space-y-4">
      {!hideSummaryCards && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="p-4 bg-gradient-to-br from-amber-950/40 via-slate-900 to-slate-950 border border-amber-500/20 rounded-2xl flex flex-col justify-between">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Tổng Chi Phí Định Kỳ / Tháng
            </span>
            <span className="text-xl sm:text-2xl font-black font-mono text-amber-300 mt-1 block">
              {formatVND(totalActive)}
            </span>
            <span className="text-[11px] text-slate-500 mt-1 block">
              Trừ trực tiếp vào điểm hòa vốn tháng
            </span>
          </div>
          <div className="p-4 bg-gradient-to-br from-blue-950/40 via-slate-900 to-slate-950 border border-blue-500/20 rounded-2xl flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Khoản Chi Đang Áp Dụng
              </span>
              <span className="text-xl sm:text-2xl font-black font-mono text-cyan-300 mt-1 block">
                {items.filter((i) => i.isActive).length} / {items.length} khoản
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">
                Sinh hoạt, Vận hành, Phần mềm
              </span>
            </div>
            <button
              type="button"
              onClick={handleOpenAdd}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border border-amber-500/30 flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-amber-500/10 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Thêm Chi Phí
            </button>
          </div>
        </div>
      )}

      {/* Header + Filter Bar + Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <h4 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.7)] shrink-0" />
            <span>
              {hasInstallmentFeature
                ? `1. Chi Phí Cố Định & Trả Góp Hàng Tháng (${totalRecurringCount})`
                : `1. Chi Phí Cố Định Tháng (${items.length})`}
            </span>
          </h4>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedCategory("ALL")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                selectedCategory === "ALL"
                  ? "bg-cyan-500/15 text-cyan-200 border-cyan-400/40"
                  : "bg-white/[0.02] border-white/[0.06] text-slate-400 hover:text-white"
              }`}
            >
              Tất cả ({totalRecurringCount})
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory("LIVING")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                selectedCategory === "LIVING"
                  ? "bg-purple-500/20 text-purple-200 border-purple-400/40"
                  : "bg-white/[0.02] border-white/[0.06] text-slate-400 hover:text-white"
              }`}
            >
              Sinh hoạt ({items.filter((i) => i.category === "LIVING").length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory("SHOP_OPERATIONS")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                selectedCategory === "SHOP_OPERATIONS"
                  ? "bg-cyan-500/20 text-cyan-200 border-cyan-400/40"
                  : "bg-white/[0.02] border-white/[0.06] text-slate-400 hover:text-white"
              }`}
            >
              Vận hành Shop ({items.filter((i) => i.category === "SHOP_OPERATIONS").length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory("SOFTWARE")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                selectedCategory === "SOFTWARE"
                  ? "bg-sky-500/20 text-sky-200 border-sky-400/40"
                  : "bg-white/[0.02] border-white/[0.06] text-slate-400 hover:text-white"
              }`}
            >
              Phần mềm ({items.filter((i) => i.category === "SOFTWARE").length})
            </button>
            {hasInstallmentFeature && (
              <button
                type="button"
                onClick={() => setSelectedCategory("INSTALLMENT")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer border ${
                  selectedCategory === "INSTALLMENT"
                    ? "bg-amber-500/20 text-amber-200 border-amber-400/40"
                    : "bg-white/[0.02] border-white/[0.06] text-slate-400 hover:text-white"
                }`}
              >
                Trả góp ({installments.length})
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25 border border-cyan-400/35 flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Chi Phí
          </button>
          {hasInstallmentFeature && (
            <button
              type="button"
              onClick={() => handleOpenInstallment()}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 border border-amber-400/35 flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Trả Góp
            </button>
          )}
        </div>
      </div>

      {/* Unified Equal-Height Cards Grid */}
      {filteredFixedItems.length === 0 && filteredInstallments.length === 0 ? (
        <div className="p-10 text-center border border-dashed border-slate-800 rounded-2xl space-y-2.5 bg-slate-950/40">
          <Home className="w-9 h-9 text-slate-600 mx-auto" />
          <div className="text-sm font-semibold text-slate-300">
            Không có khoản chi định kỳ nào phù hợp bộ lọc
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Bấm "+ Chi Phí" hoặc "+ Trả Góp" để khai báo các khoản chi lặp lại mỗi tháng nhằm tự động hạch toán vào điểm hòa vốn.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {filteredFixedItems.map((item) => {
            const category = categoryBadgeMap[item.category] || categoryBadgeMap.OTHER;
            const needsPay = !item.isPaidThisMonth && item.isActive;

            return (
              <article
                key={`fc-${item.id}`}
                className={`flex min-w-0 flex-col justify-between gap-3.5 rounded-2xl border p-4 transition-all ${
                  needsPay
                    ? "bg-gradient-to-br from-amber-500/[0.07] via-slate-950/95 to-slate-950 border-amber-400/35"
                    : "bg-slate-950/85 border-white/[0.08] hover:border-white/[0.15]"
                } ${!item.isActive ? "opacity-65" : ""}`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-white leading-snug break-words">
                      {item.name}
                    </h3>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(item)}
                        aria-label="Sửa chi phí"
                        className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-cyan-300 transition-colors cursor-pointer"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => confirmDelete(item)}
                        aria-label="Xóa chi phí"
                        className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span
                      className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${category.color}`}
                    >
                      {category.label}
                    </span>

                    {item.isPaidThisMonth ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300 whitespace-nowrap">
                        <CheckCircle2 className="h-3 w-3" />
                        Đã trả {item.paidDate ? `(ngày ${item.paidDate.split("-")[2]})` : ""}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/35 px-2 py-0.5 text-[10px] font-bold text-amber-300 whitespace-nowrap">
                        <Clock3 className="h-3 w-3" />
                        Chưa trả
                      </span>
                    )}
                  </div>

                  {item.note && (
                    <p className="text-[11px] text-slate-400 line-clamp-2 break-words">{item.note}</p>
                  )}
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                      Mỗi tháng
                    </div>
                    <div className="font-mono text-base font-black text-amber-300 whitespace-nowrap">
                      {formatVND(item.amount)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {needsPay && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayingItem(item);
                          setPayModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30 transition cursor-pointer whitespace-nowrap"
                      >
                        <CreditCard className="h-3 w-3" />
                        Thanh toán
                      </button>
                    )}

                    <ToggleSwitch
                      checked={item.isActive}
                      onChange={() => handleToggleActive(item)}
                      size="sm"
                      variant="emerald"
                      title={item.isActive ? "Đang tính vào hòa vốn (bấm để tắt)" : "Đã tắt khỏi hòa vốn"}
                    />
                  </div>
                </div>
              </article>
            );
          })}

          {filteredInstallments.map((item) => {
            const isCompleted = item.status === "COMPLETED";
            const percent = Math.min(
              100,
              Math.round((item.currentPeriod / Math.max(1, item.totalPeriods)) * 100)
            );
            const needsPay = !isCompleted && !item.isPaidThisMonth;

            return (
              <article
                key={`inst-${item.id}`}
                className={`flex min-w-0 flex-col justify-between gap-3.5 rounded-2xl border p-4 transition-all ${
                  isCompleted
                    ? "bg-slate-950/45 border-white/[0.05] opacity-60"
                    : needsPay
                      ? "bg-gradient-to-br from-amber-500/[0.07] via-slate-950/95 to-slate-950 border-amber-400/35"
                      : "bg-slate-950/85 border-white/[0.08] hover:border-amber-400/30"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3
                      className={`text-sm font-bold leading-snug break-words ${
                        isCompleted ? "text-slate-400 line-through" : "text-white"
                      }`}
                    >
                      {item.name}
                    </h3>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => handleOpenInstallment(item)}
                        aria-label="Sửa khoản trả góp"
                        className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-cyan-300 transition-colors cursor-pointer"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => confirmDeleteInstallment(item)}
                        aria-label="Xóa khoản trả góp"
                        className="rounded-lg p-1 text-slate-400 hover:bg-white/[0.06] hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span
                      className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                        isCompleted
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                          : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                      }`}
                    >
                      {isCompleted
                        ? "TRẢ GÓP • HOÀN THÀNH"
                        : `Trả góp • Kỳ ${item.currentPeriod}/${item.totalPeriods}`}
                    </span>

                    {isCompleted || item.isPaidThisMonth ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300 whitespace-nowrap">
                        <CheckCircle2 className="h-3 w-3" />
                        Đã đóng kỳ
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/35 px-2 py-0.5 text-[10px] font-bold text-amber-300 whitespace-nowrap">
                        <Calendar className="h-3 w-3" />
                        Hạn ngày {item.dueDay || 15}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 pt-0.5">
                    <div className="flex items-center justify-between text-[10.5px] text-slate-400">
                      <span>Dư nợ còn lại ({percent}%)</span>
                      <span className="font-mono font-bold text-slate-200 whitespace-nowrap">
                        {formatVND(item.remainingDebt)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isCompleted
                            ? "bg-emerald-400"
                            : "bg-gradient-to-r from-amber-500 to-amber-300"
                        }`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                      Mỗi tháng
                    </div>
                    <div className="font-mono text-base font-black text-amber-300 whitespace-nowrap">
                      {formatVND(item.monthlyAmount)}
                    </div>
                  </div>

                  {needsPay && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayingInstallment(item);
                        setInstallmentPayModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Đóng kỳ
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!hidePaymentHistory && <FixedCostPaymentHistory payments={payments} />}
    </GlassCard>

      {/* Modals Chi phí cố định */}
      <FixedCostModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        editingItem={editingItem}
      />

      <FixedCostPaymentModal
        isOpen={payModalOpen}
        onClose={() => {
          setPayModalOpen(false);
          setPayingItem(null);
        }}
        fixedCost={payingItem}
        defaultPeriodMonth={periodMonth}
        onSuccess={() => {
          notify.success(`Đã xác nhận thanh toán chi phí "${payingItem?.name}"`);
          if (onRefresh) onRefresh();
          else window.location.reload();
        }}
      />

      {/* Modals Trả góp */}
      {hasInstallmentFeature && (
        <>
          <InstallmentModal
            isOpen={installmentModalOpen}
            onClose={() => setInstallmentModalOpen(false)}
            onSave={handleSaveInstallment}
            editingItem={editingInstallment}
          />
          <DebtPaymentModal
            isOpen={installmentPayModalOpen}
            onClose={() => {
              setInstallmentPayModalOpen(false);
              setPayingInstallment(null);
            }}
            onConfirm={handleConfirmInstallmentPayment}
            item={payingInstallment}
            defaultMode="INSTALLMENT"
            defaultPeriodMonth={periodMonth}
          />
        </>
      )}
    </>
  );
};
