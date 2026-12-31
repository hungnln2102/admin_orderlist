import React from "react";
import { formatNumber } from "@/shared/utils";

export type TabSwitcherAccent = "sky" | "emerald" | "amber" | "purple" | "rose";

export interface TabSwitcherItem<T extends string> {
  key: T;
  label: string;
  shortLabel?: string;
  count?: number;
  icon?: React.ElementType;
  accent?: TabSwitcherAccent;
}

interface TabSwitcherProps<T extends string> {
  tabs: ReadonlyArray<TabSwitcherItem<T>>;
  activeTab: T;
  onChange: (key: T) => void;
  className?: string;
}

const ACCENT_MAP: Record<TabSwitcherAccent, { active: string; badge: string }> = {
  sky: {
    active:
      "bg-gradient-to-b from-sky-500/22 to-blue-600/14 border-sky-400/45 text-sky-100 shadow-[inset_0_1px_0_rgba(125,211,252,0.24),0_4px_14px_rgba(14,165,233,0.18)]",
    badge: "bg-sky-500/20 text-sky-200 border-sky-400/30",
  },
  emerald: {
    active:
      "bg-gradient-to-b from-emerald-500/20 to-emerald-600/12 border-emerald-400/45 text-emerald-200 shadow-[inset_0_1px_0_rgba(110,231,183,0.22),0_4px_14px_rgba(16,185,129,0.16)]",
    badge: "bg-emerald-500/20 text-emerald-200 border-emerald-400/30",
  },
  amber: {
    active:
      "bg-gradient-to-b from-amber-500/22 to-orange-600/14 border-amber-400/45 text-amber-100 shadow-[inset_0_1px_0_rgba(252,211,77,0.22),0_4px_14px_rgba(245,158,11,0.16)]",
    badge: "bg-amber-500/20 text-amber-200 border-amber-400/30",
  },
  purple: {
    active:
      "bg-gradient-to-b from-purple-500/22 to-indigo-600/14 border-purple-400/45 text-purple-100 shadow-[inset_0_1px_0_rgba(216,180,254,0.22),0_4px_14px_rgba(168,85,247,0.18)]",
    badge: "bg-purple-500/20 text-purple-200 border-purple-400/30",
  },
  rose: {
    active:
      "bg-gradient-to-b from-rose-500/22 to-pink-600/14 border-rose-400/45 text-rose-100 shadow-[inset_0_1px_0_rgba(253,164,175,0.22),0_4px_14px_rgba(244,63,94,0.18)]",
    badge: "bg-rose-500/20 text-rose-200 border-rose-400/30",
  },
};

export function TabSwitcher<T extends string>({
  tabs,
  activeTab,
  onChange,
  className = "",
}: TabSwitcherProps<T>) {
  const colsClass =
    tabs.length === 2
      ? "grid-cols-2"
      : tabs.length === 4
        ? "grid-cols-2 sm:grid-cols-4"
        : "grid-cols-3";

  return (
    <div className={`grid gap-2 ${colsClass} ${className}`}>
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.key;
        const theme = ACCENT_MAP[tab.accent ?? "sky"];

        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => onChange(tab.key)}
            className={`flex items-center justify-center sm:justify-between gap-1.5 sm:gap-2 rounded-xl border px-2.5 sm:px-3.5 py-2 sm:py-2.5 text-xs font-semibold transition-all cursor-pointer ${
              isActive
                ? theme.active
                : "border-sky-400/[0.08] bg-[#0E182B] text-slate-400 hover:border-sky-400/20 hover:bg-[#13203A] hover:text-slate-200"
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
              {tab.shortLabel ? (
                <>
                  <span className="hidden sm:inline truncate">{tab.label}</span>
                  <span className="sm:hidden truncate text-[11px]">{tab.shortLabel}</span>
                </>
              ) : (
                <span className="truncate">{tab.label}</span>
              )}
            </span>

            {tab.count !== undefined && (
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-bold tabular-nums ${
                  isActive
                    ? theme.badge
                    : "border-slate-700/70 bg-slate-800/70 text-slate-400"
                }`}
              >
                {formatNumber(tab.count)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
