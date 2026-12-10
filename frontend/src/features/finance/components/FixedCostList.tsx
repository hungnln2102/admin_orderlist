import React, { useState, useMemo } from "react";
import { GlassCard } from "@/shared/components/GlassCard";
import { formatVND } from "@/shared/utils";
import { useNotification } from "@/shared/context/NotificationContext";
import { FixedCost, FixedCostCategory, FixedCostPaymentLog } from "../types";
import { FixedCostPaymentHistory } from "./FixedCostPaymentHistory";
import {
  CheckCircle2,
  DollarSign,
  Edit2,
  Filter,
  Home,
  Plus,
  Power,
  Server,
  Sparkles,
  Tag,
  Trash2,
  XCircle,
} from "lucide-react";
import { FixedCostModal } from "./FixedCostModal";
import { FixedCostPaymentModal } from "./FixedCostPaymentModal";
import { CreditCard } from "lucide-react";

interface Props {
  items: FixedCost[];
  payments?: FixedCostPaymentLog[];
  periodMonth: string;
  onAdd: (payload: any) => Promise<void>;
  onEdit: (id: number, payload: any) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onRefresh?: () => void;
  hidePaymentHistory?: boolean;
  hideSummaryCards?: boolean;
}

export const FixedCostList: React.FC<Props> = ({
  items,
  payments = [],
  periodMonth,
  onAdd,
  onEdit,
  onDelete,
  onRefresh,
  hidePaymentHistory = false,
  hideSummaryCards = false,
}) => {
  const notify = useNotification();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FixedCost | null>(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payingItem, setPayingItem] = useState<FixedCost | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<"ALL" | FixedCostCategory>("ALL");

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
        } catch (err: any) {
          notify.error(err.message || "Xóa thất bại");
        }
      },
    });
  };

  const totalActive = useMemo(() => {
    return items
      .filter((i) => i.isActive)
      .reduce((sum, i) => sum + i.amount, 0);
  }, [items]);

  const filteredItems = useMemo(() => {
    if (selectedCategory === "ALL") return items;
    return items.filter((i) => i.category === selectedCategory);
  }, [items, selectedCategory]);

  const categoryBadgeMap: Record<FixedCostCategory, { label: string; color: string }> = {
    LIVING: { label: "Sinh hoạt gia đình", color: "bg-purple-500/15 text-purple-300 border-purple-500/30" },
    SHOP_OPERATIONS: { label: "Vận hành Shop", color: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30" },
    SOFTWARE: { label: "Phần mềm / Dịch vụ", color: "bg-blue-500/15 text-blue-300 border-blue-500/30" },
    OTHER: { label: "Khoản chi khác", color: "bg-slate-500/15 text-slate-300 border-slate-500/30" },
  };

  return (
    <div className="space-y-4">
      {/* 1. Contextual Stat Cards for Fixed Costs */}
      {!hideSummaryCards && (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <GlassCard className="!p-4 bg-gradient-to-br from-amber-950/40 via-slate-900 to-slate-950 border-amber-500/20 rounded-2xl flex flex-col justify-between">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Tổng Chi Phí Cố Định / Tháng</span>
          <span className="text-xl sm:text-2xl font-black font-mono text-amber-300 mt-1 block">{formatVND(totalActive)}</span>
          <span className="text-[11px] text-slate-500 mt-1 block">Trừ trực tiếp vào điểm hòa vốn tháng</span>
        </GlassCard>
        <GlassCard className="!p-4 bg-gradient-to-br from-blue-950/40 via-slate-900 to-slate-950 border-blue-500/20 rounded-2xl flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Khoản Chi Đang Áp Dụng</span>
            <span className="text-xl sm:text-2xl font-black font-mono text-cyan-300 mt-1 block">
              {items.filter(i => i.isActive).length} / {items.length} khoản
            </span>
            <span className="text-[11px] text-slate-500 mt-1 block">Sinh hoạt, Vận hành, Phần mềm</span>
          </div>
          <button
            onClick={handleOpenAdd}
            className="px-4 py-2.5 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border border-amber-500/30 flex items-center gap-2 transition-all cursor-pointer shadow-lg shadow-amber-500/10"
          >
            <Plus className="w-4 h-4" />
            Thêm Chi Phí
          </button>
        </GlassCard>
      </div>
      )}

      {/* 2. Category Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
      <div className="flex items-center gap-1.5 overflow-x-auto">
        <button
          onClick={() => setSelectedCategory("ALL")}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
            selectedCategory === "ALL"
              ? "bg-slate-800 text-white border border-slate-700 shadow-sm"
              : "text-slate-400 hover:text-white hover:bg-slate-900/60"
          }`}
        >
          Tất cả ({items.length})
        </button>
        <button
          onClick={() => setSelectedCategory("LIVING")}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
            selectedCategory === "LIVING"
              ? "bg-purple-500/20 text-purple-200 border border-purple-500/40"
              : "text-slate-400 hover:text-white hover:bg-slate-900/60"
          }`}
        >
          Sinh hoạt ({items.filter((i) => i.category === "LIVING").length})
        </button>
        <button
          onClick={() => setSelectedCategory("SHOP_OPERATIONS")}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
            selectedCategory === "SHOP_OPERATIONS"
              ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
              : "text-slate-400 hover:text-white hover:bg-slate-900/60"
          }`}
        >
          Vận hành Shop ({items.filter((i) => i.category === "SHOP_OPERATIONS").length})
        </button>
        <button
          onClick={() => setSelectedCategory("SOFTWARE")}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
            selectedCategory === "SOFTWARE"
              ? "bg-blue-500/20 text-blue-200 border border-blue-500/40"
              : "text-slate-400 hover:text-white hover:bg-slate-900/60"
          }`}
        >
          Phần mềm ({items.filter((i) => i.category === "SOFTWARE").length})
        </button>
      </div>
      {hideSummaryCards && (
        <button
          onClick={handleOpenAdd}
          className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border border-amber-500/30 flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Thêm Chi Phí
        </button>
      )}
      </div>

      {/* 3. Items List / Table */}
      {filteredItems.length === 0 ? (
        <GlassCard className="!p-12 text-center border border-dashed border-slate-800 rounded-2xl space-y-3 bg-slate-950/40">
          <Home className="w-10 h-10 text-slate-600 mx-auto" />
          <div className="text-sm font-semibold text-slate-300">
            Không có khoản chi phí cố định nào
          </div>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Bấm "Thêm Chi Phí" để khai báo các khoản chi định kỳ lặp lại mỗi tháng nhằm tự động trừ vào lợi nhuận shop.
          </p>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {filteredItems.map((item) => {
            const category = categoryBadgeMap[item.category] || categoryBadgeMap.OTHER;

            return (
              <article key={item.id} className="flex min-w-0 flex-col rounded-xl border border-slate-800 bg-slate-950/80 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="break-words text-sm font-bold text-white">{item.name}</h3>
                    <span className={`mt-1 inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${category.color}`}>
                      {category.label}
                    </span>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button type="button" onClick={() => handleOpenEdit(item)} aria-label="Sửa chi phí" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-cyan-300">
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => confirmDelete(item)} aria-label="Xóa chi phí" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-400">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-slate-800 pt-3">
                  <div>
                    <div className="text-[10px] uppercase text-slate-400">Số tiền / tháng</div>
                    <div className="font-mono text-sm font-bold text-amber-300">{formatVND(item.amount)}</div>
                  </div>
                  <button type="button" onClick={() => handleToggleActive(item)} aria-pressed={item.isActive}
                    title="Trạng thái tính hòa vốn"
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold ${item.isActive
                      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                      : "border-slate-700 bg-slate-800 text-slate-400"}`}
                  >
                    <Power className="h-3 w-3" />
                    {item.isActive ? "ĐANG ÁP DỤNG" : "ĐÃ TẮT"}
                  </button>
                </div>
                {item.note && <p className="mt-2 break-words text-xs text-slate-400">{item.note}</p>}
                <div className="mt-auto pt-3">
                  {item.isPaidThisMonth ? (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Đã trả {item.paidDate ? `(ngày ${item.paidDate.split("-")[2]})` : ""}</span>
                    </div>
                  ) : item.isActive && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayingItem(item);
                        setPayModalOpen(true);
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      Chưa trả • Thanh toán
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!hidePaymentHistory && <FixedCostPaymentHistory payments={payments} />}

      {/* Modal Add/Edit */}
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
    </div>
  );
};
