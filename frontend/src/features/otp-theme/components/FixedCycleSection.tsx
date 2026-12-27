import React, { useMemo, useState } from "react";
import {
  Lock,
  Repeat,
  Sun,
  Check,
  Search,
  ExternalLink,
  ArrowUp,
  ArrowDown,
  X,
  CalendarHeart,
} from "lucide-react";
import { CustomSelect, DateInputVN, ToggleSwitch } from "@/shared/components";
import type {
  ThemeBackgroundMode,
  ThemeScheduleConfig,
} from "../../../shared/utils/themeSchedule";
import type { SeasonFilter, ThemeItem } from "../types";

interface FixedCycleSectionProps {
  schedule: ThemeScheduleConfig;
  setSchedule: React.Dispatch<React.SetStateAction<ThemeScheduleConfig>>;
  themesList: ThemeItem[];
  portalBaseUrl: string;
}

const SEASON_FILTERS: Array<{ id: SeasonFilter; label: string }> = [
  { id: "all", label: "Tất cả" },
  { id: "spring", label: "Xuân" },
  { id: "summer", label: "Hạ" },
  { id: "autumn", label: "Thu" },
  { id: "winter", label: "Đông" },
  { id: "modern", label: "Cyber" },
];

const SEASON_LABELS: Record<
  string,
  { label: string; months: string; icon: string }
> = {
  spring: { label: "Mùa Xuân", months: "Tháng 1 – 3", icon: "🌸" },
  summer: { label: "Mùa Hạ", months: "Tháng 4 – 6", icon: "☀️" },
  autumn: { label: "Mùa Thu", months: "Tháng 7 – 9", icon: "🍁" },
  winter: { label: "Mùa Đông", months: "Tháng 10 – 12", icon: "❄️" },
};

const INTERVAL_PRESETS = [
  { days: 7, label: "7 ngày" },
  { days: 14, label: "14 ngày" },
  { days: 30, label: "30 ngày" },
  { days: 91, label: "91 ngày" },
];

