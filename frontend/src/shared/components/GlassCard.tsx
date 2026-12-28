import React from "react";

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  glow?: "cyan" | "emerald" | "purple" | "rose" | "amber" | "none";
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  className = "",
  glow = "none",
  ...props
}) => {
  const borderMap = {
    cyan: "border-sky-400/28",
    emerald: "border-emerald-400/26",
    purple: "border-sky-400/24",
    rose: "border-rose-400/26",
    amber: "border-amber-400/26",
    none: "",
  };

  return (
    <div
      className={`card-3d rounded-[16px] p-5 relative overflow-hidden ${borderMap[glow]} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};
