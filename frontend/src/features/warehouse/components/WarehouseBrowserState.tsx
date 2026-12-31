import React from "react";

const BROWSER_STATE_META: Record<
  string,
  { label: string; dotClass: string; textClass: string }
> = {
  starting: {
    label: "Đang mở Chrome",
    dotClass: "bg-sky-400 animate-pulse",
    textClass: "text-sky-300",
  },
  running: {
    label: "Chrome đang mở",
    dotClass: "bg-emerald-400",
    textClass: "text-emerald-300",
  },
  closing: {
    label: "Đang đóng Chrome",
    dotClass: "bg-amber-400 animate-pulse",
    textClass: "text-amber-300",
  },
  closed: {
    label: "Chrome đã đóng",
    dotClass: "bg-slate-500",
    textClass: "text-slate-400",
  },
  checking: {
    label: "Đang chạy tác vụ nền",
    dotClass: "bg-sky-400 animate-pulse",
    textClass: "text-sky-300",
  },
  unavailable: {
    label: "Chưa kết nối helper",
    dotClass: "bg-slate-600",
    textClass: "text-slate-500",
  },
};

export function WarehouseBrowserState({
  state,
  inline = false,
}: {
  state?: string;
  inline?: boolean;
}) {
  if (!state) return null;
  const meta = BROWSER_STATE_META[state] || {
    label: state,
    dotClass: "bg-slate-500",
    textClass: "text-slate-400",
  };

  return (
    <span
      className={`${inline ? "inline-flex" : "flex mt-1"} items-center gap-1.5 text-[11px] font-medium ${meta.textClass}`}
      role="status"
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`} />
      <span className="truncate">{meta.label}</span>
    </span>
  );
}