export const FixedCycleSection: React.FC<FixedCycleSectionProps> = ({
  schedule,
  setSchedule,
  themesList,
  portalBaseUrl,
}) => {
  const [search, setSearch] = useState("");
  const [seasonFilter, setSeasonFilter] = useState<SeasonFilter>("all");

  const mode = schedule.backgroundMode;
  const cycleThemes = schedule.cycleConfig.themes;

  const setBackgroundMode = (nextMode: ThemeBackgroundMode) => {
    setSchedule((curr) => ({ ...curr, backgroundMode: nextMode }));
  };

  const filteredThemes = useMemo(() => {
    const query = search.trim().toLowerCase();
    return themesList.filter((item) => {
      if (seasonFilter !== "all" && item.season !== seasonFilter) return false;
      if (!query) return true;
      return (
        item.name.toLowerCase().includes(query) ||
        item.id.toLowerCase().includes(query) ||
        item.badge.toLowerCase().includes(query)
      );
    });
  }, [themesList, seasonFilter, search]);

  const themeOptions = useMemo(
    () =>
      themesList.map((t) => ({
        value: t.id,
        label: `${t.icon} ${t.name}`,
      })),
    [themesList]
  );

  const toggleCycleTheme = (themeId: string) => {
    setSchedule((curr) => {
      const exists = curr.cycleConfig.themes.includes(themeId);
      const nextThemes = exists
        ? curr.cycleConfig.themes.filter((id) => id !== themeId)
        : [...curr.cycleConfig.themes, themeId];
      return {
        ...curr,
        cycleConfig: {
          ...curr.cycleConfig,
          themes: nextThemes,
        },
      };
    });
  };

  const moveCycleTheme = (index: number, delta: -1 | 1) => {
    setSchedule((curr) => {
      const list = [...curr.cycleConfig.themes];
      const target = index + delta;
      if (target < 0 || target >= list.length) return curr;
      [list[index], list[target]] = [list[target], list[index]];
      return {
        ...curr,
        cycleConfig: {
          ...curr.cycleConfig,
          themes: list,
        },
      };
    });
  };

  const updateCycleField = (
    patch: Partial<ThemeScheduleConfig["cycleConfig"]>
  ) => {
    setSchedule((curr) => ({
      ...curr,
      cycleConfig: {
        ...curr.cycleConfig,
        ...patch,
      },
    }));
  };

  const updateSeasonTheme = (seasonId: string, theme: string) => {
    setSchedule((curr) => ({
      ...curr,
      seasonRules: curr.seasonRules.map((s) =>
        s.id === seasonId ? { ...s, theme } : s
      ),
    }));
  };

  const MODE_ITEMS: Array<{
    id: ThemeBackgroundMode;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: "fixed_default",
      title: "Cố định cả năm",
      desc: "Chạy cố định 1 giao diện duy nhất quanh năm.",
      icon: Lock,
    },
    {
      id: "cycle_loop",
      title: "Theo chu kỳ xoay vòng",
      desc: "Chọn nhiều theme và tự xoay vòng mỗi N ngày.",
      icon: Repeat,
    },
    {
      id: "seasonal_4seasons",
      title: "Cố định theo 4 mùa",
      desc: "Gán 4 giao diện riêng cho Xuân, Hạ, Thu, Đông.",
      icon: Sun,
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1. Chọn chế độ nền + Thanh bật/tắt ưu tiên Lịch */}
      <div className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {MODE_ITEMS.map(({ id, title, desc, icon: Icon }) => {
            const active = mode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setBackgroundMode(id)}
                className={`rounded-2xl border p-4 text-left transition-all cursor-pointer flex items-start gap-3 backdrop-blur-md ${
                  active
                    ? "border-cyan-500/60 bg-slate-800/85 shadow-lg shadow-cyan-500/10"
                    : "border-slate-700/70 bg-slate-900/75 hover:border-slate-600 hover:bg-slate-800/60"
                }`}
              >
                <div
                  className={`p-2 rounded-xl shrink-0 border ${
                    active
                      ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300"
                      : "bg-slate-800 border-slate-700 text-slate-300"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs sm:text-sm font-bold ${
                        active ? "text-cyan-200" : "text-white"
                      }`}
                    >
                      {title}
                    </span>
                    {active && (
                      <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                    {desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Thanh tùy chọn ưu tiên Lịch sáng rõ */}
        <div className="rounded-2xl border border-slate-700/70 bg-slate-900/75 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-200">
            <CalendarHeart className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              <strong className="font-semibold text-white">Ưu tiên dải ngày trên Lịch:</strong>{" "}
              <span className="text-slate-300">
                {schedule.respectHolidays
                  ? "Đang bật — Đến ngày lễ trên Lịch sẽ tự ưu tiên chạy theme của Lịch."
                  : "Đang tắt — Khóa cứng theo chế độ nền bên dưới, bỏ qua mọi ngày trên Lịch."}
              </span>
            </span>
          </div>

          <ToggleSwitch
            checked={schedule.respectHolidays}
            onChange={(checked) =>
              setSchedule((curr) => ({ ...curr, respectHolidays: checked }))
            }
            variant="emerald"
            size="sm"
          />
        </div>
      </div>

      {/* 2A. CỐ ĐỊNH THEO 4 MÙA -> Lưới 2x2 card mùa có preview màu trực quan */}
      {mode === "seasonal_4seasons" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {schedule.seasonRules.map((season) => {
            const info = SEASON_LABELS[season.id] || {
              label: season.id,
              months: `Tháng ${season.startMonth} – ${season.endMonth}`,
              icon: "✨",
            };
            const selectedMeta = themesList.find((t) => t.id === season.theme);
            const accent = selectedMeta?.accent || "#38bdf8";

            return (
              <article
                key={season.id}
                className="rounded-2xl border border-slate-700/70 bg-slate-900/75 backdrop-blur-md overflow-hidden hover:border-slate-600 transition-colors"
              >
                {/* Dải preview màu chủ đạo của theme đang chọn */}
                <div
                  className="px-4 py-3.5 border-b border-slate-700/70 flex items-center justify-between gap-3"
                  style={{
                    background: `linear-gradient(120deg, ${accent}24 0%, rgba(30,41,59,0.5) 70%)`,
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-lg leading-none">{info.icon}</span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-white">{info.label}</h3>
                      <p className="text-[11.5px] text-slate-300 font-mono">{info.months}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-300">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/25"
                        style={{ background: accent }}
                      />
                      {accent}
                    </span>
                    <a
                      href={`${portalBaseUrl}?theme=${encodeURIComponent(season.theme)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-600 bg-slate-800/80 text-xs font-semibold text-slate-200 hover:text-cyan-300 hover:border-cyan-500/50 transition-colors"
                    >
                      <span>Xem</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                <div className="p-4">
                  <CustomSelect
                    value={season.theme}
                    onChange={(val) => updateSeasonTheme(season.id, val)}
                    options={themeOptions}
                    searchable
                    size="sm"
                    accent="cyan"
                    ariaLabel={`Chọn theme cho ${info.label}`}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 2B. THEO CHU KỲ -> Thanh cấu hình nhịp đổi & thứ tự vòng lặp */}
      {mode === "cycle_loop" && (
        <div className="rounded-2xl border border-slate-700/70 bg-slate-900/75 p-4 space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-300">
                Nhịp đổi nhanh
              </label>
              <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/70 p-1">
                {INTERVAL_PRESETS.map((preset) => {
                  const active = schedule.cycleConfig.intervalDays === preset.days;
                  return (
                    <button
                      key={preset.days}
                      type="button"
                      onClick={() => updateCycleField({ intervalDays: preset.days })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                          : "border border-transparent text-slate-300 hover:text-white"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-300">
                Số ngày / theme
              </label>
              <input
                type="number"
                min={1}
                max={366}
                value={schedule.cycleConfig.intervalDays}
                onChange={(e) =>
                  updateCycleField({
                    intervalDays: Math.min(366, Math.max(1, Number(e.target.value) || 1)),
                  })
                }
                className="w-24 px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs font-mono text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5 w-44">
              <label className="block text-[11px] font-semibold text-slate-300">
                Ngày bắt đầu
              </label>
              <DateInputVN
                value={schedule.cycleConfig.startDate}
                onChange={(val) => updateCycleField({ startDate: val })}
                focusBorderClass="focus:border-cyan-500"
                className="bg-slate-800/80 border-slate-700 py-1.5"
              />
            </div>

            {cycleThemes.length > 0 && (
              <div className="ml-auto text-xs text-slate-300 font-mono">
                1 vòng ={" "}
                <span className="text-cyan-300 font-semibold">
                  {cycleThemes.length * schedule.cycleConfig.intervalDays} ngày
                </span>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="text-[11px] font-semibold text-slate-300">
              Thứ tự xoay vòng ({cycleThemes.length} themes)
            </div>
            {cycleThemes.length === 0 ? (
              <p className="text-xs text-amber-300">
                Chưa chọn theme nào — bấm chọn các thẻ theme bên dưới.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {cycleThemes.map((id, idx) => {
                  const meta = themesList.find((t) => t.id === id);
                  return (
                    <div
                      key={`${id}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs"
                    >
                      <span className="font-mono text-[10.5px] text-cyan-300 font-bold">
                        {idx + 1}.
                      </span>
                      <span>{meta?.icon}</span>
                      <span className="font-semibold text-white">{meta?.name || id}</span>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveCycleTheme(idx, -1)}
                        className="p-0.5 text-slate-400 hover:text-white disabled:opacity-25 cursor-pointer"
                        title="Đưa lên trước"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === cycleThemes.length - 1}
                        onClick={() => moveCycleTheme(idx, 1)}
                        className="p-0.5 text-slate-400 hover:text-white disabled:opacity-25 cursor-pointer"
                        title="Đưa xuống sau"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCycleTheme(id)}
                        className="p-0.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                        title="Bỏ khỏi chu kỳ"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2C. GALLERY THẺ THEME */}
      {(mode === "fixed_default" || mode === "cycle_loop") && (
        <div className="space-y-3.5">
          {/* Thanh lọc gallery 1 dòng */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/85 p-1 self-start">
              {SEASON_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSeasonFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    seasonFilter === f.id
                      ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                      : "border border-transparent text-slate-300 hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theme..."
                className="w-full pl-8.5 pr-3 py-2 rounded-xl bg-slate-900/90 border border-slate-700/80 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {/* Lưới thẻ theme trực quan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
            {filteredThemes.map((item) => {
              const isChecked =
                mode === "fixed_default"
                  ? schedule.defaultTheme === item.id
                  : cycleThemes.includes(item.id);
              const orderIndex =
                mode === "cycle_loop" ? cycleThemes.indexOf(item.id) : -1;

              const handleSelect = () => {
                if (mode === "fixed_default") {
                  setSchedule((curr) => ({ ...curr, defaultTheme: item.id }));
                } else {
                  toggleCycleTheme(item.id);
                }
              };

              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={handleSelect}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelect();
                    }
                  }}
                  className={`group rounded-2xl border overflow-hidden text-left transition-all cursor-pointer flex flex-col backdrop-blur-md ${
                    isChecked
                      ? "border-cyan-500/60 bg-slate-800/85 shadow-lg shadow-cyan-500/10"
                      : "border-slate-700/70 bg-slate-900/75 hover:border-slate-600 hover:bg-slate-800/60"
                  }`}
                >
                  {/* Dải màu preview trực quan của theme */}
                  <div
                    className="h-12 px-3.5 flex items-center justify-between border-b border-slate-700/60"
                    style={{
                      background: `linear-gradient(125deg, ${item.accent}30 0%, rgba(30,41,59,0.55) 75%)`,
                    }}
                  >
                    <span className="text-xl leading-none">{item.icon}</span>
                    <span
                      className={`inline-flex items-center justify-center w-5 h-5 rounded-md border text-[10px] font-bold transition-colors ${
                        isChecked
                          ? "bg-cyan-400 border-cyan-300 text-slate-950"
                          : "bg-slate-900/80 border-slate-600 text-transparent"
                      }`}
                    >
                      {mode === "cycle_loop" && orderIndex >= 0 ? (
                        orderIndex + 1
                      ) : (
                        <Check className="w-3 h-3 stroke-[2.5]" />
                      )}
                    </span>
                  </div>

                  {/* Nội dung thẻ */}
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                    <div>
                      <div className="text-sm font-bold text-white truncate">
                        {item.name}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-slate-300 truncate">
                        {item.badge}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px]">
                      <span className="inline-flex items-center gap-1.5 font-mono text-slate-400">
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/20"
                          style={{ background: item.accent }}
                        />
                        #{item.id}
                      </span>

                      <a
                        href={`${portalBaseUrl}?theme=${encodeURIComponent(item.id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-slate-300 hover:text-cyan-300 font-semibold transition-colors"
                      >
                        <span>Xem</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
