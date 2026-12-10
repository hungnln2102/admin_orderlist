import React from "react";
import { GlassCard } from "@/shared/components/GlassCard";
import { formatVND } from "@/shared/utils";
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
  const isNetPositive = metrics.netWorth >= 0;
  const isProfitPositive = breakEven.netProfit >= 0;
  const debtRatio = metrics.totalAssets > 0 
    ? ((metrics.totalLiabilities / metrics.totalAssets) * 100).toFixed(2)
    : "0.00";

  const observedPoints = chartData.filter((p) => !p.isFuture);
  const rollingSpark = buildSparklinePaths(observedPoints.map((p) => p.rollingBalance));
  const profitSpark = buildSparklinePaths(observedPoints.map((p) => p.cumulativeProfit));
  let cumRev = 0;
  const revenueSpark = buildSparklinePaths(observedPoints.map((p) => { cumRev += p.dailyRevenue || 0; return cumRev; }));
  const deficitSpark = buildSparklinePaths(observedPoints.map((p) => p.cumulativeDeficit));

  return (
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
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              An toàn ({debtRatio}%)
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
  );
};
