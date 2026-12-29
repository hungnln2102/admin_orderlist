import React, { useState } from "react";
import {
  Building2,
  Loader2,
  Pencil,
  Trash2,
  Copy,
  Check,
  CheckCircle2,
  QrCode,
  FileText,
  CreditCard,
} from "lucide-react";
import {
  CopyButton,
  CustomSelect,
  IconPedestal,
  SlideOverDrawer,
  TablePagination,
} from "@/shared/components";
import {
  SupplierCostLogItem,
  SupplierDetailData,
  SupplierItem,
} from "../types";

const supplierPaymentStatuses = new Map([
  [
    "PAID",
    {
      label: "Đã TT",
      style: "text-emerald-300 bg-emerald-500/12 border-emerald-400/30",
    },
  ],
  [
    "UNPAID",
    {
      label: "Chưa TT",
      style: "text-amber-300 bg-amber-500/12 border-amber-400/30",
    },
  ],
  [
    "CANCELED",
    {
      label: "Đã hủy",
      style: "text-slate-400 bg-slate-500/12 border-slate-600/40",
    },
  ],
]);

function SupplierPaymentStatusBadge({ status }: { status: string }) {
  const meta = supplierPaymentStatuses.get(status) ?? {
    label: "Chưa rõ",
    style: "text-slate-400 bg-slate-500/12 border-slate-600/40",
  };
  return (
    <span
      className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${meta.style}`}
    >
      {meta.label}
    </span>
  );
}

interface SupplierDetailModalProps {
  supplier: SupplierItem | null;
  isOpen: boolean;
  onClose: () => void;
  loadingDetail: boolean;
  supplierDetail: SupplierDetailData | null;
  logsInfo?: {
    logs: SupplierCostLogItem[];
    total: number;
    totalPages: number;
    loading: boolean;
  };
  logPage: number;
  logPageSize: number;
  onLogPageChange: (page: number) => void;
  onLogPageSizeChange: (pageSize: number) => void;
  formatCurrency: (val: number) => string;
  formatDate: (dateStr?: string | null) => string;
  onPayDebtSubmit: () => void;
  submitting: boolean;
  onOpenEditModal: (supplier: SupplierItem) => void;
  onConfirmDelete: (supplier: SupplierItem) => void;
  onCopyUnpaidOrderInfos: (supplier: SupplierItem) => void;
  copyingUnpaidSupplierId: number | null;
  copiedUnpaidSupplierId: number | null;
}

export const SupplierDetailModal: React.FC<SupplierDetailModalProps> = ({
  supplier,
  isOpen,
  onClose,
  loadingDetail,
  supplierDetail,
  logsInfo,
  logPage,
  logPageSize,
  onLogPageChange,
  onLogPageSizeChange,
  formatCurrency,
  formatDate,
  onPayDebtSubmit,
  submitting,
  onOpenEditModal,
  onConfirmDelete,
  onCopyUnpaidOrderInfos,
  copyingUnpaidSupplierId,
  copiedUnpaidSupplierId,
}) => {
  const [selectedBankId, setSelectedBankId] = useState<string>("");

  if (!supplier) return null;

  const debt = supplierDetail
    ? Number(supplierDetail.payment_overview.remaining_debt || 0)
    : Number(supplier.total_debt || 0);
  const amountNeeded = supplierDetail
    ? Number(supplierDetail.unpaid_cycle.amount_needed || 0)
    : debt;
  const unpaidCount = supplierDetail
    ? Number(supplierDetail.payment_overview.unpaid_orders_count || 0)
    : 0;
  const bankName = supplierDetail?.general_info.bank_name || "Ngân hàng";
  const numberBank =
    supplierDetail?.general_info.number_bank || supplier.number_bank || "";
  const accountHolder =
    supplierDetail?.general_info.account_holder || supplier.account_holder || "";
  const isActive = supplierDetail
    ? supplierDetail.general_info.active_supply
    : supplier.active_supply;

  const isCopyingUnpaid = copyingUnpaidSupplierId === supplier.id;
  const isCopiedUnpaid = copiedUnpaidSupplierId === supplier.id;

  return (
    <SlideOverDrawer
      isOpen={isOpen}
      onClose={onClose}
      size="2xl"
      hideCloseButton
      icon={<IconPedestal icon={Building2} accent="sky" size="sm" />}
      title={
        <span className="inline-flex flex-wrap items-center gap-2 min-w-0">
          <span className="truncate font-extrabold text-white">
            {supplier.supplier_name}
          </span>
          <span
            className={`rounded-md border px-2 py-0.5 text-[10.5px] font-bold ${
              isActive
                ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-300"
                : "border-slate-700/80 bg-[#0B1324] text-slate-400"
            }`}
          >
            {isActive ? "Đang hợp tác" : "Tạm dừng"}
          </span>
          {debt > 0 && (
            <span className="rounded-md border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 font-mono text-[10.5px] font-bold text-amber-300 tabular-nums">
              Nợ {formatCurrency(debt)}
            </span>
          )}
          {debt < 0 && (
            <span className="rounded-md border border-sky-400/35 bg-sky-500/12 px-2 py-0.5 font-mono text-[10.5px] font-bold text-sky-200 tabular-nums">
              NCC nợ {formatCurrency(Math.abs(debt))}
            </span>
          )}
        </span>
      }
      subtitle={`${bankName}${numberBank ? ` · ${numberBank}` : ""}${accountHolder ? ` · ${accountHolder}` : ""}`}
      headerActions={
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenEditModal(supplier)}
            className="inline-flex items-center gap-1 rounded-xl border border-sky-400/20 bg-[#101B30] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-amber-400/45 hover:text-amber-300 cursor-pointer"
            title="Sửa thông tin NCC"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sửa</span>
          </button>
          <button
            type="button"
            onClick={() => onConfirmDelete(supplier)}
            className="inline-flex items-center gap-1 rounded-xl border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300 transition hover:border-rose-400/45 hover:bg-rose-500/20 cursor-pointer"
            title="Xóa nhà cung cấp"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Xóa</span>
          </button>
        </div>
      }
      footer={
        <div className="flex items-center justify-end w-full">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-sky-400/15 bg-[#101B30] px-5 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-400/35 hover:bg-[#162440] cursor-pointer"
          >
            Đóng
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Khối 1: Công nợ & Thanh toán VietQR */}
        {loadingDetail && !supplierDetail ? (
          <div className="sub-block-3d flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
            <span>Đang tải chi tiết công nợ &amp; VietQR...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-stretch">
            {/* Trái: Tổng quan công nợ + STK + Nút thanh toán */}
            <div
              className={`sub-block-3d p-4 flex flex-col justify-between gap-3 ${
                supplierDetail?.unpaid_cycle.vietqr_url
                  ? "md:col-span-8"
                  : "md:col-span-12"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <CreditCard className="h-4 w-4 text-sky-400" />
                    <span>Công nợ &amp; thanh toán chu kỳ</span>
                  </div>
                  {supplierDetail?.unpaid_cycle.payment_status && (
                    <span className="rounded-md border border-sky-400/20 bg-[#0B1324] px-2 py-0.5 text-[10px] font-bold uppercase text-slate-300">
                      {supplierDetail.unpaid_cycle.payment_status}
                    </span>
                  )}
                </div>

                {/* 3 ô chỉ số gọn */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-sky-400/[0.12] bg-[#0B1324] p-2.5">
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Đã trả
                    </div>
                    <div className="mt-1 font-mono text-sm font-extrabold text-slate-100 tabular-nums">
                      {formatCurrency(
                        supplierDetail?.payment_overview.total_paid ??
                          supplier.total_paid
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-amber-400/25 bg-[#0B1324] p-2.5">
                    <div className="text-[10px] font-bold uppercase text-amber-300">
                      {debt < 0 ? "NCC nợ Shop" : "Còn nợ NCC"}
                    </div>
                    <div
                      className={`mt-1 font-mono text-sm font-extrabold tabular-nums ${
                        debt > 0
                          ? "text-amber-300"
                          : debt < 0
                            ? "text-sky-300"
                            : "text-emerald-400"
                      }`}
                    >
                      {formatCurrency(Math.abs(debt))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-sky-400/[0.12] bg-[#0B1324] p-2.5">
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Đơn chưa TT
                    </div>
                    <div className="mt-1 font-mono text-sm font-extrabold text-white tabular-nums">
                      {unpaidCount} đơn
                    </div>
                  </div>
                </div>

                {/* Tài khoản nhận của NCC */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-400/[0.12] bg-[#070C17] px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-[10px] text-slate-400">
                      Tài khoản nhận của NCC
                    </div>
                    <div className="mt-0.5 text-xs font-bold text-white truncate">
                      {bankName} ·{" "}
                      <span className="font-mono text-sky-300">
                        {numberBank || "Chưa cập nhật"}
                      </span>
                    </div>
                    {accountHolder && (
                      <div className="text-[11px] text-slate-400 truncate">
                        {accountHolder}
                      </div>
                    )}
                  </div>
                  {numberBank && (
                    <CopyButton
                      text={numberBank}
                      label="Chép STK"
                      variant="outline"
                      size="sm"
                    />
                  )}
                </div>

                {/* Dropdown chọn STK chi trả */}
                {supplierDetail &&
                  supplierDetail.unpaid_cycle.shop_bank_accounts.length > 0 && (
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        STK chi trả của Shop
                      </label>
                      <CustomSelect
                        value={
                          selectedBankId ||
                          String(
                            supplierDetail.unpaid_cycle.shop_bank_accounts[0]
                              ?.id || ""
                          )
                        }
                        onChange={setSelectedBankId}
                        size="sm"
                        accent="cyan"
                        searchable={false}
                        placeholder="Chọn STK chi trả..."
                        options={supplierDetail.unpaid_cycle.shop_bank_accounts.map(
                          (acc) => ({
                            value: String(acc.id),
                            label: acc.label,
                          })
                        )}
                      />
                    </div>
                  )}
              </div>

              {/* Nút Xác nhận thanh toán / hoàn tiền */}
              {amountNeeded > 0 ? (
                <button
                  type="button"
                  onClick={onPayDebtSubmit}
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-300/60 bg-gradient-to-b from-emerald-400 to-emerald-600 px-4 py-2.5 text-xs font-extrabold text-emerald-950 shadow-[0_3px_0_#047857,0_6px_16px_rgba(16,185,129,0.28)] transition hover:brightness-110 active:translate-y-[1px] disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {submitting
                      ? "Đang xử lý..."
                      : `Xác nhận đã thanh toán ${formatCurrency(amountNeeded)} cho NCC`}
                  </span>
                </button>
              ) : amountNeeded < 0 ? (
                <button
                  type="button"
                  onClick={onPayDebtSubmit}
                  disabled={submitting}
                  className="btn-3d-primary w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {submitting
                      ? "Đang xử lý..."
                      : `Xác nhận đã nhận hoàn ${formatCurrency(Math.abs(amountNeeded))} từ NCC`}
                  </span>
                </button>
              ) : (
                <div className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 py-2 text-xs font-bold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Công nợ chu kỳ đã tất toán 100%</span>
                </div>
              )}
            </div>

            {/* Phải: Mã VietQR */}
            {supplierDetail?.unpaid_cycle.vietqr_url && (
              <div className="sub-block-3d md:col-span-4 p-4 flex flex-col items-center justify-center gap-2.5 text-center">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  <QrCode className="h-3.5 w-3.5" />
                  <span>
                    {amountNeeded < 0
                      ? "VietQR Hoàn Tiền"
                      : "VietQR Thanh Toán"}
                  </span>
                </div>

                <div className="rounded-2xl bg-white p-2.5 shadow-xl max-w-[196px] w-full">
                  <img
                    src={supplierDetail.unpaid_cycle.vietqr_url}
                    alt="VietQR thanh toán NCC"
                    className="w-full h-auto object-contain rounded-lg"
                  />
                </div>

                {amountNeeded < 0 &&
                  supplierDetail.unpaid_cycle.qr_bank_info && (
                    <div className="text-[10.5px] text-sky-300 font-medium leading-snug">
                      STK Shop:{" "}
                      {supplierDetail.unpaid_cycle.qr_bank_info.account_holder ||
                        "SHOP"}{" "}
                      ({supplierDetail.unpaid_cycle.qr_bank_info.number_bank || ""})
                    </div>
                  )}
              </div>
            )}
          </div>
        )}

        {/* Khối 2: Nhật ký đơn nhập NCC (hiển thị luôn trên cùng 1 màn hình) */}
        <div className="sub-block-3d overflow-hidden p-0 rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-400/[0.12] bg-[#0F1B33] px-4 py-3">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-sky-400" />
              <strong className="text-xs sm:text-[13px] text-white">
                Nhật ký đơn nhập
              </strong>
              <span className="rounded-md border border-sky-400/20 bg-[#0B1324] px-2 py-0.5 font-mono text-[10.5px] font-bold text-sky-200 tabular-nums">
                {logsInfo?.total ?? 0} đơn
              </span>
            </div>

            {debt > 0 && (
              <button
                type="button"
                onClick={() => onCopyUnpaidOrderInfos(supplier)}
                disabled={isCopyingUnpaid}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-1 text-[11px] font-bold text-amber-200 transition hover:border-amber-400/55 hover:bg-amber-500/20 active:scale-95 disabled:opacity-60 cursor-pointer"
                title="Sao chép toàn bộ thông tin tài khoản của các đơn Chưa Thanh Toán"
              >
                {isCopyingUnpaid ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isCopiedUnpaid ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {isCopiedUnpaid
                    ? "Đã chép đơn chưa TT"
                    : "Sao chép đơn chưa TT"}
                </span>
              </button>
            )}
          </div>

          <div className="bg-[#070C17] px-3 py-2 overflow-x-auto custom-scrollbar">
            {logsInfo?.loading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
                <span>Đang tải nhật ký đơn nhập...</span>
              </div>
            ) : !logsInfo || logsInfo.logs.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Chưa có lịch sử đơn nhập nào từ nhà cung cấp này.
              </div>
            ) : (
              <table className="w-full min-w-[660px] table-fixed border-separate border-spacing-y-1.5 text-left text-xs">
                <colgroup>
                  <col style={{ width: "16%" }} />
                  <col style={{ width: "31%" }} />
                  <col style={{ width: "15%" }} />
                  <col style={{ width: "14%" }} />
                  <col style={{ width: "12%" }} />
                  <col style={{ width: "12%" }} />
                </colgroup>
                <thead>
                  <tr className="text-[10px] font-bold uppercase tracking-[0.07em] text-slate-500 select-none whitespace-nowrap">
                    <th className="py-1 px-2.5">Mã đơn</th>
                    <th className="py-1 px-2">Thông tin TK / Slot</th>
                    <th className="py-1 px-2 text-right">Giá nhập</th>
                    <th className="py-1 px-2 text-right">Còn nợ</th>
                    <th className="py-1 px-1.5 text-center">Trạng thái</th>
                    <th className="py-1 px-2 text-right">Ngày</th>
                  </tr>
                </thead>
                <tbody>
                  {logsInfo.logs.map((log) => {
                    const cellBase =
                      "bg-[#111C31] border-y border-sky-400/[0.12] py-2.5 px-2 whitespace-nowrap";
                    return (
                      <tr key={log.id}>
                        <td
                          className={`${cellBase} rounded-l-xl border-l pl-2.5 font-mono font-bold text-sky-300 truncate`}
                        >
                          #{log.id_order}
                        </td>
                        <td className={`${cellBase} max-w-0`}>
                          <div
                            className="font-mono text-[11px] text-slate-200 truncate"
                            title={log.information_order || ""}
                          >
                            {log.information_order || "—"}
                          </div>
                          {log.slot && (
                            <div className="text-[10px] text-sky-400/80 truncate">
                              Slot: {log.slot}
                            </div>
                          )}
                        </td>
                        <td
                          className={`${cellBase} text-right font-mono font-bold text-emerald-400 tabular-nums`}
                        >
                          {formatCurrency(log.import_cost)}
                        </td>
                        <td
                          className={`${cellBase} text-right font-mono font-semibold tabular-nums ${
                            Number(log.remaining_debt || 0) > 0
                              ? "text-amber-300"
                              : "text-slate-500"
                          }`}
                        >
                          {formatCurrency(log.remaining_debt)}
                        </td>
                        <td className={`${cellBase} text-center px-1.5`}>
                          <SupplierPaymentStatusBadge
                            status={log.ncc_payment_status}
                          />
                        </td>
                        <td
                          className={`${cellBase} rounded-r-xl border-r pr-2.5 text-right font-mono text-[11px] text-slate-400 tabular-nums`}
                        >
                          {formatDate(log.logged_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {logsInfo && logsInfo.totalPages > 1 && (
            <div className="border-t border-sky-400/[0.10] bg-[#0B1324] px-4 py-2.5">
              <TablePagination
                currentPage={logPage}
                totalPages={logsInfo.totalPages}
                pageSize={logPageSize}
                onPageChange={onLogPageChange}
                onPageSizeChange={onLogPageSizeChange}
                disabled={logsInfo.loading}
                className="pt-0 border-t-0"
              />
            </div>
          )}
        </div>
      </div>
    </SlideOverDrawer>
  );
};
