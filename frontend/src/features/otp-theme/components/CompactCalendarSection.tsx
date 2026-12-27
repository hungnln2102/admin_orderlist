import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Check,
  Search,
  Trash2,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import { CustomSelect, DateRangePicker, ToggleSwitch } from "@/shared/components";
import {
  CalendarCell,
  generateMonthCalendar,
} from "../../../shared/utils/lunarCalendar";
import {
  findNextRuleDate,
  getHolidayRuleForDate,
  resolveScheduledThemeForDate,
  ThemeCalendarType,
  ThemeDateRule,
  ThemeScheduleConfig,
} from "../../../shared/utils/themeSchedule";
import type { ThemeItem } from "../types";

interface CompactCalendarSectionProps {
  schedule: ThemeScheduleConfig;
  setSchedule: React.Dispatch<React.SetStateAction<ThemeScheduleConfig>>;
  themesList: ThemeItem[];
  portalBaseUrl: string;
}

interface DayPoint {
  day: number;
  month: number;
  year: number;
}

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

const CALENDAR_TYPE_OPTIONS = [
  { value: "solar", label: "Dương lịch" },
  { value: "lunar", label: "Âm lịch" },
];

function toTimestamp(p: DayPoint): number {
  return Date.UTC(p.year, p.month - 1, p.day);
}

function normalizePoints(a: DayPoint, b: DayPoint): { start: DayPoint; end: DayPoint } {
  return toTimestamp(a) <= toTimestamp(b) ? { start: a, end: b } : { start: b, end: a };
}

