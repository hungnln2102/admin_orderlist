import React, { useEffect, useId, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { ChevronRight, LogOut, MoreHorizontal, Settings } from "lucide-react";
import { BaseModal } from "@/shared/components/BaseModal";
import { useAuth } from "@/shared/context/AuthContext";
import { isMobileAdminRoute, MOBILE_MORE_ROUTES, MOBILE_PRIMARY_ROUTES } from "@/routes/mobileWebView";
import { NAVIGATION_GROUPS } from "./navigation";

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

const navigation = NAVIGATION_GROUPS.flatMap(group => group.items);
const primaryLabels: Record<string, string> = {
  "/dashboard": "Tổng quan",
  "/finance": "Tài chính",
  "/orders": "Đơn hàng",
  "/credit": "Credit",
  "/invoices": "Biên lai",
};
const moreLabels: Record<string, string> = {
  "/pricing": "Bảng giá",
  "/package-products": "Gói sản phẩm",
  "/activation-keys": "Mã kích hoạt",
  "/sources": "Nhà cung cấp",
  "/warehouse": "Kho",
};
const primaryItems = MOBILE_PRIMARY_ROUTES.map(path => ({
  ...navigation.find(item => item.path === path),
  path,
  label: primaryLabels[path],
}));
const moreItems = MOBILE_MORE_ROUTES.map(path => ({
  ...navigation.find(item => item.path === path),
  path,
  label: moreLabels[path],
}));

const focusStyle = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan-400";
const tabStyle = `flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 text-center text-[11px] font-semibold ${focusStyle}`;
const rowStyle = `flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium ${focusStyle}`;
const moreRoutePaths = new Set<string>(MOBILE_MORE_ROUTES);

export const MobileBottomNav: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialogTitle = useRef<HTMLSpanElement>(null);
  const titleId = useId();
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const dialog = dialogTitle.current?.closest<HTMLElement>('[role="dialog"]');
    if (!dialog) return;

    dialog.setAttribute("aria-labelledby", titleId);
    const focusable = () => Array.from(
      dialog.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)")
    );
    focusable()[0]?.focus();
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const elements = focusable();
      const first = elements[0];
      const last = elements[elements.length - 1];
      const active = document.activeElement;
      if (!dialog.contains(active) || (event.shiftKey ? active === first : active === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    const opener = trigger.current;
    dialog.addEventListener("keydown", trapFocus);
    return () => {
      dialog.removeEventListener("keydown", trapFocus);
      opener?.focus();
    };
  }, [open, titleId]);

  if (!user || !isMobileAdminRoute(pathname)) return null;

  const handleLogout = async () => {
    setLoggingOut(true);
    await logout();
    navigate("/login", { replace: true });
  };
  const openSettings = () => {
    setOpen(false);
    window.ReactNativeWebView?.postMessage("open-device-settings");
  };
  const moreActive = moreRoutePaths.has(pathname.toLowerCase().replace(/\/+$/, ""));

  return (
    <>
      <nav aria-label="Điều hướng chính" className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-[#070a11] pb-[env(safe-area-inset-bottom)]">
        <div className="grid h-16 grid-cols-5">
          {primaryItems.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              className={({ isActive }) => `${tabStyle} ${isActive ? "bg-cyan-400/10 text-cyan-300" : "text-slate-400"}`}
            >
              {Icon && <Icon className="h-5 w-5" aria-hidden="true" />}
              <span>{label}</span>
            </NavLink>
          ))}
          <button
            ref={trigger}
            type="button"
            onClick={() => setOpen(true)}
            className={`${tabStyle} ${moreActive ? "bg-cyan-400/10 text-cyan-300" : "text-slate-400"}`}
            aria-haspopup="dialog"
            aria-expanded={open}
          >
            <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
            <span>Thêm</span>
          </button>
        </div>
      </nav>
      <BaseModal
        isOpen={open}
        onClose={() => setOpen(false)}
        title={<span ref={dialogTitle} id={titleId}>Thêm</span>}
        size="sm"
        bodyClassName="p-3"
        closeOnBackdrop
      >
        <nav aria-label="Trang bổ sung" className="space-y-1">
          {moreItems.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              onClick={() => setOpen(false)}
              className={({ isActive }) => `${rowStyle} ${isActive ? "bg-cyan-400/10 text-cyan-300" : "text-slate-200 hover:bg-slate-800"}`}
            >
              {Icon && <Icon className="h-5 w-5" aria-hidden="true" />}
              <span className="flex-1">{label}</span>
              <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
            </NavLink>
          ))}
        </nav>
        <div className="mt-3 space-y-1 border-t border-slate-800 pt-3">
          <button type="button" onClick={openSettings} className={`${rowStyle} text-slate-200 hover:bg-slate-800`}>
            <Settings className="h-5 w-5" aria-hidden="true" />
            Cài đặt thiết bị
          </button>
          <p className="truncate px-3 pt-2 text-xs text-slate-400">{user.username}</p>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className={`${rowStyle} text-rose-300 hover:bg-rose-500/10 disabled:opacity-60`}
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
            {loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}
          </button>
        </div>
      </BaseModal>
    </>
  );
};
