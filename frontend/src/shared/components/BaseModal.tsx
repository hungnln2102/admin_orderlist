import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export type BaseModalSize = "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | "4xl" | "5xl";

export interface BaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  size?: BaseModalSize;
  borderClassName?: string;
  bodyClassName?: string;
  zIndexClassName?: string;
  closeOnBackdrop?: boolean;
  closeOnEsc?: boolean;
  hideCloseButton?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<BaseModalSize, string> = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-xl",
  "2xl": "max-w-2xl",
  "3xl": "max-w-3xl",
  "4xl": "max-w-4xl",
  "5xl": "max-w-5xl xl:max-w-6xl",
};

/**
 * BaseModal — Khung Modal 3D chuẩn Design System SSOT (G1 Ocean Sapphire Depth).
 * Tích hợp sẵn giới hạn chiều cao `max-h-[92vh]`, phần thân tự cuộn, cố định Header/Footer và hỗ trợ phím Escape.
 */
export const BaseModal: React.FC<BaseModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  size = "lg",
  borderClassName = "",
  bodyClassName = "p-4 sm:p-5",
  zIndexClassName = "z-[70]",
  closeOnBackdrop = false,
  closeOnEsc = true,
  hideCloseButton = false,
  footer,
  children,
}) => {
  useEffect(() => {
    if (!isOpen || !closeOnEsc) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, closeOnEsc, onClose]);

  if (!isOpen) return null;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      onClick={closeOnBackdrop ? onClose : undefined}
      className={`fixed inset-0 ${zIndexClassName} flex items-center justify-center p-3 sm:p-4 bg-[#03060c]/80 backdrop-blur-sm animate-in fade-in duration-200`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`outer-shell-3d ${borderClassName} rounded-[20px] sm:rounded-[22px] w-full ${SIZE_CLASSES[size]} max-h-[92vh] flex flex-col overflow-hidden`}
      >
        {(title || !hideCloseButton) && (
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-sky-400/15 bg-black/20 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {icon && <div className="shrink-0">{icon}</div>}
              <div className="min-w-0">
                {title && (
                  <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                    {title}
                  </h3>
                )}
                {subtitle && (
                  <p className="text-[11px] text-slate-400 mt-0.5">{subtitle}</p>
                )}
              </div>
            </div>
            {!hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <div className={`flex-1 overflow-y-auto custom-scrollbar ${bodyClassName}`}>
          {children}
        </div>

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 py-3.5 border-t border-sky-400/15 bg-black/25 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
};

export interface FormSectionProps {
  title: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/**
 * FormSection — Khối con 3D dùng bên trong BaseModal (3 khuôn Form A/B/C) và SlideOverDrawer.
 */
export const FormSection: React.FC<FormSectionProps> = ({
  title,
  icon,
  badge,
  className = "",
  children,
}) => {
  return (
    <div className={`sub-block-3d rounded-[14px] p-4 space-y-3 ${className}`}>
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
        <div className="flex items-center gap-2.5 min-w-0">
          {icon && <div className="shrink-0">{icon}</div>}
          <span className="text-xs font-bold text-white truncate">{title}</span>
        </div>
        {badge && <div className="shrink-0">{badge}</div>}
      </div>
      {children}
    </div>
  );
};
