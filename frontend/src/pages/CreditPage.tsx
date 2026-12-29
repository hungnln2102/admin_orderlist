import React, { useState, useEffect, useCallback } from "react";
import {
  FileText,
  XCircle,
  CheckCircle,
  CreditCard,
  Loader2,
  Archive,
  History,
  User,
  Copy,
  Check,
} from "lucide-react";
import {
  PageHeader,
  SearchInput,
  SlideOverDrawer,
  StatCard,
  TablePagination,
} from "@/shared/components";
import { CreditRefundModal } from "@/features/credits/components/CreditRefundModal";

interface CreditNote {
  id: number;
  credit_code: string;
  source_order_list_id: number | null;
  source_order_code: string;
  customer_name: string;
  customer_contact: string;
  refund_amount: number;
  available_amount: number;
  applied_total: number;
  applied_count: number;
  refunded_total?: number;
  status: string;
  note: string | null;
  issued_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  last_applied_at: string | null;
  is_available: boolean;
}

interface CreditStats {
  total_count: number;
  available_count: number;
  unavailable_count: number;
}

interface CreditResponse {
  items: CreditNote[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
  stats: CreditStats;
}

interface CreditApplicationResponse {
  items: {
    id: string | number;
    credit_code: string;
    target_order_code: string | null;
    applied_amount: number;
    remaining_amount: number;
    applied_at: string;
    kind?: "ORDER" | "REFUND";
    receipt_id?: number | null;
    financial_account_name?: string | null;
  }[];
  pagination: CreditResponse["pagination"];
}

const applicationDateTime = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Bangkok",
});

const formatCurrency = (v: number) =>
  new Intl.NumberFormat("vi-VN").format(v) + " ₫";

