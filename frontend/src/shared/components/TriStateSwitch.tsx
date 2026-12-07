import React from "react";

export type TriStateSwitchTone = "amber" | "slate" | "emerald" | "cyan" | "indigo" | "rose";
export type TriStateSwitchSize = "sm" | "md";

export interface TriStateSwitchOption<T extends string = string> {
  value: T;
  label: string;
  tone?: TriStateSwitchTone;
  title?: string;
}

export interface TriStateSwitchProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly [TriStateSwitchOption<T>, TriStateSwitchOption<T>, TriStateSwitchOption<T>];
  disabled?: boolean;
  size?: TriStateSwitchSize;
  showLabel?: boolean;
  ariaLabel?: string;
  className?: string;
}

const TONE_STYLES: Record<
  TriStateSwitchTone,
  { track: string; thumb: string; text: string }
> = {
  amber: {
    track: "bg-amber-500/25 border-amber-400/60 shadow-[0_0_12px_rgba(245,158,11,0.35)]",
    thumb: "bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.65)]",
    text: "text-amber-300",
  },
  slate: {
    track: "bg-slate-800/95 border-slate-600/70",
    thumb: "bg-slate-300",
    text: "text-slate-400",
  },
  emerald: {
    track: "bg-emerald-500/25 border-emerald-400/60 shadow-[0_0_12px_rgba(16,185,129,0.35)]",
    thumb: "bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.65)]",
    text: "text-emerald-300",
  },
  cyan: {
    track: "bg-cyan-500/25 border-cyan-400/60 shadow-[0_0_12px_rgba(6,182,212,0.35)]",
    thumb: "bg-cyan-400",
    text: "text-cyan-300",
  },
  indigo: {
    track: "bg-indigo-500/25 border-indigo-400/60 shadow-[0_0_12px_rgba(99,102,241,0.35)]",
    thumb: "bg-indigo-400",
    text: "text-indigo-300",
  },
  rose: {
    track: "bg-rose-500/25 border-rose-400/60 shadow-[0_0_12px_rgba(244,63,94,0.35)]",
    thumb: "bg-rose-400",
    text: "text-rose-300",
  },
};

const SIZE_STYLES: Record<
  TriStateSwitchSize,
  {
    track: string;
    thumb: string;
    positions: readonly [string, string, string];
    labelText: string;
  }
> = {
  sm: {
    track: "w-[54px] h-[20px]",
    thumb: "w-[14px] h-[14px] top-[2px] left-0",
    positions: ["translate-x-[2px]", "translate-x-[19px]", "translate-x-[36px]"],
    labelText: "text-[11px]",
  },
  md: {
    track: "w-[68px] h-[24px]",
    thumb: "w-[18px] h-[18px] top-[2px] left-0",
    positions: ["translate-x-[2px]", "translate-x-[24px]", "translate-x-[46px]"],
    labelText: "text-xs",
  },
};

/**
 * TriStateSwitch — Công tắc trượt 3 nấc (Trái / Giữa / Phải) chuẩn Design System.
 * Mỗi nấc là một nút radio độc lập để người dùng bấm 1 lần nhảy thẳng tới trạng thái mong muốn.
 */
export function TriStateSwitch<T extends string = string>({
  value,
  onChange,
  options,
  disabled = false,
  size = "sm",
  showLabel = false,
  ariaLabel = "Công tắc 3 trạng thái",
  className = "",
}: TriStateSwitchProps<T>) {
  const foundIndex = options.findIndex((opt) => opt.value === value);
  const activeIndex = foundIndex >= 0 ? foundIndex : 1;
  const activeOption = options[activeIndex];
  const activeTone = TONE_STYLES[activeOption.tone || "slate"] || TONE_STYLES.slate;
  const currentSize = SIZE_STYLES[size] || SIZE_STYLES.sm;

  const handleSelect = (e: React.MouseEvent, optionValue: T) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled && optionValue !== value) {
      onChange(optionValue);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (disabled) return;
    if (e.key === "ArrowRight" && idx < 2) {
      e.preventDefault();
      e.stopPropagation();
      onChange(options[idx + 1].value);
    } else if (e.key === "ArrowLeft" && idx > 0) {
      e.preventDefault();
      e.stopPropagation();
      onChange(options[idx - 1].value);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`inline-flex items-center gap-2 select-none ${
        disabled ? "opacity-55 cursor-not-allowed" : ""
      } ${className}`}
    >
      <div
        role="radiogroup"
        aria-label={ariaLabel}
        className={`relative inline-grid grid-cols-3 shrink-0 rounded-full border transition-all duration-200 ${currentSize.track} ${activeTone.track}`}
      >
        {/* Sliding thumb */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute rounded-full transition-transform duration-200 ease-out ${currentSize.thumb} ${activeTone.thumb} ${currentSize.positions[activeIndex]}`}
        />

        {/* 3 clickable position segments: Left | Center | Right */}
        {options.map((opt, idx) => {
          const isSelected = idx === activeIndex;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={opt.label}
              disabled={disabled}
              title={opt.title || opt.label}
              onClick={(e) => handleSelect(e, opt.value)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`relative z-10 flex items-center justify-center h-full w-full focus:outline-none ${
                disabled ? "cursor-not-allowed" : "cursor-pointer"
              }`}
            >
              <span
                className={`w-1 h-1 rounded-full transition-opacity ${
                  isSelected ? "opacity-0" : "bg-slate-400/50 hover:bg-white/80 opacity-80"
                }`}
              />
            </button>
          );
        })}
      </div>

      {showLabel && (
        <span className={`font-semibold whitespace-nowrap ${currentSize.labelText} ${activeTone.text}`}>
          {activeOption.label}
        </span>
      )}
    </div>
  );
}
