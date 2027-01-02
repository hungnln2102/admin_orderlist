import React from "react";
import { useNavigate } from "react-router-dom";
import {
  Banknote,
  CreditCard,
  Landmark,
  RotateCcw,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Wallet,
  XCircle,
} from "lucide-react";
import { GlassCard } from "@/shared/components/GlassCard";
import { formatNumber, formatVND } from "@/shared/utils";
import { NetWorthMetrics, BreakEvenMetrics, DailyBreakEvenPoint } from "../types";

interface Props {
  metrics: NetWorthMetrics;
  breakEven: BreakEvenMetrics;
  chartData?: DailyBreakEvenPoint[];
}

function buildSparklinePaths(values: number[], width = 240, height = 44) {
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
  const padY = 4;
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

const SparklineSvg: React.FC<{
  id: string;
  spark: { line: string; area: string };
  stroke: string;
  fill?: boolean;
  dashed?: boolean;
}> = ({ id, spark, stroke, fill = true, dashed = false }) => (
  <div className="h-11 w-full mt-2 opacity-90 group-hover:opacity-100 transition-opacity">
    <svg
      viewBox="0 0 240 44"
      preserveAspectRatio="none"
      className="w-full h-full overflow-visible block"
    >
      {fill && (
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0.01" />
          </linearGradient>
        </defs>
      )}
      {fill && <path d={spark.area} fill={`url(#${id})`} />}
      <path
        d={spark.line}
        fill="none"
        stroke={stroke}
        strokeWidth="2"
        strokeDasharray={dashed ? "4 4" : undefined}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  </div>
);

export const NetWorthCards: React.FC<Props> = ({ metrics, breakEven, chartData = [] }) => {
  const navigate = useNavigate();
  const isNetPositive = metrics.netWorth >= 0;
  const isProfitPositive = breakEven.netProfit >= 0;
  const debtRatioNum = metrics.totalAssets > 0
    ? (metrics.totalLiabilities / metrics.totalAssets) * 100
    : (metrics.totalLiabilities > 0 ? 100 : 0);
  const debtRatioLabel = debtRatioNum > 200
    ? `${(debtRatioNum / 100).toFixed(1)}x`
    : `${debtRatioNum.toFixed(1)}%`;
  const debtBadge = (metrics.totalAssets <= 0 && metrics.totalLiabilities > 0) || debtRatioNum > 80
    ? { label: `Rủi ro cao (${debtRatioLabel})`, className: "bg-rose-500/15 text-rose-300 border-rose-500/30" }
    : debtRatioNum >= 50
    ? { label: `Cảnh báo (${debtRatioLabel})`, className: "bg-amber-500/15 text-amber-300 border-amber-500/30" }
    : { label: `An toàn (${debtRatioLabel})`, className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" };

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
        {/* 1. Tổng Tài Sản Shop */}
        <GlassCard
          glow="cyan"
          className="group !p-4 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="icon-3d-pedestal icon-3d-sky w-8 h-8 rounded-xl shrink-0">
                  <Wallet className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
                  Tổng Tài Sản Shop
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-sky-500/15 text-sky-300 border border-sky-500/30 shrink-0">
                Khả dụng
              </span>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-white tracking-tight my-1">
              {formatVND(metrics.totalAssets)}
            </div>
          </div>

          <SparklineSvg
            id="nw-spark-assets"
            spark={revenueSpark}
            stroke="#38bdf8"
          />
        </GlassCard>

        {/* 2. Tổng Nghĩa Vụ Nợ */}
        <GlassCard
          glow="rose"
          className="group !p-4 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="icon-3d-pedestal icon-3d-rose w-8 h-8 rounded-xl shrink-0">
                  <CreditCard className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
                  Tổng Nghĩa Vụ Nợ
                </span>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono tabular-nums border shrink-0 ${debtBadge.className}`}>
                {debtBadge.label}
              </span>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-rose-300 tracking-tight my-1">
              {formatVND(metrics.totalLiabilities)}
            </div>
          </div>

          <SparklineSvg
            id="nw-spark-debt"
            spark={deficitSpark}
            stroke="#fb7185"
            fill={false}
            dashed
          />
        </GlassCard>

        {/* 3. Tài Sản Ròng (Shop) */}
        <GlassCard
          glow={isNetPositive ? "emerald" : "rose"}
          className="group !p-4 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className={`icon-3d-pedestal w-8 h-8 rounded-xl shrink-0 ${isNetPositive ? "icon-3d-emerald" : "icon-3d-rose"}`}>
                  <Landmark className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
                  Tài Sản Ròng (Shop)
                </span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono border shrink-0 ${
                  isNetPositive
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-rose-500/15 text-rose-300 border-rose-500/30"
                }`}
              >
                {isNetPositive ? "Thặng dư" : "Âm vốn"}
              </span>
            </div>
            <div
              className={`text-2xl font-black font-mono tabular-nums tracking-tight my-1 ${
                isNetPositive ? "text-emerald-300" : "text-rose-300"
              }`}
            >
              {formatVND(metrics.netWorth)}
            </div>
          </div>

          <SparklineSvg
            id="nw-spark-rolling"
            spark={rollingSpark}
            stroke={isNetPositive ? "#10b981" : "#f43f5e"}
          />
        </GlassCard>

        {/* 4. Lợi Nhuận Ròng (Kỳ này) */}
        <GlassCard
          glow={isProfitPositive ? "emerald" : "rose"}
          className="group !p-4 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className={`icon-3d-pedestal w-8 h-8 rounded-xl shrink-0 ${isProfitPositive ? "icon-3d-emerald" : "icon-3d-rose"}`}>
                  {isProfitPositive ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                </div>
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
                  Lợi Nhuận Ròng (Kỳ này)
                </span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono tabular-nums border shrink-0 ${
                  isProfitPositive
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-rose-500/15 text-rose-300 border-rose-500/30"
                }`}
              >
                {Math.round(breakEven.breakEvenPercent)}%
              </span>
            </div>
            <div
              className={`text-2xl font-black font-mono tabular-nums tracking-tight my-1 ${
                isProfitPositive ? "text-emerald-300" : "text-rose-300"
              }`}
            >
              {formatVND(breakEven.netProfit)}
            </div>
          </div>

          <SparklineSvg
            id="nw-spark-profit"
            spark={profitSpark}
            stroke={isProfitPositive ? "#10b981" : "#f43f5e"}
          />
        </GlassCard>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Tóm tắt vận hành bán hàng và đơn hàng">
        {/* 5. Doanh Thu Bán Hàng */}
        <GlassCard
          glow="cyan"
          className="group !p-4 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="icon-3d-pedestal icon-3d-sky w-8 h-8 rounded-xl shrink-0">
                  <Banknote className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
                  Doanh Thu Bán Hàng
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-sky-500/15 text-sky-300 border border-sky-500/30 shrink-0">
                Thực nhận
              </span>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-sky-300 tracking-tight my-1">
              {formatVND(shopRevenue)}
            </div>
          </div>

          <SparklineSvg
            id="nw-spark-daily-rev"
            spark={dailyRevenueSpark}
            stroke="#38bdf8"
          />
        </GlassCard>

        {/* 6. Tổng Đơn Hàng */}
        <GlassCard
          glow="emerald"
          onClick={() => navigate("/orders")}
          className="group !p-4 flex flex-col justify-between cursor-pointer"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="icon-3d-pedestal icon-3d-emerald w-8 h-8 rounded-xl shrink-0">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
                  Tổng Đơn Hàng
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 group-hover:bg-emerald-500/25 transition-colors shrink-0">
                Xem đơn →
              </span>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-emerald-300 tracking-tight my-1">
              {formatNumber(shopOrdersCount)} đơn
            </div>
          </div>

          <SparklineSvg
            id="nw-spark-orders"
            spark={ordersSpark}
            stroke="#10b981"
          />
        </GlassCard>

        {/* 7. Đơn Hủy */}
        <GlassCard
          glow="rose"
          className="group !p-4 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="icon-3d-pedestal icon-3d-rose w-8 h-8 rounded-xl shrink-0">
                  <XCircle className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
                  Đơn Hủy
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono tabular-nums bg-rose-500/15 text-rose-300 border border-rose-500/30 shrink-0">
                {cancelRate}%
              </span>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-rose-300 tracking-tight my-1">
              {formatNumber(canceledOrdersCount)} đơn
            </div>
          </div>

          <SparklineSvg
            id="nw-spark-canceled"
            spark={canceledSpark}
            stroke="#f43f5e"
          />
        </GlassCard>

        {/* 8. Hoàn Tiền */}
        <GlassCard
          glow="amber"
          className="group !p-4 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="icon-3d-pedestal icon-3d-amber w-8 h-8 rounded-xl shrink-0">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-bold text-slate-300 uppercase tracking-wider truncate">
                  Hoàn Tiền
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono tabular-nums bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                {refundRate}% DT
              </span>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-amber-300 tracking-tight my-1">
              {formatVND(shopRefunds)}
            </div>
          </div>

          <SparklineSvg
            id="nw-spark-refund"
            spark={refundSpark}
            stroke="#f59e0b"
          />
        </GlassCard>
      </section>
    </div>
  );
};
