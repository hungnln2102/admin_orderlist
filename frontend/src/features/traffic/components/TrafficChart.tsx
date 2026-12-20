import React, { useMemo, useState } from "react";
import { ArrowRight, BarChart3, Share2 } from "lucide-react";
import { GlassCard } from "@/shared/components/GlassCard";
import { DailyTrafficItem, TrafficApiResponse } from "../types";

interface TrafficChartProps {
  data: TrafficApiResponse | null;
  days: number;
  loading?: boolean;
  onOpenSourcesTab?: () => void;
}

type SeriesKey = "pageviews" | "visitors" | "sessions";

const SERIES_META: Record<
  SeriesKey,
  { label: string; shortLabel: string; stroke: string; dotClass: string; textClass: string; gradId: string }
> = {
  pageviews: {
    label: "Lượt Xem (Pageviews)",
    shortLabel: "Lượt xem trang",
    stroke: "#818cf8",
    dotClass: "bg-indigo-400 shadow-indigo-500/50",
    textClass: "text-indigo-300",
    gradId: "trafficPvGrad",
  },
  visitors: {
    label: "Khách Truy Cập (Visitors)",
    shortLabel: "Khách truy cập",
    stroke: "#38bdf8",
    dotClass: "bg-sky-400 shadow-sky-400/50",
    textClass: "text-sky-300",
    gradId: "trafficVisGrad",
  },
  sessions: {
    label: "Số Phiên (Sessions)",
    shortLabel: "Số phiên",
    stroke: "#34d399",
    dotClass: "bg-emerald-400 shadow-emerald-400/50",
    textClass: "text-emerald-300",
    gradId: "trafficSessGrad",
  },
};