const formatDate = (dateStr?: string | null) => {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "—";
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

const statusLabel = (item: Pick<CreditNote, "status" | "is_available" | "refunded_total">) => {
  if (Number(item.refunded_total) > 0 && !item.is_available) return "Đã tất toán";
  if (item.is_available) return "Khả dụng";
  switch (item.status) {
    case "FULLY_APPLIED":
      return "Đã áp dụng";
    case "VOID":
      return "Đã hủy";
    case "PARTIALLY_APPLIED":
      return "Đã dùng 1 phần";
    default:
      return item.status || "—";
  }
};

const statusBadgeClass = (status: string, isAvailable: boolean) => {
  if (isAvailable) return "bg-emerald-500/12 text-emerald-300 border-emerald-500/30";
  switch (status) {
    case "FULLY_APPLIED":
      return "bg-sky-500/12 text-sky-300 border-sky-400/30";
    case "VOID":
      return "bg-rose-500/12 text-rose-300 border-rose-500/30";
    default:
      return "bg-slate-500/12 text-slate-300 border-slate-500/30";
  }
};

export const CreditPage: React.FC = () => {
  const [availableData, setAvailableData] = useState<CreditResponse | null>(null);
  const [unavailableData, setUnavailableData] = useState<CreditResponse | null>(null);
  const [stats, setStats] = useState<CreditStats>({
    total_count: 0,
    available_count: 0,
    unavailable_count: 0,
  });

  const [searchAvailable, setSearchAvailable] = useState("");
  const [searchUnavailable, setSearchUnavailable] = useState("");
  const [pageAvailable, setPageAvailable] = useState(1);
  const [pageUnavailable, setPageUnavailable] = useState(1);
  const [loadingAvailable, setLoadingAvailable] = useState(false);
  const [loadingUnavailable, setLoadingUnavailable] = useState(false);

  const [selectedCredit, setSelectedCredit] = useState<CreditNote | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [refundCredit, setRefundCredit] = useState<CreditNote | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [history, setHistory] = useState<CreditApplicationResponse | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historySearch, setHistorySearch] = useState("");
  const [historyPage, setHistoryPage] = useState(1);

  const LIMIT = 10;

  const handleOpenDetail = (item: CreditNote) => {
    setSelectedCredit(item);
    setIsDetailOpen(true);
  };

  const handleCopy = (text: string, field: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const fetchAvailable = useCallback(async () => {
    setLoadingAvailable(true);
    try {
      const params = new URLSearchParams({
        group: "available",
        page: String(pageAvailable),
        limit: String(LIMIT),
      });
      if (searchAvailable.trim()) params.set("search", searchAvailable.trim());
      const res = await fetch(`/api/credits?${params}`);
      const data: CreditResponse = await res.json();
      setAvailableData(data);
      setStats(data.stats);
    } catch (err) {
      console.error("Lỗi tải credit khả dụng:", err);
    } finally {
      setLoadingAvailable(false);
    }
  }, [pageAvailable, searchAvailable]);

  const fetchUnavailable = useCallback(async () => {
    setLoadingUnavailable(true);
    try {
      const params = new URLSearchParams({
        group: "unavailable",
        page: String(pageUnavailable),
        limit: String(LIMIT),
      });
      if (searchUnavailable.trim()) params.set("search", searchUnavailable.trim());
      const res = await fetch(`/api/credits?${params}`);
      const data: CreditResponse = await res.json();
      setUnavailableData(data);
      setStats((prev) => ({ ...prev, unavailable_count: data.stats.unavailable_count }));
    } catch (err) {
      console.error("Lỗi tải credit không khả dụng:", err);
    } finally {
      setLoadingUnavailable(false);
    }
  }, [pageUnavailable, searchUnavailable]);

  useEffect(() => {
    fetchAvailable();
  }, [fetchAvailable]);

  useEffect(() => {
    fetchUnavailable();
  }, [fetchUnavailable]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(historyPage),
      limit: String(LIMIT),
      search: historySearch.trim(),
    });
    setHistoryLoading(true);
    setHistoryError(false);
    fetch(`/api/credits/applications?${params}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<CreditApplicationResponse>;
      })
      .then((data) => {
        if (!controller.signal.aborted) setHistory(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setHistoryError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false);
      });
    return () => controller.abort();
  }, [historyPage, historySearch, historyVersion]);

  useEffect(() => {
    const t = setTimeout(() => setPageAvailable(1), 400);
    return () => clearTimeout(t);
  }, [searchAvailable]);

  useEffect(() => {
    const t = setTimeout(() => setPageUnavailable(1), 400);
    return () => clearTimeout(t);
  }, [searchUnavailable]);

  const renderPagination = (
    pagination: { page: number; total: number; total_pages: number } | undefined,
    currentPage: number,
    setPage: (p: number) => void
  ) => {
    if (!pagination || pagination.total_pages <= 1) return null;
    return (
      <div className="px-4 py-3 border-t border-slate-800/90 bg-[#090F1C]">
        <TablePagination
          currentPage={currentPage}
          totalPages={pagination.total_pages}
          pageSize={LIMIT}
          onPageChange={setPage}
          className="pt-0 border-t-0"
        />
      </div>
    );
  };

  const renderCreditTable = (items: CreditNote[], loading: boolean, compactEmpty = false) => {
    if (loading) {
      return (
        <div className={`flex items-center justify-center bg-[#070C17] ${compactEmpty ? "py-8" : "py-14"}`}>
          <Loader2 size={20} className="animate-spin text-sky-400" />
          <span className="ml-2 text-slate-400 text-xs font-medium">Đang tải dữ liệu credit...</span>
        </div>
      );
    }
    if (!items.length) {
      return (
        <div
          className={`flex items-center justify-center gap-2 text-slate-500 bg-[#070C17] ${
            compactEmpty ? "py-6 px-4" : "flex-col py-14"
          }`}
        >
          <FileText size={compactEmpty ? 16 : 30} className="opacity-45 shrink-0" />
          <span className="text-xs font-medium">Chưa có phiếu credit nào trong mục này</span>
        </div>
      );
    }

    return (
      <div className="w-full bg-[#070C17]">
        {/* Desktop View — 3D Floating Row Cards tách rãnh */}
        <div className="hidden sm:block overflow-x-auto custom-scrollbar w-full px-3 py-2">
          <table className={`w-full ${compactEmpty ? "min-w-[600px]" : "min-w-[780px]"} table-fixed border-separate border-spacing-y-2 text-left tabular-nums`}>
            <thead>
              <tr className="text-[11px] font-bold text-slate-400 uppercase tracking-wider select-none">
                <th className="py-2.5 px-3 w-[22%] bg-[#0B1324] border-y border-l border-sky-400/15 rounded-l-xl">Mã Credit</th>
                <th className="py-2.5 px-3 w-[22%] bg-[#0B1324] border-y border-sky-400/15">Khách hàng</th>
                {!compactEmpty && (
                  <th className="py-2.5 px-3 w-[16%] bg-[#0B1324] border-y border-sky-400/15">Đơn nguồn</th>
                )}
                <th className="py-2.5 px-3 w-[16%] text-right bg-[#0B1324] border-y border-sky-400/15">Giá trị</th>
                <th className="py-2.5 px-3 w-[16%] text-right bg-[#0B1324] border-y border-sky-400/15">Còn lại</th>
                <th className="py-2.5 px-3 w-[18%] text-center bg-[#0B1324] border-y border-r border-sky-400/15 rounded-r-xl">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="text-xs">
              {items.map((item) => {
                const isSelected = isDetailOpen && selectedCredit?.id === item.id;
                const rowCellClass = isSelected
                  ? "bg-sky-500/[0.12] border-y border-sky-400/50 first:border-l-[3px] first:border-l-sky-400 first:rounded-l-xl last:border-r last:rounded-r-xl shadow-[inset_0_1px_0_rgba(186,230,253,0.18)] transition-colors"
                  : "bg-[#111C31] group-hover:bg-[#162542] border-y border-sky-400/[0.14] group-hover:border-sky-400/35 first:border-l first:rounded-l-xl last:border-r last:rounded-r-xl shadow-[inset_0_1px_0_rgba(186,230,253,0.10)] transition-colors";

                return (
                  <tr
                    key={item.id}
                    onClick={() => handleOpenDetail(item)}
                    className="group cursor-pointer"
                  >
                    <td className={`px-3 py-2.5 min-w-0 overflow-hidden ${rowCellClass}`}>
                      <div className="font-mono text-sky-300 text-xs font-bold truncate group-hover:text-sky-200" title={item.credit_code}>
                        {item.credit_code}
                      </div>
                      {compactEmpty && item.source_order_code && (
                        <div className="text-[10.5px] font-mono text-slate-400 truncate mt-0.5">
                          Nguồn: {item.source_order_code}
                        </div>
                      )}
                    </td>
                    <td className={`px-3 py-2.5 min-w-0 overflow-hidden ${rowCellClass}`}>
                      <div className="text-slate-100 font-bold truncate group-hover:text-sky-200 transition-colors" title={item.customer_name || ""}>
                        {item.customer_name || "—"}
                      </div>
                      {item.customer_contact && (
                        <div className="text-slate-400 text-[11px] truncate mt-0.5" title={item.customer_contact}>
                          {item.customer_contact}
                        </div>
                      )}
                    </td>
                    {!compactEmpty && (
                      <td className={`px-3 py-2.5 whitespace-nowrap ${rowCellClass}`}>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#090F1C] border border-slate-700/80 text-slate-300 text-[11px] font-mono">
                          {item.source_order_code || "—"}
                        </span>
                      </td>
                    )}
                    <td className={`px-3 py-2.5 text-right whitespace-nowrap ${rowCellClass}`}>
                      <span className="font-mono text-amber-300 font-bold">
                        {formatCurrency(item.refund_amount)}
                      </span>
                    </td>
                    <td className={`px-3 py-2.5 text-right whitespace-nowrap ${rowCellClass}`}>
                      <span className={`font-mono font-bold ${item.available_amount > 0 ? "text-emerald-400" : "text-slate-500"}`}>
                        {formatCurrency(item.available_amount)}
                      </span>
                    </td>
                    <td className={`px-3 py-2.5 text-center whitespace-nowrap ${rowCellClass}`}>
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusBadgeClass(item.status, item.is_available)}`}>
                        {statusLabel(item)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile View — Bấm card trượt SlideOverDrawer */}
        <div className="block sm:hidden p-2.5 space-y-2.5">
          {items.map((item) => {
            const isSelected = isDetailOpen && selectedCredit?.id === item.id;
            return (
              <div
                key={item.id}
                onClick={() => handleOpenDetail(item)}
                className={`sub-block-3d p-3.5 rounded-xl space-y-2.5 cursor-pointer transition active:scale-[0.995] ${
                  isSelected ? "border-sky-400/50 bg-sky-500/[0.08]" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                  <span className="font-mono text-sky-300 text-xs font-bold">{item.credit_code}</span>
                  <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${statusBadgeClass(item.status, item.is_available)}`}>
                    {item.is_available ? <CheckCircle size={10} /> : <XCircle size={10} />}
                    {statusLabel(item)}
                  </span>
                </div>
                <div className="space-y-1 text-xs text-slate-300 tabular-nums">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Khách hàng</span>
                    <span className="font-semibold text-right text-slate-100 truncate">{item.customer_name || "—"}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Đơn nguồn</span>
                    <span className="font-mono text-slate-200">{item.source_order_code || "—"}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400">Giá trị / Còn lại</span>
                    <span className="font-mono font-bold">
                      <span className="text-amber-300">{formatCurrency(item.refund_amount)}</span>
                      <span className="text-slate-600 mx-1">/</span>
                      <span className={item.available_amount > 0 ? "text-emerald-400" : "text-slate-500"}>
                        {formatCurrency(item.available_amount)}
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const creditUsedAmount = selectedCredit
    ? Math.max(0, Number(selectedCredit.refund_amount || 0) - Number(selectedCredit.available_amount || 0))
    : 0;
  const creditRemainPct =
    selectedCredit && selectedCredit.refund_amount > 0
      ? Math.max(0, Math.min(100, Math.round((selectedCredit.available_amount / selectedCredit.refund_amount) * 100)))
      : 0;

  const renderHistoryFeed = () => {
    if (historyLoading || historyError || !history?.items.length) {
      return (
        <div role="status" className="px-4 py-12 text-center text-xs text-slate-400 bg-[#070C17]">
          {historyLoading
            ? "Đang tải lịch sử sử dụng credit..."
            : historyError
            ? "Không thể tải lịch sử sử dụng credit."
            : "Chưa có giao dịch sử dụng credit."}
        </div>
      );
    }

    return (
      <div className="p-3 space-y-2 bg-[#070C17]">
        {history.items.map((item) => (
          <div
            key={item.id}
            className="sub-block-3d rounded-xl px-3.5 py-2.5 space-y-1.5 hover:border-sky-400/35 transition-colors tabular-nums"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono text-xs font-bold text-sky-300 truncate">{item.credit_code}</span>
                {item.kind === "REFUND" ? (
                  <span className="shrink-0 rounded-md border border-emerald-500/30 bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                    Hoàn · BL #{item.receipt_id}
                  </span>
                ) : (
                  <span className="shrink-0 rounded-md bg-[#090F1C] border border-slate-700/80 px-1.5 py-0.5 text-[10px] font-mono text-slate-200">
                    → {item.target_order_code || "—"}
                  </span>
                )}
              </div>
              <span className="text-[10.5px] font-mono text-slate-400 shrink-0">
                {applicationDateTime.format(new Date(item.applied_at))}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400 truncate">
                {item.kind === "REFUND"
                  ? item.financial_account_name || "Hoàn tiền ngân hàng"
                  : "Áp dụng thanh toán đơn hàng"}
              </span>
              <div className="flex items-center gap-2.5 font-mono shrink-0">
                <span className="font-bold text-amber-300">-{formatCurrency(item.applied_amount)}</span>
                <span className="text-slate-600">|</span>
                <span className={item.remaining_amount > 0 ? "font-bold text-emerald-400" : "text-slate-500"}>
                  Còn {formatCurrency(item.remaining_amount)}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-5 pb-12 max-w-[1650px] mx-auto">
      {/* 1. Flush Page Header (G1 / C3) */}
      <PageHeader
        title="Nhật ký tín dụng & hoàn tiền Credit"
        subtitle="Quản lý các khoản dư, credit tích lũy và lịch sử hoàn tiền của khách hàng"
        badge={`Tổng: ${stats.total_count} phiếu`}
        icon={CreditCard}
        iconAccent="sky"
      />

      {/* 2. 3 Thẻ KPI Thống Kê (C3 — chỉ hiển thị số liệu) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <StatCard
          title="Credit khả dụng"
          value={`${new Intl.NumberFormat("vi-VN").format(stats.available_count)} phiếu`}
          subtitle="Còn số dư để áp dụng hoặc hoàn tiền"
          icon={CheckCircle}
          accent="emerald"
        />
        <StatCard
          title="Lịch sử sử dụng"
          value={`${new Intl.NumberFormat("vi-VN").format(history?.pagination.total ?? 0)} giao dịch`}
          subtitle="Nhật ký áp dụng đơn hàng & hoàn tiền"
          icon={History}
          accent="cyan"
        />
        <StatCard
          title="Credit không khả dụng"
          value={`${new Intl.NumberFormat("vi-VN").format(stats.unavailable_count)} phiếu`}
          subtitle="Đã áp dụng hết, tất toán hoặc đã hủy"
          icon={Archive}
          accent="purple"
        />
      </div>

      {/* 3. Bố cục Bento 3 Form (7 : 5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Cột Trái (7/12): Credit khả dụng + Credit không khả dụng */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          {/* Form 1: Credit khả dụng */}
          <section className="panel-3d rounded-2xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-slate-800/90 bg-[#090F1C]">
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                <h2 className="text-xs font-bold text-white uppercase tracking-wider">Credit khả dụng</h2>
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold tabular-nums bg-emerald-500/12 text-emerald-300 border border-emerald-500/30 rounded-full">
                  {stats.available_count}
                </span>
              </div>
              <SearchInput
                value={searchAvailable}
                onChange={setSearchAvailable}
                placeholder="Tìm credit khả dụng..."
                className="w-full sm:w-56"
                inputClassName="py-1.5"
              />
            </div>
            {renderCreditTable(availableData?.items || [], loadingAvailable, true)}
            {renderPagination(availableData?.pagination, pageAvailable, setPageAvailable)}
          </section>

          {/* Form 2: Credit không khả dụng */}
          <section className="panel-3d rounded-2xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-slate-800/90 bg-[#090F1C]">
              <div className="flex items-center gap-2">
                <Archive className="w-4 h-4 text-blue-400 shrink-0" />
                <h2 className="text-xs font-bold text-white uppercase tracking-wider">Credit không khả dụng</h2>
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold tabular-nums bg-blue-500/12 text-blue-300 border border-blue-400/30 rounded-full">
                  {stats.unavailable_count}
                </span>
              </div>
              <SearchInput
                value={searchUnavailable}
                onChange={setSearchUnavailable}
                placeholder="Tìm credit đã dùng/hủy..."
                className="w-full sm:w-56"
                inputClassName="py-1.5"
              />
            </div>
            {renderCreditTable(unavailableData?.items || [], loadingUnavailable, true)}
            {renderPagination(unavailableData?.pagination, pageUnavailable, setPageUnavailable)}
          </section>
        </div>

        {/* Cột Phải (5/12): Form 3 — Lịch sử sử dụng credit */}
        <section className="lg:col-span-5 panel-3d rounded-2xl overflow-hidden min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-slate-800/90 bg-[#090F1C]">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-sky-400 shrink-0" />
              <h2 className="text-xs font-bold text-white uppercase tracking-wider">Lịch sử sử dụng</h2>
              <span className="px-2 py-0.5 text-[10px] font-mono font-bold tabular-nums bg-sky-500/12 text-sky-300 border border-sky-400/25 rounded-full">
                {history?.pagination.total ?? 0}
              </span>
            </div>
            <SearchInput
              value={historySearch}
              onChange={(val) => {
                setHistorySearch(val);
                setHistoryPage(1);
              }}
              placeholder="Tìm mã credit / đơn..."
              className="w-full sm:w-52"
              inputClassName="py-1.5"
            />
          </div>
          {renderHistoryFeed()}
          {!historyLoading && !historyError && renderPagination(history?.pagination, historyPage, setHistoryPage)}
        </section>
      </div>

      {/* Refund Modal */}
      <CreditRefundModal
        credit={refundCredit}
        onClose={() => setRefundCredit(null)}
        onSuccess={() => {
          void fetchAvailable();
          void fetchUnavailable();
          setHistoryVersion((v) => v + 1);
        }}
      />

      {/* Detail Slide-Over Drawer (L-YT4 — full-height, trượt GPU 60fps) */}
      {selectedCredit && (
        <SlideOverDrawer
          isOpen={isDetailOpen}
          onClose={() => setIsDetailOpen(false)}
          size="md"
          hideCloseButton
          bodyClassName="p-3 space-y-2.5"
          icon={
            <div
              className="icon-3d-pedestal w-9 h-9 rounded-xl text-white"
              style={
                {
                  background: "linear-gradient(145deg, #38BDF8 0%, #0284C7 55%, #1D4ED8 100%)",
                  "--ic-lip": "#1E3A8A",
                  "--ic-shadow": "rgba(14, 165, 233, 0.42)",
                } as React.CSSProperties
              }
            >
              <CreditCard className="w-4 h-4" />
            </div>
          }
          title={
            <>
              <span className="font-mono text-sky-300">{selectedCredit.credit_code}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeClass(
                  selectedCredit.status,
                  selectedCredit.is_available
                )}`}
              >
                {statusLabel(selectedCredit)}
              </span>
            </>
          }
          subtitle={selectedCredit.customer_name || "Phiếu tín dụng khách hàng"}
          headerActions={
            <span
              className={`px-2.5 py-1 rounded-xl border text-xs font-bold font-mono tabular-nums ${
                selectedCredit.available_amount > 0
                  ? "bg-emerald-500/12 border-emerald-500/30 text-emerald-300"
                  : "bg-slate-500/12 border-slate-500/30 text-slate-400"
              }`}
            >
              Còn {formatCurrency(selectedCredit.available_amount)}
            </span>
          }
          footer={
            <>
              <button
                type="button"
                onClick={() => setIsDetailOpen(false)}
                className="sub-block-3d px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                Đóng
              </button>
              {selectedCredit.is_available && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedCredit;
                    setIsDetailOpen(false);
                    setRefundCredit(target);
                  }}
                  className="flex-1 px-4 py-2 rounded-xl text-xs font-bold text-emerald-950 transition-all cursor-pointer active:translate-y-0.5 inline-flex items-center justify-center gap-1.5"
                  style={{
                    background: "linear-gradient(145deg, #34D399 0%, #059669 100%)",
                    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.4), 0 3px 0 #065F46",
                  }}
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>Xác nhận hoàn tiền</span>
                </button>
              )}
            </>
          }
        >
          {/* Block 1: Số dư & Tiến độ sử dụng */}
          <div className="sub-block-3d rounded-[14px] p-3 space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-1.5 tabular-nums text-[11px]">
              <div className="px-2.5 py-2 rounded-xl bg-black/30 border border-white/[0.06] flex items-center justify-between gap-1.5 min-w-0">
                <span className="text-[10.5px] text-slate-400 shrink-0">Tổng Credit</span>
                <span className="font-bold font-mono text-amber-300 truncate">
                  {formatCurrency(selectedCredit.refund_amount)}
                </span>
              </div>
              <div className="px-2.5 py-2 rounded-xl bg-black/30 border border-white/[0.06] flex items-center justify-between gap-1.5 min-w-0">
                <span className="text-[10.5px] text-slate-400 shrink-0">Còn khả dụng</span>
                <span
                  className={`font-bold font-mono truncate ${
                    selectedCredit.available_amount > 0 ? "text-emerald-400" : "text-slate-500"
                  }`}
                >
                  {formatCurrency(selectedCredit.available_amount)}
                </span>
              </div>
              <div className="px-2.5 py-2 rounded-xl bg-black/30 border border-white/[0.06] flex items-center justify-between gap-1.5 min-w-0">
                <span className="text-[10.5px] text-slate-400 shrink-0">
                  Đã áp dụng ({selectedCredit.applied_count})
                </span>
                <span className="font-bold font-mono text-sky-300 truncate">
                  {formatCurrency(selectedCredit.applied_total)}
                </span>
              </div>
              <div className="px-2.5 py-2 rounded-xl bg-black/30 border border-white/[0.06] flex items-center justify-between gap-1.5 min-w-0">
                <span className="text-[10.5px] text-slate-400 shrink-0">Đã hoàn tiền</span>
                <span className="font-bold font-mono text-emerald-300 truncate">
                  {formatCurrency(selectedCredit.refunded_total || 0)}
                </span>
              </div>
            </div>

            <div className="px-2.5 py-2 rounded-xl bg-black/30 border border-white/[0.06] space-y-1.5 text-[11px] tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-400">Số dư còn lại</span>
                <span className="font-mono font-semibold text-sky-300">
                  {creditRemainPct}% · Đã dùng {formatCurrency(creditUsedAmount)}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-black/55 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${creditRemainPct}%`,
                    background: "linear-gradient(145deg, #34D399 0%, #059669 100%)",
                  }}
                />
              </div>
            </div>
          </div>

          {/* Block 2: Khách hàng & Đơn nguồn */}
          <div className="sub-block-3d rounded-[14px] p-3 space-y-2 text-xs">
            <div className="flex items-center gap-2 pb-1.5 border-b border-white/[0.07]">
              <span
                className="icon-3d-pedestal w-6 h-6 rounded-[8px] text-amber-950"
                style={
                  {
                    background: "linear-gradient(145deg, #FBBF24 0%, #D97706 100%)",
                    "--ic-lip": "#92400E",
                    "--ic-shadow": "rgba(245,158,11,0.4)",
                  } as React.CSSProperties
                }
              >
                <User className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-white">Khách hàng &amp; Nguồn phát hành</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-black/30 border border-white/[0.06] space-y-0.5 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-slate-400">Khách hàng &amp; Liên hệ</span>
                  {selectedCredit.customer_contact && (
                    <button
                      type="button"
                      onClick={() => handleCopy(selectedCredit.customer_contact, "contact")}
                      className="text-sky-300 font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedField === "contact" ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedField === "contact" ? "Đã chép" : "Chép"}</span>
                    </button>
                  )}
                </div>
                <div className="font-semibold text-white truncate">
                  {selectedCredit.customer_name || "—"}
                </div>
                <div className="text-[10.5px] text-slate-400 truncate tabular-nums">
                  {selectedCredit.customer_contact || "Chưa có liên hệ"}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-black/30 border border-white/[0.06] space-y-0.5 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-slate-400">Đơn nguồn</span>
                  {selectedCredit.source_order_code && (
                    <button
                      type="button"
                      onClick={() => handleCopy(selectedCredit.source_order_code, "source")}
                      className="text-sky-300 font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedField === "source" ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedField === "source" ? "Đã chép" : "Chép"}</span>
                    </button>
                  )}
                </div>
                <div className="font-mono font-bold text-sky-300 truncate">
                  {selectedCredit.source_order_code || "—"}
                </div>
                <div className="text-[10.5px] text-slate-400 font-mono tabular-nums">
                  Phát hành: {formatDate(selectedCredit.issued_at)}
                </div>
              </div>
            </div>

            <div className="px-2.5 py-2 rounded-xl bg-black/30 border border-white/[0.06] space-y-0.5 text-[11px]">
              <div className="text-[10px] font-medium text-slate-400 flex items-center gap-1">
                <FileText className="w-3 h-3 shrink-0" />
                <span>Ghi chú phiếu credit</span>
              </div>
              <p
                className={`whitespace-pre-wrap leading-snug ${
                  selectedCredit.note ? "text-slate-200" : "text-slate-500 italic"
                }`}
              >
                {selectedCredit.note && selectedCredit.note.trim() !== ""
                  ? selectedCredit.note
                  : "Chưa có ghi chú."}
              </p>
            </div>
          </div>
        </SlideOverDrawer>
      )}
    </div>
  );
};
