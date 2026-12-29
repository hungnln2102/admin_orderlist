import React from "react";
import { IconPedestal, type IconPedestalAccent } from "./IconPedestal";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  icon: React.ElementType;
  iconAccent?: IconPedestalAccent;
  actions?: React.ReactNode;
  className?: string;
}

/**
 * Flush Page Header chuẩn G1 Ocean Sapphire Depth (không bọc card thừa).
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  badge,
  icon,
  iconAccent = "sky",
  actions,
  className = "",
}) => {
  return (
    <div
      className={`flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between ${className}`}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <IconPedestal icon={icon} accent={iconAccent} size="md" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white truncate">
              {title}
            </h1>
            {badge && (
              <span className="inline-flex items-center rounded-full border border-sky-400/25 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200 tabular-nums">
                {badge}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-400 truncate">{subtitle}</p>
          )}
        </div>
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
};
