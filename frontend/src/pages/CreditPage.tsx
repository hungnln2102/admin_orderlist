import { TablePagination } from "@/shared/components/TablePagination";
import { BaseModal } from "@/shared/components/BaseModal";
import { StatCard } from "@/shared/components";
import { CreditRefundModal } from '@/features/credits/components/CreditRefundModal';
import React, { useState, useEffect, useCallback } from "react";
import {
  Search,
  FileText,
  XCircle,
  CheckCircle,
  CreditCard,
  Loader2,
  Eye,
  Archive,
} from "lucide-react";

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
    kind?: 'ORDER'|'REFUND';
    receipt_id?: number|null;
    financial_account_name?: string|null;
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

const statusLabel = (status: string, isAvailable: boolean) => {
  if (isAvailable) return "Khả dụng";
  switch (status) {
    case "FULLY_APPLIED":
      return "Đã áp dụng";
    case "VOID":
      return "Đã hủy";
    case "PARTIALLY_APPLIED":
      return "Đã dùng 1 phần";
    default:
      return status || "—";
  }
};

const statusBadgeClass = (status: string, isAvailable: boolean) => {
  if (isAvailable) return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
  switch (status) {
    case "FULLY_APPLIED":
      return "bg-cyan-500/15 text-cyan-300 border-cyan-500/30";
    case "VOID":
      return "bg-rose-500/15 text-rose-300 border-rose-500/30";
    default:
      return "bg-slate-800/80 text-slate-300 border-slate-700/80";
  }
};

