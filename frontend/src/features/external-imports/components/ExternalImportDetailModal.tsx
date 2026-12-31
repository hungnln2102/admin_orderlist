import React from "react";
import {
  Boxes,
  Coffee,
  Edit3,
  ExternalLink,
  FileText,
  Info,
  Landmark,
  Receipt,
  Trash2,
} from "lucide-react";
import { IconPedestal, SlideOverDrawer } from "@/shared/components";
import { StoreExpenseItem } from "../types";

interface ExternalImportDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeItem: StoreExpenseItem | null;
  formatVND: (val: number) => string;
  onEdit?: (item: StoreExpenseItem) => void;
  onDelete?: (item: StoreExpenseItem) => void;
  onViewReceipt?: (item: StoreExpenseItem) => void;
}

export const ExternalImportDetailModal: React.FC<ExternalImportDetailModalProps> = ({
  isOpen,
  onClose,
  activeItem,
  formatVND,
  onEdit,
  onDelete,
  onViewReceipt,
}) => {
  if (!activeItem) return null;

  const isExternal = ["external_import", "mavn_import"].includes(activeItem.expenseType);
  const isZero = Number(activeItem.amount || 0) === 0;
  const isReceiptBacked = Boolean(activeItem.paymentReceiptId);

  return (
    <SlideOverDrawer
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      hideCloseButton
      icon={
        <IconPedestal
          icon={isExternal ? Boxes : Coffee}
          accent={isExternal ? "sky" : "amber"}
          size="sm"
        />
      }
      title={`Bản ghi #${activeItem.id}`}
      subtitle={`${activeItem.expenseDate} · ${
        isExternal ? "Nhập ngoài luồng" : "Chi phí biến đổi tháng"
      }`}
      headerActions={
        <div
          className={`rounded-xl border px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums ${
            isZero
              ? "border-slate-700/70 bg-slate-800/80 text-slate-400"
              : "border-rose-400/30 bg-rose-500/12 text-rose-300"
          }`}
        >
          {isZero ? formatVND(0) : `-${formatVND(activeItem.amount)}`}
        </div>
      }
      footer={
        <div className="flex items-center justify-between gap-2 w-full">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-sky-400/15 bg-[#101B30] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-400/30 hover:bg-[#162440] cursor-pointer"
            >
              Đóng
            </button>
            {!isReceiptBacked && onDelete && (
              <button
                type="button"
                onClick={() => {
                  const target = activeItem;
                  onClose();
                  onDelete(target);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 transition hover:border-rose-400/45 hover:bg-rose-500/20 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa</span>
              </button>
            )}
          </div>

          {isReceiptBacked ? (
            onViewReceipt && (
              <button
                type="button"
                onClick={() => {
                  const target = activeItem;
                  onClose();
                  onViewReceipt(target);
                }}
                className="btn-3d-primary flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Xem biên lai #{activeItem.paymentReceiptId}</span>
              </button>
            )
          ) : (
            onEdit && (
              <button
                type="button"
                onClick={() => {
                  const target = activeItem;
                  onClose();
                  onEdit(target);
                }}
                className="btn-3d-primary flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Chỉnh sửa</span>
              </button>
            )
          )}
        </div>
      }
    >
      <div className="space-y-3.5">
        {isReceiptBacked && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            <Info className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
            <span>
              Bản ghi này được đồng bộ từ <strong>Biên lai #{activeItem.paymentReceiptId}</strong>. Để điều chỉnh số tiền hoặc phân loại, vui lòng thao tác trên biên lai gốc.
            </span>
          </div>
        )}
        {/* Khối 1: Thông tin khoản chi & nguồn tiền */}
        <div className="sub-block-3d p-3.5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-white">
            <Landmark className="h-4 w-4 text-sky-400" />
            <span>Thông tin khoản chi</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl border border-sky-400/[0.10] bg-[#0B1324] px-3 py-2">
              <div className="text-[10.5px] text-slate-400">Phân loại</div>
              <div className="mt-0.5 font-semibold text-slate-100">
                {isExternal ? "Nhập ngoài luồng" : "Chi phí tháng"}
              </div>
            </div>

            <div className="rounded-xl border border-sky-400/[0.10] bg-[#0B1324] px-3 py-2">
              <div className="text-[10.5px] text-slate-400">Mã Trace / Đơn</div>
              <div className="mt-0.5 font-mono font-bold text-sky-300 truncate">
                {activeItem.linkedOrderCode || "—"}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-sky-400/[0.10] bg-[#0B1324] px-3 py-2.5 text-xs">
            <div className="text-[10.5px] text-slate-400">
              Tài khoản chi / Nguồn tiền
            </div>
            <div className="mt-1 font-semibold text-slate-100 flex flex-wrap items-center gap-1.5">
              {activeItem.shopBankAccountId && activeItem.bankAccountNumber ? (
                <>
                  <span>
                    {activeItem.bankShortCode ||
                      activeItem.bankAccountLabel ||
                      "Ngân hàng"}{" "}
                    <span className="font-mono text-slate-400">
                      ({activeItem.bankAccountNumber})
                    </span>
                  </span>
                  <span
                    className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
                      activeItem.bankAccountScope === "SHOP"
                        ? "border-indigo-400/30 bg-indigo-500/15 text-indigo-200"
                        : "border-slate-700/80 bg-slate-800 text-slate-300"
                    }`}
                  >
                    {activeItem.bankAccountScope === "SHOP"
                      ? "TK Shop: Có BĐ"
                      : "Ví cá nhân: Không BĐ"}
                  </span>
                </>
              ) : activeItem.paymentReceiptId ? (
                <span className="inline-flex items-center gap-1 font-mono text-emerald-300">
                  <Receipt className="h-3.5 w-3.5" />
                  Biên lai #{activeItem.paymentReceiptId}
                </span>
              ) : (
                <span className="text-slate-300">
                  Tiền mặt / Ví cá nhân (Không BĐ)
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Khối 2: Lý do / Diễn giải */}
        <div className="sub-block-3d p-3.5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-white">
            <FileText className="h-4 w-4 text-amber-400" />
            <span>Lý do / Diễn giải</span>
          </div>
          <div className="rounded-xl border border-sky-400/[0.10] bg-[#070C17] p-3 text-xs leading-relaxed text-slate-200 break-words">
            {activeItem.reason || "—"}
          </div>
        </div>

        {/* Khối 3: Metadata kỹ thuật (nếu có) */}
        {activeItem.expenseMeta && (
          <div className="sub-block-3d p-3.5 space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Metadata kỹ thuật
            </div>
            <pre className="rounded-xl border border-sky-400/[0.10] bg-[#070C17] p-3 font-mono text-[10.5px] text-sky-300 overflow-x-auto custom-scrollbar">
              {JSON.stringify(activeItem.expenseMeta, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </SlideOverDrawer>
  );
};
