import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, X } from "lucide-react";

export type SlideOverSize = "sm" | "md" | "lg" | "xl" | "2xl";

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
  hideCloseButton?: boolean;
  bodyClassName?: string;
  zIndexClassName?: string;
  children: React.ReactNode;
}

const WIDTH_CLASSES: Record<SlideOverSize, string> = {
  sm: "max-w-[400px]",
  md: "max-w-[470px]",
  lg: "max-w-[540px]",
  xl: "max-w-[640px]",
  "2xl": "max-w-[880px]",
};

const CLOSE_ANIMATION_MS = 250;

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
  hideCloseButton = false,
  bodyClassName = "p-4 space-y-3.5",
  zIndexClassName = "z-50",
  children,
}) => {
  const [mounted, setMounted] = useState(isOpen);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      return;
    }

    const timer = window.setTimeout(() => {
      setMounted(false);
    }, CLOSE_ANIMATION_MS);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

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

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    const touch = e.touches[0];
    if (touch) {
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    if (!touchStartRef.current) return;
    const touch = e.changedTouches[0];
    if (touch) {
      const dx = touch.clientX - touchStartRef.current.x;
      const dy = Math.abs(touch.clientY - touchStartRef.current.y);
      if (dx > 72 && dy < 60) {
        onClose();
      }
    }
    touchStartRef.current = null;
  };

  if (!mounted) return null;

  const drawerContent = (
    <div
      role="dialog"
      aria-modal="true"
      className={`fixed inset-0 ${zIndexClassName} flex justify-end ${isOpen ? "pointer-events-auto" : "pointer-events-none"}`}
    >
      {/* Backdrop */}
      <div
        onClick={closeOnBackdrop ? onClose : undefined}
        className={`fixed inset-0 bg-[#03060c]/75 ${isOpen ? "drawer-backdrop-in" : "drawer-backdrop-out"}`}
      />

      {/* Drawer Panel — Full height sát đỉnh/đáy/mép phải, trượt GPU từ frame 0 */}
      <aside
        onClick={(e) => e.stopPropagation()}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`relative z-10 h-[100dvh] w-full ${WIDTH_CLASSES[size]} outer-shell-3d rounded-none sm:rounded-l-[20px] rounded-r-none border-y-0 border-r-0 flex flex-col overflow-hidden ${
          isOpen ? "drawer-panel-in" : "drawer-panel-out"
        }`}
      >
        {/* Fixed Header */}
        <div className="px-3.5 sm:px-4 py-2.5 border-b border-sky-400/15 bg-black/25 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Mobile Back Button (< 640px) */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Quay lại"
              className="sm:hidden sub-block-3d w-9 h-9 rounded-xl flex items-center justify-center text-slate-200 hover:text-white active:scale-[0.95] transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            {icon && <div className="hidden sm:block shrink-0">{icon}</div>}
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

          <div className="flex items-center gap-1.5 shrink-0">
            {headerActions}
            {!hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className="hidden sm:inline-flex p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/[0.1] transition-colors cursor-pointer"
                aria-label="Đóng ngăn kéo"
              >
                <X className="w-4 h-4" />
              </button>
            )}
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