export const CreditPage: React.FC = () => {
  const [availableData, setAvailableData] = useState<CreditResponse | null>(null);
  const [unavailableData, setUnavailableData] = useState<CreditResponse | null>(null);
  const [stats, setStats] = useState<CreditStats>({ total_count: 0, available_count: 0, unavailable_count: 0 });

  const [searchAvailable, setSearchAvailable] = useState("");
  const [searchUnavailable, setSearchUnavailable] = useState("");
  const [pageAvailable, setPageAvailable] = useState(1);
  const [pageUnavailable, setPageUnavailable] = useState(1);
  const [loadingAvailable, setLoadingAvailable] = useState(false);
  const [loadingUnavailable, setLoadingUnavailable] = useState(false);
  const [selectedCredit, setSelectedCredit] = useState<CreditNote | null>(null);
  const [refundCredit,setRefundCredit]=useState<CreditNote|null>(null);
  const [historyVersion,setHistoryVersion]=useState(0);
  const [showHistory, setShowHistory] = useState(true);
  const [history, setHistory] = useState<CreditApplicationResponse | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historySearch, setHistorySearch] = useState("");
  const [historyPage, setHistoryPage] = useState(1);

  const LIMIT = 10;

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
    if (!showHistory) return;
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
  }, [showHistory, historyPage, historySearch, historyVersion]);

  // Debounced search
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
    setPage: (p: number) => void,
  ) => {
    if (!pagination || pagination.total_pages <= 0) return null;
    return (
      <div className="px-4 py-2.5 border-t border-slate-800/80 bg-slate-950/30">
        <TablePagination
          currentPage={currentPage}
          totalPages={pagination.total_pages}
          pageSize={10}
          onPageChange={setPage}
          className="pt-0 border-t-0"
        />
      </div>
    );
  };

  const renderCreditTable = (
    items: CreditNote[],
    loading: boolean,
    showActions: boolean,
  ) => {
    if (loading) {
      return (
        <div className="flex items-center justify-center py-16">
          <Loader2 size={24} className="animate-spin text-cyan-400" />
          <span className="ml-2 text-slate-400 text-sm">Đang tải...</span>
        </div>
      );
    }
    if (!items.length) {
      return (
        <div className="flex flex-col items-center justify-center py-16 text-slate-500">
          <FileText size={36} className="mb-2 opacity-40" />
          <span className="text-sm">Không có dữ liệu credit</span>
        </div>
      );
    }

    return (
      <div className="w-full">
        {/* Desktop View */}
        <div className="hidden sm:block overflow-x-auto custom-scrollbar flex-1 w-full">
          <table className="w-full text-sm min-w-[800px] border-collapse">
            <thead className="bg-slate-950/60 border-b border-slate-800/80">
              <tr>
                <th className="text-left px-4 py-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider">Mã Credit</th>
                <th className="text-left px-4 py-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider">Khách hàng</th>
                <th className="text-left px-4 py-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider">Đơn nguồn</th>
                <th className="text-right px-4 py-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider">Số tiền Credit</th>
                <th className="text-right px-4 py-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider">Còn lại</th>
                <th className="text-center px-4 py-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider">Trạng thái</th>
                <th className="text-center px-4 py-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {items.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-slate-800/40 transition-colors"
                >
                  <td className="px-4 py-3.5">
                    <span className="font-mono text-cyan-400 text-xs font-bold">{item.credit_code}</span>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="text-slate-100 text-sm font-medium">{item.customer_name || "—"}</div>
                    {item.customer_contact && (
                      <div className="text-slate-400 text-xs mt-0.5">{item.customer_contact}</div>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-800/80 border border-slate-700/70 text-slate-300 text-xs font-mono">
                      {item.source_order_code || "—"}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <span className="font-mono text-amber-300 font-semibold text-sm tabular-nums">
                      {formatCurrency(item.refund_amount)}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <span className={`font-mono font-bold text-sm tabular-nums ${item.available_amount > 0 ? "text-emerald-400" : "text-slate-500"}`}>
                      {formatCurrency(item.available_amount)}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-center">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusBadgeClass(item.status, item.is_available)}`}>
                      {Number(item.refunded_total) > 0 && !item.is_available ? "Đã tất toán" : statusLabel(item.status, item.is_available)}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedCredit(item)}
                        className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
                        title="Chi tiết"
                      >
                        <Eye size={15} />
                      </button>
                      {showActions && (
                        <>
                          <button
                            type="button"
                            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
                            title="Hủy credit"
                          >
                            <XCircle size={15} />
                          </button>
                          <button
                            type="button"
                            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer"
                            title="Xác nhận hoàn"
                            onClick={() => setRefundCredit(item)}
                          >
                            <CheckCircle size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Mobile View */}
        <div className="block sm:hidden p-3 space-y-3">
          {items.map((item) => (
            <div key={item.id} className="bg-slate-950/60 p-4 rounded-xl border border-slate-800/80 space-y-3 shadow-md">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
                <span className="font-mono text-cyan-400 text-xs font-bold">{item.credit_code}</span>
                <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${statusBadgeClass(item.status, item.is_available)}`}>
                  {item.is_available ? <CheckCircle size={10} /> : <XCircle size={10} />}
                  {Number(item.refunded_total) > 0 && !item.is_available ? "Đã tất toán" : statusLabel(item.status, item.is_available)}
                </span>
              </div>
              <div className="space-y-1.5 text-xs text-slate-300">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Khách hàng:</span>
                  <span className="font-medium text-right text-slate-100">
                    {item.customer_name || "—"}
                    {item.customer_contact && <span className="block text-[10px] text-slate-400">{item.customer_contact}</span>}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Đơn gốc:</span>
                  <span className="font-mono text-slate-200">{item.source_order_code || "—"}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Số tiền Credit:</span>
                  <span className="font-mono text-amber-300 font-semibold">{formatCurrency(item.refund_amount)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Còn lại:</span>
                  <span className="font-mono font-bold text-emerald-400">{formatCurrency(item.available_amount)}</span>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-slate-800/80">
                {showActions && (
                  <button
                    type="button"
                    title="Xác nhận hoàn"
                    onClick={() => setRefundCredit(item)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold hover:bg-emerald-500/25 transition-colors cursor-pointer"
                  >
                    Xác nhận hoàn
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedCredit(item)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700/80 text-slate-200 transition-colors cursor-pointer"
                >
                  Xem chi tiết
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="p-3 sm:p-6 space-y-6 max-w-[1650px] mx-auto">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-900/60 p-4 sm:p-6 rounded-2xl border border-slate-800/80 backdrop-blur-xl shadow-xl">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-gradient-to-tr from-cyan-500/20 to-blue-500/10 text-cyan-400 rounded-xl border border-cyan-500/30 shadow-inner">
            <CreditCard className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-wide">Nhật Ký Tín Dụng &amp; Refund Credit</h1>
            <p className="text-xs text-slate-400">Quản lý các khoản dư, credit tích lũy và lịch sử hoàn tiền của khách hàng</p>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Tổng Credit"
          value={stats.total_count}
          subtitle="Toàn bộ phiếu credit đã phát hành"
          icon={CreditCard}
          accent="cyan"
        />
        <StatCard
          title="Credit Khả Dụng"
          value={stats.available_count}
          subtitle="Còn số dư để áp dụng hoặc hoàn tiền"
          icon={CheckCircle}
          accent="emerald"
        />
        <StatCard
          title="Không Khả Dụng / Đã Áp Dụng"
          value={stats.unavailable_count}
          subtitle="Đã sử dụng hết, tất toán hoặc đã hủy"
          icon={Archive}
          accent="purple"
        />
      </div>

      {/* Form 1: Credit Khả dụng */}
      <div className="bg-slate-900/60 border border-slate-800/80 backdrop-blur-xl shadow-xl rounded-2xl overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-800/80 bg-slate-950/30">
          <h2 className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-2">
            <CheckCircle size={15} />
            Credit Khả Dụng
            {stats.available_count > 0 && (
              <span className="ml-1 px-2 py-0.5 text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 rounded-full">
                {stats.available_count}
              </span>
            )}
          </h2>
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Tìm kiếm credit..."
              value={searchAvailable}
              onChange={(e) => setSearchAvailable(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-950/70 border border-slate-800 rounded-xl text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500/50 transition-colors"
            />
          </div>
        </div>
        {renderCreditTable(availableData?.items || [], loadingAvailable, true)}
        {renderPagination(availableData?.pagination, pageAvailable, setPageAvailable)}
      </div>

      {/* Form 2: Lịch sử sử dụng & Credit không khả dụng */}
      <div className="bg-slate-900/60 border border-slate-800/80 backdrop-blur-xl shadow-xl rounded-2xl overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-800/80 bg-slate-950/30">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-950/70 border border-slate-800/80 w-fit">
            <button
              type="button"
              aria-pressed={showHistory}
              onClick={() => setShowHistory(true)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                showHistory
                  ? "bg-gradient-to-r from-cyan-500/20 to-blue-500/20 text-cyan-300 border border-cyan-500/30 shadow-sm"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              Lịch sử sử dụng credit
            </button>
            <button
              type="button"
              aria-pressed={!showHistory}
              onClick={() => setShowHistory(false)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                !showHistory
                  ? "bg-gradient-to-r from-cyan-500/20 to-blue-500/20 text-cyan-300 border border-cyan-500/30 shadow-sm"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              Credit không khả dụng
            </button>
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              aria-label={showHistory ? "Tìm theo mã credit hoặc mã đơn nhận" : "Tìm kiếm credit"}
              placeholder={showHistory ? "Tìm mã credit hoặc mã đơn..." : "Tìm kiếm credit..."}
              value={showHistory ? historySearch : searchUnavailable}
              onChange={(e) => {
                if (showHistory) {
                  setHistorySearch(e.target.value);
                  setHistoryPage(1);
                } else {
                  setSearchUnavailable(e.target.value);
                }
              }}
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-950/70 border border-slate-800 rounded-xl text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500/50 transition-colors"
            />
          </div>
        </div>
        {showHistory ? (
          <>
            {historyLoading || historyError || !history?.items.length ? (
              <div role="status" className="px-4 py-14 text-center text-sm text-slate-400">
                {historyLoading ? "Đang tải lịch sử…" : historyError
                  ? "Không thể tải lịch sử sử dụng credit." : "Không có giao dịch sử dụng credit."}
              </div>
            ) : (
              <div className="overflow-x-auto custom-scrollbar">
                <table aria-label="Lịch sử sử dụng credit" className="w-full whitespace-nowrap text-left text-sm border-collapse">
                  <thead className="bg-slate-950/60 border-b border-slate-800/80 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <tr>
                      <th scope="col" className="px-4 py-3">Mã credit gốc</th>
                      <th scope="col" className="px-4 py-3">Đơn nhận / Biên lai hoàn</th>
                      <th scope="col" className="px-4 py-3 text-right">Số tiền sử dụng / Hoàn</th>
                      <th scope="col" className="px-4 py-3 text-right">Còn lại sau lần này</th>
                      <th scope="col" className="px-4 py-3">Thời điểm áp dụng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {history.items.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-800/40 transition-colors">
                        <th scope="row" className="px-4 py-3.5 font-mono text-xs font-bold text-cyan-400">{item.credit_code}</th>
                        <td className="px-4 py-3.5 text-slate-200">
                          {item.kind === "REFUND" ? (
                            <>
                              <span className="text-emerald-400 font-medium">Hoàn tiền · Biên lai #{item.receipt_id}</span>
                              <span className="block text-xs text-slate-400">{item.financial_account_name || "—"}</span>
                            </>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-800/80 border border-slate-700/70 text-slate-200 text-xs font-mono">
                              {item.target_order_code || "—"}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-amber-300 font-semibold tabular-nums">{formatCurrency(item.applied_amount)}</td>
                        <td className="px-4 py-3.5 text-right font-mono text-emerald-400 font-bold tabular-nums">{formatCurrency(item.remaining_amount)}</td>
                        <td className="px-4 py-3.5 text-slate-300 text-xs font-mono">{applicationDateTime.format(new Date(item.applied_at))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!historyLoading && !historyError && renderPagination(history?.pagination, historyPage, setHistoryPage)}
          </>
        ) : (
          <>
            {renderCreditTable(unavailableData?.items || [], loadingUnavailable, false)}
            {renderPagination(unavailableData?.pagination, pageUnavailable, setPageUnavailable)}
          </>
        )}
      </div>

      <CreditRefundModal
        credit={refundCredit}
        onClose={() => setRefundCredit(null)}
        onSuccess={() => {
          void fetchAvailable();
          void fetchUnavailable();
          setHistoryVersion((v) => v + 1);
        }}
      />

      {/* Detail Modal */}
      <BaseModal
        isOpen={Boolean(selectedCredit)}
        onClose={() => setSelectedCredit(null)}
        title={`Chi tiết Credit${selectedCredit ? ` · ${selectedCredit.credit_code}` : ""}`}
      >
        {selectedCredit && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="text-[11px] text-slate-400 mb-1">Mã Credit</div>
                <div className="text-cyan-400 font-mono font-bold text-sm">{selectedCredit.credit_code}</div>
              </div>
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="text-[11px] text-slate-400 mb-1">Trạng thái</div>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusBadgeClass(selectedCredit.status, selectedCredit.is_available)}`}>
                  {statusLabel(selectedCredit.status, selectedCredit.is_available)}
                </span>
              </div>
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="text-[11px] text-slate-400 mb-1">Khách hàng</div>
                <div className="text-slate-100 text-sm font-medium">{selectedCredit.customer_name || "—"}</div>
                {selectedCredit.customer_contact && (
                  <div className="text-slate-400 text-xs mt-0.5">{selectedCredit.customer_contact}</div>
                )}
              </div>
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="text-[11px] text-slate-400 mb-1">Đơn nguồn</div>
                <div className="text-slate-200 font-mono text-sm">{selectedCredit.source_order_code || "—"}</div>
              </div>
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="text-[11px] text-slate-400 mb-1">Số tiền Credit</div>
                <div className="text-amber-300 font-mono font-bold text-sm">{formatCurrency(selectedCredit.refund_amount)}</div>
              </div>
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="text-[11px] text-slate-400 mb-1">Còn lại</div>
                <div className={`font-mono font-bold text-sm ${selectedCredit.available_amount > 0 ? "text-emerald-400" : "text-slate-500"}`}>
                  {formatCurrency(selectedCredit.available_amount)}
                </div>
              </div>
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="text-[11px] text-slate-400 mb-1">Đã áp dụng</div>
                <div className="text-slate-200 font-mono text-sm">{formatCurrency(selectedCredit.applied_total)} ({selectedCredit.applied_count} lần)</div>
              </div>
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="text-[11px] text-slate-400 mb-1">Đã hoàn tiền</div>
                <div className="text-emerald-400 font-mono font-semibold text-sm">{formatCurrency(selectedCredit.refunded_total || 0)}</div>
              </div>
              <div className="col-span-2 bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="text-[11px] text-slate-400 mb-1">Ngày phát hành</div>
                <div className="text-slate-200 font-mono text-sm">{formatDate(selectedCredit.issued_at)}</div>
              </div>
            </div>
            {selectedCredit.note && (
              <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3">
                <div className="text-[11px] text-slate-400 mb-1">Ghi chú</div>
                <div className="text-slate-300 text-sm">{selectedCredit.note}</div>
              </div>
            )}
          </div>
        )}
      </BaseModal>
    </div>
  );
};
