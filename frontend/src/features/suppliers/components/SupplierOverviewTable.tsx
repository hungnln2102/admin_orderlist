import React from "react";
import {
  CheckCircle2,
  XCircle,
  Pencil,
  Trash2,
  Loader2,
  Building2,
} from "lucide-react";
import { SupplierItem } from "../types";

interface SupplierOverviewTableProps {
  suppliers: SupplierItem[];
  loadingOverview: boolean;
  selectedSupplierId: number | null;
  onSelectSupplier: (supplier: SupplierItem) => void;
  formatCurrency: (val: number) => string;
  formatDate: (dateStr?: string | null) => string;
  onToggleStatus: (supplier: SupplierItem) => void;
  onOpenEditModal: (supplier: SupplierItem) => void;
  onConfirmDelete: (supplier: SupplierItem) => void;
}

export const SupplierOverviewTable: React.FC<SupplierOverviewTableProps> = ({
  suppliers,
  loadingOverview,
  selectedSupplierId,
  onSelectSupplier,
  formatCurrency,
  formatDate,
  onToggleStatus,
  onOpenEditModal,
  onConfirmDelete,
}) => {
  return (
    <div className="bg-[#070C17]">
      {/* Mobile 3D Card List (< 640px) */}
      <div className="block sm:hidden p-2.5 space-y-2.5">
        {loadingOverview ? (
          <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2.5">
            <Loader2 className="w-6 h-6 text-sky-400 animate-spin" />
            <span className="text-xs">Đang tải dữ liệu Nhà cung cấp...</span>
          </div>
        ) : suppliers.length === 0 ? (
          <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-2">
            <Building2 className="w-8 h-8 text-slate-600" />
            <span className="text-xs font-semibold text-slate-300">
              Không tìm thấy nhà cung cấp nào
            </span>
          </div>
        ) : (
          suppliers.map((s) => {
            const isSelected = selectedSupplierId === s.id;
            const debt = Number(s.total_debt || 0);

            return (
              <div
                key={`mobile-sup-${s.id}`}
                onClick={() => onSelectSupplier(s)}
                className={`rounded-2xl border p-3.5 transition-all active:scale-[0.99] cursor-pointer space-y-2.5 ${
                  isSelected
                    ? "bg-[#152746] border-sky-400/50 shadow-[inset_0_1px_0_rgba(148,184,242,0.18)]"
                    : "bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-white truncate">
                      {s.supplier_name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">
                      {s.number_bank || "Chưa có STK"}
                      {s.account_holder ? ` · ${s.account_holder}` : ""}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-bold ${
                      s.active_supply
                        ? "border-emerald-400/30 bg-emerald-500/12 text-emerald-300"
                        : "border-slate-700/80 bg-[#0B1324] text-slate-400"
                    }`}
                  >
                    {s.active_supply ? "Đang cấp" : "Tạm dừng"}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-sky-400/[0.10] pt-2 text-xs font-mono tabular-nums">
                  <div>
                    <span className="text-[10px] text-slate-400 font-sans block">
                      Đã trả ({s.total_orders} đơn)
                    </span>
                    <span className="font-semibold text-slate-200">
                      {formatCurrency(s.total_paid)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 font-sans block">
                      {debt < 0 ? "NCC nợ Shop" : "Còn nợ NCC"}
                    </span>
                    <span
                      className={`font-extrabold ${
                        debt > 0
                          ? "text-amber-400"
                          : debt < 0
                            ? "text-sky-300"
                            : "text-emerald-400"
                      }`}
                    >
                      {formatCurrency(Math.abs(debt))}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop 7-Column 3D Floating Row Cards Table (>= 640px, T2 khóa cứng) */}
      <div className="hidden sm:block px-3 py-2 overflow-x-auto custom-scrollbar min-h-[380px]">
        <table className="w-full min-w-[920px] table-fixed text-left border-separate border-spacing-y-2 text-xs">
          <colgroup>
            <col style={{ width: "20%" }} />
            <col style={{ width: "21%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "14%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "9%" }} />
          </colgroup>
          <thead>
            <tr className="text-[10.5px] font-bold text-slate-400 uppercase tracking-[0.08em] select-none whitespace-nowrap">
              <th className="bg-[#0B1324] py-3 px-4 rounded-l-xl border-y border-l border-sky-400/[0.08]">
                NHÀ CUNG CẤP
              </th>
              <th className="bg-[#0B1324] py-3 px-3 border-y border-sky-400/[0.08]">
                TÀI KHOẢN NGÂN HÀNG
              </th>
              <th className="bg-[#0B1324] py-3 px-3 border-y border-sky-400/[0.08] text-center">
                THÁNG NÀY
              </th>
              <th className="bg-[#0B1324] py-3 px-3 border-y border-sky-400/[0.08] text-right">
                ĐÃ TRẢ
              </th>
              <th className="bg-[#0B1324] py-3 px-3 border-y border-sky-400/[0.08] text-right">
                CÒN NỢ
              </th>
              <th className="bg-[#0B1324] py-3 px-3 border-y border-sky-400/[0.08] text-center">
                TRẠNG THÁI
              </th>
              <th className="bg-[#0B1324] py-3 px-3 rounded-r-xl border-y border-r border-sky-400/[0.08] text-center">
                THAO TÁC
              </th>
            </tr>
          </thead>
          <tbody>
            {loadingOverview ? (
              <tr>
                <td colSpan={7} className="py-16 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2.5">
                    <Loader2 className="w-6 h-6 text-sky-400 animate-spin" />
                    <span className="text-xs">Đang tải dữ liệu Nhà cung cấp...</span>
                  </div>
                </td>
              </tr>
            ) : suppliers.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-16 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Building2 className="w-8 h-8 text-slate-600" />
                    <span className="text-xs font-semibold text-slate-300">
                      Không tìm thấy nhà cung cấp nào
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc công nợ
                    </span>
                  </div>
                </td>
              </tr>
            ) : (
              suppliers.map((s) => {
                const isSelected = selectedSupplierId === s.id;
                const debt = Number(s.total_debt || 0);
                const cellBase = isSelected
                  ? "bg-[#152746] border-sky-400/50 shadow-[inset_0_1px_0_rgba(148,184,242,0.18)]"
                  : "bg-[#111C31] border-sky-400/[0.14] shadow-[inset_0_1px_0_rgba(148,184,242,0.12)] group-hover:bg-[#162440] group-hover:border-sky-400/35";

                return (
                  <tr
                    key={s.id}
                    onClick={() => onSelectSupplier(s)}
                    className="group cursor-pointer transition-colors"
                  >
                    {/* Col 1: Supplier Name & Last Order */}
                    <td
                      className={`py-3.5 px-4 rounded-l-xl border-y transition-colors ${cellBase} ${
                        isSelected ? "border-l-[3px] border-l-sky-400" : "border-l"
                      }`}
                    >
                      <div className="font-bold text-sm text-white group-hover:text-sky-300 transition-colors truncate">
                        {s.supplier_name}
                      </div>
                      <div className="text-[10.5px] font-mono text-slate-400 mt-0.5 tabular-nums truncate">
                        Lần cuối: {formatDate(s.last_order_date)} · {s.total_orders} đơn
                      </div>
                    </td>

                    {/* Col 2: Bank Account */}
                    <td className={`py-3.5 px-3 border-y transition-colors ${cellBase}`}>
                      <div className="font-mono text-xs font-semibold text-sky-300 truncate">
                        {s.number_bank || <span className="text-slate-500 font-sans italic">Chưa cập nhật</span>}
                      </div>
                      <div className="text-[10.5px] text-slate-400 mt-0.5 truncate">
                        {s.account_holder || "—"}
                      </div>
                    </td>

                    {/* Col 3: Current Month Orders */}
                    <td
                      className={`py-3.5 px-3 border-y text-center whitespace-nowrap transition-colors ${cellBase}`}
                    >
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                          s.current_month_orders > 0
                            ? "border-sky-400/25 bg-sky-500/12 text-sky-200"
                            : "border-sky-400/[0.10] bg-[#0B1324] text-slate-500"
                        }`}
                      >
                        {s.current_month_orders} đơn
                      </span>
                    </td>

                    {/* Col 4: Total Paid */}
                    <td
                      className={`py-3.5 px-3 border-y text-right font-mono font-semibold text-slate-200 whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                    >
                      {formatCurrency(s.total_paid)}
                    </td>

                    {/* Col 5: Remaining Debt */}
                    <td
                      className={`py-3.5 px-3 border-y text-right font-mono font-extrabold whitespace-nowrap tabular-nums transition-colors ${cellBase}`}
                    >
                      {debt > 0 ? (
                        <span className="text-amber-400">{formatCurrency(debt)}</span>
                      ) : debt < 0 ? (
                        <span className="text-sky-300">
                          NCC nợ {formatCurrency(Math.abs(debt))}
                        </span>
                      ) : (
                        <span className="text-emerald-400">0 ₫</span>
                      )}
                    </td>

                    {/* Col 6: Status Toggle */}
                    <td
                      className={`py-3.5 px-3 border-y text-center whitespace-nowrap transition-colors ${cellBase}`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleStatus(s);
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10.5px] font-bold transition cursor-pointer active:scale-95 ${
                          s.active_supply
                            ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/22"
                            : "border-slate-700/80 bg-[#0B1324] text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                        }`}
                        title={
                          s.active_supply
                            ? "Bấm để tạm dừng hợp tác"
                            : "Bấm để kích hoạt hợp tác"
                        }
                      >
                        {s.active_supply ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <XCircle className="h-3 w-3" />
                        )}
                        <span>{s.active_supply ? "Đang cấp" : "Tạm dừng"}</span>
                      </button>
                    </td>

                    {/* Col 7: Actions */}
                    <td
                      className={`py-3.5 px-3 rounded-r-xl border-y border-r text-center whitespace-nowrap transition-colors ${cellBase}`}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenEditModal(s);
                          }}
                          className="rounded-lg border border-sky-400/15 bg-[#070C17] p-1.5 text-slate-400 transition hover:border-amber-400/40 hover:text-amber-300 cursor-pointer"
                          title="Sửa thông tin NCC"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onConfirmDelete(s);
                          }}
                          className="rounded-lg border border-sky-400/15 bg-[#070C17] p-1.5 text-slate-400 transition hover:border-rose-400/40 hover:text-rose-400 cursor-pointer"
                          title="Xóa nhà cung cấp"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
