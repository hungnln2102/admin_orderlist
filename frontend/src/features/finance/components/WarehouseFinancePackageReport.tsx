import type React from "react";
import { CustomSelect } from "@/shared/components";
import {
  Boxes,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Search,
  TrendingDown,
} from "lucide-react";
import type { PackageFinancialItem } from "./warehouseFinanceTypes";

export type WarehouseFinanceSegment = "ALL" | "LOSS" | "OPTIMAL" | "EXPIRED";
export type WarehouseFinanceViewMode = "CARDS" | "TABLE";
export type WarehouseFinanceSort = "LOSS_DESC" | "ACCUMULATED_DESC" | "COST_DESC" | "EXPIRY_ASC";

interface WarehouseFinancePackageReportProps {
  loading: boolean;
  items: PackageFinancialItem[];
  filteredItems: PackageFinancialItem[];
  categories: string[];
  segmentCounts: Record<Lowercase<WarehouseFinanceSegment>, number>;
  financialSegment: WarehouseFinanceSegment;
  onFinancialSegmentChange: (segment: WarehouseFinanceSegment) => void;
  categoryFilter: string;
  onCategoryFilterChange: (category: string) => void;
  search: string;
  onSearchChange: (query: string) => void;
  sortBy: WarehouseFinanceSort;
  onSortByChange: (sort: WarehouseFinanceSort) => void;
  currentPage: number;
  totalPages: number;
  pageSize?: number;
  onCurrentPageChange: React.Dispatch<React.SetStateAction<number>>;
  isExpiredCycle: (item: PackageFinancialItem) => boolean;
  getDaysRemaining: (expiredAt: string | null) => number | null;
  formatMoney: (value: number | undefined | null) => string;
}

