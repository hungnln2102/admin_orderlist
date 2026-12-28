import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useWarehouseFinanceData } from "../hooks/useWarehouseFinanceData";
import type { PackageFinancialItem } from "./warehouseFinanceTypes";
import { WarehouseFinanceBackfillModal } from "./WarehouseFinanceBackfillModal";
import { WarehouseFinanceLedger } from "./WarehouseFinanceLedger";
import { WarehouseFinanceKpiCards } from "./WarehouseFinanceKpiCards";
import { WarehouseFinancePackageReport } from "./WarehouseFinancePackageReport";
import {
  Boxes,
  Zap,
  TrendingDown,
  Calendar,
  RefreshCw,
  Search,
  History,
  Clock,
  X,
  CheckCircle2,
  AlertTriangle,
  Wallet,
  TrendingUp,
  LayoutGrid,
  Table as TableIcon,
  Flame,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

const fmt = (v: number | undefined | null) =>
  new Intl.NumberFormat("vi-VN").format(Math.round(Math.abs(v || 0)));

// Số dòng mỗi trang cho bảng vốn gói kho
const PAGE_SIZE = 10;

export const WarehouseFinanceSection: React.FC = () => {
  const {
    subTab,
    setSubTab,
    viewMode,
    setViewMode,
    packages,
    loadingPackages,
    packageSearch,
    setPackageSearch,
    categoryFilter,
    setCategoryFilter,
    financialSegment,
    setFinancialSegment,
    sortBy,
    setSortBy,
    currentPage,
    setCurrentPage,
    logs,
    logsPagination,
    logsStats,
    loadingLogs,
    logFilterDate,
    setLogFilterDate,
    logFilterFromDate,
    setLogFilterFromDate,
    logFilterToDate,
    setLogFilterToDate,
    selectedPackageFilter,
    setSelectedPackageFilter,
    calculatingToday,
    isBackfillModalOpen,
    setIsBackfillModalOpen,
    backfillFrom,
    setBackfillFrom,
    backfillTo,
    setBackfillTo,
    isBackfilling,
    fetchPackages,
    fetchLogs,
    handleCalculateToday,
    handleExecuteBackfill,
  } = useWarehouseFinanceData(fmt);

  const todayIso = useMemo(() => {
    const now = new Date();
    const vnTime = new Date(now.getTime() + 7 * 3600 * 1000);
    return vnTime.toISOString().slice(0, 10);
  }, []);

  const isExpiredCycle = useCallback(
    (item: PackageFinancialItem) => {
      if (!item.expiredAt) return false;
      return item.expiredAt < todayIso;
    },
    [todayIso]
  );

  // Tính số ngày còn lại đến khi hết hạn
  const getDaysRemaining = useCallback(
    (expiredAt: string | null) => {
      if (!expiredAt) return null;
      const expDate = new Date(expiredAt + "T00:00:00Z").getTime();
      const curDate = new Date(todayIso + "T00:00:00Z").getTime();
      return Math.round((expDate - curDate) / (1000 * 3600 * 24));
    },
    [todayIso]
  );

  // Chỉ lấy các gói THỎA MÃN ĐỦ 2 ĐIỀU KIỆN (Chỉ đạo của Master):
  // 1. Có mặt trong Kho Gói Sản Phẩm
  // 2. VÀ ĐỒNG THỜI là đơn nhập hàng (có mã đơn MAVN... và vốn > 0)
  const validFinancialPackages = useMemo(() => {
    return packages.filter(
      (pkg) => Boolean(pkg.importOrderCode) && Number(pkg.costPrice || 0) > 0
    );
  }, [packages]);

  // Thống kê 4 Thẻ KPI Tài Chính Cấp Cao
  const kpiMetrics = useMemo(() => {
    let totalCapital = 0;
    let totalSlots = 0;
    let usedSlots = 0;
    let todayLoss = 0;
    let totalAccumulatedLoss = 0;
    let activeCapital = 0;
    let idleCapital = 0;

    validFinancialPackages.forEach((pkg) => {
      const cap = Number(pkg.costPrice || 0);
      const totalS = Number(pkg.totalSlots || 0);
      const usedS = Number(pkg.usedSlots || 0);

      totalCapital += cap;
      totalSlots += totalS;
      usedSlots += usedS;
      todayLoss += Number(pkg.todayVacantCost || 0);
      totalAccumulatedLoss += Number(pkg.totalAccumulatedVacantCost || 0);

      if (totalS > 0) {
        const ratio = Math.min(1, Math.max(0, usedS / totalS));
        activeCapital += cap * ratio;
        idleCapital += cap * (1 - ratio);
      } else {
        idleCapital += cap;
      }
    });

    const vacantSlots = Math.max(0, totalSlots - usedSlots);
    const occupancyRate = totalSlots > 0 ? Math.round((usedSlots / totalSlots) * 100) : 0;
    const activeCapitalRate = totalCapital > 0 ? Math.round((activeCapital / totalCapital) * 100) : 0;
    const idleCapitalRate = 100 - activeCapitalRate;

    return {
      totalCapital,
      activeCapital,
      idleCapital,
      activeCapitalRate,
      idleCapitalRate,
      totalSlots,
      usedSlots,
      vacantSlots,
      occupancyRate,
      todayLoss,
      monthlyRunrate: todayLoss * 30,
      totalAccumulatedLoss,
    };
  }, [validFinancialPackages]);

  // Đếm số lượng gói theo phân loại tài chính
  const segmentCounts = useMemo(() => {
    let lossCount = 0;
    let optimalCount = 0;
    let expiredCount = 0;

    validFinancialPackages.forEach((p) => {
      const expired = isExpiredCycle(p);
      if (expired) {
        expiredCount++;
      } else if (p.todayVacantCost && p.todayVacantCost > 0) {
        lossCount++;
      } else if (p.usedSlots >= p.totalSlots) {
        optimalCount++;
      } else {
        lossCount++;
      }
    });

    return {
      all: validFinancialPackages.length,
      loss: lossCount,
      optimal: optimalCount,
      expired: expiredCount,
    };
  }, [validFinancialPackages, isExpiredCycle]);

  // Danh sách NCC của các gói hợp lệ
  const categories = useMemo(() => {
    const set = new Set<string>();
    validFinancialPackages.forEach((p) => {
      if (p.supplier) set.add(p.supplier);
    });
    return Array.from(set);
  }, [validFinancialPackages]);

  // Lọc và sắp xếp packages hiển thị
  const filteredPackages = useMemo(() => {
    let list = validFinancialPackages.filter((pkg) => {
      const expired = isExpiredCycle(pkg);

      // Lọc theo Segment Tài Chính
      if (financialSegment === "LOSS") {
        if (expired || (pkg.todayVacantCost || 0) <= 0) return false;
      } else if (financialSegment === "OPTIMAL") {
        if (expired || pkg.usedSlots < pkg.totalSlots) return false;
      } else if (financialSegment === "EXPIRED") {
        if (!expired) return false;
      }

      // Lọc theo NCC
      const matchCat = categoryFilter === "all" || pkg.supplier.toLowerCase() === categoryFilter.toLowerCase();

      // Tìm kiếm
      const matchQuery =
        !packageSearch.trim() ||
        pkg.name.toLowerCase().includes(packageSearch.toLowerCase()) ||
        (pkg.accountInfo && pkg.accountInfo.toLowerCase().includes(packageSearch.toLowerCase())) ||
        (pkg.importOrderCode && pkg.importOrderCode.toLowerCase().includes(packageSearch.toLowerCase())) ||
        pkg.supplier.toLowerCase().includes(packageSearch.toLowerCase());

      return matchCat && matchQuery;
    });

    // Sắp xếp
    list.sort((a, b) => {
      if (sortBy === "LOSS_DESC") {
        return (b.todayVacantCost || 0) - (a.todayVacantCost || 0);
      }
      if (sortBy === "ACCUMULATED_DESC") {
        return (b.totalAccumulatedVacantCost || 0) - (a.totalAccumulatedVacantCost || 0);
      }
      if (sortBy === "COST_DESC") {
        return (b.costPrice || 0) - (a.costPrice || 0);
      }
      if (sortBy === "EXPIRY_ASC") {
        const da = a.expiredAt || "9999-99-99";
        const db = b.expiredAt || "9999-99-99";
        return da.localeCompare(db);
      }
      return 0;
    });

    return list;
  }, [validFinancialPackages, financialSegment, categoryFilter, packageSearch, sortBy, isExpiredCycle]);

  // Tính toán số trang và danh sách cắt lát cho trang hiện tại (6 gói / trang)
  const totalPages = Math.max(1, Math.ceil(filteredPackages.length / PAGE_SIZE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedPackages = useMemo(() => {
    const startIndex = (currentPage - 1) * PAGE_SIZE;
    return filteredPackages.slice(startIndex, startIndex + PAGE_SIZE);
  }, [filteredPackages, currentPage]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* ── 1. TIÊU ĐỀ & THANH ĐIỀU HƯỚNG TÀI CHÍNH ── */}
      <div className="panel-3d flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 sm:p-5 rounded-2xl">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="icon-3d-pedestal icon-3d-sky w-10 h-10 rounded-xl shrink-0 mt-0.5">
            <Boxes className="w-5 h-5" />
          </div>
          <div className="space-y-1 min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-white tracking-tight">
              Quản Trị Vốn Kho Gói &amp; Chi Phí Khấu Trừ Slot Trống
            </h2>
            <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
              Theo dõi dòng vốn đầu tư mua sỉ (<span className="text-sky-400 font-mono font-bold">MAVN</span>), định mức phân bổ giá vốn 1 slot/ngày và khoản chi phí hao mòn do slot chưa cho thuê được khấu trừ thẳng vào lợi nhuận mỗi ngày.
            </p>
          </div>
        </div>

        {/* Nút Hành Động Nghiệp Vụ Tài Chính: Tính lại & Hồi tố */}
        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto shrink-0">
          <button
            onClick={handleCalculateToday}
            disabled={calculatingToday}
            className="px-4 py-2.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-xs font-bold rounded-xl shadow-[0_2px_0_rgba(4,7,14,0.8)] transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 active:translate-y-0.5 whitespace-nowrap"
            title="Kích hoạt tính toán lại chi phí slot trống cho ngày hôm nay và cập nhật P&L"
          >
            <Zap className={`w-3.5 h-3.5 text-amber-400 ${calculatingToday ? "animate-spin" : ""}`} />
            <span>{calculatingToday ? "Đang Tính..." : "Khấu Trừ Hôm Nay"}</span>
          </button>

          <button
            onClick={() => setIsBackfillModalOpen(true)}
            className="px-4 py-2.5 bg-[#0D1627] hover:bg-[#142038] text-slate-200 text-xs font-bold rounded-xl border border-slate-700/80 shadow-[0_2px_0_rgba(4,7,14,0.8)] transition-all flex items-center gap-1.5 cursor-pointer active:translate-y-0.5 whitespace-nowrap"
            title="Chạy lại lịch sử khấu trừ slot trống cho khoảng thời gian trong quá khứ"
          >
            <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
            <span>Hồi Tố Sổ Cái P&amp;L</span>
          </button>

          <button
            onClick={() => {
              fetchPackages();
              if (subTab === "LEDGER") fetchLogs(logsPagination.page);
            }}
            disabled={loadingPackages || loadingLogs}
            className="p-2.5 bg-[#0D1627] hover:bg-[#142038] text-slate-300 hover:text-white rounded-xl border border-slate-700/80 transition-colors cursor-pointer"
            title="Làm mới dữ liệu tài chính"
          >
            <RefreshCw className={`w-4 h-4 ${loadingPackages || loadingLogs ? "animate-spin text-sky-400" : ""}`} />
          </button>
        </div>
      </div>

      {/* ── 2. EXECUTIVE FINANCIAL KPI CARDS (BỘ 4 CHỈ SỐ TÀI CHÍNH CẤP CAO) ── */}
      <WarehouseFinanceKpiCards
        metrics={kpiMetrics}
        packageCount={validFinancialPackages.length}
        formatMoney={fmt}
      />
      {/* ── 3. CHUYỂN ĐỔI GÓC NHÌN TÀI CHÍNH (SUB-TAB G1) ── */}
      <div className="panel-3d flex items-center gap-1.5 !p-1.5 rounded-2xl w-fit">
        <button
          onClick={() => setSubTab("PACKAGES")}
          className={`px-4 py-2 text-xs rounded-xl transition-all cursor-pointer flex items-center gap-2 border ${
            subTab === "PACKAGES"
              ? "sub-block-3d border-sky-400/45 bg-sky-500/12 text-white font-bold shadow-[0_2px_0_rgba(4,7,14,0.8)]"
              : "border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/40 font-semibold"
          }`}
        >
          <Boxes className={`w-4 h-4 ${subTab === "PACKAGES" ? "text-sky-400" : "text-slate-500"}`} />
          <span>Danh Sách Vốn Gói Kho ({validFinancialPackages.length})</span>
        </button>
        <button
          onClick={() => setSubTab("LEDGER")}
          className={`px-4 py-2 text-xs rounded-xl transition-all cursor-pointer flex items-center gap-2 border ${
            subTab === "LEDGER"
              ? "sub-block-3d border-sky-400/45 bg-sky-500/12 text-white font-bold shadow-[0_2px_0_rgba(4,7,14,0.8)]"
              : "border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/40 font-semibold"
          }`}
        >
          <History className={`w-4 h-4 ${subTab === "LEDGER" ? "text-sky-400" : "text-slate-500"}`} />
          <span>Sổ Cái Khấu Trừ Slot Hàng Ngày</span>
        </button>
      </div>

      {/* ── 5. KHỐI 1: BÁO CÁO PHÂN BỔ VỐN GÓI KHO (1 BẢNG THỐNG NHẤT) ── */}
      {subTab === "PACKAGES" && (
        <WarehouseFinancePackageReport
          loading={loadingPackages}
          items={paginatedPackages}
          filteredItems={filteredPackages}
          categories={categories}
          segmentCounts={segmentCounts}
          financialSegment={financialSegment}
          onFinancialSegmentChange={setFinancialSegment}
          categoryFilter={categoryFilter}
          onCategoryFilterChange={setCategoryFilter}
          search={packageSearch}
          onSearchChange={setPackageSearch}
          sortBy={sortBy}
          onSortByChange={setSortBy}
          currentPage={currentPage}
          totalPages={totalPages}
          pageSize={PAGE_SIZE}
          onCurrentPageChange={setCurrentPage}
          isExpiredCycle={isExpiredCycle}
          getDaysRemaining={getDaysRemaining}
          formatMoney={fmt}
        />
      )}
      {/* ── 6. KHỐI 2: SỔ CÁI CHI PHÍ SLOT HÀNG NGÀY (SLOT DAILY LEDGER) ── */}
      <WarehouseFinanceLedger
        isActive={subTab === "LEDGER"}
        packages={validFinancialPackages}
        logs={logs}
        pagination={logsPagination}
        stats={logsStats}
        loading={loadingLogs}
        filterDate={logFilterDate}
        onFilterDateChange={setLogFilterDate}
        filterFromDate={logFilterFromDate}
        onFilterFromDateChange={setLogFilterFromDate}
        filterToDate={logFilterToDate}
        onFilterToDateChange={setLogFilterToDate}
        packageFilter={selectedPackageFilter}
        onPackageFilterChange={setSelectedPackageFilter}
        onFetchPage={fetchLogs}
        formatMoney={fmt}
      />

      {/* ── 7. MODAL HỒI TỐ SỔ CÁI P&L (BACKFILL MODAL) ── */}
      <WarehouseFinanceBackfillModal
        isOpen={isBackfillModalOpen}
        onClose={() => setIsBackfillModalOpen(false)}
        fromDate={backfillFrom}
        onFromDateChange={setBackfillFrom}
        toDate={backfillTo}
        onToDateChange={setBackfillTo}
        isSubmitting={isBackfilling}
        onSubmit={handleExecuteBackfill}
      />
    </div>
  );
};





