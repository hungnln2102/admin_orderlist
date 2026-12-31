import React from "react";
import { CategorySummary } from "../types";

export interface CategoryBrandVisual {
  code: string;
  pedestalClass: string;
  hairlineClass: string;
}

export function getCategoryBrandVisual(name: string): CategoryBrandVisual {
  const key = String(name || "")
    .replace(/[\s_-]/g, "")
    .toLowerCase();
  if (key.includes("google")) {
    return {
      code: "G1",
      pedestalClass:
        "bg-gradient-to-br from-sky-400 via-blue-500 to-blue-700 [--ic-lip:#1e3a8a] [--ic-shadow:rgba(14,165,233,0.42)]",
      hairlineClass: "from-sky-400/75 via-blue-500/40 to-transparent",
    };
  }
  if (key.includes("adobe")) {
    return {
      code: "Ai",
      pedestalClass:
        "bg-gradient-to-br from-rose-400 via-rose-600 to-red-700 [--ic-lip:#881337] [--ic-shadow:rgba(244,63,94,0.42)]",
      hairlineClass: "from-rose-400/75 via-pink-500/40 to-transparent",
    };
  }
  if (key.includes("canva")) {
    return {
      code: "Cv",
      pedestalClass:
        "bg-gradient-to-br from-purple-400 via-violet-600 to-indigo-700 [--ic-lip:#4c1d95] [--ic-shadow:rgba(168,85,247,0.42)]",
      hairlineClass: "from-purple-400/75 via-indigo-500/40 to-transparent",
    };
  }
  if (key.includes("netflix")) {
    return {
      code: "Nf",
      pedestalClass:
        "bg-gradient-to-br from-red-500 via-rose-600 to-red-800 [--ic-lip:#7f1d1d] [--ic-shadow:rgba(239,68,68,0.42)]",
      hairlineClass: "from-red-400/75 via-rose-500/40 to-transparent",
    };
  }
  if (key.includes("youtube")) {
    return {
      code: "Yt",
      pedestalClass:
        "bg-gradient-to-br from-amber-400 via-orange-500 to-rose-600 [--ic-lip:#78350f] [--ic-shadow:rgba(245,158,11,0.42)]",
      hairlineClass: "from-amber-400/75 via-orange-500/40 to-transparent",
    };
  }
  if (key.includes("chatgpt") || key.includes("openai")) {
    return {
      code: "AI",
      pedestalClass:
        "bg-gradient-to-br from-emerald-400 via-emerald-600 to-teal-700 [--ic-lip:#064e3b] [--ic-shadow:rgba(16,185,129,0.42)]",
      hairlineClass: "from-emerald-400/75 via-teal-500/40 to-transparent",
    };
  }
  const clean = String(name || "SP").trim();
  return {
    code: clean.slice(0, 2).toUpperCase(),
    pedestalClass:
      "bg-gradient-to-br from-sky-400 via-cyan-600 to-blue-700 [--ic-lip:#1e3a8a] [--ic-shadow:rgba(14,165,233,0.40)]",
    hairlineClass: "from-sky-400/70 via-cyan-500/35 to-transparent",
  };
}

interface PackageCategoryCardsProps {
  categorySummaries: CategorySummary[];
  selectedCategory: string;
  freeSlotsByCategory?: Record<string, number>;
  onSelectCategory: (name: string, initialStatusFilter?: string) => void;
  onEditCategory?: (name: string) => void;
  onDeleteCategory?: (name: string) => void;
}

