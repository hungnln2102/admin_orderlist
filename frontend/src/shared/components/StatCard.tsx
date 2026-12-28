import React from "react";
import { ArrowUpRight, ArrowDownRight } from "lucide-react";

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ElementType;
  trend?: {
    value: string;
    isPositive: boolean;
  };
  accent?: "cyan" | "emerald" | "purple" | "rose" | "amber" | "fuchsia";
}

const PEDESTAL_THEMES = {
  cyan: {
    bg: "linear-gradient(145deg, #38BDF8 0%, #0284C7 55%, #1D4ED8 100%)",
    text: "#ffffff",
    lip: "#1E3A8A",
    shadow: "rgba(14, 165, 233, 0.42)",
  },
  emerald: {
    bg: "linear-gradient(145deg, #34D399 0%, #10B981 55%, #059669 100%)",
    text: "#022c22",
    lip: "#065F46",
    shadow: "rgba(16, 185, 129, 0.40)",
  },
  amber: {
    bg: "linear-gradient(145deg, #FBBF24 0%, #F59E0B 55%, #D97706 100%)",
    text: "#291502",
    lip: "#92400E",
    shadow: "rgba(245, 158, 11, 0.38)",
  },
  rose: {
    bg: "linear-gradient(145deg, #FB7185 0%, #E11D48 55%, #BE123C 100%)",
    text: "#ffffff",
    lip: "#881337",
    shadow: "rgba(225, 29, 72, 0.40)",
  },
  purple: {
    bg: "linear-gradient(145deg, #60A5FA 0%, #2563EB 55%, #1E40AF 100%)",
    text: "#ffffff",
    lip: "#1E3A8A",
    shadow: "rgba(59, 130, 246, 0.40)",
  },
  fuchsia: {
    bg: "linear-gradient(145deg, #38BDF8 0%, #0284C7 55%, #1D4ED8 100%)",
    text: "#ffffff",
    lip: "#1E3A8A",
    shadow: "rgba(14, 165, 233, 0.40)",
  },
};

/**
 * StatCard — Chuẩn C3 Compact Executive 3D (G1 Ocean Sapphire Depth).
 * Khối 3D gọn ngang, đế icon 3D 36px nổi khối, số liệu tabular-nums rõ ràng.
 */
export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  accent = "cyan",
}) => {
  const pedestal = PEDESTAL_THEMES[accent] || PEDESTAL_THEMES.cyan;

  const valStr = String(value);
  const hasCurrency = valStr.endsWith(" ₫") || valStr.endsWith("₫");
  const displayNum = hasCurrency ? valStr.replace(/\s?₫$/, "") : valStr;

  return (
    <div className="card-3d rounded-[15px] px-4 py-3.5 flex items-center gap-3.5 min-w-0">
      {/* 3D Icon Pedestal (36px) */}
      <div
        className="icon-3d-pedestal w-9 h-9 rounded-[11px] shrink-0"
        style={
          {
            background: pedestal.bg,
            color: pedestal.text,
            "--ic-lip": pedestal.lip,
            "--ic-shadow": pedestal.shadow,
          } as React.CSSProperties
        }
      >
        <Icon className="w-4 h-4 stroke-[2]" />
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-slate-400 truncate">
            {title}
          </span>
          {trend && (
            <span
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums shrink-0 border ${
                trend.isPositive
                  ? "bg-emerald-500/12 text-emerald-300 border-emerald-500/25"
                  : "bg-rose-500/12 text-rose-300 border-rose-500/25"
              }`}
            >
              {trend.isPositive ? (
                <ArrowUpRight className="w-3 h-3" />
              ) : (
                <ArrowDownRight className="w-3 h-3" />
              )}
              {trend.value}
            </span>
          )}
        </div>

        <div className="mt-0.5 flex items-baseline gap-1 min-w-0">
          <span className="text-lg sm:text-xl font-bold tracking-tight text-white tabular-nums truncate">
            {displayNum}
          </span>
          {hasCurrency && (
            <span className="text-xs font-semibold text-slate-400 shrink-0">₫</span>
          )}
        </div>

        {subtitle && (
          <div className="text-[11px] text-slate-400 truncate mt-0.5">
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
};
