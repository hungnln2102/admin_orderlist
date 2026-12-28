import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export type SlideOverSize = "sm" | "md" | "lg" | "xl";

export interface SlideOverDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  size?: SlideOverSize;
  closeOnBackdrop?: boolean;
  closeOnEsc?: boolean;
  bodyClassName?: string;
  children: React.ReactNode;
}

const WIDTH_CLASSES: Record<SlideOverSize, string> = {
  sm: "max-w-[400px]",
  md: "max-w-[470px]",
  lg: "max-w-[540px]",
  xl: "max-w-[640px]",
};

/**
 * SlideOverDrawer — Ngăn kéo trượt từ cạnh phải chuẩn Design System SSOT (G1 + L-YT4).
 * Dùng cho màn hình Xem chi tiết & Thao tác nhanh (Đơn hàng, Lô biên lai, Nhà cung cấp, Kho...).
 */
export const SlideOverDrawer: React.FC<SlideOverDrawerProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  headerActions,
  footer,
  size = "md",
  closeOnBackdrop = true,
  closeOnEsc = true,
  bodyClassName = "p-4 space-y-3.5",
  children,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (closeOnEsc && e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, closeOnEsc, onClose]);

  if (!isOpen) return null;

  const drawerContent = (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex justify-end"
    >
      {/* Backdrop */}
      <div
        onClick={closeOnBackdrop ? onClose : undefined}
        className="fixed inset-0 bg-[#03060c]/70 backdrop-blur-[2px] animate-in fade-in duration-200"
      />

      {/* Drawer Panel */}
      <aside
        onClick={(e) => e.stopPropagation()}
        className={`relative z-10 m-2 sm:m-3 w-[calc(100vw-16px)] sm:w-[calc(100vw-24px)] ${WIDTH_CLASSES[size]} max-h-[calc(100dvh-16px)] sm:max-h-[calc(100dvh-24px)] outer-shell-3d rounded-[20px] sm:rounded-[22px] flex flex-col overflow-hidden animate-in slide-in-from-right duration-300`}
      >
        {/* Fixed Header */}
        <div className="px-4 py-3.5 border-b border-sky-400/15 bg-black/25 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && <div className="shrink-0">{icon}</div>}
            <div className="min-w-0">
              {title && (
                <div className="text-sm font-bold text-white leading-snug flex items-center gap-2 flex-wrap">
                  {title}
                </div>
              )}
              {subtitle && (
                <p className="text-[11px] text-slate-400 truncate mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/[0.1] transition-colors cursor-pointer"
              aria-label="Đóng ngăn kéo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className={`flex-1 overflow-y-auto custom-scrollbar ${bodyClassName}`}>
          {children}
        </div>

        {/* Fixed Footer */}
        {footer && (
          <div className="px-4 py-3 border-t border-sky-400/15 bg-black/25 flex items-center justify-between gap-2 shrink-0">
            {footer}
          </div>
        )}
      </aside>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(drawerContent, document.body) : drawerContent;
};
