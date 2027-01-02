import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  DollarSign,
  RefreshCw,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { CustomSelect, GlassCard, SearchInput } from "@/shared/components";
import { formatDate, formatVND } from "@/shared/utils";

interface ImportOrderItem {
  id: number;
  orderCode: string;
  orderDate: string | null;
  expiredAt: string | null;
  cost: number;
  days: number;
}

interface SoldOrderItem {
  id: number;
  orderCode: string;
  customer: string;
  orderDate: string | null;
  revenue: number;
  status: string;
}

interface WarehouseRoiItem {
  id: number;
  category: string;
  accountUsername: string;
  supplier: string;
  totalSlots: number;
  expiredAt: string | null;
  daysRemaining: number | null;
  latestImportCode: string | null;
  firstImportDate: string | null;
  lastImportDate: string | null;
  importCount: number;
  totalImportCost: number;
  soldOrdersCount: number;
  totalRevenue: number;
  netProfit: number;
  roiPct: number;
  isProfitable: boolean;
  importOrders: ImportOrderItem[];
  soldOrders: SoldOrderItem[];
}

interface WarehouseRoiResponse {
  summary: {
    totalPackages: number;
    totalImportOrders: number;
    totalImportCost: number;
    totalSoldOrders: number;
    totalRevenue: number;
    netProfit: number;
    roiPct: number;
    profitableCount: number;
    lossCount: number;
  };
  categories: string[];
  suppliers?: string[];
  items: WarehouseRoiItem[];
}

type SegmentKey = "ALL" | "PROFIT" | "LOSS" | "EXPIRING";
type SortKey = "PROFIT_DESC" | "LOSS_DESC" | "COST_DESC" | "EXPIRY_ASC";

