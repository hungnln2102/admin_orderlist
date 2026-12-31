import React from "react";

export type SegmentedAccent = "sky" | "emerald" | "rose" | "amber" | "purple";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  accent?: SegmentedAccent;
}

interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

const ACTIVE_MAP: Record<SegmentedAccent, string> = {
  sky: "bg-sky-500/20 text-sky-100 border-sky-400/35",
  emerald: "bg-emerald-500/20 text-emerald-200 border-emerald-400/35",
  rose: "bg-rose-500/20 text-rose-200 border-rose-400/35",
  amber: "bg-amber-500/20 text-amber-200 border-amber-400/35",
  purple: "bg-purple-500/20 text-purple-200 border-purple-400/35",
};

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className = "",
}: SegmentedControlProps<T>) {
  const gridCols =
    options.length === 2
      ? "grid-cols-2"
      : options.length === 4
        ? "grid-cols-4"
        : "grid-cols-3";

  return (
    <div
      className={`grid ${gridCols} sm:inline-flex items-center gap-1 rounded-xl border border-sky-400/[0.12] bg-[#070C17] p-1 ${className}`}
    >
      {options.map((opt) => {
        const isActive = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              isActive
                ? ACTIVE_MAP[opt.accent ?? "sky"]
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
