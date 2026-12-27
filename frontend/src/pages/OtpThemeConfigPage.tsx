import React, { useState } from "react";
import {
  RefreshCw,
  ExternalLink,
  Save,
  Repeat,
  CalendarDays,
} from "lucide-react";
import {
  useOtpThemeConfig,
  FixedCycleSection,
  CompactCalendarSection,
} from "../features/otp-theme";

const PORTAL_LIVE_URL = "https://www.mavrykpremium.com/system/";

type ActiveSectionTab = "fixed_cycle" | "calendar";

export const OtpThemeConfigPage: React.FC = () => {
  const {
    themesList,
    schedule,
    setSchedule,
    loading,
    saving,
    isDirty,
    todayActiveTheme,
    fetchConfig,
    handleSave,
  } = useOtpThemeConfig();

  const [activeTab, setActiveTab] = useState<ActiveSectionTab>("fixed_cycle");
  const enabledHolidayCount = schedule.holidayRules.filter((r) => r.enabled).length;
  const todayAccent = todayActiveTheme.theme?.accent || "#38bdf8";

  return (
    <div className="max-w-[1440px] mx-auto space-y-5 pb-12 text-slate-100">
      {/* Header 1 dòng gọn gàng đúng tông sáng cool-slate của hệ thống */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
              Cấu hình Theme
            </h1>
            {!loading && todayActiveTheme.theme && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: todayAccent }}
                />
                <span>
                  Hôm nay:{" "}
                  <strong className="text-white font-semibold">
                    {todayActiveTheme.theme.icon} {todayActiveTheme.theme.name}
                  </strong>
                </span>
                <span className="text-slate-400">({todayActiveTheme.sourceLabel})</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-300">
            Chọn chế độ chạy theme quanh năm, theo 4 mùa, chu kỳ xoay vòng hoặc kéo chọn dải ngày lễ trên lịch
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Tab switcher tích hợp ngay header */}
          <div
            role="tablist"
            aria-label="Phân khu cấu hình Theme"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/90 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "fixed_cycle"}
              onClick={() => setActiveTab("fixed_cycle")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "fixed_cycle"
                  ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-md shadow-cyan-500/20"
                  : "text-slate-300 hover:text-white hover:bg-slate-800/80"
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>Cố định &amp; Chu kỳ</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "calendar"}
              onClick={() => setActiveTab("calendar")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                activeTab === "calendar"
                  ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-md shadow-cyan-500/20"
                  : "text-slate-300 hover:text-white hover:bg-slate-800/80"
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Lịch dải ngày</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  activeTab === "calendar" ? "text-cyan-100" : "text-slate-400"
                }`}
              >
                {enabledHolidayCount}
              </span>
            </button>
          </div>

          <span className="hidden sm:inline-block h-4 w-px bg-slate-700" aria-hidden="true" />

          <button
            type="button"
            onClick={() => void fetchConfig()}
            disabled={loading || saving}
            title="Tải lại cấu hình"
            className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-700 bg-slate-800/80 text-slate-200 hover:text-white hover:bg-slate-700/80 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          </button>

          <a
            href={PORTAL_LIVE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-indigo-500/40 bg-indigo-500/15 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 hover:border-indigo-400/60 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Cổng Live</span>
          </a>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={loading || saving || !isDirty}
            className="relative inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-xs font-semibold text-white shadow-md shadow-cyan-500/20 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {isDirty && !saving && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse" />
            )}
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Đang lưu..." : "Lưu cấu hình"}</span>
          </button>
        </div>
      </header>

      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-20 rounded-2xl border border-slate-700/70 bg-slate-900/80 animate-pulse"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-36 rounded-2xl border border-slate-700/70 bg-slate-900/80 animate-pulse"
              />
            ))}
          </div>
        </div>
      ) : activeTab === "fixed_cycle" ? (
        <FixedCycleSection
          schedule={schedule}
          setSchedule={setSchedule}
          themesList={themesList}
          portalBaseUrl={PORTAL_LIVE_URL}
        />
      ) : (
        <CompactCalendarSection
          schedule={schedule}
          setSchedule={setSchedule}
          themesList={themesList}
          portalBaseUrl={PORTAL_LIVE_URL}
        />
      )}
    </div>
  );
};

export default OtpThemeConfigPage;
