import React from "react";
import { useNavigate } from "react-router-dom";
import { GlassCard } from "@/shared/components/GlassCard";
import { formatNumber, formatVND } from "@/shared/utils";
import { NetWorthMetrics, BreakEvenMetrics, DailyBreakEvenPoint } from "../types";

interface Props {
  metrics: NetWorthMetrics;
  breakEven: BreakEvenMetrics;
  chartData?: DailyBreakEvenPoint[];
}

function buildSparklinePaths(values: number[], width = 120, height = 28) {
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length < 2) {
    const midY = Math.round(height / 2);
    return {
      line: `M 0 ${midY} L ${width} ${midY}`,
      area: `M 0 ${midY} L ${width} ${midY} L ${width} ${height} L 0 ${height} Z`,
    };
  }
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min || 1;
  const padY = 3;
  const usableH = height - padY * 2;
  const points = clean.map((val, idx) => {
    const x = (idx / (clean.length - 1)) * width;
    const y = height - padY - ((val - min) / span) * usableH;
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  const line = `M ${points.join(" L ")}`;
  return {
    line,
    area: `${line} L ${width} ${height} L 0 ${height} Z`,
  };
}

export const NetWorthCards: React.FC<Props> = ({ metrics, breakEven, chartData = [] }) => {
  const navigate = useNavigate();
  const isNetPositive = metrics.netWorth >= 0;
  const isProfitPositive = breakEven.netProfit >= 0;
  const debtRatioNum = metrics.totalAssets > 0
    ? (metrics.totalLiabilities / metrics.totalAssets) * 100
    : (metrics.totalLiabilities > 0 ? 100 : 0);
  const debtRatio = debtRatioNum.toFixed(2);
  const debtBadge = (metrics.totalAssets <= 0 && metrics.totalLiabilities > 0) || debtRatioNum > 80
    ? { label: `Rủi ro cao (${debtRatio}%)`, className: "bg-rose-500/15 text-rose-300 border-rose-500/30" }
    : debtRatioNum >= 50
    ? { label: `Cảnh báo (${debtRatio}%)`, className: "bg-amber-500/15 text-amber-300 border-amber-500/30" }
    : { label: `An toàn (${debtRatio}%)`, className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" };

  const observedPoints = chartData.filter((p) => !p.isFuture);
  const rollingSpark = buildSparklinePaths(observedPoints.map((p) => p.dayNetWorth ?? p.rollingBalance));
  const profitSpark = buildSparklinePaths(observedPoints.map((p) => p.cumulativeProfit));
  let cumRev = 0;
  const revenueSpark = buildSparklinePaths(observedPoints.map((p) => { cumRev += p.dailyRevenue || 0; return cumRev; }));
  const deficitSpark = buildSparklinePaths(observedPoints.map((p) => p.cumulativeDeficit));

  const dailyRevenueSpark = buildSparklinePaths(observedPoints.map((p) => p.dailyRevenue || 0));
  const ordersSpark = buildSparklinePaths(observedPoints.map((p) => p.ordersCount || 0));
  const canceledSpark = buildSparklinePaths(observedPoints.map((p) => p.canceledCount || 0));
  const refundSpark = buildSparklinePaths(observedPoints.map((p) => p.dailyRefund || 0));

  const shopRevenue = breakEven.shopRevenue || 0;
  const shopOrdersCount = breakEven.shopOrdersCount || 0;
  const canceledOrdersCount = breakEven.shopCanceledOrdersCount || 0;
  const shopRefunds = breakEven.shopRefunds || 0;
  const totalOrdersWithCanceled = shopOrdersCount + canceledOrdersCount;
  const cancelRate = totalOrdersWithCanceled > 0
    ? ((canceledOrdersCount / totalOrdersWithCanceled) * 100).toFixed(1)
    : "0.0";
  const refundRate = shopRevenue > 0
    ? ((shopRefunds / shopRevenue) * 100).toFixed(1)
    : "0.0";

  return (
    <div className="space-y-4">
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Tóm tắt tài sản ròng và sức khỏe tài chính">
      {/* 1. Tài Sản Ròng */}
      <GlassCard
        glow={isNetPositive ? "emerald" : "rose"}
        className={`group relative overflow-hidden !p-4.5 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl ${
          isNetPositive ? "hover:shadow-emerald-500/10" : "hover:shadow-rose-500/10"
        } border-slate-800/80 bg-gradient-to-br from-slate-900/90 via-slate-950/80 to-black/90 backdrop-blur-3xl rounded-2xl flex flex-col justify-between`}
      >
        <div
          className={`absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r ${
            isNetPositive ? "from-emerald-500 via-teal-400 to-cyan-500" : "from-rose-500 to-amber-500"
          } opacity-80 group-hover:opacity-100 transition-opacity`}
        />
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Tài Sản Ròng (Shop)
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono border ${
                isNetPositive
                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                  : "bg-rose-500/20 text-rose-300 border-rose-500/30"
              }`}
            >
              {isNetPositive ? "Thặng dư" : "Âm vốn"}
            </span>
          </div>
          <div
            className={`text-2xl font-black font-mono tracking-tight my-1 ${
              isNetPositive ? "text-emerald-300" : "text-rose-300"
            }`}
          >
            {formatVND(metrics.netWorth)}
          </div>
        </div>

        {/* Mini Sparkline Chart (Real Daily Trajectory) */}
        <div className="h-8 w-full mt-1.5 opacity-85 group-hover:opacity-100 transition-opacity">
          <svg viewBox="0 0 120 28" className="w-full h-full overflow-visible">
            <path d={rollingSpark.line} fill="none" stroke={isNetPositive ? "#10b981" : "#f43f5e"} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d={rollingSpark.area} fill={isNetPositive ? "rgba(16, 185, 129, 0.15)" : "rgba(244, 63, 94, 0.15)"} />
          </svg>
        </div>
      </GlassCard>

      {/* 2. Lợi Nhuận Ròng (Net Profit) */}
      <GlassCard
        glow={isProfitPositive ? "emerald" : "rose"}
        className={`group relative overflow-hidden !p-4.5 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl ${
          isProfitPositive ? "hover:shadow-emerald-500/10" : "hover:shadow-rose-500/10"
        } border-slate-800/80 bg-gradient-to-br from-slate-900/90 via-slate-950/80 to-black/90 backdrop-blur-3xl rounded-2xl flex flex-col justify-between`}
      >
        <div
          className={`absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r ${
            isProfitPositive ? "from-emerald-500 via-teal-400 to-cyan-500" : "from-rose-500 to-amber-500"
          } opacity-80 group-hover:opacity-100 transition-opacity`}
        />
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Lợi Nhuận Ròng (Net Profit)
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono border ${
                isProfitPositive
                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                  : "bg-rose-500/20 text-rose-300 border-rose-500/30"
              }`}
            >
              {Math.round(breakEven.breakEvenPercent)}%
            </span>
          </div>
          <div
            className={`text-2xl font-black font-mono tracking-tight my-1 ${
              isProfitPositive ? "text-emerald-300" : "text-rose-300"
            }`}
          >
            {formatVND(breakEven.netProfit)}
          </div>
        </div>

        {/* Mini Sparkline Chart (Real Cumulative Profit) */}
        <div className="h-8 w-full mt-1.5 opacity-85 group-hover:opacity-100 transition-opacity">
          <svg viewBox="0 0 120 28" className="w-full h-full overflow-visible">
            <path d={profitSpark.line} fill="none" stroke={isProfitPositive ? "#10b981" : "#f43f5e"} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d={profitSpark.area} fill={isProfitPositive ? "rgba(16, 185, 129, 0.15)" : "rgba(244, 63, 94, 0.15)"} />
          </svg>
        </div>
      </GlassCard>

      {/* 3. Tổng Tài Sản Tích Lũy */}
      <GlassCard
        glow="cyan"
        className="group relative overflow-hidden !p-4.5 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-cyan-500/10 border-slate-800/80 bg-gradient-to-br from-slate-900/90 via-slate-950/80 to-black/90 backdrop-blur-3xl rounded-2xl flex flex-col justify-between"
      >
        <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-cyan-500 to-blue-500 opacity-80 group-hover:opacity-100 transition-opacity" />
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Tổng Tài Sản Shop
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
              Khả dụng
            </span>
          </div>
          <div className="text-2xl font-black font-mono text-white tracking-tight my-1">
            {formatVND(metrics.totalAssets)}
          </div>
        </div>

        {/* Mini Sparkline Chart (Real Cumulative Revenue) */}
        <div className="h-8 w-full mt-1.5 opacity-85 group-hover:opacity-100 transition-opacity">
          <svg viewBox="0 0 120 28" className="w-full h-full overflow-visible">
            <path d={revenueSpark.line} fill="none" stroke="#22d3ee" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d={revenueSpark.area} fill="rgba(34, 211, 238, 0.15)" />
          </svg>
        </div>
      </GlassCard>

      {/* 4. Tổng Nghĩa Vụ Nợ */}
      <GlassCard
        glow="rose"
        className="group relative overflow-hidden !p-4.5 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-rose-500/10 border-slate-800/80 bg-gradient-to-br from-slate-900/90 via-slate-950/80 to-black/90 backdrop-blur-3xl rounded-2xl flex flex-col justify-between"
      >
        <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-rose-500 to-pink-500 opacity-80 group-hover:opacity-100 transition-opacity" />
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Tổng Nghĩa Vụ Nợ Shop
            </span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono border ${debtBadge.className}`}>
              {debtBadge.label}
            </span>
          </div>
          <div className="text-2xl font-black font-mono text-rose-300 tracking-tight my-1">
            {formatVND(metrics.totalLiabilities)}
          </div>
        </div>

        {/* Mini Sparkline Chart (Real Cumulative Deficit) */}
        <div className="h-8 w-full mt-1.5 opacity-85 group-hover:opacity-100 transition-opacity">
          <svg viewBox="0 0 120 28" className="w-full h-full overflow-visible">
            <path d={deficitSpark.line} fill="none" stroke="#fb7185" strokeWidth="2" strokeDasharray="3 3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </GlassCard>
    </section>

    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Tóm tắt vận hành bán hàng và đơn hàng">
      {/* 5. Doanh Thu Bán Hàng */}
      <GlassCard
        glow="cyan"
        className="group relative overflow-hidden !p-4.5 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-cyan-500/10 border-slate-800/80 bg-gradient-to-br from-slate-900/90 via-slate-950/80 to-black/90 backdrop-blur-3xl rounded-2xl flex flex-col justify-between"
      >
        <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 opacity-80 group-hover:opacity-100 transition-opacity" />
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Doanh Thu Bán Hàng
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
              Thực nhận
            </span>
          </div>
          <div className="text-2xl font-black font-mono text-cyan-300 tracking-tight my-1">
            {formatVND(shopRevenue)}
          </div>
        </div>

        <div className="h-8 w-full mt-1.5 opacity-85 group-hover:opacity-100 transition-opacity">
          <svg viewBox="0 0 120 28" className="w-full h-full overflow-visible">
            <path d={dailyRevenueSpark.line} fill="none" stroke="#22d3ee" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d={dailyRevenueSpark.area} fill="rgba(34, 211, 238, 0.15)" />
          </svg>
        </div>
      </GlassCard>

      {/* 6. Tổng Đơn Hàng */}
      <GlassCard
        glow="emerald"
        onClick={() => navigate("/orders")}
        className="group relative overflow-hidden !p-4.5 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-emerald-500/10 border-slate-800/80 bg-gradient-to-br from-slate-900/90 via-slate-950/80 to-black/90 backdrop-blur-3xl rounded-2xl flex flex-col justify-between cursor-pointer"
      >
        <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-500 opacity-80 group-hover:opacity-100 transition-opacity" />
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Tổng Đơn Hàng
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 group-hover:bg-emerald-500/30 transition-colors">
              Xem đơn →
            </span>
          </div>
          <div className="text-2xl font-black font-mono text-emerald-300 tracking-tight my-1">
            {formatNumber(shopOrdersCount)} đơn
          </div>
        </div>

        <div className="h-8 w-full mt-1.5 opacity-85 group-hover:opacity-100 transition-opacity">
          <svg viewBox="0 0 120 28" className="w-full h-full overflow-visible">
            <path d={ordersSpark.line} fill="none" stroke="#10b981" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d={ordersSpark.area} fill="rgba(16, 185, 129, 0.15)" />
          </svg>
        </div>
      </GlassCard>

      {/* 7. Đơn Hủy */}
      <GlassCard
        glow="rose"
        className="group relative overflow-hidden !p-4.5 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-rose-500/10 border-slate-800/80 bg-gradient-to-br from-slate-900/90 via-slate-950/80 to-black/90 backdrop-blur-3xl rounded-2xl flex flex-col justify-between"
      >
        <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-rose-500 to-pink-500 opacity-80 group-hover:opacity-100 transition-opacity" />
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Đơn Hủy
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-rose-500/20 text-rose-300 border border-rose-500/30">
              {cancelRate}%
            </span>
          </div>
          <div className="text-2xl font-black font-mono text-rose-300 tracking-tight my-1">
            {formatNumber(canceledOrdersCount)} đơn
          </div>
        </div>

        <div className="h-8 w-full mt-1.5 opacity-85 group-hover:opacity-100 transition-opacity">
          <svg viewBox="0 0 120 28" className="w-full h-full overflow-visible">
            <path d={canceledSpark.line} fill="none" stroke="#f43f5e" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d={canceledSpark.area} fill="rgba(244, 63, 94, 0.15)" />
          </svg>
        </div>
      </GlassCard>

      {/* 8. Hoàn Tiền */}
      <GlassCard
        glow="amber"
        className="group relative overflow-hidden !p-4.5 transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-amber-500/10 border-slate-800/80 bg-gradient-to-br from-slate-900/90 via-slate-950/80 to-black/90 backdrop-blur-3xl rounded-2xl flex flex-col justify-between"
      >
        <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-amber-500 to-orange-500 opacity-80 group-hover:opacity-100 transition-opacity" />
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Hoàn Tiền
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-amber-500/20 text-amber-300 border border-amber-500/30">
              {refundRate}% DT
            </span>
          </div>
          <div className="text-2xl font-black font-mono text-amber-300 tracking-tight my-1">
            {formatVND(shopRefunds)}
          </div>
        </div>

        <div className="h-8 w-full mt-1.5 opacity-85 group-hover:opacity-100 transition-opacity">
          <svg viewBox="0 0 120 28" className="w-full h-full overflow-visible">
            <path d={refundSpark.line} fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d={refundSpark.area} fill="rgba(245, 158, 11, 0.15)" />
          </svg>
        </div>
      </GlassCard>
    </section>
    </div>
  );
};