export const WarehouseFinanceRoiSection: React.FC = () => {
  const [data, setData] = useState<WarehouseRoiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [segment, setSegment] = useState<SegmentKey>("ALL");
  const [search, setSearch] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("ALL");
  const [sortBy, setSortBy] = useState<SortKey>("PROFIT_DESC");
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const fetchRoi = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/warehouse/roi-summary", { credentials: "same-origin" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Không thể tải báo cáo tài chính kho.");
      }
      const json: WarehouseRoiResponse = await res.json();
      setData(json);
    } catch (err: any) {
      setError(err?.message || "Lỗi tải dữ liệu tài chính kho.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRoi();
  }, [fetchRoi]);

  const segmentCounts = useMemo(() => {
    const list = data?.items || [];
    return {
      all: list.length,
      profit: list.filter((i) => i.netProfit >= 0).length,
      loss: list.filter((i) => i.netProfit < 0).length,
      expiring: list.filter((i) => i.daysRemaining !== null && i.daysRemaining <= 7).length,
    };
  }, [data]);

  const supplierOptions = useMemo(() => {
    const list = data?.suppliers || Array.from(new Set((data?.items || []).map((i) => i.supplier).filter(Boolean)));
    return [
      { value: "ALL", label: `Tất cả NCC (${data?.items?.length ?? 0})` },
      ...list.map((s) => ({ value: s, label: s })),
    ];
  }, [data]);

  const filteredItems = useMemo(() => {
    if (!data?.items) return [];
    const q = search.trim().toLowerCase();
    const filtered = data.items.filter((item) => {
      if (segment === "PROFIT" && item.netProfit < 0) return false;
      if (segment === "LOSS" && item.netProfit >= 0) return false;
      if (segment === "EXPIRING" && !(item.daysRemaining !== null && item.daysRemaining <= 7)) return false;
      if (supplierFilter !== "ALL" && item.supplier !== supplierFilter) return false;
      if (!q) return true;
      return (
        item.accountUsername.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.supplier.toLowerCase().includes(q) ||
        (item.latestImportCode || "").toLowerCase().includes(q) ||
        item.importOrders.some((po) => po.orderCode.toLowerCase().includes(q))
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "LOSS_DESC") return a.netProfit - b.netProfit;
      if (sortBy === "COST_DESC") return b.totalImportCost - a.totalImportCost;
      if (sortBy === "EXPIRY_ASC") {
        const da = a.daysRemaining ?? 999999;
        const db = b.daysRemaining ?? 999999;
        return da - db;
      }
      return b.netProfit - a.netProfit;
    });
  }, [data, segment, search, supplierFilter, sortBy]);

  const summary = data?.summary;
  const isNetPositive = (summary?.netProfit ?? 0) >= 0;

  return (
    <div className="space-y-5">
      {/* 1. 4 Thẻ KPI Tổng Quan Tài Chính Kho */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <GlassCard className="!p-4 flex flex-col justify-between">
          <div className="flex items-center gap-2">
            <div className="icon-3d-pedestal icon-3d-amber w-7 h-7 rounded-lg shrink-0">
              <DollarSign className="w-3.5 h-3.5" />
            </div>
            <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
              Tổng Đã Nhập Kho
            </span>
          </div>
          <span className="text-xl font-black font-mono tabular-nums text-amber-300 mt-2 block">
            {formatVND(summary?.totalImportCost ?? 0)}
          </span>
          <span className="text-[11px] text-slate-400 mt-1 block">
            {summary?.totalPackages ?? 0} gói nhập · {summary?.totalImportOrders ?? 0} đợt nhập
          </span>
        </GlassCard>

        <GlassCard className="!p-4 flex flex-col justify-between">
          <div className="flex items-center gap-2">
            <div className="icon-3d-pedestal icon-3d-sky w-7 h-7 rounded-lg shrink-0">
              <ShoppingBag className="w-3.5 h-3.5" />
            </div>
            <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
              Tổng Doanh Thu Bán
            </span>
          </div>
          <span className="text-xl font-black font-mono tabular-nums text-sky-300 mt-2 block">
            {formatVND(summary?.totalRevenue ?? 0)}
          </span>
          <span className="text-[11px] text-slate-400 mt-1 block">
            {summary?.totalSoldOrders ?? 0} đơn khách đã thu lũy kế
          </span>
        </GlassCard>

        <GlassCard className="!p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`icon-3d-pedestal ${
                  isNetPositive ? "icon-3d-emerald" : "icon-3d-rose"
                } w-7 h-7 rounded-lg shrink-0`}
              >
                {isNetPositive ? (
                  <TrendingUp className="w-3.5 h-3.5" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5" />
                )}
              </div>
              <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
                Lãi / Lỗ Ròng Kho
              </span>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border whitespace-nowrap ${
                isNetPositive
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                  : "bg-rose-500/15 text-rose-300 border-rose-400/30"
              }`}
            >
              ROI {(summary?.roiPct ?? 0) >= 0 ? "+" : ""}
              {summary?.roiPct ?? 0}%
            </span>
          </div>
          <span
            className={`text-xl font-black font-mono tabular-nums mt-2 block ${
              isNetPositive ? "text-emerald-300" : "text-rose-300"
            }`}
          >
            {isNetPositive ? "+" : ""}
            {formatVND(summary?.netProfit ?? 0)}
          </span>
          <span className="text-[11px] text-slate-400 mt-1 block">
            Doanh thu bán trừ tổng vốn đã nhập
          </span>
        </GlassCard>

        <GlassCard className="!p-4 flex flex-col justify-between">
          <div className="flex items-center gap-2">
            <div className="icon-3d-pedestal icon-3d-purple w-7 h-7 rounded-lg shrink-0">
              <Boxes className="w-3.5 h-3.5" />
            </div>
            <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
              Gói Đã Hoàn Vốn
            </span>
          </div>
          <span className="text-xl font-black font-mono tabular-nums text-white mt-2 block">
            {summary?.profitableCount ?? 0} / {summary?.totalPackages ?? 0} gói
          </span>
          <span className="text-[11px] text-rose-300/90 mt-1 block">
            {summary?.lossCount ?? 0} gói đang chờ hoàn vốn
          </span>
        </GlassCard>
      </div>

      {/* 2. Bảng Tài Chính Kho — Phong cách phẳng sắc nét (0% thanh trượt ngang) */}
      <div className="rounded-2xl border border-sky-400/15 bg-[#080E1C] overflow-hidden shadow-2xl">
        {/* Toolbar: Pills bên trái | Search + NCC + Sort + Refresh bên phải */}
        <div className="p-3.5 border-b border-white/[0.07] bg-[#0B1222] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSegment("ALL")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11.5px] font-bold border cursor-pointer transition ${
                segment === "ALL"
                  ? "bg-white/[0.08] border-sky-400/45 text-white shadow-sm"
                  : "bg-transparent border-white/10 text-slate-300 hover:bg-white/[0.05]"
              }`}
            >
              <span>Tất Cả Gói</span>
              <span className="px-1.5 py-0.5 rounded-md bg-sky-500/20 text-sky-200 font-mono text-[10px] leading-none">
                {segmentCounts.all}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSegment("PROFIT")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11.5px] font-bold border cursor-pointer transition ${
                segment === "PROFIT"
                  ? "bg-emerald-500/15 border-emerald-400/45 text-emerald-200 shadow-sm"
                  : "bg-transparent border-white/10 text-emerald-300/90 hover:bg-emerald-500/10"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Đã Có Lãi</span>
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-200 font-mono text-[10px] leading-none">
                {segmentCounts.profit}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSegment("LOSS")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11.5px] font-bold border cursor-pointer transition ${
                segment === "LOSS"
                  ? "bg-rose-500/15 border-rose-400/45 text-rose-200 shadow-sm"
                  : "bg-transparent border-white/10 text-rose-300/90 hover:bg-rose-500/10"
              }`}
            >
              <TrendingDown className="w-3.5 h-3.5" />
              <span>Chưa Hoàn Vốn</span>
              <span className="px-1.5 py-0.5 rounded-md bg-rose-500/20 text-rose-200 font-mono text-[10px] leading-none">
                {segmentCounts.loss}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSegment("EXPIRING")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11.5px] font-bold border cursor-pointer transition ${
                segment === "EXPIRING"
                  ? "bg-amber-500/15 border-amber-400/45 text-amber-200 shadow-sm"
                  : "bg-transparent border-white/10 text-amber-300/90 hover:bg-amber-500/10"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Sắp Hết Hạn</span>
              <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-200 font-mono text-[10px] leading-none">
                {segmentCounts.expiring}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="w-52">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Tìm gói, tài khoản, mã MAVN..."
              />
            </div>
            <div className="w-40">
              <CustomSelect
                value={supplierFilter}
                onChange={setSupplierFilter}
                size="sm"
                accent="cyan"
                options={supplierOptions}
              />
            </div>
            <div className="w-48">
              <CustomSelect
                value={sortBy}
                onChange={(v) => setSortBy(v as SortKey)}
                size="sm"
                accent="cyan"
                searchable={false}
                options={[
                  { value: "PROFIT_DESC", label: "Lãi cao nhất" },
                  { value: "LOSS_DESC", label: "Chưa hoàn vốn nhiều nhất" },
                  { value: "COST_DESC", label: "Tổng nhập cao nhất" },
                  { value: "EXPIRY_ASC", label: "Sắp hết hạn trước" },
                ]}
              />
            </div>
            <button
              type="button"
              onClick={() => void fetchRoi()}
              disabled={loading}
              className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-slate-300 hover:text-white cursor-pointer disabled:opacity-50"
              title="Làm mới dữ liệu"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-sky-400" : ""}`} />
            </button>
          </div>
        </div>

        {error && (
          <div className="m-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
            {error}
          </div>
        )}

        {loading && !data ? (
          <div className="py-14 text-center text-slate-400 text-xs">
            Đang tổng hợp lịch sử nhập hàng và doanh thu kho...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-14 text-center text-slate-400 text-xs">
            Không có gói nhập hàng nào khớp bộ lọc hiện tại.
          </div>
        ) : (
          <table className="w-full table-fixed text-left border-collapse text-xs">
            <colgroup>
              <col style={{ width: "22%" }} />
              <col style={{ width: "17%" }} />
              <col style={{ width: "11%" }} />
              <col style={{ width: "11.5%" }} />
              <col style={{ width: "15%" }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "11.5%" }} />
            </colgroup>
            <thead>
              <tr className="text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-white/[0.07] bg-[#091020] select-none">
                <th className="py-3 px-4">DỊCH VỤ &amp; TÀI KHOẢN KHO</th>
                <th className="py-3 px-2.5">ĐƠN NHẬP &amp; THỜI GIAN</th>
                <th className="py-3 px-2.5 text-right">TỔNG ĐÃ NHẬP</th>
                <th className="py-3 px-2.5 text-right">DOANH THU BÁN</th>
                <th className="py-3 px-3">TIẾN ĐỘ HOÀN VỐN</th>
                <th className="py-3 px-2.5 text-right">LỜI / LỖ RÒNG</th>
                <th className="py-3 px-4 text-right">ĐÁNH GIÁ TÀI CHÍNH</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filteredItems.map((item) => {
                const expanded = expandedId === item.id;
                const isPos = item.netProfit >= 0;
                const pct =
                  item.totalImportCost > 0
                    ? Math.min(100, Math.round((item.totalRevenue / item.totalImportCost) * 100))
                    : 100;
                const barColor = isPos
                  ? "bg-emerald-400"
                  : pct >= 60
                    ? "bg-amber-400"
                    : "bg-rose-400";
                const isExpired = item.daysRemaining !== null && item.daysRemaining < 0;
                const isExpSoon = item.daysRemaining !== null && item.daysRemaining >= 0 && item.daysRemaining <= 7;

                return (
                  <React.Fragment key={item.id}>
                    <tr
                      onClick={() => setExpandedId(expanded ? null : item.id)}
                      className={`cursor-pointer transition-colors ${
                        expanded ? "bg-[#111D35]" : "hover:bg-[#0E182D]"
                      }`}
                    >
                      {/* Col 1: Dịch vụ & Tài khoản kho */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-start gap-2 min-w-0">
                          {expanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-bold text-white truncate">{item.category}</span>
                              <span className="shrink-0 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/25 text-sky-300 text-[10px] font-semibold leading-none">
                                {item.supplier}
                              </span>
                            </div>
                            <div
                              className="font-mono text-[11px] text-slate-400 truncate mt-1"
                              title={item.accountUsername}
                            >
                              {item.accountUsername}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Col 2: Đơn nhập & Thời gian */}
                      <td className="py-3.5 px-2.5 tabular-nums">
                        <div className="flex items-center gap-1.5">
                          {item.latestImportCode && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/30 text-sky-300 font-mono font-bold text-[10.5px] leading-none">
                              #{item.latestImportCode}
                            </span>
                          )}
                          <span className="text-[10.5px] text-slate-400">{item.importCount} đợt</span>
                        </div>
                        <div
                          className={`text-[11px] mt-1 font-mono ${
                            isExpired
                              ? "text-amber-300"
                              : isExpSoon
                                ? "text-rose-300"
                                : "text-slate-400"
                          }`}
                        >
                          Từ {item.firstImportDate ? formatDate(item.firstImportDate) : "—"}
                          {item.daysRemaining !== null && (
                            <span>
                              {" "}
                              ·{" "}
                              {item.daysRemaining < 0
                                ? `Quá ${Math.abs(item.daysRemaining)}n`
                                : `Còn ${item.daysRemaining}n`}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Col 3: Tổng đã nhập */}
                      <td className="py-3.5 px-2.5 text-right font-mono font-bold text-white tabular-nums whitespace-nowrap">
                        {formatVND(item.totalImportCost)}
                      </td>

                      {/* Col 4: Doanh thu bán */}
                      <td className="py-3.5 px-2.5 text-right tabular-nums whitespace-nowrap">
                        <div className="font-mono font-bold text-sky-300">
                          {formatVND(item.totalRevenue)}
                        </div>
                        <div className="text-[10.5px] text-slate-400 mt-0.5">
                          {item.soldOrdersCount} đơn khách
                        </div>
                      </td>

                      {/* Col 5: Tiến độ hoàn vốn (Progress bar giống bảng cũ) */}
                      <td className="py-3.5 px-3">
                        <div className="flex items-center justify-between gap-1 text-[10.5px] font-mono mb-1.5">
                          <span className={`font-bold ${isPos ? "text-emerald-300" : "text-slate-200"}`}>
                            {pct}%
                          </span>
                          <span className={`truncate ${isPos ? "text-emerald-400" : "text-amber-300"}`}>
                            {isPos
                              ? "Đã hoàn vốn"
                              : `Thiếu ${formatVND(Math.max(0, item.totalImportCost - item.totalRevenue))}`}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>

                      {/* Col 6: Lời / Lỗ ròng */}
                      <td className="py-3.5 px-2.5 text-right tabular-nums whitespace-nowrap">
                        <div
                          className={`font-mono font-black ${
                            isPos ? "text-emerald-300" : "text-rose-300"
                          }`}
                        >
                          {isPos ? "+" : ""}
                          {formatVND(item.netProfit)}
                        </div>
                        <div
                          className={`text-[10.5px] font-mono mt-0.5 ${
                            isPos ? "text-emerald-400/80" : "text-rose-400/80"
                          }`}
                        >
                          ROI {item.roiPct >= 0 ? "+" : ""}
                          {item.roiPct}%
                        </div>
                      </td>

                      {/* Col 7: Đánh giá tài chính (Pill giống bảng cũ) */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                            isPos
                              ? "bg-emerald-500/12 text-emerald-300 border-emerald-400/35"
                              : isExpired || isExpSoon
                                ? "bg-amber-500/12 text-amber-300 border-amber-400/35"
                                : "bg-rose-500/12 text-rose-300 border-rose-400/35"
                          }`}
                        >
                          {isPos ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>ĐÃ CÓ LÃI</span>
                            </>
                          ) : isExpired || isExpSoon ? (
                            <>
                              <Clock className="w-3 h-3" />
                              <span>{isExpired ? "HẾT HẠN NHẬP" : "SẮP HẾT HẠN"}</span>
                            </>
                          ) : (
                            <>
                              <TrendingDown className="w-3 h-3" />
                              <span>CHƯA HOÀN VỐN</span>
                            </>
                          )}
                        </span>
                      </td>
                    </tr>

                    {expanded && (
                      <tr className="bg-[#091222]">
                        <td colSpan={7} className="px-5 py-3.5">
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-[11px]">
                            {/* Cột trái: Các đợt nhập hàng MAVN */}
                            <div className="space-y-2">
                              <div className="font-bold text-amber-300 uppercase tracking-wider text-[10.5px]">
                                Lịch sử đợt nhập hàng ({item.importOrders.length})
                              </div>
                              <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                                {item.importOrders.map((po) => (
                                  <div
                                    key={po.id}
                                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06]"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-mono font-bold text-sky-300">
                                        #{po.orderCode}
                                      </span>
                                      <span className="text-slate-400 ml-2">
                                        {po.orderDate ? formatDate(po.orderDate) : "—"}
                                        {po.expiredAt ? ` → ${formatDate(po.expiredAt)}` : ""}
                                      </span>
                                    </div>
                                    <span className="font-mono font-bold text-amber-300 shrink-0 tabular-nums">
                                      {formatVND(po.cost)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Cột phải: Các đơn khách đã bán */}
                            <div className="space-y-2">
                              <div className="font-bold text-sky-300 uppercase tracking-wider text-[10.5px]">
                                Đơn khách đã bán ({item.soldOrdersCount})
                              </div>
                              {item.soldOrders.length === 0 ? (
                                <div className="text-slate-400 italic">
                                  Chưa có đơn khách đã thanh toán nào gắn với tài khoản này.
                                </div>
                              ) : (
                                <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                                  {item.soldOrders.map((ord) => (
                                    <div
                                      key={ord.id}
                                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/30 border border-white/[0.06]"
                                    >
                                      <div className="min-w-0 truncate">
                                        <span className="font-mono font-bold text-sky-300">
                                          #{ord.orderCode}
                                        </span>
                                        <span className="text-slate-200 ml-2">{ord.customer}</span>
                                        <span className="text-slate-500 ml-2">
                                          {ord.orderDate ? formatDate(ord.orderDate) : ""}
                                        </span>
                                      </div>
                                      <span className="font-mono font-bold text-emerald-300 shrink-0 tabular-nums">
                                        +{formatVND(ord.revenue)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
