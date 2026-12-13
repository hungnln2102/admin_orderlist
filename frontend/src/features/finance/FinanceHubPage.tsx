import React, { lazy, Suspense, useState, useEffect, useCallback } from "react";
import { FinanceSummaryData } from "./types";
import { createFixedCost, createInstallment, createPersonalAsset, deleteFixedCost, deleteInstallment, deletePersonalAsset, getFinanceSummary, updateFixedCost, updateInstallment, updatePersonalAsset } from "./api/financeApiClient";
import { NetWorthCards } from "./components/NetWorthCards";
import { FinanceOverviewPanel } from "./components/FinanceOverviewPanel";
import { FinanceVisualChartsSection } from "./components/FinanceVisualChartsSection";





import { CustomSelect, GlassCard } from "@/shared/components";
import { DateRangePicker } from "@/shared/components/DateRangePicker";
import { formatVND } from "@/shared/utils";
import {
  Calendar,
  RefreshCw,
  Coins,
  CreditCard,
  Home,
  Wallet,
  Target,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Boxes,
  Landmark,
  PiggyBank,
  Gem,
  ArrowRight,
} from "lucide-react";

const DebtsAndInstallmentsSection = lazy(() => import("./components/DebtsAndInstallmentsSection").then((module) => ({ default: module.DebtsAndInstallmentsSection })));
const FixedCostList = lazy(() => import("./components/FixedCostList").then((module) => ({ default: module.FixedCostList })));
const SavingsAndAssetsSection = lazy(() => import("./components/SavingsAndAssetsSection").then((module) => ({ default: module.SavingsAndAssetsSection })));
const SavingGoalsSection = lazy(() => import("./components/SavingGoalsSection").then((module) => ({ default: module.SavingGoalsSection })));
const PersonalFinanceBalanceLogSection = lazy(() => import("./components/PersonalFinanceBalanceLogSection").then((module) => ({ default: module.PersonalFinanceBalanceLogSection })));
const WarehouseFinanceSection = lazy(() => import("./components/WarehouseFinanceSection").then((module) => ({ default: module.WarehouseFinanceSection })));
export type FinanceTabKey =
  | "OVERVIEW"
  | "OBLIGATIONS"
  | "ASSETS_GOALS"
  | "WAREHOUSE_FINANCE";

