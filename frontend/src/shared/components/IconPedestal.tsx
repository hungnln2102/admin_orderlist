import React from "react";

export type IconPedestalAccent =
  | "sky"
  | "emerald"
  | "amber"
  | "rose"
  | "purple"
  | "slate";

export type IconPedestalSize = "sm" | "md" | "lg";

interface IconPedestalProps {
  icon: React.ElementType;
  accent?: IconPedestalAccent;
  size?: IconPedestalSize;
  className?: string;
}

const ACCENT_STYLES: Record<IconPedestalAccent, React.CSSProperties> = {
  sky: {
    background: "linear-gradient(155deg, #38BDF8 0%, #0EA5E9 55%, #0284C7 100%)",
    color: "#FFFFFF",
    "--ic-lip": "#0369A1",
    "--ic-shadow": "rgba(14, 165, 233, 0.34)",
  } as React.CSSProperties,
  emerald: {
    background: "linear-gradient(155deg, #34D399 0%, #10B981 55%, #059669 100%)",
    color: "#FFFFFF",
    "--ic-lip": "#047857",
    "--ic-shadow": "rgba(16, 185, 129, 0.32)",
  } as React.CSSProperties,
  amber: {
    background: "linear-gradient(155deg, #FBBF24 0%, #F59E0B 55%, #D97706 100%)",
    color: "#291502",
    "--ic-lip": "#92400E",
    "--ic-shadow": "rgba(245, 158, 11, 0.34)",
  } as React.CSSProperties,
  rose: {
    background: "linear-gradient(155deg, #FB7185 0%, #F43F5E 55%, #E11D48 100%)",
    color: "#FFFFFF",
    "--ic-lip": "#BE123C",
    "--ic-shadow": "rgba(244, 63, 94, 0.32)",
  } as React.CSSProperties,
  purple: {
    background: "linear-gradient(155deg, #818CF8 0%, #6366F1 55%, #4F46E5 100%)",
    color: "#FFFFFF",
    "--ic-lip": "#3730A3",
    "--ic-shadow": "rgba(99, 102, 241, 0.34)",
  } as React.CSSProperties,
  slate: {
    background: "linear-gradient(155deg, #64748B 0%, #475569 55%, #334155 100%)",
    color: "#FFFFFF",
    "--ic-lip": "#1E293B",
    "--ic-shadow": "rgba(71, 85, 105, 0.32)",
  } as React.CSSProperties,
};

const SIZE_CLASSES: Record<IconPedestalSize, { box: string; icon: string }> = {
  sm: { box: "h-9 w-9 rounded-[11px]", icon: "h-4 w-4" },
  md: { box: "h-11 w-11 rounded-[13px]", icon: "h-5 w-5" },
  lg: { box: "h-12 w-12 rounded-[14px]", icon: "h-6 w-6" },
};

export const IconPedestal: React.FC<IconPedestalProps> = ({
  icon: Icon,
  accent = "sky",
  size = "md",
  className = "",
}) => {
  const s = SIZE_CLASSES[size];
  return (
    <div
      className={`icon-3d-pedestal shrink-0 ${s.box} ${className}`}
      style={ACCENT_STYLES[accent]}
    >
      <Icon className={s.icon} />
    </div>
  );
};
