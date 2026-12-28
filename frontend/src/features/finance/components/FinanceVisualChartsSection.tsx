import React from "react";
import { GlassCard } from "@/shared/components/GlassCard";
import { formatVND } from "@/shared/utils";
import {
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { FinanceSummaryData } from "../types";

interface Props {
  data: FinanceSummaryData;
  onOpenObligations?: () => void;
}

export const FinanceVisualChartsSection: React.FC<Props> = ({ data, onOpenObligations }) => {
  const totalAssets = data.netWorth.totalAssets || 0;

  // 1. Dữ liệu Cơ Cấu Chi Phí (đồng bộ 100% với P&L trong financeHubService)
  const revenue = data.breakEven.shopRevenue || 0;
  const cogsAndRefunds = (data.breakEven.shopCogs || 0) + (data.breakEven.shopRefunds || 0);
  const operationalCosts = data.breakEven.totalOperationalExpenses || 0;
  const fixedCosts = data.breakEven.activeFixedCostsTotal || 0;
  const debtBurden = data.breakEven.monthlyDebtBurden || 0;
  const totalExpense = cogsAndRefunds + operationalCosts + fixedCosts + debtBurden;

  const expenseToRevenuePct = revenue > 0 ? Math.round((totalExpense / revenue) * 100) : 0;

  const costBreakdown = [
    {
      key: "cogs",
      label: "Vốn & Hoàn",
      amount: cogsAndRefunds,
      pct: totalExpense > 0 ? (cogsAndRefunds / totalExpense) * 100 : 0,
      dotClass: "bg-rose-500",
      barClass: "bg-rose-500",
      textClass: "text-rose-300",
    },
    {
      key: "operational",
      label: "Vận hành",
      amount: operationalCosts,
      pct: totalExpense > 0 ? (operationalCosts / totalExpense) * 100 : 0,
      dotClass: "bg-orange-500",
      barClass: "bg-orange-500",
      textClass: "text-orange-300",
    },
    {
      key: "fixed",
      label: "Định phí",
      amount: fixedCosts,
      pct: totalExpense > 0 ? (fixedCosts / totalExpense) * 100 : 0,
      dotClass: "bg-amber-500",
      barClass: "bg-amber-500",
      textClass: "text-amber-300",
    },
    {
      key: "debt",
      label: "Nợ & Trả góp",
      amount: debtBurden,
      pct: totalExpense > 0 ? (debtBurden / totalExpense) * 100 : 0,
      dotClass: "bg-purple-500",
      barClass: "bg-purple-500",
      textClass: "text-purple-300",
    },
  ];

  // 2. Dữ liệu Nghĩa Vụ Kỳ Này & Sắp Tới Hạn + Runway Sinh Tồn
  const activeFixedTotal = data.breakEven.activeFixedCostsTotal ?? data.fixedCosts.filter((f) => f.isActive).reduce((s, f) => s + f.amount, 0);
  const totalMonthlyObligations = activeFixedTotal + debtBurden;
  const paidMonthlyTotal = data.breakEven.paidMonthlyObligationsTotal ?? 0;
  const paidMonthlyPct = totalMonthlyObligations > 0
    ? Math.min(100, Math.round((paidMonthlyTotal / totalMonthlyObligations) * 100))
    : 100;

  const upcomingItems = [
    ...data.fixedCosts
      .filter((f) => f.isActive && !f.isPaidThisMonth)
      .map((f) => ({
        id: `fixed-${f.id}`,
        name: f.name,
        amount: f.amount,
        dueLabel: "Cố định tháng",
        sortDay: 31,
        dotClass: "bg-amber-400",
      })),
    ...data.installments
      .filter((i) => i.isActive && i.isEffective && !i.isPaidThisMonth)
      .map((i) => ({
        id: `inst-${i.id}`,
        name: `${i.name} (Kỳ ${i.currentPeriod}/${i.totalPeriods})`,
        amount: i.monthlyAmount,
        dueLabel: `Hạn ngày ${i.dueDay}`,
        sortDay: i.dueDay || 31,
        dotClass: "bg-rose-400",
      })),
  ]
    .sort((a, b) => a.sortDay - b.sortDay)
    .slice(0, 4);

  const monthlyBurnRate = fixedCosts + debtBurden;
  const runwayMonths = monthlyBurnRate > 0 ? Math.floor(totalAssets / monthlyBurnRate) : 999;

  const formatM = (num: number) => {
    if (num >= 1e9) return `${(num / 1e9).toFixed(2)}B`;
    if (num >= 1e6) return `${(num / 1e6).toFixed(2)}M`;
    if (num >= 1e3) return `${Math.round(num / 1e3)}k`;
    return `${num} ₫`;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* KHỐI TRÁI (50%): CƠ CẤU CHI PHÍ */}
      <GlassCard
        glow="rose"
        className="!p-5 bg-gradient-to-br from-slate-900/90 via-slate-950/80 to-[#140a10]/90 border-slate-800/80 rounded-2xl flex flex-col justify-between h-full space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-rose-400" />
            Cơ Cấu Chi Phí
          </h4>
          {revenue > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
              {expenseToRevenuePct}% DT
            </span>
          )}
        </div>

        <div className="space-y-3">
          <div className="text-2xl font-black font-mono text-rose-300 tracking-tight">
            {totalExpense > 0 ? `-${formatVND(totalExpense)}` : formatVND(0)}
          </div>

          <div className="w-full h-3.5 bg-slate-900 rounded-lg overflow-hidden border border-slate-800 flex shadow-inner">
            {totalExpense > 0 ? (
              costBreakdown.map((item) =>
                item.pct > 0 ? (
                  <div
                    key={item.key}
                    className={`h-full ${item.barClass} transition-all duration-700`}
                    style={{ width: `${item.pct}%` }}
                    title={`${item.label}: ${formatVND(item.amount)} (${item.pct.toFixed(1)}%)`}
                  />
                ) : null
              )
            ) : (
              <div className="h-full w-full bg-slate-800/60" />
            )}
          </div>
        </div>

        <div className="space-y-2 border-t border-slate-800/60 pt-3">
          {costBreakdown.map((item) => (
            <div key={item.key} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <span className={`w-2.5 h-2.5 rounded-full ${item.dotClass}`} />
                <span className="font-medium">{item.label}</span>
                <span className="font-mono text-[11px] text-slate-400">
                  {item.pct.toFixed(1)}%
                </span>
              </div>
              <span className={`font-mono font-bold ${item.textClass}`}>
                {formatM(item.amount)}
              </span>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* KHỐI PHẢI (50%): NGHĨA VỤ KỲ NÀY & SẮP TỚI HẠN */}
      <GlassCard
        glow="cyan"
        className="!p-5 bg-gradient-to-br from-slate-900/90 via-slate-950/80 to-[#0a1420]/90 border-slate-800/80 rounded-2xl flex flex-col justify-between h-full space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-800/80 pb-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-cyan-400" />
            Nghĩa Vụ Kỳ Này &amp; Sắp Tới Hạn
          </h4>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
              paidMonthlyPct >= 100
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
            }`}
          >
            Đã trả {paidMonthlyPct}%
          </span>
        </div>

        <div className="space-y-3 flex-1">
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5 font-mono">
              <span>Đã thanh toán: {formatM(paidMonthlyTotal)}</span>
              <span>Tổng nghĩa vụ: {formatM(totalMonthlyObligations)}</span>
            </div>
            <div className="w-full h-2.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400 rounded-full transition-all duration-700"
                style={{ width: `${paidMonthlyPct}%` }}
              />
            </div>
          </div>

          {upcomingItems.length > 0 ? (
            <div className="space-y-2 pt-1">
              {upcomingItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${item.dotClass}`} />
                    <span className="text-slate-200 font-medium truncate" title={item.name}>
                      {item.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 font-mono">
                    <span className="text-[10px] text-slate-400">{item.dueLabel}</span>
                    <span className="font-bold text-amber-300">{formatVND(item.amount)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 py-5 px-3 rounded-xl bg-emerald-500/5 border border-emerald-500/20 text-xs text-emerald-300 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Đã hoàn thành toàn bộ khoản cố định &amp; trả góp kỳ này</span>
            </div>
          )}
        </div>

        <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between text-xs text-emerald-300">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Runway Sinh Tồn:</span>
            <strong className="font-mono font-bold">
              {runwayMonths > 120 ? "> 10 Năm" : `${runwayMonths} Tháng`}
            </strong>
          </span>
          {onOpenObligations && (
            <button
              type="button"
              onClick={onOpenObligations}
              className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span>Xem chi tiết</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </GlassCard>
    </div>
  );
};