export const CompactCalendarSection: React.FC<CompactCalendarSectionProps> = ({
  schedule,
  setSchedule,
  themesList,
  portalBaseUrl,
}) => {
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth() + 1);

  const [dragStart, setDragStart] = useState<DayPoint | null>(null);
  const [dragEnd, setDragEnd] = useState<DayPoint | null>(null);
  const isDraggingRef = useRef(false);
  const dragAnchorRef = useRef<DayPoint | null>(null);

  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [calendarType, setCalendarType] = useState<ThemeCalendarType>("solar");
  const [startDay, setStartDay] = useState(now.getDate());
  const [startMonth, setStartMonth] = useState(now.getMonth() + 1);
  const [endDay, setEndDay] = useState(now.getDate());
  const [endMonth, setEndMonth] = useState(now.getMonth() + 1);
  const [selectedTheme, setSelectedTheme] = useState(themesList[0]?.id || "tet");
  const [ruleName, setRuleName] = useState("");
  const [themeSearch, setThemeSearch] = useState("");
  const [ruleSearch, setRuleSearch] = useState("");

  const monthCells = useMemo(
    () => generateMonthCalendar(calYear, calMonth),
    [calYear, calMonth]
  );

  const selectedRangeNormalized = useMemo(() => {
    if (!dragStart || !dragEnd) return null;
    return normalizePoints(dragStart, dragEnd);
  }, [dragStart, dragEnd]);

  const syncFormFromRange = (
    start: DayPoint,
    end: DayPoint,
    cellRule?: ThemeDateRule | null
  ) => {
    if (cellRule) {
      setEditingRuleId(cellRule.id);
      setCalendarType(cellRule.calendarType);
      setStartDay(cellRule.startDay);
      setStartMonth(cellRule.startMonth);
      setEndDay(cellRule.endDay);
      setEndMonth(cellRule.endMonth);
      setSelectedTheme(cellRule.theme);
      setRuleName(cellRule.name || "");
      return;
    }

    setEditingRuleId(null);
    setCalendarType("solar");
    setStartDay(start.day);
    setStartMonth(start.month);
    setEndDay(end.day);
    setEndMonth(end.month);
    setRuleName("");
  };

  useEffect(() => {
    const onWindowMouseUp = () => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
    };
    window.addEventListener("mouseup", onWindowMouseUp);
    return () => window.removeEventListener("mouseup", onWindowMouseUp);
  }, []);

  const toPoint = (cell: CalendarCell): DayPoint => ({
    day: cell.solarDay,
    month: cell.solarMonth,
    year: cell.solarYear,
  });

  const handleCellMouseDown = (
    e: React.MouseEvent,
    cell: CalendarCell
  ) => {
    const pt = toPoint(cell);

    if (e.shiftKey && dragStart) {
      const norm = normalizePoints(dragStart, pt);
      setDragEnd(pt);
      syncFormFromRange(norm.start, norm.end);
      return;
    }

    isDraggingRef.current = true;
    dragAnchorRef.current = pt;
    setDragStart(pt);
    setDragEnd(pt);

    const existingRule = getHolidayRuleForDate(
      schedule,
      cell.solarDay,
      cell.solarMonth,
      cell.solarYear
    );
    syncFormFromRange(pt, pt, existingRule);
  };

  const handleCellMouseEnter = (cell: CalendarCell) => {
    if (!isDraggingRef.current || !dragAnchorRef.current) return;
    const pt = toPoint(cell);
    setDragEnd(pt);
    const norm = normalizePoints(dragAnchorRef.current, pt);
    syncFormFromRange(norm.start, norm.end);
  };

  const handleCellMouseUp = (cell: CalendarCell) => {
    if (!isDraggingRef.current || !dragAnchorRef.current) return;
    const pt = toPoint(cell);
    const norm = normalizePoints(dragAnchorRef.current, pt);
    setDragEnd(pt);
    isDraggingRef.current = false;

    const isSingleDay =
      norm.start.day === norm.end.day &&
      norm.start.month === norm.end.month &&
      norm.start.year === norm.end.year;

    const existingRule = isSingleDay
      ? getHolidayRuleForDate(schedule, cell.solarDay, cell.solarMonth, cell.solarYear)
      : null;
    syncFormFromRange(norm.start, norm.end, existingRule);
  };

  const isInSelectedRange = (cell: CalendarCell): boolean => {
    if (!selectedRangeNormalized) return false;
    const t = toTimestamp(toPoint(cell));
    return (
      t >= toTimestamp(selectedRangeNormalized.start) &&
      t <= toTimestamp(selectedRangeNormalized.end)
    );
  };

  const handlePrevMonth = () => {
    if (calMonth === 1) {
      setCalMonth(12);
      setCalYear((y) => y - 1);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 12) {
      setCalMonth(1);
      setCalYear((y) => y + 1);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const handleGoToday = () => {
    const t = new Date();
    setCalYear(t.getFullYear());
    setCalMonth(t.getMonth() + 1);
  };

  const applyRangeRule = () => {
    const id = editingRuleId || `custom-${Date.now()}`;
    const newRule: ThemeDateRule = {
      id,
      name: ruleName.trim() || undefined,
      calendarType,
      startDay: Math.min(31, Math.max(1, startDay)),
      startMonth: Math.min(12, Math.max(1, startMonth)),
      endDay: Math.min(31, Math.max(1, endDay)),
      endMonth: Math.min(12, Math.max(1, endMonth)),
      theme: selectedTheme,
      enabled: true,
    };

    setSchedule((curr) => {
      const exists = curr.holidayRules.some((r) => r.id === id);
      const nextRules = exists
        ? curr.holidayRules.map((r) => (r.id === id ? newRule : r))
        : [newRule, ...curr.holidayRules];
      return {
        ...curr,
        respectHolidays: true,
        holidayRules: nextRules,
      };
    });
    setEditingRuleId(id);
  };

  const deleteRule = (id: string) => {
    setSchedule((curr) => ({
      ...curr,
      holidayRules: curr.holidayRules.filter((r) => r.id !== id),
    }));
    if (editingRuleId === id) {
      setEditingRuleId(null);
    }
  };

  const jumpToRuleMonth = (rule: ThemeDateRule) => {
    const nextDate = findNextRuleDate(rule);
    if (nextDate) {
      setCalYear(nextDate.getUTCFullYear());
      setCalMonth(nextDate.getUTCMonth() + 1);
    } else if (rule.calendarType === "solar") {
      setCalMonth(rule.startMonth);
    }
    setEditingRuleId(rule.id);
    setCalendarType(rule.calendarType);
    setStartDay(rule.startDay);
    setStartMonth(rule.startMonth);
    setEndDay(rule.endDay);
    setEndMonth(rule.endMonth);
    setSelectedTheme(rule.theme);
    setRuleName(rule.name || "");
  };

  const filteredPickerThemes = useMemo(() => {
    const q = themeSearch.trim().toLowerCase();
    if (!q) return themesList;
    return themesList.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        t.badge.toLowerCase().includes(q)
    );
  }, [themesList, themeSearch]);

  const filteredRules = useMemo(() => {
    const q = ruleSearch.trim().toLowerCase();
    if (!q) return schedule.holidayRules;
    return schedule.holidayRules.filter((r) => {
      const meta = themesList.find((t) => t.id === r.theme);
      return (
        r.id.toLowerCase().includes(q) ||
        (r.name?.toLowerCase().includes(q) ?? false) ||
        (meta?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [schedule.holidayRules, ruleSearch, themesList]);

  const toIsoDate = (year: number, month: number, day: number): string => {
    const safeMonth = Math.min(12, Math.max(1, month));
    const maxDayInMonth = new Date(year, safeMonth, 0).getDate();
    const safeDay = Math.min(maxDayInMonth, Math.max(1, day));
    return `${year}-${String(safeMonth).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
  };

  const isCrossYear =
    endMonth < startMonth || (endMonth === startMonth && endDay < startDay);
  const pickerStartIso = toIsoDate(calYear, startMonth, startDay);
  const pickerEndIso = toIsoDate(isCrossYear ? calYear + 1 : calYear, endMonth, endDay);

  const handleDateRangeChange = (nextStartIso: string, nextEndIso: string) => {
    const startMatch = nextStartIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const endMatch = nextEndIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (startMatch) {
      const sy = Number(startMatch[1]);
      const sm = Number(startMatch[2]);
      const sd = Number(startMatch[3]);
      setStartDay(sd);
      setStartMonth(sm);
      setCalYear(sy);
      setCalMonth(sm);
      setDragStart({ day: sd, month: sm, year: sy });
    }
    if (endMatch) {
      const ey = Number(endMatch[1]);
      const em = Number(endMatch[2]);
      const ed = Number(endMatch[3]);
      setEndDay(ed);
      setEndMonth(em);
      setDragEnd({ day: ed, month: em, year: ey });
    }
  };

  const backgroundThemeLabel = useMemo(() => {
    if (schedule.backgroundMode === "seasonal_4seasons") return "Theo 4 mùa";
    if (schedule.backgroundMode === "cycle_loop") return "Theo chu kỳ";
    const meta = themesList.find((t) => t.id === schedule.defaultTheme);
    return meta ? `${meta.icon} ${meta.name}` : schedule.defaultTheme;
  }, [schedule.backgroundMode, schedule.defaultTheme, themesList]);

  const monthCellMeta = useMemo(() => {
    return monthCells.map((cell) => {
      const resolved = resolveScheduledThemeForDate(
        schedule,
        cell.solarDay,
        cell.solarMonth,
        cell.solarYear
      );
      const holidayRule =
        resolved.ruleType === "holiday"
          ? getHolidayRuleForDate(
              schedule,
              cell.solarDay,
              cell.solarMonth,
              cell.solarYear
            )
          : null;
      const themeMeta = themesList.find((t) => t.id === resolved.themeKey);
      return { cell, resolved, holidayRule, themeMeta };
    });
  }, [monthCells, schedule, themesList]);

  const monthEvents = useMemo(() => {
    const seen = new Map<string, ThemeDateRule>();
    for (const item of monthCellMeta) {
      if (item.cell.isCurrentMonth && item.holidayRule && !seen.has(item.holidayRule.id)) {
        seen.set(item.holidayRule.id, item.holidayRule);
      }
    }
    return Array.from(seen.values());
  }, [monthCellMeta]);

  return (
    <div className="space-y-4">
      {!schedule.respectHolidays && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Công tắc <strong>Ưu tiên dải ngày trên Lịch</strong> đang tắt — các dải ngày dưới đây tạm thời chưa kích hoạt.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSchedule((c) => ({ ...c, respectHolidays: true }))}
            className="px-3 py-1 rounded-lg bg-amber-500/25 border border-amber-400/50 text-amber-100 font-semibold hover:bg-amber-500/35 transition-colors cursor-pointer"
          >
            Bật lại ngay
          </button>
        </div>
      )}

      {/* Bố cục 2 cột: Lịch (trái) + Studio gán theme (phải) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Option 2: Lịch gọn kiểu macOS / Fantastical + Agenda sự kiện tháng */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-700/70 bg-slate-900/75 backdrop-blur-md p-5 flex flex-col justify-between space-y-5 select-none">
          <div className="space-y-4">
            {/* Header Lịch */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white tracking-tight">
                  Tháng {calMonth}, {calYear}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Nền mặc định: <span className="text-slate-200 font-medium">{backgroundThemeLabel}</span>
                </p>
              </div>

              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="w-8 h-8 rounded-full border border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                  title="Tháng trước"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleGoToday}
                  className="px-3.5 h-8 rounded-full border border-slate-700 bg-slate-800/80 text-xs font-semibold text-cyan-300 hover:text-white hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="w-8 h-8 rounded-full border border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                  title="Tháng sau"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Ma trận ngày tròn gọn */}
            <div className="grid grid-cols-7 gap-y-1.5 text-center">
              {WEEKDAYS.map((d, idx) => (
                <div
                  key={d}
                  className={`py-1.5 text-xs font-semibold ${
                    idx === 6 ? "text-rose-400" : "text-slate-400"
                  }`}
                >
                  {d}
                </div>
              ))}

              {monthCellMeta.map(({ cell, resolved, holidayRule, themeMeta }, idx) => {
                const inRange = isInSelectedRange(cell);
                const isHolidayCell = Boolean(holidayRule);
                const accentColor = themeMeta?.accent || "#38bdf8";
                const isLunarFirst = cell.lunar.day === 1;

                const col = idx % 7;
                const prevRuleId =
                  col > 0 ? monthCellMeta[idx - 1]?.holidayRule?.id : null;
                const nextRuleId =
                  col < 6 ? monthCellMeta[idx + 1]?.holidayRule?.id : null;
                const samePrev = Boolean(holidayRule && prevRuleId === holidayRule.id);
                const sameNext = Boolean(holidayRule && nextRuleId === holidayRule.id);

                const rangeRadius = isHolidayCell
                  ? samePrev && sameNext
                    ? "rounded-none"
                    : sameNext
                    ? "rounded-l-xl"
                    : samePrev
                    ? "rounded-r-xl"
                    : "rounded-xl"
                  : "rounded-xl";

                return (
                  <button
                    key={`${cell.solarYear}-${cell.solarMonth}-${cell.solarDay}`}
                    type="button"
                    onMouseDown={(e) => handleCellMouseDown(e, cell)}
                    onMouseEnter={() => handleCellMouseEnter(cell)}
                    onMouseUp={() => handleCellMouseUp(cell)}
                    title={`${cell.solarDay}/${cell.solarMonth}/${cell.solarYear} (Âm ${cell.lunar.day}/${cell.lunar.month}) — ${themeMeta?.name || resolved.themeKey} [${resolved.label}]`}
                    className={`relative h-14 flex flex-col items-center justify-center transition-all cursor-pointer ${rangeRadius} ${
                      inRange
                        ? "ring-2 ring-cyan-400 bg-cyan-500/20 z-10 rounded-xl"
                        : !isHolidayCell
                        ? "hover:bg-slate-800/80"
                        : "hover:brightness-110"
                    } ${!cell.isCurrentMonth ? "opacity-35" : ""}`}
                    style={
                      isHolidayCell && !inRange
                        ? { background: `${accentColor}26` }
                        : undefined
                    }
                  >
                    <span
                      className={`text-xs font-bold leading-none ${
                        cell.isToday
                          ? "px-2 py-1 rounded-full bg-cyan-500 text-slate-950 shadow-sm shadow-cyan-500/40"
                          : !cell.isCurrentMonth
                          ? "text-slate-500"
                          : cell.isSunday
                          ? "text-rose-400"
                          : "text-slate-100"
                      }`}
                    >
                      {cell.solarDay}
                    </span>

                    <span
                      className={`text-[10px] font-mono mt-1 leading-none ${
                        isLunarFirst
                          ? "text-amber-300 font-semibold"
                          : "text-slate-400"
                      }`}
                    >
                      {isLunarFirst
                        ? `${cell.lunar.day}/${cell.lunar.month}`
                        : cell.lunar.day}
                    </span>

                    {isHolidayCell && (
                      <span
                        className="absolute bottom-1 w-1.5 h-1.5 rounded-full"
                        style={{ background: accentColor }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Agenda sự kiện trong tháng */}
          <div className="pt-4 border-t border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-white">
                Sự kiện trong Tháng {calMonth}
              </span>
              <span className="text-[11px] text-slate-400">
                {monthEvents.length} dải ngày lễ · Kéo chọn hoặc{" "}
                <kbd className="px-1 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[10px] text-slate-200">
                  Shift
                </kbd>{" "}
                + Click
              </span>
            </div>

            {monthEvents.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                Chưa có dải ngày lễ nào trong Tháng {calMonth} — bấm hoặc kéo chọn ngày trên lịch để thêm.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {monthEvents.map((rule) => {
                  const meta = themesList.find((t) => t.id === rule.theme);
                  const accent = meta?.accent || "#38bdf8";
                  return (
                    <button
                      key={rule.id}
                      type="button"
                      onClick={() => jumpToRuleMonth(rule)}
                      className="group rounded-xl border border-slate-700/70 bg-slate-800/50 hover:bg-slate-800 hover:border-slate-600 p-2.5 flex items-center justify-between gap-2.5 text-left transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-1 h-8 rounded-full shrink-0"
                          style={{ background: accent }}
                        />
                        <span className="text-base shrink-0">{meta?.icon || "✨"}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {rule.name || meta?.name || rule.theme}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {rule.startDay}/{rule.startMonth} → {rule.endDay}/{rule.endMonth} ·{" "}
                            {rule.calendarType === "lunar" ? "Âm" : "Dương"}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-cyan-400 opacity-75 group-hover:opacity-100 shrink-0">
                        Sửa
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Panel gán Theme */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-700/70 bg-slate-900/75 backdrop-blur-md p-4 space-y-3.5 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white">
                {editingRuleId ? "Sửa dải ngày" : "Gán theme cho dải ngày"}
              </h3>
              <p className="text-[11.5px] font-mono text-cyan-300 mt-0.5">
                {startDay}/{startMonth} → {endDay}/{endMonth} ·{" "}
                {calendarType === "lunar" ? "Âm lịch" : "Dương lịch"}
              </p>
            </div>
            {editingRuleId && (
              <button
                type="button"
                onClick={() => setEditingRuleId(null)}
                className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
              >
                + Dải mới
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-300">Loại lịch</label>
              <CustomSelect
                value={calendarType}
                onChange={(val) => setCalendarType(val as ThemeCalendarType)}
                options={CALENDAR_TYPE_OPTIONS}
                size="sm"
                accent="cyan"
                ariaLabel="Loại lịch"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-300">
                Ghi chú (tùy chọn)
              </label>
              <input
                type="text"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder="VD: Đợt sale tháng 12..."
                className="w-full px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white placeholder-slate-400 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <DateRangePicker
              label={
                calendarType === "lunar"
                  ? "Khung ngày Âm lịch (Từ ngày — Đến ngày)"
                  : "Khung thời gian (Từ ngày — Đến ngày)"
              }
              startDate={pickerStartIso}
              endDate={pickerEndIso}
              openDirection="auto"
              onChange={handleDateRangeChange}
            />
          </div>

          {/* Danh sách chọn nhanh Theme */}
          <div className="space-y-2 flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-300">Theme áp dụng</span>
              <div className="relative">
                <Search className="w-3 h-3 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={themeSearch}
                  onChange={(e) => setThemeSearch(e.target.value)}
                  placeholder="Tìm nhanh..."
                  className="pl-7 pr-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700 text-[11px] text-white placeholder-slate-400 w-36 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-700/80 divide-y divide-slate-800 bg-slate-800/45">
              {filteredPickerThemes.map((t) => {
                const isPicked = selectedTheme === t.id;
                return (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTheme(t.id)}
                    className={`px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                      isPicked
                        ? "bg-cyan-500/20 text-cyan-200"
                        : "hover:bg-slate-800/80 text-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                          isPicked
                            ? "bg-cyan-400 border-cyan-300 text-slate-950"
                            : "border-slate-600 bg-slate-900 text-transparent"
                        }`}
                      >
                        <Check className="w-3 h-3 stroke-[2.5]" />
                      </span>
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/20"
                        style={{ background: t.accent }}
                      />
                      <span>{t.icon}</span>
                      <span className="font-semibold truncate">{t.name}</span>
                    </div>

                    <a
                      href={`${portalBaseUrl}?theme=${encodeURIComponent(t.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-[11px] text-slate-300 hover:text-cyan-300 shrink-0 inline-flex items-center gap-1"
                    >
                      <span>Xem</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={applyRangeRule}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-xs font-semibold text-white shadow-md shadow-cyan-500/20 transition-all cursor-pointer"
          >
            {editingRuleId
              ? "Cập nhật dải ngày"
              : `Áp dụng cho ${startDay}/${startMonth} → ${endDay}/${endMonth}`}
          </button>
        </div>
      </div>

      {/* Danh sách dải ngày đã gán */}
      <div className="rounded-2xl border border-slate-700/70 bg-slate-900/75 backdrop-blur-md overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold text-white">Dải ngày trên Lịch</h3>
            <span className="text-[11px] font-mono text-slate-400">
              {schedule.holidayRules.filter((r) => r.enabled).length}/
              {schedule.holidayRules.length} bật
            </span>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={ruleSearch}
              onChange={(e) => setRuleSearch(e.target.value)}
              placeholder="Lọc tên hoặc theme..."
              className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs text-white placeholder-slate-400 w-48 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-800 max-h-64 overflow-y-auto">
          {filteredRules.map((rule) => {
            const meta = themesList.find((t) => t.id === rule.theme);
            return (
              <div
                key={rule.id}
                className={`px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs transition-colors ${
                  rule.enabled ? "hover:bg-slate-800/50" : "opacity-50"
                }`}
              >
                <div className="flex flex-wrap items-center gap-3 min-w-0">
                  <ToggleSwitch
                    checked={rule.enabled}
                    onChange={(checked) =>
                      setSchedule((curr) => ({
                        ...curr,
                        holidayRules: curr.holidayRules.map((r) =>
                          r.id === rule.id ? { ...r, enabled: checked } : r
                        ),
                      }))
                    }
                    variant="emerald"
                    size="sm"
                  />

                  <span className="font-mono font-semibold text-cyan-300 w-[118px] shrink-0">
                    {rule.startDay}/{rule.startMonth} → {rule.endDay}/{rule.endMonth}
                  </span>

                  <span className="text-[11px] text-slate-400 w-[72px] shrink-0">
                    {rule.calendarType === "lunar" ? "Âm lịch" : "Dương lịch"}
                  </span>

                  <div className="flex items-center gap-2 min-w-0">
                    {meta?.accent && (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/20"
                        style={{ background: meta.accent }}
                      />
                    )}
                    <span>{meta?.icon}</span>
                    <span className="font-semibold text-white truncate">
                      {meta?.name || rule.theme}
                    </span>
                    {rule.name && (
                      <span className="text-slate-300 truncate">· {rule.name}</span>
                    )}
                  </div>
                </div>

                <div className="inline-flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => jumpToRuleMonth(rule)}
                    className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800/80 text-xs font-semibold text-slate-200 hover:text-cyan-300 hover:border-cyan-500/50 transition-colors cursor-pointer"
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteRule(rule.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                    title="Xóa dải ngày"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