function getBezierPath(pts: { x: number; y: number }[]) {
  if (!pts.length) return "";
  if (pts.length === 1) return `M ${pts[0].x},${pts[0].y}`;
  let path = `M ${pts[0].x},${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cpX = (p0.x + p1.x) / 2;
    path += ` C ${cpX},${p0.y} ${cpX},${p1.y} ${p1.x},${p1.y}`;
  }
  return path;
}

export const TrafficChart: React.FC<TrafficChartProps> = ({
  data,
  days,
  loading = false,
  onOpenSourcesTab,
}) => {
  const [hoveredChartIdx, setHoveredChartIdx] = useState<number | null>(null);
  const [visibleSeries, setVisibleSeries] = useState<Record<SeriesKey, boolean>>({
    pageviews: true,
    visitors: true,
    sessions: false,
  });

  const chartPoints: DailyTrafficItem[] = data?.trafficData ?? [];

  const toggleSeries = (key: SeriesKey) => {
    setVisibleSeries((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.pageviews && !next.visitors && !next.sessions) {
        return prev;
      }
      return next;
    });
  };

  const maxVal = useMemo(() => {
    if (!chartPoints.length) return 5;
    let peak = 0;
    for (const pt of chartPoints) {
      if (visibleSeries.pageviews) peak = Math.max(peak, pt.pageviews);
      if (visibleSeries.visitors) peak = Math.max(peak, pt.visitors);
      if (visibleSeries.sessions) peak = Math.max(peak, pt.sessions);
    }
    return peak > 0 ? Math.max(5, Math.ceil(peak * 1.2)) : 5;
  }, [chartPoints, visibleSeries]);

  const svgWidth = 1000;
  const svgHeight = 260;
  const paddingX = 44;
  const paddingTop = 20;
  const paddingBottom = 38;
  const usableW = svgWidth - paddingX * 2;
  const usableH = svgHeight - paddingTop - paddingBottom;
  const baselineY = paddingTop + usableH;

  const getPtX = (idx: number) => {
    if (chartPoints.length <= 1) return svgWidth / 2;
    return paddingX + (idx / (chartPoints.length - 1)) * usableW;
  };

  const getPtY = (val: number) => paddingTop + usableH - (val / maxVal) * usableH;

  const seriesPaths = useMemo(() => {
    const build = (key: SeriesKey) => {
      const pts = chartPoints.map((d, i) => ({ x: getPtX(i), y: getPtY(d[key]) }));
      const line = getBezierPath(pts);
      const area = pts.length
        ? `${line} L ${pts[pts.length - 1].x},${baselineY} L ${pts[0].x},${baselineY} Z`
        : "";
      return { pts, line, area };
    };
    return {
      pageviews: build("pageviews"),
      visitors: build("visitors"),
      sessions: build("sessions"),
    };
  }, [chartPoints, maxVal]);

  const topSources = (data?.sourceData ?? []).slice(0, 6);
  const newItem = data?.newVsReturning?.[0];
  const returningItem = data?.newVsReturning?.[1];
  const hasCustomerMix = Boolean(
    newItem &&
      returningItem &&
      (newItem.value > 0 || returningItem.value > 0 || newItem.share > 0 || returningItem.share > 0)
  );
  const newShare = newItem?.share ?? 0;
  const returningShare = returningItem?.share ?? 0;

  const hoveredPoint = hoveredChartIdx !== null ? chartPoints[hoveredChartIdx] : undefined;
  const tooltipAlignRight = hoveredChartIdx !== null && chartPoints.length > 0 && hoveredChartIdx / Math.max(1, chartPoints.length - 1) > 0.72;
  const tooltipAlignLeft = hoveredChartIdx !== null && chartPoints.length > 0 && hoveredChartIdx / Math.max(1, chartPoints.length - 1) < 0.22;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      {/* Biểu đồ 1: Lưu Lượng Theo Thời Gian */}
      <GlassCard className="flex flex-col justify-between !p-5 hover:!transform-none lg:col-span-2">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <span>Biến Động Lưu Lượng Theo Thời Gian</span>
              <span className="rounded-md border border-slate-800 bg-slate-900/80 px-2 py-0.5 font-mono text-[11px] font-normal text-slate-400">
                {days === 1 ? "24 mốc giờ" : `${chartPoints.length} mốc ngày`}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Bấm vào chú thích bên phải để bật/tắt từng chỉ số trên biểu đồ
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-medium" role="group" aria-label="Bật tắt chuỗi dữ liệu biểu đồ">
            {(["pageviews", "visitors", "sessions"] as SeriesKey[]).map((key) => {
              const meta = SERIES_META[key];
              const active = visibleSeries[key];
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleSeries(key)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                    active
                      ? "border-slate-700 bg-slate-900/90 text-slate-100 shadow-sm"
                      : "border-slate-800/70 bg-slate-950/50 text-slate-500 opacity-70 hover:opacity-100"
                  }`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full shadow-sm ${active ? meta.dotClass : "bg-slate-600"}`} />
                  <span className={active ? meta.textClass : "text-slate-400"}>{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="relative h-[260px] w-full select-none">
          {loading && chartPoints.length === 0 ? (
            <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-xl border border-slate-800/60 bg-slate-950/40 p-5">
              <div className="shimmer-bg absolute inset-0" />
              {[0, 1, 2, 3].map((row) => (
                <div key={row} className="h-px w-full bg-slate-800/70" />
              ))}
              <div className="flex justify-between pt-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-2.5 w-10 rounded bg-slate-800" />
                ))}
              </div>
            </div>
          ) : chartPoints.length > 0 ? (
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className={`h-full w-full overflow-visible transition-opacity duration-200 ${loading ? "opacity-60" : "opacity-100"}`}
              onMouseLeave={() => setHoveredChartIdx(null)}
            >
              <defs>
                <linearGradient id="trafficPvGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6366f1" stopOpacity="0.42" />
                  <stop offset="100%" stopColor="#6366f1" stopOpacity="0.0" />
                </linearGradient>
                <linearGradient id="trafficVisGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.38" />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.0" />
                </linearGradient>
                <linearGradient id="trafficSessGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#34d399" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#34d399" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
                const y = paddingTop + usableH * (1 - pct);
                const val = Math.round(maxVal * pct);
                return (
                  <g key={idx}>
                    <line
                      x1={paddingX}
                      y1={y}
                      x2={svgWidth - paddingX}
                      y2={y}
                      stroke="rgba(255,255,255,0.06)"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={paddingX - 10}
                      y={y + 4}
                      fill="#64748b"
                      fontSize="10"
                      textAnchor="end"
                      className="font-mono tabular-nums"
                    >
                      {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                    </text>
                  </g>
                );
              })}

              {visibleSeries.pageviews && seriesPaths.pageviews.area && (
                <path d={seriesPaths.pageviews.area} fill="url(#trafficPvGrad)" />
              )}
              {visibleSeries.visitors && seriesPaths.visitors.area && (
                <path d={seriesPaths.visitors.area} fill="url(#trafficVisGrad)" />
              )}
              {visibleSeries.sessions && seriesPaths.sessions.area && (
                <path d={seriesPaths.sessions.area} fill="url(#trafficSessGrad)" />
              )}

              {visibleSeries.pageviews && seriesPaths.pageviews.line && (
                <path
                  d={seriesPaths.pageviews.line}
                  fill="none"
                  stroke="#818cf8"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              )}
              {visibleSeries.visitors && seriesPaths.visitors.line && (
                <path
                  d={seriesPaths.visitors.line}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              )}
              {visibleSeries.sessions && seriesPaths.sessions.line && (
                <path
                  d={seriesPaths.sessions.line}
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="2.2"
                  strokeDasharray="6 3"
                  strokeLinecap="round"
                />
              )}

              {chartPoints.map((pt, i) => {
                const step = Math.max(1, Math.floor(chartPoints.length / 8));
                const isVisible = i % step === 0 || i === chartPoints.length - 1;
                if (!isVisible) return null;
                return (
                  <text
                    key={i}
                    x={getPtX(i)}
                    y={svgHeight - 10}
                    fill="#64748b"
                    fontSize="11"
                    textAnchor="middle"
                    className="font-mono"
                  >
                    {pt.date}
                  </text>
                );
              })}

              {chartPoints.map((pt, i) => {
                const pX = getPtX(i);
                const isHovered = hoveredChartIdx === i;
                const hitW = chartPoints.length > 1 ? usableW / chartPoints.length : usableW;
                return (
                  <g
                    key={i}
                    className="cursor-pointer outline-none"
                    tabIndex={0}
                    aria-label={`${pt.date}: ${pt.pageviews} lượt xem, ${pt.visitors} khách`}
                    onMouseEnter={() => setHoveredChartIdx(i)}
                    onFocus={() => setHoveredChartIdx(i)}
                    onBlur={() => setHoveredChartIdx((curr) => (curr === i ? null : curr))}
                  >
                    <rect
                      x={pX - hitW / 2}
                      y={paddingTop}
                      width={hitW}
                      height={usableH}
                      fill="transparent"
                    />
                    {isHovered && (
                      <>
                        <line
                          x1={pX}
                          y1={paddingTop}
                          x2={pX}
                          y2={baselineY}
                          stroke="#38bdf8"
                          strokeWidth="1"
                          strokeDasharray="3 3"
                          opacity="0.7"
                        />
                        {visibleSeries.pageviews && (
                          <circle cx={pX} cy={getPtY(pt.pageviews)} r="5" fill="#818cf8" stroke="#ffffff" strokeWidth="2" />
                        )}
                        {visibleSeries.visitors && (
                          <circle cx={pX} cy={getPtY(pt.visitors)} r="5" fill="#38bdf8" stroke="#ffffff" strokeWidth="2" />
                        )}
                        {visibleSeries.sessions && (
                          <circle cx={pX} cy={getPtY(pt.sessions)} r="5" fill="#34d399" stroke="#ffffff" strokeWidth="2" />
                        )}
                      </>
                    )}
                  </g>
                );
              })}
            </svg>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-800/80 bg-slate-950/30 text-sm text-slate-500">
              <BarChart3 className="h-8 w-8 text-slate-600" aria-hidden="true" />
              <span>Chưa phát sinh lượt truy cập trong khoảng thời gian này</span>
            </div>
          )}

          {hoveredPoint && hoveredChartIdx !== null && (
            <div
              className="pointer-events-none absolute top-3 z-30 min-w-[210px] space-y-1.5 rounded-xl border border-slate-700/80 bg-slate-900/95 p-3 text-xs shadow-2xl backdrop-blur-xl transition-all duration-150"
              style={{
                left: `${(getPtX(hoveredChartIdx) / svgWidth) * 100}%`,
                transform: tooltipAlignRight
                  ? "translateX(-100%)"
                  : tooltipAlignLeft
                  ? "translateX(0%)"
                  : "translateX(-50%)",
              }}
            >
              <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-1 font-mono font-bold text-white">
                <span>{days === 1 ? `Giờ ${hoveredPoint.date}` : `Ngày ${hoveredPoint.date}`}</span>
                <span className="font-sans text-[10px] font-medium text-slate-400">
                  {hoveredPoint.sessions.toLocaleString("vi-VN")} phiên
                </span>
              </div>
              {visibleSeries.pageviews && (
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium text-indigo-300">Lượt xem trang:</span>
                  <span className="font-mono font-bold tabular-nums text-white">
                    {hoveredPoint.pageviews.toLocaleString("vi-VN")}
                  </span>
                </div>
              )}
              {visibleSeries.visitors && (
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium text-sky-300">Khách truy cập:</span>
                  <span className="font-mono font-bold tabular-nums text-white">
                    {hoveredPoint.visitors.toLocaleString("vi-VN")}
                  </span>
                </div>
              )}
              {visibleSeries.sessions && (
                <div className="flex items-center justify-between gap-4">
                  <span className="font-medium text-emerald-300">Số phiên:</span>
                  <span className="font-mono font-bold tabular-nums text-white">
                    {hoveredPoint.sessions.toLocaleString("vi-VN")}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-4 border-t border-slate-800/80 pt-1 text-[11px] text-slate-400">
                <span>Thoát: {hoveredPoint.bounceRate}%</span>
                <span>TB: {hoveredPoint.avgDuration}</span>
              </div>
            </div>
          )}
        </div>
      </GlassCard>

      {/* Biểu đồ 2: Nguồn Lưu Lượng Chính & Cơ Cấu Khách Hàng */}
      <GlassCard className="flex flex-col justify-between !p-5 hover:!transform-none">
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Share2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <span>Nguồn Lưu Lượng Chính</span>
            </h2>
            {onOpenSourcesTab && (data?.sourceData?.length ?? 0) > 0 && (
              <button
                type="button"
                onClick={onOpenSourcesTab}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-sky-300 transition-colors hover:bg-sky-500/10 hover:text-sky-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
              >
                <span>Chi tiết</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="mb-4 text-xs text-slate-400">Tỷ trọng các kênh đóng góp lượt truy cập vào shop</p>

          {loading && !data ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="space-y-1.5">
                  <div className="flex justify-between">
                    <div className="h-3 w-28 rounded bg-slate-800" />
                    <div className="h-3 w-14 rounded bg-slate-800" />
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800" />
                </div>
              ))}
            </div>
          ) : topSources.length > 0 ? (
            <div className="space-y-3">
              {topSources.map((src, idx) => {
                const colors = ["bg-sky-400", "bg-indigo-400", "bg-emerald-400", "bg-amber-400", "bg-pink-400", "bg-cyan-400"];
                const color = colors[idx % colors.length];
                return (
                  <div key={`${src.name}-${idx}`} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="max-w-[185px] truncate font-medium text-slate-200" title={src.name}>
                        {src.name}
                      </span>
                      <div className="flex items-center gap-2 font-mono tabular-nums">
                        <span className="text-slate-400">{src.sessions.toLocaleString("vi-VN")}</span>
                        <span className="font-bold text-white">{src.share}%</span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full ${color} rounded-full transition-all duration-500`}
                        style={{ width: `${Math.min(100, Math.max(2, src.share))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-800/80 bg-slate-950/30 py-8 text-center text-xs text-slate-500">
              Chưa có dữ liệu nguồn truy cập trong kỳ.
            </div>
          )}
        </div>

        {/* Khách mới vs Khách cũ (Dữ liệu thật) */}
        <div className="mt-5 border-t border-slate-800/80 pt-4">
          {hasCustomerMix ? (
            <>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">Cơ cấu khách hàng:</span>
                <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
                  <span className="text-emerald-400">Mới: {newShare}%</span>
                  <span className="text-sky-400">Cũ: {returningShare}%</span>
                </div>
              </div>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-emerald-500 transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(0, newShare))}%` }}
                />
                <div
                  className="h-full bg-sky-500 transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(0, returningShare))}%` }}
                />
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Cơ cấu khách hàng:</span>
              <span>Chưa có dữ liệu</span>
            </div>
          )}
        </div>
      </GlassCard>
    </div>
  );
};