export const PackageCategoryCards: React.FC<PackageCategoryCardsProps> = ({
  categorySummaries,
  selectedCategory,
  freeSlotsByCategory,
  onSelectCategory,
}) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {categorySummaries.map((cat) => {
        const isSelected =
          Boolean(selectedCategory) &&
          cat.name.toLowerCase() === selectedCategory.toLowerCase();
        const visual = getCategoryBrandVisual(cat.name);
        const healthy = Math.max(0, cat.total - Math.max(cat.low, cat.out));
        const warnOnly = Math.max(0, cat.low - cat.out);
        const pctOk = cat.total > 0 ? Math.round((healthy / cat.total) * 100) : 0;
        const pctWarn = cat.total > 0 ? Math.round((warnOnly / cat.total) * 100) : 0;
        const pctDead = cat.total > 0 ? Math.max(0, 100 - pctOk - pctWarn) : 0;
        const freeSlots = freeSlotsByCategory?.[cat.name.toLowerCase()];

        return (
          <div
            key={cat.name}
            onClick={() => onSelectCategory(cat.name, "all")}
            className={`card-3d rounded-2xl p-4 sm:p-5 cursor-pointer space-y-3.5 relative overflow-hidden ${
              isSelected ? "border-sky-400/55 ring-1 ring-sky-400/30" : ""
            }`}
          >
            {/* Top accent hairline */}
            <div
              className={`absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r ${
                isSelected
                  ? "from-sky-400 via-blue-500 to-cyan-300"
                  : cat.out > 0
                    ? "from-rose-500/65 via-amber-400/40 to-transparent"
                    : visual.hairlineClass
              }`}
            />

            {/* Header: Brand Pedestal + LOẠI GÓI */}
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`icon-3d-pedestal ${visual.pedestalClass} w-10 h-10 rounded-xl shrink-0 text-white text-xs font-extrabold tracking-tight`}
              >
                {visual.code}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    LOẠI GÓI
                  </span>
                  {cat.out > 0 && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse"
                      title="Có gói đã hết"
                    />
                  )}
                </div>
                <h3
                  className="text-lg font-extrabold text-white leading-tight truncate mt-0.5"
                  title={cat.name}
                >
                  {cat.name}
                </h3>
              </div>
            </div>

            {/* 3 Clickable Stats Indicators */}
            <div
              className="grid grid-cols-3 gap-2.5"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => onSelectCategory(cat.name, "all")}
                className="sub-block-3d rounded-xl py-2.5 px-2 text-center hover:border-sky-400/40 transition cursor-pointer"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  SỐ GÓI
                </div>
                <div className="text-lg font-extrabold text-white mt-0.5 tabular-nums">
                  {cat.total}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onSelectCategory(cat.name, "low")}
                className={`rounded-xl py-2.5 px-2 text-center transition cursor-pointer ${
                  cat.low > 0
                    ? "bg-amber-500/[0.09] border border-amber-400/30 hover:border-amber-300/60 shadow-[inset_0_1px_0_rgba(252,211,77,0.16)]"
                    : "bg-slate-900/40 border border-slate-800/80 opacity-55 hover:opacity-80"
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300/90">
                  SẮP HẾT
                </div>
                <div className="text-lg font-extrabold text-amber-300 mt-0.5 tabular-nums">
                  {cat.low}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onSelectCategory(cat.name, "out")}
                className={`rounded-xl py-2.5 px-2 text-center transition cursor-pointer ${
                  cat.out > 0
                    ? "bg-rose-500/[0.11] border border-rose-400/35 hover:border-rose-300/65 shadow-[inset_0_1px_0_rgba(253,164,175,0.18)]"
                    : "bg-slate-900/40 border border-slate-800/80 opacity-50 hover:opacity-80"
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300/90">
                  HẾT
                </div>
                <div className="text-lg font-extrabold text-rose-400 mt-0.5 tabular-nums">
                  {cat.out}
                </div>
              </button>
            </div>

            {/* Health Ratio Bar + Free slots footer */}
            <div className="space-y-1.5 pt-0.5">
              <div className="h-1.5 w-full rounded-full bg-slate-900/90 overflow-hidden flex gap-[2px] p-[1px] border border-white/[0.05]">
                {pctOk > 0 && (
                  <div
                    className="h-full rounded-full bg-emerald-400/80"
                    style={{ width: `${pctOk}%` }}
                  />
                )}
                {pctWarn > 0 && (
                  <div
                    className="h-full rounded-full bg-amber-400/85"
                    style={{ width: `${pctWarn}%` }}
                  />
                )}
                {pctDead > 0 && (
                  <div
                    className="h-full rounded-full bg-rose-500/90"
                    style={{ width: `${pctDead}%` }}
                  />
                )}
              </div>
              {freeSlots !== undefined && (
                <div className="text-[11px] text-slate-400">
                  Còn{" "}
                  <span className="font-bold text-emerald-300 tabular-nums">
                    {freeSlots}
                  </span>{" "}
                  slot trống
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
