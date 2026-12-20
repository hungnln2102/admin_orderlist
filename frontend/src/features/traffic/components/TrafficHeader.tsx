import React from "react";
import { AlertTriangle, BarChart3, CheckCircle2, Clock, Loader2, RefreshCw } from "lucide-react";

interface TrafficHeaderProps {
  days: number;
  setDays: React.Dispatch<React.SetStateAction<number>>;
  fetchTrafficData: (days?: number) => void;
  loading: boolean;
  domain?: string;
  lastUpdated?: string;
  available?: boolean;
  stale?: boolean;
  pending?: boolean;
}

const DAY_PRESETS = [
  { label: "24 Giờ", value: 1 },
  { label: "7 Ngày", value: 7 },
  { label: "14 Ngày", value: 14 },
  { label: "30 Ngày", value: 30 },
  { label: "90 Ngày", value: 90 },
] as const;

function formatLastUpdated(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("vi-VN", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
}

export const TrafficHeader: React.FC<TrafficHeaderProps> = ({
  days,
  setDays,
  fetchTrafficData,
  loading,
  domain,
  lastUpdated,
  available,
  stale,
  pending,
}) => {
  const formattedUpdated = formatLastUpdated(lastUpdated);
  const displayDomain = domain || "mavrykpremium.com";

  return (
    <header className="relative overflow-hidden rounded-2xl border border-slate-800/80 bg-gradient-to-r from-slate-900/95 via-slate-950/90 to-slate-900/95 p-5 shadow-xl backdrop-blur-2xl">
      <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-sky-500/10 blur-3xl" />

      <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div className="flex items-start gap-3.5 sm:items-center">
          <div className="shrink-0 rounded-xl border border-sky-500/30 bg-sky-500/10 p-2.5 text-sky-400 shadow-md shadow-sky-500/10">
            <BarChart3 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">
                Lưu Lượng Truy Cập & Phân Tích Web
              </h1>
              <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-sky-300">
                {displayDomain}
              </span>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400 sm:text-sm">
              <span>Đo lường hành vi người dùng, nguồn truy cập và hiệu suất website</span>
              {loading || pending ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-medium text-sky-300">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  {pending ? "Đang chuẩn bị dữ liệu" : "Đang tải..."}
                </span>
              ) : available === false || stale ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  {stale ? "Đang hiển thị dữ liệu cũ" : "Chưa có dữ liệu"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Google Analytics 4 · Cập nhật mỗi 15 phút
                </span>
              )}
              {formattedUpdated && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                  <Clock className="h-3 w-3 text-slate-500" aria-hidden="true" />
                  Cập nhật: {formattedUpdated}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Khoảng thời gian thống kê"
            className="flex flex-wrap items-center rounded-xl border border-slate-800 bg-slate-950/90 p-1 shadow-inner"
          >
            {DAY_PRESETS.map((item) => {
              const isSelected = days === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setDays(item.value)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                    isSelected
                      ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-md shadow-sky-500/20"
                      : "text-slate-400 hover:bg-slate-900 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => fetchTrafficData(days)}
            disabled={loading}
            aria-label="Làm mới dữ liệu"
            title="Làm mới dữ liệu"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 shadow-md transition-all duration-200 hover:border-slate-700 hover:bg-slate-800 hover:text-white active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-sky-400" : "text-sky-400"}`} aria-hidden="true" />
            <span className="hidden sm:inline">Làm mới</span>
          </button>
        </div>
      </div>
    </header>
  );
};
