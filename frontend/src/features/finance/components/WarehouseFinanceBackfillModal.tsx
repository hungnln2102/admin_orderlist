import React from "react";
import { Calendar, RefreshCw } from "lucide-react";
import { BaseModal, DateInputVN, FormSection } from "@/shared/components";

interface WarehouseFinanceBackfillModalProps {
  isOpen: boolean;
  onClose: () => void;
  fromDate: string;
  onFromDateChange: (value: string) => void;
  toDate: string;
  onToDateChange: (value: string) => void;
  isSubmitting: boolean;
  onSubmit: () => void;
}

export function WarehouseFinanceBackfillModal({
  isOpen,
  onClose,
  fromDate,
  onFromDateChange,
  toDate,
  onToDateChange,
  isSubmitting,
  onSubmit,
}: WarehouseFinanceBackfillModalProps) {
  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      closeOnBackdrop={!isSubmitting}
      title="Hồi Tố Sổ Cái Khấu Trừ P&L"
      subtitle="Tính toán lại lịch sử chi phí slot trống theo khoảng ngày"
      icon={
        <div className="icon-3d-pedestal icon-3d-sky w-9 h-9 rounded-xl">
          <RefreshCw className="w-4 h-4" />
        </div>
      }
      footer={
        <div className="flex items-center justify-end gap-2.5 w-full">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-white rounded-xl hover:bg-slate-800/60 transition-colors cursor-pointer disabled:opacity-50"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            onClick={onSubmit}
            disabled={isSubmitting}
            className="btn-3d-primary px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSubmitting ? "animate-spin" : ""}`} />
            <span>{isSubmitting ? "Đang hồi tố..." : "Chạy Hồi Tố Ngay"}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-xs text-slate-400 leading-relaxed">
          Kích hoạt tính toán lại toàn bộ lịch sử chi phí slot trống cho các ngày trong quá khứ và cập nhật lại cột{" "}
          <code className="text-sky-300 font-mono">slot_vacant_cost</code> trong báo cáo tài chính ngày (
          <code className="text-sky-300 font-mono">finance.daily_revenue_summary</code>).
        </p>

        <FormSection
          title="Khoảng thời gian hồi tố"
          icon={<Calendar className="w-3.5 h-3.5 text-sky-400" />}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Từ ngày (Bắt đầu)
              </label>
              <DateInputVN
                value={fromDate}
                onChange={onFromDateChange}
                placeholder="dd/mm/yyyy"
                focusBorderClass="focus:border-sky-400/60"
                className="input-m2"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Đến ngày (Kết thúc)
              </label>
              <DateInputVN
                value={toDate}
                onChange={onToDateChange}
                placeholder="dd/mm/yyyy"
                focusBorderClass="focus:border-sky-400/60"
                className="input-m2"
              />
            </div>
          </div>
        </FormSection>
      </div>
    </BaseModal>
  );
}