export const WarehouseFinancePackageReport: React.FC<WarehouseFinancePackageReportProps> = ({
  loading,
  items,
  filteredItems,
  categories,
  segmentCounts,
  financialSegment,
  onFinancialSegmentChange,
  categoryFilter,
  onCategoryFilterChange,
  search,
  onSearchChange,
  sortBy,
  onSortByChange,
  currentPage,
  totalPages,
  pageSize = 10,
  onCurrentPageChange,
  isExpiredCycle,
  getDaysRemaining,
  formatMoney,
}) => (
  <div className="panel-3d rounded-2xl overflow-hidden animate-in fade-in duration-200">
    {/* ── 1. THANH PHÂN NHÓM & BỘ LỌC TÍCH HỢP GỌN TRÊN CÙNG 1 BẢNG ── */}
    <div className="p-4 border-b border-slate-800/90 flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 bg-[#0A101E]/60">
      {/* Phân nhóm trạng thái tài chính */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => onFinancialSegmentChange("ALL")}
          className={`px-3 py-1.5 rounded-xl text-xs transition-all cursor-pointer flex items-center gap-1.5 border ${
            financialSegment === "ALL"
              ? "sub-block-3d border-sky-400/45 bg-sky-500/12 text-white font-bold"
              : "bg-[#090F1C] border-slate-800/90 text-slate-400 hover:text-slate-200 font-semibold"
          }`}
        >
          <span>Tất Cả Gói</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-800/80 font-mono tabular-nums text-slate-300">
            {segmentCounts.all}
          </span>
        </button>

        <button
          onClick={() => onFinancialSegmentChange("LOSS")}
          className={`px-3 py-1.5 rounded-xl text-xs transition-all cursor-pointer flex items-center gap-1.5 border ${
            financialSegment === "LOSS"
              ? "sub-block-3d border-rose-400/50 bg-rose-500/15 text-rose-200 font-bold"
              : "bg-[#090F1C] border-slate-800/90 text-rose-300/85 hover:text-rose-200 font-semibold"
          }`}
        >
          <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
          <span>Đang Hao Mòn Vốn</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-500/15 font-mono tabular-nums text-rose-300">
            {segmentCounts.loss}
          </span>
        </button>

        <button
          onClick={() => onFinancialSegmentChange("OPTIMAL")}
          className={`px-3 py-1.5 rounded-xl text-xs transition-all cursor-pointer flex items-center gap-1.5 border ${
            financialSegment === "OPTIMAL"
              ? "sub-block-3d border-emerald-400/50 bg-emerald-500/15 text-emerald-200 font-bold"
              : "bg-[#090F1C] border-slate-800/90 text-emerald-300/85 hover:text-emerald-200 font-semibold"
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          <span>Tối Ưu 100%</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 font-mono tabular-nums text-emerald-300">
            {segmentCounts.optimal}
          </span>
        </button>

        <button
          onClick={() => onFinancialSegmentChange("EXPIRED")}
          className={`px-3 py-1.5 rounded-xl text-xs transition-all cursor-pointer flex items-center gap-1.5 border ${
            financialSegment === "EXPIRED"
              ? "sub-block-3d border-amber-400/50 bg-amber-500/15 text-amber-200 font-bold"
              : "bg-[#090F1C] border-slate-800/90 text-amber-300/85 hover:text-amber-200 font-semibold"
          }`}
        >
          <Clock className="w-3.5 h-3.5 text-amber-400" />
          <span>Hết Hạn Chu Kỳ</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 font-mono tabular-nums text-amber-300">
            {segmentCounts.expired}
          </span>
        </button>
      </div>

      {/* Tìm kiếm, lọc NCC và sắp xếp */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="Tìm gói, tài khoản, mã MAVN..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="input-m2 text-xs pl-9 pr-3 py-2 w-56"
          />
        </div>

        {categories.length > 0 && (
          <div className="min-w-[175px]">
            <CustomSelect
              value={categoryFilter}
              onChange={onCategoryFilterChange}
              size="sm"
              accent="cyan"
              ariaLabel="Lọc theo nhà cung cấp"
              className="bg-[#0A101E] border-slate-800/90"
              options={[
                { value: "all", label: `Tất cả NCC (${filteredItems.length})` },
                ...categories.map((c) => ({ value: c, label: `NCC: ${c}` })),
              ]}
            />
          </div>
        )}

        <div className="min-w-[205px]">
          <CustomSelect
            value={sortBy}
            onChange={(val) => onSortByChange(val as WarehouseFinanceSort)}
            size="sm"
            accent="cyan"
            searchable={false}
            ariaLabel="Sắp xếp gói kho"
            className="bg-[#0A101E] border-slate-800/90"
            options={[
              { value: "LOSS_DESC", label: "Thiệt hại hôm nay cao nhất" },
              { value: "ACCUMULATED_DESC", label: "Lũy kế bù cao nhất" },
              { value: "COST_DESC", label: "Vốn nhập gói lớn nhất" },
              { value: "EXPIRY_ASC", label: "Chu kỳ sắp hết nhất" },
            ]}
          />
        </div>
      </div>
    </div>

    {/* ── 2. BẢNG BÁO CÁO VỐN GÓI KHO (T2) ── */}
    <div className="overflow-x-auto custom-scrollbar">
      <table className="w-full min-w-[1050px] border-collapse text-left">
        <thead>
          <tr className="bg-[#090F1C] border-b border-slate-800/90 text-[11px] font-bold text-slate-400 uppercase tracking-wider select-none">
            <th className="py-3.5 px-4">DỊCH VỤ &amp; TÀI KHOẢN KHO</th>
            <th className="py-3.5 px-4">ĐƠN NHẬP &amp; CHU KỲ VỐN</th>
            <th className="py-3.5 px-4 text-right">VỐN GÓI NHẬP</th>
            <th className="py-3.5 px-4 text-right">ĐỊNH MỨC VỐN 1 SLOT / NGÀY</th>
            <th className="py-3.5 px-4 min-w-[180px]">KHAI THÁC SLOT</th>
            <th className="py-3.5 px-4 text-right">KHẤU TRỪ P&amp;L HÔM NAY</th>
            <th className="py-3.5 px-4 text-right">LŨY KẾ ĐÃ BÙ</th>
            <th className="py-3.5 px-4 text-center">ĐÁNH GIÁ TÀI CHÍNH</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/60 text-xs">
          {loading ? (
            <tr>
              <td colSpan={8} className="py-20 text-center text-slate-400">
                <div className="flex flex-col items-center justify-center gap-2.5">
                  <div className="w-8 h-8 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
                  <span className="font-semibold text-sm">Đang tổng hợp báo cáo tài chính kho gói...</span>
                </div>
              </td>
            </tr>
          ) : filteredItems.length === 0 ? (
            <tr>
              <td colSpan={8} className="py-16 text-center text-slate-500">
                <div className="flex flex-col items-center justify-center gap-2">
                  <Boxes className="w-8 h-8 text-slate-600" />
                  <span className="text-sm">Không tìm thấy gói nào phù hợp với bộ lọc tài chính này.</span>
                </div>
              </td>
            </tr>
          ) : (
            items.map((item) => {
              const avail = Math.max(0, item.totalSlots - item.usedSlots);
              const percent =
                item.totalSlots > 0 ? Math.round((item.usedSlots / item.totalSlots) * 100) : 0;
              const expired = isExpiredCycle(item);
              const daysRemaining = getDaysRemaining(item.expiredAt);

              return (
                <tr key={item.id} className="hover:bg-sky-500/[0.04] transition-colors">
                  {/* 1. Dịch Vụ & Tài Khoản */}
                  <td className="py-3.5 px-4 font-bold text-white">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-white text-sm hover:text-sky-300 transition-colors">
                          {item.name}
                        </span>
                        <span className="text-[10px] text-sky-300 bg-sky-500/12 px-2 py-0.5 rounded border border-sky-500/25 font-medium">
                          {item.supplier}
                        </span>
                      </div>
                      <div
                        className="text-[11px] text-slate-400 font-mono font-normal truncate max-w-[230px]"
                        title={item.accountInfo || item.name}
                      >
                        {item.accountInfo || `Tài khoản #${item.id}`}
                      </div>
                    </div>
                  </td>

                  {/* 2. Đơn Nhập & Chu Kỳ Vốn */}
                  <td className="py-3.5 px-4 font-mono tabular-nums">
                    <div className="space-y-1">
                      <span className="text-xs font-bold text-sky-300 bg-sky-500/12 px-2 py-0.5 rounded border border-sky-500/25 inline-block">
                        #{item.importOrderCode}
                      </span>
                      <div className="text-[11px] flex items-center gap-1 text-slate-400">
                        <Calendar className="w-3 h-3 text-slate-500 shrink-0" />
                        <span className={expired ? "text-amber-400 font-bold" : "text-slate-400"}>
                          {item.expiredAt || "—"}
                        </span>
                        {daysRemaining !== null && (
                          <span
                            className={`font-bold ${
                              daysRemaining < 0
                                ? "text-amber-400"
                                : daysRemaining <= 5
                                ? "text-rose-400"
                                : "text-slate-300"
                            }`}
                          >
                            ({daysRemaining > 0 ? `Còn ${daysRemaining} ngày` : `Hết hạn ${Math.abs(daysRemaining)} ngày`})
                          </span>
                        )}
                      </div>
                    </div>
                  </td>

                  {/* 3. Vốn Gói Nhập */}
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-200">
                    {formatMoney(item.costPrice)} <span className="text-[10px] text-slate-500">₫</span>
                  </td>

                  {/* 4. Định Mức Vốn 1 Slot / Ngày */}
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold">
                    {expired ? (
                      <span className="text-slate-600 font-normal text-xs" title="Chu kỳ cũ đã đóng">—</span>
                    ) : (
                      <div className="text-amber-300">
                        {formatMoney(item.costPerSlotDay)}{" "}
                        <span className="text-[10px] text-amber-400/70 font-normal">₫/ngày</span>
                      </div>
                    )}
                  </td>

                  {/* 5. Khai Thác Slot */}
                  <td className="py-3.5 px-4 min-w-[180px]">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                        <span className="text-white font-bold">
                          {item.usedSlots} / {item.totalSlots} slot
                        </span>
                        <span
                          className={`text-[10px] font-bold ${
                            avail > 0 ? "text-rose-400" : "text-emerald-400"
                          }`}
                        >
                          {avail > 0 ? `Lãng phí ${avail} slot` : "Tối ưu 100%"}
                        </span>
                      </div>
                      <div className="w-full bg-[#090F1C] h-1.5 rounded-full overflow-hidden border border-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            percent >= 100
                              ? "bg-emerald-400"
                              : percent >= 50
                              ? "bg-amber-400"
                              : "bg-rose-400"
                          }`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  </td>

                  {/* 6. Khấu Trừ P&L Hôm Nay */}
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold">
                    {expired ? (
                      <span className="text-slate-500 text-[11px] font-normal bg-[#090F1C] border border-slate-800 px-2 py-0.5 rounded">
                        0 ₫ (Hết chu kỳ)
                      </span>
                    ) : item.todayVacantCost && item.todayVacantCost > 0 ? (
                      <div className="text-rose-400 font-black text-sm">
                        -{formatMoney(item.todayVacantCost)}{" "}
                        <span className="text-[10px] text-rose-400/80 font-normal">₫/ngày</span>
                      </div>
                    ) : (
                      <span className="text-emerald-400 text-[11px] font-semibold bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
                        0 ₫ (Tối ưu 100%)
                      </span>
                    )}
                  </td>

                  {/* 7. Lũy Kế Đã Bù */}
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold">
                    {item.totalAccumulatedVacantCost && item.totalAccumulatedVacantCost > 0 ? (
                      <div className="text-amber-300 text-sm">
                        -{formatMoney(item.totalAccumulatedVacantCost)}{" "}
                        <span className="text-[10px] text-amber-400/70 font-normal">₫</span>
                      </div>
                    ) : (
                      <span className="text-slate-600 font-normal">0 ₫</span>
                    )}
                  </td>

                  {/* 8. Đánh Giá Tài Chính */}
                  <td className="py-3.5 px-4 text-center whitespace-nowrap">
                    {expired ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-500/12 text-amber-300 border border-amber-500/30">
                        <Clock className="w-3 h-3 text-amber-400" /> HẾT HẠN CHU KỲ
                      </span>
                    ) : avail === 0 ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/12 text-emerald-300 border border-emerald-500/30">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" /> TỐI ƯU VỐN
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-rose-500/12 text-rose-300 border border-rose-500/30">
                        <TrendingDown className="w-3 h-3 text-rose-400" /> HAO MÒN {avail} SLOT
                      </span>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>

    {/* ── 3. CHÂN BẢNG & PHÂN TRANG ── */}
    <div className="flex flex-col sm:flex-row items-center justify-between p-4 border-t border-slate-800/90 bg-[#090F1C] text-xs text-slate-400 gap-3">
      <div className="flex flex-wrap items-center gap-4">
        <span>
          Đang xem{" "}
          <strong className="text-white font-mono tabular-nums">
            {filteredItems.length === 0 ? 0 : (currentPage - 1) * pageSize + 1} -{" "}
            {Math.min(currentPage * pageSize, filteredItems.length)}
          </strong>{" "}
          / <strong className="text-sky-300 font-mono tabular-nums">{filteredItems.length}</strong> gói kho
        </span>
        <span className="text-slate-600">•</span>
        <span>
          Tổng vốn lọc:{" "}
          <strong className="text-sky-300 font-mono tabular-nums font-bold">
            {formatMoney(filteredItems.reduce((acc, p) => acc + Number(p.costPrice || 0), 0))} ₫
          </strong>
        </span>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => onCurrentPageChange((p) => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
            className="px-3 py-1.5 rounded-lg bg-[#0D1627] border border-slate-800 text-slate-300 hover:text-white hover:bg-[#142038] disabled:opacity-40 disabled:cursor-not-allowed font-bold cursor-pointer flex items-center gap-1"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Trước</span>
          </button>
          <div className="flex items-center gap-1">
            {Array.from({ length: totalPages }).map((_, i) => (
              <button
                key={i + 1}
                onClick={() => onCurrentPageChange(i + 1)}
                className={`w-7 h-7 rounded-lg text-xs font-bold font-mono tabular-nums cursor-pointer ${
                  i + 1 === currentPage
                    ? "btn-3d-primary text-white font-black"
                    : "bg-[#0D1627] border border-slate-800 text-slate-400 hover:text-white"
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <button
            onClick={() => onCurrentPageChange((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage >= totalPages}
            className="px-3 py-1.5 rounded-lg bg-[#0D1627] border border-slate-800 text-slate-300 hover:text-white hover:bg-[#142038] disabled:opacity-40 disabled:cursor-not-allowed font-bold cursor-pointer flex items-center gap-1"
          >
            <span>Sau</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  </div>
);



