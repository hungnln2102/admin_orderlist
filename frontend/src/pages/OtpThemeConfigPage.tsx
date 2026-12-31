import React, { useState } from "react";
import {
  RefreshCw,
  ExternalLink,
  Save,
  Repeat,
  CalendarDays,
  Palette,
} from "lucide-react";
import { PageHeader, TabSwitcher, type TabSwitcherItem } from "@/shared/components";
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

  const themeTabs: ReadonlyArray<TabSwitcherItem<ActiveSectionTab>> = [
    {
      key: "fixed_cycle",
      label: "Cố định & Chu kỳ",
      shortLabel: "Chu kỳ",
      icon: Repeat,
      accent: "sky",
    },
    {
      key: "calendar",
      label: `Lịch dải ngày (${enabledHolidayCount})`,
      shortLabel: "Lịch lễ",
      icon: CalendarDays,
      accent: "purple",
    },
  ];

  return (
    <div className="p-3 sm:p-6 lg:p-8 max-w-[1600px] mx-auto space-y-5 pb-12 text-slate-100 animate-fadeIn">
      <PageHeader
        title="Cấu hình Theme OTP"
        badge={
          !loading && todayActiveTheme.theme ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/12 border border-sky-400/25 px-2.5 py-0.5 text-[11px] font-semibold text-sky-100">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: todayAccent }}
              />
              <span>
                Hôm nay: {todayActiveTheme.theme.icon} {todayActiveTheme.theme.name}
              </span>
              <span className="text-slate-400">({todayActiveTheme.sourceLabel})</span>
            </span>
          ) : undefined
        }
        subtitle="Chọn chế độ chạy theme quanh năm, theo 4 mùa, chu kỳ xoay vòng hoặc kéo chọn dải ngày lễ trên lịch"
        icon={Palette}
        iconAccent="purple"
        actions={
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchConfig()}
              disabled={loading || saving}
              title="Tải lại cấu hình"
              className="inline-flex items-center justify-center p-2 rounded-xl border border-sky-400/20 bg-white/[0.04] hover:bg-white/[0.09] text-slate-200 hover:text-white transition disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? "animate-spin text-sky-400" : ""}`}
              />
            </button>

            <a
              href={PORTAL_LIVE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sky-400/30 bg-sky-500/12 hover:bg-sky-500/22 text-xs font-semibold text-sky-200 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Cổng Live</span>
            </a>

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={loading || saving || !isDirty}
              className="btn-3d-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {isDirty && !saving && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse" />
              )}
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? "Đang lưu..." : "Lưu cấu hình"}</span>
            </button>
          </div>
        }
      />

      <TabSwitcher tabs={themeTabs} activeTab={activeTab} onChange={setActiveTab} />

      <section className="outer-shell-3d rounded-3xl p-4 sm:p-6">
        {loading ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-20 rounded-2xl border border-sky-400/10 bg-[#111C31]/70 animate-pulse"
                />
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-36 rounded-2xl border border-sky-400/10 bg-[#111C31]/70 animate-pulse"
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
      </section>
    </div>
  );
};