export const FinanceHubPage: React.FC = () => {
  const [period, setPeriod] = useState<"week" | "month" | "year" | "custom">("month");
  const [month, setMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [year, setYear] = useState<string>(() => String(new Date().getFullYear()));
  const [startDate, setStartDate] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  });
  const [endDate, setEndDate] = useState<string>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
  });

  const [activeTab, setActiveTab] = useState<FinanceTabKey>("OVERVIEW");

  const jumpToSection = useCallback((tab: FinanceTabKey, sectionId?: string) => {
    setActiveTab(tab);
    if (sectionId) {
      setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 80);
    }
  }, []);
  const [data, setData] = useState<FinanceSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(
    async (
      targetMonth: string,
      activePeriod: string,
      activeYear: string,
      start: string,
      end: string
    ) => {
      try {
        setLoading(true);
        setError(null);
        const params = new URLSearchParams();
        params.set("period", activePeriod);
        if (activePeriod === "month") {
          params.set("month", targetMonth);
        } else if (activePeriod === "year") {
          params.set("month", `${activeYear}-12`);
        } else if (activePeriod === "custom") {
          if (start) params.set("startDate", start);
          if (end) params.set("endDate", end);
        }
        const res = await getFinanceSummary(params);
        const json = await res.json();
        if (!json.success) {
          throw new Error(json.message || "Không thể tải dữ liệu tài chính");
        }
        setData(json.data);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Lỗi kết nối API");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchData(month, period, year, startDate, endDate);
  }, [month, period, year, startDate, endDate, fetchData]);

  // Month navigation helpers
  const handlePrevMonth = () => {
    const [y, m] = month.split("-").map(Number);
    const prevDate = new Date(y, m - 2, 1);
    setMonth(`${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}`);
  };

  const handleNextMonth = () => {
    const [y, m] = month.split("-").map(Number);
    const nextDate = new Date(y, m, 1);
    setMonth(`${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, "0")}`);
  };

  // Handlers for Fixed Costs
  const handleAddFixedCost = async (payload: any) => {
    await createFixedCost(payload);
    await fetchData(month, period, year, startDate, endDate);
  };

  const handleEditFixedCost = async (id: number, payload: any) => {
    await updateFixedCost(id, payload);
    await fetchData(month, period, year, startDate, endDate);
  };

  const handleDeleteFixedCost = async (id: number) => {
    await deleteFixedCost(id);
    await fetchData(month, period, year, startDate, endDate);
  };

  // Handlers for Installments
  const handleAddInstallment = async (payload: any) => {
    await createInstallment(payload);
    await fetchData(month, period, year, startDate, endDate);
  };

  const handleEditInstallment = async (id: number, payload: any) => {
    await updateInstallment(id, payload);
    await fetchData(month, period, year, startDate, endDate);
  };

  const handleDeleteInstallment = async (id: number) => {
    await deleteInstallment(id);
    await fetchData(month, period, year, startDate, endDate);
  };

  // Handlers for Personal Assets
  const handleAddPersonalAsset = async (payload: any) => {
    await createPersonalAsset(payload);
    await fetchData(month, period, year, startDate, endDate);
  };

  const handleEditPersonalAsset = async (id: number, payload: any) => {
    const isBankAccount = payload.bankAccountId || id >= 1000000 || payload.accountScope === "PERSONAL";
    const targetId = payload.bankAccountId || (id >= 1000000 ? id - 1000000 : id);
    const endpoint = isBankAccount
      ? `/api/wallets/shop-bank-accounts/${targetId}`
      : `/api/finance/personal-assets/${targetId}`;

    await updatePersonalAsset(endpoint, payload);
    await fetchData(month, period, year, startDate, endDate);
  };

  const handleDeletePersonalAsset = async (item: any) => {
    const isBankAccount = item.bankAccountId || item.id >= 1000000 || item.accountScope === "PERSONAL";
    const targetId = item.bankAccountId || (item.id >= 1000000 ? item.id - 1000000 : item.id);
    const endpoint = isBankAccount
      ? `/api/wallets/shop-bank-accounts/${targetId}`
      : `/api/finance/personal-assets/${item.id}`;

    await deletePersonalAsset(endpoint);
    await fetchData(month, period, year, startDate, endDate);
  };

  return (
    <div className="space-y-5 pb-12 animate-in fade-in duration-300">
      {/* 1. TOP HEADER & COMMAND BAR */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/80 p-4 sm:p-5 rounded-2xl border border-slate-800 backdrop-blur-2xl shadow-xl">
        <div className="flex items-center gap-3.5">
          <div className="p-3 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-blue-500/20 text-cyan-400 border border-cyan-500/30 shadow-lg shadow-cyan-500/10">
            <Coins className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-cyan-400 px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/20">
                FINANCIAL COMMAND CENTER
              </span>
              {data && (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    data.breakEven.isBreakEvenPassed
                      ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                      : "bg-amber-500/10 text-amber-300 border-amber-500/20"
                  }`}
                >
                  {data.breakEven.isBreakEvenPassed ? "HÒA VỐN ĐÃ ĐẠT" : "ĐANG BÙ THÂM HỤT"}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight mt-1">
              Trung Tâm Quản Trị Tài Chính
            </h1>
          </div>
        </div>

        {/* Period Tabs & Stepper / Selectors */}
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          {/* Period Selector Tabs: Tuần | Tháng | Năm | Tùy Chỉnh */}
          <div className="flex items-center bg-slate-950/90 p-1 rounded-xl border border-slate-800 shadow-inner">
            {(
              [
                { key: "week", label: "Tuần" },
                { key: "month", label: "Tháng" },
                { key: "year", label: "Năm" },
                { key: "custom", label: "Tùy Chỉnh" },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                onClick={() => setPeriod(item.key)}
                className={`px-3 py-1.5 text-xs rounded-lg transition-all duration-200 select-none cursor-pointer ${
                  period === item.key
                    ? "bg-cyan-500 text-white font-bold shadow-md shadow-cyan-500/25"
                    : "text-slate-400 hover:text-slate-200 font-medium"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {period === "week" && (
            <div className="flex items-center bg-slate-950/90 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-cyan-300 font-mono font-bold">
              📅 7 Ngày Gần Nhất (Tuần Này)
            </div>
          )}

          {period === "custom" && (
            <DateRangePicker
              startDate={startDate}
              endDate={endDate}
              onChange={(start, end) => {
                setStartDate(start);
                setEndDate(end);
              }}
            />
          )}

          {period === "month" && (
            <div className="flex items-center bg-slate-950/90 border border-slate-800 rounded-xl p-1 shadow-inner">
              <button
                onClick={handlePrevMonth}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                title="Tháng trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1 px-1">
                <CustomSelect
                  value={month.split("-")[1] || "01"}
                  onChange={(m) => setMonth(`${month.split("-")[0] || year}-${m}`)}
                  size="xs"
                  accent="cyan"
                  searchable={false}
                  menuMinWidth={112}
                  ariaLabel="Chọn tháng"
                  className="border-0 bg-transparent px-2 py-1 hover:border-transparent font-mono font-bold [&_span.truncate]:text-white"
                  options={Array.from({ length: 12 }, (_, idx) => {
                    const mm = String(idx + 1).padStart(2, "0");
                    return { value: mm, label: `Tháng ${mm}` };
                  })}
                />
                <span className="text-slate-600 text-xs">/</span>
                <CustomSelect
                  value={month.split("-")[0] || year}
                  onChange={(y) => setMonth(`${y}-${month.split("-")[1] || "01"}`)}
                  size="xs"
                  accent="cyan"
                  searchable={false}
                  menuMinWidth={96}
                  ariaLabel="Chọn năm"
                  className="border-0 bg-transparent px-2 py-1 hover:border-transparent font-mono font-bold [&_span.truncate]:text-cyan-300"
                  options={["2024", "2025", "2026", "2027", "2028"].map((y) => ({
                    value: y,
                    label: y,
                  }))}
                />
              </div>

              <button
                onClick={handleNextMonth}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                title="Tháng sau"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {period === "year" && (
            <div className="flex items-center bg-slate-950/90 border border-slate-800 rounded-xl p-1 shadow-inner">
              <button
                onClick={() => setYear(String(Number(year) - 1))}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                title="Năm trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="min-w-[104px]">
                <CustomSelect
                  value={year}
                  onChange={setYear}
                  size="xs"
                  accent="cyan"
                  searchable={false}
                  menuMinWidth={130}
                  ariaLabel="Chọn năm"
                  className="border-0 bg-transparent px-2.5 py-1 hover:border-transparent font-mono font-bold [&_span.truncate]:text-cyan-300"
                  options={["2024", "2025", "2026", "2027", "2028"].map((y) => ({
                    value: y,
                    label: `Năm ${y}`,
                  }))}
                />
              </div>

              <button
                onClick={() => setYear(String(Number(year) + 1))}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                title="Năm sau"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Refresh button */}
          <button
            onClick={() => fetchData(month, period, year, startDate, endDate)}
            disabled={loading}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer border border-slate-700/60 disabled:opacity-50 shadow-sm"
            title="Làm mới dữ liệu"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          </button>
        </div>
      </div>

      {/* 2. TOP TABS NAVIGATION BAR (Y HỆT BẢN THIẾT KẾ MASTER CHỐT) */}
      <div className="flex items-center gap-2 p-1.5 bg-slate-900/90 border border-slate-800 rounded-2xl overflow-x-auto shadow-lg backdrop-blur-xl">
        {/* Tab 1: Tổng Quan (Biểu Đồ) */}
        <button
          onClick={() => setActiveTab("OVERVIEW")}
          className={`px-5 py-2.5 rounded-xl text-sm font-black flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeTab === "OVERVIEW"
              ? "bg-gradient-to-r from-cyan-500/30 to-blue-500/30 text-white border border-cyan-500/50 shadow-lg shadow-cyan-500/20"
              : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
          }`}
        >
          <LayoutDashboard className="w-4 h-4 text-cyan-400" />
          <span>Tổng Quan (Biểu Đồ)</span>
        </button>

        {/* Tab 2: Nghĩa Vụ & Công Nợ (Gộp Chi Phí Cố Định + Nợ & Trả Góp thành 2 khối nối tiếp) */}
        <button
          onClick={() => setActiveTab("OBLIGATIONS")}
          className={`px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeTab === "OBLIGATIONS"
              ? "bg-gradient-to-r from-rose-500/20 to-amber-500/20 text-white border border-rose-500/40 shadow-lg shadow-rose-500/10 font-bold"
              : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
          }`}
        >
          <CreditCard className="w-4 h-4 text-rose-400" />
          <span>Nghĩa Vụ &amp; Công Nợ</span>
          {data && (() => {
            const unpaidFixed = data.fixedCosts.filter((f) => f.isActive && !f.isPaidThisMonth).length;
            const unpaidInst = data.installments.filter((i) => i.isActive && i.isEffective && !i.isPaidThisMonth).length;
            const activeDebts = data.personalAssets.filter((a) => a.type === "DEBT_PAYABLE" && a.amount > 0).length;
            const count = unpaidFixed + unpaidInst + activeDebts;
            return count > 0 ? (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                {count}
              </span>
            ) : null;
          })()}
        </button>

        {/* Tab 3: Tài Sản & Mục Tiêu (Gộp Quỹ Tích Lũy & Tài Sản + Mục Tiêu Tương Lai thành 2 khối nối tiếp) */}
        <button
          onClick={() => setActiveTab("ASSETS_GOALS")}
          className={`px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeTab === "ASSETS_GOALS"
              ? "bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 text-white border border-emerald-500/40 shadow-lg shadow-emerald-500/10 font-bold"
              : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
          }`}
        >
          <Wallet className="w-4 h-4 text-emerald-400" />
          <span>Tài Sản &amp; Mục Tiêu</span>
        </button>

        {/* Tab 6: Tài Chính Kho (Chỉ Đạo Master - Chỉ Thể Hiện Tài Chính) */}
        <button
          onClick={() => setActiveTab("WAREHOUSE_FINANCE")}
          className={`px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeTab === "WAREHOUSE_FINANCE"
              ? "bg-gradient-to-r from-cyan-500/30 to-indigo-500/30 text-white border border-cyan-500/50 shadow-lg shadow-cyan-500/20 font-bold"
              : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
          }`}
        >
          <Boxes className="w-4 h-4 text-cyan-400" />
          <span>Tài Chính Kho</span>
        </button>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-3">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !data && (
        <div className="p-20 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
          <div className="w-9 h-9 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm font-semibold">Đang tổng hợp dữ liệu tài chính toàn diện...</span>
        </div>
      )}

      {/* 3. DYNAMIC CONTENT AREA BASED ON SELECTED TAB */}
      {data && (
        <div className="space-y-6 relative">
          {loading && (
            <div className="h-0.5 w-full bg-slate-800 rounded-full overflow-hidden">
              <div className="h-full w-1/2 bg-gradient-to-r from-cyan-400 via-blue-400 to-emerald-400 animate-pulse rounded-full" />
            </div>
          )}
          <div className={`space-y-6 transition-opacity duration-200 ${loading ? "opacity-60 pointer-events-none" : "opacity-100"}`}>
          <Suspense fallback={null}>
          {/* TAB 1: TỔNG QUAN (KHỐI BIỂU ĐỒ TRỰC QUAN HOÀN CHỈNH Y HỆT ẢNH MẪU CỦA MASTER) */}
          {activeTab === "OVERVIEW" && (
            <div className="space-y-6 animate-in fade-in duration-200">
              {/* Thanh nhắc việc & đối xứng Shop vs Cá nhân */}
              {(() => {
                const unpaidFixed = data.fixedCosts.filter((f) => f.isActive && !f.isPaidThisMonth);
                const unpaidInstallments = data.installments.filter((i) => i.isActive && i.isEffective && !i.isPaidThisMonth);
                const personalAssetsTotal =
                  (data.netWorth.breakdown.personalCashBankTotal || 0)
                  + (data.netWorth.breakdown.personalSavingsTotal || 0)
                  + (data.netWorth.breakdown.personalInvestmentsTotal || 0);
                const personalFundTotal = data.savingGoals?.currentFund || 0;
                return (
                  <div className="space-y-3">
                    {(unpaidFixed.length > 0 || unpaidInstallments.length > 0) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-amber-200 font-medium">
                          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                          <span>
                            Kỳ <b>{data.month}</b> còn{" "}
                            {unpaidFixed.length > 0 && (
                              <b className="text-amber-300">{unpaidFixed.length} khoản cố định</b>
                            )}
                            {unpaidFixed.length > 0 && unpaidInstallments.length > 0 && " và "}
                            {unpaidInstallments.length > 0 && (
                              <b className="text-rose-300">{unpaidInstallments.length} kỳ trả góp</b>
                            )}{" "}
                            chưa thanh toán.
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {unpaidFixed.length > 0 && (
                            <button
                              onClick={() => jumpToSection("OBLIGATIONS", "section-fixed-costs")}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/30 font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <span>Chi phí cố định</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                          {unpaidInstallments.length > 0 && (
                            <button
                              onClick={() => jumpToSection("OBLIGATIONS", "section-debts-installments")}
                              className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/30 font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <span>Trả góp</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Dải đối xứng Bank Shop / Tài sản cá nhân / Quỹ cá nhân */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="px-4 py-3 rounded-2xl bg-slate-900/70 border border-slate-800/80 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
                            <Landmark className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-[11px] font-semibold text-slate-400 block">Bank & Ví Shop</span>
                            <span className="text-sm font-black font-mono text-white">
                              {formatVND(data.netWorth.totalAssets)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => jumpToSection("ASSETS_GOALS", "section-savings-assets")}
                        className="px-4 py-3 rounded-2xl bg-slate-900/70 hover:bg-slate-900 border border-slate-800/80 hover:border-emerald-500/30 flex items-center justify-between text-left transition-all cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                            <Gem className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-[11px] font-semibold text-slate-400 block">Tài sản cá nhân</span>
                            <span className="text-sm font-black font-mono text-emerald-300">
                              {formatVND(personalAssetsTotal)}
                            </span>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                      </button>

                      <button
                        type="button"
                        onClick={() => jumpToSection("ASSETS_GOALS", "section-saving-goals")}
                        className="px-4 py-3 rounded-2xl bg-slate-900/70 hover:bg-slate-900 border border-slate-800/80 hover:border-cyan-500/30 flex items-center justify-between text-left transition-all cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
                            <PiggyBank className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-[11px] font-semibold text-slate-400 block">Quỹ cá nhân</span>
                            <span className="text-sm font-black font-mono text-indigo-300">
                              {formatVND(personalFundTotal)}
                            </span>
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Hàng 1: 4 Thẻ KPI Kèm Sparkline Curves Dữ Liệu Thật */}
              <NetWorthCards
                metrics={data.netWorth}
                breakEven={data.breakEven}
                chartData={data.dailyBreakEven?.chartData}
              />

              {/* Hàng 2: Biểu Đồ Đường Cong Dòng Tiền Bézier & Đồng Hồ Hòa Vốn Radial Gauge */}
              <FinanceOverviewPanel
                breakEven={data.breakEven}
                dailyBreakEven={data.dailyBreakEven}
                netWorth={data.netWorth}
                month={data.month}
              />

              {/* Hàng 3: Bộ 3 Biểu Đồ Trực Quan Chuyên Sâu (Donut Tài Sản, Multi-Bar Thu-Chi-Lãi, Thước Đo Mục Tiêu & Runway) */}
              <FinanceVisualChartsSection data={data} />
            </div>
          )}

          {/* TAB 2: NGHĨA VỤ & CÔNG NỢ (KPI nâng cấp + Khối 1 Cố định & Trả góp + Khối 2 Sổ nợ + Khối 3 Nhật ký) */}
          {activeTab === "OBLIGATIONS" && (
            <div className="space-y-5 animate-in fade-in duration-200">
              {(() => {
                const activeFixedTotal = data.fixedCosts.filter((f) => f.isActive).reduce((s, f) => s + f.amount, 0);
                const activeFixedCount = data.fixedCosts.filter((f) => f.isActive).length;
                const unpaidFixedCount = data.fixedCosts.filter((f) => f.isActive && !f.isPaidThisMonth).length;
                const activeInstallments = data.installments.filter((i) => i.isEffective && i.status !== "COMPLETED");
                const activeInstallmentTotal = activeInstallments.reduce((s, i) => s + i.monthlyAmount, 0);
                const unpaidInstallmentCount = activeInstallments.filter((i) => !i.isPaidThisMonth).length;
                const recurringMonthlyTotal = activeFixedTotal + activeInstallmentTotal;
                const recurringActiveCount = activeFixedCount + activeInstallments.length;
                const recurringTotalCount = data.fixedCosts.length + data.installments.length;
                const recurringUnpaidCount = unpaidFixedCount + unpaidInstallmentCount;

                const monthlyDebtBurden = data.breakEven.monthlyDebtBurden ?? 0;
                const totalMonthlyObligations = activeFixedTotal + monthlyDebtBurden;
                const paidMonthlyTotal = data.breakEven.paidMonthlyObligationsTotal ?? 0;
                const paidMonthlyPct = totalMonthlyObligations > 0
                  ? Math.min(100, Math.round((paidMonthlyTotal / totalMonthlyObligations) * 100))
                  : 0;

                const personalDebtPayableList = data.personalAssets.filter((a) => a.type === "DEBT_PAYABLE");
                const personalDebtPayableTotal = personalDebtPayableList.reduce((s, a) => s + (a.amount || 0), 0);
                const installmentsDebtTotal = data.netWorth.breakdown.totalInstallmentsRemainingDebt || 0;
                const totalAllLiabilities = installmentsDebtTotal + personalDebtPayableTotal;
                const totalLiabilityCount = activeInstallments.length + personalDebtPayableList.length;

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <GlassCard className="!p-4 bg-gradient-to-br from-amber-950/40 via-slate-900 to-slate-950 border-amber-400/30 rounded-2xl flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-amber-300/90 uppercase tracking-wider">Hôm Nay Cần Trả</span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-[10px] font-bold text-amber-300 whitespace-nowrap">Ưu tiên</span>
                      </div>
                      <span className="text-xl font-black font-mono text-amber-300 mt-1.5 block whitespace-nowrap">{formatVND(data.dailyBreakEven?.dailyBurden ?? 0)}</span>
                      <span className="text-[11px] text-slate-400 mt-1.5 block">Định mức ngày + Nợ gối đầu</span>
                    </GlassCard>

                    <GlassCard className="!p-4 bg-gradient-to-br from-rose-950/35 via-slate-900 to-slate-950 border-rose-500/20 rounded-2xl flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Tổng Nghĩa Vụ Tháng</span>
                        <span className="text-[11px] font-bold text-emerald-400 font-mono whitespace-nowrap">Đã trả {paidMonthlyPct}%</span>
                      </div>
                      <span className="text-xl font-black font-mono text-rose-300 mt-1.5 block whitespace-nowrap">{formatVND(totalMonthlyObligations)}</span>
                      <div className="mt-2 space-y-1">
                        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                          <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-500" style={{ width: `${paidMonthlyPct}%` }} />
                        </div>
                        <span className="text-[11px] text-slate-500 block">Cố định + Trả góp &amp; Nợ tháng</span>
                      </div>
                    </GlassCard>

                    <GlassCard className="!p-4 bg-gradient-to-br from-cyan-950/30 via-slate-900 to-slate-950 border-cyan-500/20 rounded-2xl flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Cố Định &amp; Trả Góp ({recurringActiveCount}/{recurringTotalCount})</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                          recurringUnpaidCount > 0 ? "bg-amber-500/15 text-amber-300" : "bg-emerald-500/15 text-emerald-300"
                        }`}>
                          {recurringUnpaidCount > 0 ? `${recurringUnpaidCount} chưa trả` : "Đã trả hết"}
                        </span>
                      </div>
                      <span className="text-xl font-black font-mono text-cyan-300 mt-1.5 block whitespace-nowrap">{formatVND(recurringMonthlyTotal)}</span>
                      <span className="text-[11px] text-slate-500 mt-1.5 block">Trừ trực tiếp vào điểm hòa vốn</span>
                    </GlassCard>

                    <GlassCard className="!p-4 bg-gradient-to-br from-violet-950/35 via-slate-900 to-slate-950 border-violet-500/20 rounded-2xl flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Tổng Dư Nợ Còn Lại</span>
                        <span className="text-[10px] text-violet-300 font-semibold whitespace-nowrap">{totalLiabilityCount} khoản</span>
                      </div>
                      <span className="text-xl font-black font-mono text-violet-300 mt-1.5 block whitespace-nowrap">{formatVND(totalAllLiabilities)}</span>
                      <span className="text-[11px] text-slate-500 mt-1.5 block">Trả góp + Nợ cá nhân phải trả</span>
                    </GlassCard>
                  </div>
                );
              })()}

              <div id="section-fixed-costs">
                <FixedCostList
                  items={data.fixedCosts}
                  installments={data.installments}
                  payments={data.fixedCostPayments}
                  periodMonth={data.month}
                  onAdd={handleAddFixedCost}
                  onEdit={handleEditFixedCost}
                  onDelete={handleDeleteFixedCost}
                  onAddInstallment={handleAddInstallment}
                  onEditInstallment={handleEditInstallment}
                  onDeleteInstallment={handleDeleteInstallment}
                  onRefresh={async () => {
                    await fetchData(month, period, year, startDate, endDate);
                  }}
                  hidePaymentHistory
                  hideSummaryCards
                />
              </div>

              <div id="section-debts-installments">
                <DebtsAndInstallmentsSection
                  installments={data.installments}
                  periodMonth={data.month}
                  personalDebts={data.personalAssets}
                  totalInstallmentsRemainingDebt={
                    data.netWorth.breakdown.totalInstallmentsRemainingDebt
                  }
                  monthlyDebtBurden={data.breakEven.monthlyDebtBurden ?? 0}
                  remainingToBreakEven={data.breakEven.remainingToBreakEven}
                  dailyBurden={data.dailyBreakEven?.dailyBurden ?? 0}
                  debtLogs={data.debtPaymentLogs}
                  fixedCostPayments={data.fixedCostPayments}
                  hideSummaryCards
                  hideInstallments
                  onRefresh={async () => {
                    await fetchData(month, period, year, startDate, endDate);
                  }}
                  onAddInstallment={handleAddInstallment}
                  onEditInstallment={handleEditInstallment}
                  onDeleteInstallment={handleDeleteInstallment}
                  onAddPersonalDebt={handleAddPersonalAsset}
                  onEditPersonalDebt={handleEditPersonalAsset}
                  onDeletePersonalDebt={handleDeletePersonalAsset}
                />
              </div>
            </div>
          )}

          {/* TAB 3: TÀI SẢN & MỤC TIÊU (1 thanh KPI thống nhất + 2 khối nối tiếp) */}
          {activeTab === "ASSETS_GOALS" && (
            <div className="space-y-6 animate-in fade-in duration-200">
              {(() => {
                const shopBalanceTotal = data.netWorth.breakdown.shopBalanceTotal || 0;
                const personalTotal =
                  (data.netWorth.breakdown.personalCashBankTotal || 0)
                  + (data.netWorth.breakdown.personalSavingsTotal || 0)
                  + (data.netWorth.breakdown.personalInvestmentsTotal || 0);
                const totalAllAssets = shopBalanceTotal + personalTotal;
                const currentFund = data.savingGoals?.currentFund || 0;
                const activeGoalsCount = data.savingGoals?.activeGoalsCount || 0;
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <GlassCard className="!p-4 bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-950 border-emerald-500/20 rounded-2xl flex flex-col justify-between">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Tổng Tài Sản Tích Lũy</span>
                      <span className="text-xl font-black font-mono text-emerald-300 mt-1 block">{formatVND(totalAllAssets)}</span>
                      <span className="text-[11px] text-slate-500 mt-1 block">Ví Shop + Tài sản cá nhân</span>
                    </GlassCard>
                    <GlassCard className="!p-4 bg-gradient-to-br from-cyan-950/40 via-slate-900 to-slate-950 border-cyan-500/20 rounded-2xl flex flex-col justify-between">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Số Dư Ví Shop (Bank &amp; USDT)</span>
                      <span className="text-xl font-black font-mono text-cyan-300 mt-1 block">{formatVND(shopBalanceTotal)}</span>
                      <span className="text-[11px] text-slate-500 mt-1 block">Đồng bộ tự động từ hệ thống</span>
                    </GlassCard>
                    <GlassCard className="!p-4 bg-gradient-to-br from-blue-950/40 via-slate-900 to-slate-950 border-blue-500/20 rounded-2xl flex flex-col justify-between">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Tài Sản Cá Nhân</span>
                      <span className="text-xl font-black font-mono text-teal-300 mt-1 block">{formatVND(personalTotal)}</span>
                      <span className="text-[11px] text-slate-500 mt-1 block">Bank cá nhân, Tiết kiệm &amp; Đầu tư</span>
                    </GlassCard>
                    <GlassCard className="!p-4 bg-gradient-to-br from-indigo-950/40 via-slate-900 to-slate-950 border-indigo-500/20 rounded-2xl flex flex-col justify-between">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Quỹ Mục Tiêu Chung</span>
                      <span className="text-xl font-black font-mono text-indigo-300 mt-1 block">{formatVND(currentFund)}</span>
                      <span className="text-[11px] text-slate-500 mt-1 block">{activeGoalsCount} mục tiêu đang phấn đấu</span>
                    </GlassCard>
                  </div>
                );
              })()}

              <div id="section-savings-assets">
                <SavingsAndAssetsSection
                  assets={data.personalAssets}
                  shopBalanceTotal={data.netWorth.breakdown.shopBalanceTotal}
                  shopBankAccounts={data.shopBankAccounts}
                  usdtWallets={data.usdtWallets}
                  onAdd={handleAddPersonalAsset}
                  onEdit={handleEditPersonalAsset}
                  onDelete={handleDeletePersonalAsset}
                  onRefresh={() => fetchData(month, period, year, startDate, endDate)}
                  hideSummaryCards
                  hideBalanceLog
                />
              </div>

              <div id="section-saving-goals">
                <SavingGoalsSection
                  data={data.savingGoals}
                  onRefresh={() => fetchData(month, period, year, startDate, endDate)}
                  compactHeader
                />
              </div>

              <PersonalFinanceBalanceLogSection
                assets={data.personalAssets}
                shopBalanceTotal={data.netWorth.breakdown.shopBalanceTotal}
                onSyncComplete={() => fetchData(month, period, year, startDate, endDate)}
              />
            </div>
          )}

          {/* TAB 6: TÀI CHÍNH KHO (CHỈ THỂ HIỆN TÀI CHÍNH THEO CHỈ ĐẠO CỦA MASTER) */}
          {activeTab === "WAREHOUSE_FINANCE" && (
            <div className="animate-in fade-in duration-200">
              <WarehouseFinanceSection />
            </div>
          )}
          </Suspense>
          </div>
        </div>
      )}
    </div>
  );
};
