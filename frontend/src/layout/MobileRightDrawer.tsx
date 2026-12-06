import React, { useEffect, useId, useRef, useState } from "react";
import { matchPath, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Building2,
  ChevronLeft,
  CreditCard,
  DollarSign,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Tag,
  Warehouse,
  X,
} from "lucide-react";
import { useAuth } from "@/shared/context/AuthContext";
import { isMobileAdminRoute } from "@/routes/mobileWebView";

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

interface DrawerModuleItem {
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
}

interface DrawerModuleGroup {
  id: string;
  title: string;
  items: DrawerModuleItem[];
}

const DRAWER_GROUPS: DrawerModuleGroup[] = [
  {
    id: "reports",
    title: "BÁO CÁO",
    items: [
      { label: "Tổng Quan", path: "/dashboard", icon: LayoutDashboard, accentClass: "text-cyan-300" },
      { label: "Tài Chính", path: "/finance", icon: DollarSign, accentClass: "text-emerald-300" },
    ],
  },
  {
    id: "sales",
    title: "BÁN HÀNG & ĐỐI SOÁT",
    items: [
      { label: "Đơn Hàng", path: "/orders", icon: ShoppingCart, accentClass: "text-sky-300" },
      { label: "Biên Lai", path: "/invoices", icon: Receipt, accentClass: "text-indigo-300" },
      { label: "Credit", path: "/credit", icon: CreditCard, accentClass: "text-violet-300" },
    ],
  },
  {
    id: "catalog",
    title: "SẢN PHẨM & GIÁ",
    items: [
      { label: "Bảng Giá", path: "/pricing", icon: Tag, accentClass: "text-amber-300" },
      { label: "Gói Sản Phẩm", path: "/package-products", icon: Package, accentClass: "text-orange-300" },
      { label: "Key", path: "/activation-keys", icon: KeyRound, accentClass: "text-yellow-300" },
    ],
  },
  {
    id: "supply",
    title: "NGUỒN HÀNG & KHO",
    items: [
      { label: "NCC", path: "/sources", icon: Building2, accentClass: "text-purple-300" },
      { label: "Kho Hàng", path: "/warehouse", icon: Warehouse, accentClass: "text-teal-300" },
    ],
  },
];

const ALL_MODULES = DRAWER_GROUPS.flatMap((group) => group.items);

export const MobileRightDrawer: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const touchStartXRef = useRef<number | null>(null);
  const headingId = useId();

  const currentModule =
    ALL_MODULES.find((item) => matchPath(item.path, pathname)) ??
    (isMobileAdminRoute(pathname)
      ? { label: "Mavryk Admin", path: pathname, icon: LayoutDashboard, accentClass: "text-cyan-300" }
      : ALL_MODULES[0]);

  const CurrentIcon = currentModule.icon;

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleOpenSettings = () => {
    setOpen(false);
    window.ReactNativeWebView?.postMessage("open-device-settings");
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      setOpen(false);
      navigate("/login", { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const handleDrawerTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    touchStartXRef.current = event.touches[0]?.clientX ?? null;
  };

  const handleDrawerTouchEnd = (event: React.TouchEvent<HTMLElement>) => {
    const startX = touchStartXRef.current;
    const endX = event.changedTouches[0]?.clientX ?? null;
    touchStartXRef.current = null;
    if (startX !== null && endX !== null && endX - startX > 64) {
      setOpen(false);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0b0f19]/92 px-3 py-2.5 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan-400/30 bg-cyan-500/12">
              <CurrentIcon className={`h-4 w-4 ${currentModule.accentClass}`} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold tracking-tight text-white">
                  {currentModule.label}
                </span>
                <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                  {currentModule.path}
                </span>
              </div>
              <p className="truncate text-[10px] text-slate-400">Mavryk Store Admin</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Mở menu điều hướng"
            aria-expanded={open}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-cyan-400/25 bg-slate-900/90 px-3 text-xs font-semibold text-cyan-200 transition active:scale-95 hover:border-cyan-400/45 hover:bg-slate-800"
          >
            <Menu className="h-4 w-4 text-cyan-300" />
            <span>Menu</span>
          </button>
        </div>
      </header>

      {/* Thumb-reachable edge tab kept clear of Android bottom gesture area */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Mở nhanh danh mục phân hệ"
          className="fixed right-0 top-[56%] z-20 flex -translate-y-1/2 items-center justify-center rounded-l-xl border border-r-0 border-cyan-400/30 bg-slate-900/90 py-3 pl-1 pr-0.5 text-cyan-300 shadow-lg shadow-black/40 backdrop-blur-md transition active:scale-95"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}

      {/* Slide-over Right Drawer */}
      <div
        className={`fixed inset-0 z-50 transition-opacity duration-200 ${
          open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden={!open}
      >
        <div
          className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
          onClick={() => setOpen(false)}
        />

        <aside
          role="dialog"
          aria-modal="true"
          aria-labelledby={headingId}
          onTouchStart={handleDrawerTouchStart}
          onTouchEnd={handleDrawerTouchEnd}
          className={`absolute inset-y-0 right-0 flex w-[88%] max-w-[336px] flex-col border-l border-white/10 bg-[#0d1323] text-slate-100 shadow-2xl transition-transform duration-200 ease-out ${
            open ? "translate-x-0" : "translate-x-full"
          }`}
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-3">
            <div className="min-w-0">
              <h2 id={headingId} className="truncate text-sm font-bold text-white">
                Mavryk Admin Menu
              </h2>
              <p className="text-[11px] text-slate-400">4 Nhóm · 10 Phân hệ</p>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 text-xs font-semibold text-cyan-200 transition active:scale-95"
            >
              <span>Đóng</span>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
            {DRAWER_GROUPS.map((group) => (
              <section key={group.id} className="space-y-1.5">
                <h3 className="px-1 text-[10px] font-bold tracking-[0.08em] text-slate-400">
                  {group.title}
                </h3>
                <div className="grid grid-cols-2 gap-1.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = Boolean(matchPath(item.path, pathname));
                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        onClick={() => setOpen(false)}
                        className={`flex min-h-[54px] flex-col justify-between rounded-xl border px-2.5 py-2 transition active:scale-[0.98] ${
                          active
                            ? "border-cyan-400/70 bg-cyan-500/14 text-white shadow-[0_0_0_1px_rgba(34,211,238,0.2)]"
                            : "border-white/8 bg-white/[0.03] text-slate-200 hover:border-white/15 hover:bg-white/[0.06]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              active ? "text-cyan-300" : item.accentClass
                            }`}
                          />
                          {active && (
                            <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
                          )}
                        </div>
                        <div className="mt-1 min-w-0">
                          <div className="truncate text-xs font-semibold leading-tight">
                            {item.label}
                          </div>
                          <div className="truncate text-[10px] text-slate-400">
                            {item.path}
                          </div>
                        </div>
                      </NavLink>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          <div className="space-y-2 border-t border-white/10 bg-[#0a0f1c] px-3 py-2.5">
            {user?.username && (
              <div className="flex items-center justify-between px-1 text-[11px] text-slate-400">
                <span>Tài khoản</span>
                <span className="font-semibold text-slate-200">{user.username}</span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleOpenSettings}
                className="flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08]"
              >
                <Settings className="h-3.5 w-3.5 text-slate-300" />
                <span>Cài đặt</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-2.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-60"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{loggingOut ? "Đang thoát..." : "Đăng xuất"}</span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
};
