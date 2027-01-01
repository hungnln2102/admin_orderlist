import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Menu, LogOut, ChevronDown, KeyRound, ShieldCheck } from "lucide-react";
import { NAVIGATION_GROUPS } from "./navigation";
import { useAuth } from "@/shared/context/AuthContext";
import { SidebarProfileModal } from "./SidebarProfileModal";

interface HeaderProps {
  isMenuOpen: boolean;
  onToggleMenu: () => void;
}

export const Header: React.FC<HeaderProps> = ({ isMenuOpen, onToggleMenu }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isUserMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsUserMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isUserMenuOpen]);

  const currentNav = useMemo(() => {
    for (const group of NAVIGATION_GROUPS) {
      const found = group.items.find(
        (item) =>
          location.pathname === item.path ||
          location.pathname.startsWith(`${item.path}/`)
      );
      if (found) {
        return { group: group.shortLabel, page: found.name };
      }
    }
    return null;
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <>
      <header className="fixed top-0 inset-x-0 z-30 h-14 px-3 sm:px-5 bg-[#070B14]/92 backdrop-blur-xl border-b border-sky-400/15 flex items-center justify-between gap-3 shrink-0">
        {/* Left: Hamburger + Brand Mark + Breadcrumb */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleMenu}
            aria-label={isMenuOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
            aria-expanded={isMenuOpen}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer shrink-0"
            title="Mở / Đóng Menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => navigate("/finance")}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer group"
          >
            <img
              src="/mavryk-logo-white.png"
              alt="Mavryk Store"
              className="h-8 w-auto object-contain select-none transition-opacity group-hover:opacity-90"
            />
            <span className="text-sm font-bold tracking-tight text-white hidden sm:inline">
              Mavryk Store
            </span>
          </button>

          {currentNav && (
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 pl-2 border-l border-white/[0.08] min-w-0">
              <span className="shrink-0">{currentNav.group}</span>
              <span className="text-slate-600">/</span>
              <span className="font-semibold text-slate-100 truncate">
                {currentNav.page}
              </span>
            </div>
          )}
        </div>

        {/* Right: Unified User Profile & Logout Dropdown */}
        <div ref={userMenuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setIsUserMenuOpen((prev) => !prev)}
            aria-haspopup="menu"
            aria-expanded={isUserMenuOpen}
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer ${
              isUserMenuOpen
                ? "bg-white/[0.09] border-sky-400/40 shadow-[0_0_16px_rgba(56,189,248,0.15)]"
                : "bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] hover:border-sky-400/30"
            }`}
            title="Tài khoản quản trị"
          >
            <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-sky-400/30 via-blue-500/25 to-indigo-500/30 border border-sky-400/45 text-sky-300 shadow-[0_0_10px_rgba(56,189,248,0.25)] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-semibold text-slate-100 hidden sm:inline max-w-[130px] truncate">
              {user?.username || "Administrator"}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
                isUserMenuOpen ? "rotate-180 text-sky-300" : ""
              }`}
            />
          </button>

          {isUserMenuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-52 rounded-2xl bg-[#0D1526]/98 backdrop-blur-xl border border-sky-400/20 shadow-[0_16px_40px_rgba(0,0,0,0.65)] p-1.5 z-50 animate-in fade-in zoom-in-95 duration-150"
            >
              <div className="px-3 py-2 border-b border-white/[0.07] mb-1 flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-400/30 via-blue-500/25 to-indigo-500/30 border border-sky-400/45 text-sky-300 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {user?.username || "Administrator"}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {user?.role || "Quản trị viên"}
                  </div>
                </div>
              </div>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsUserMenuOpen(false);
                  setShowProfileModal(true);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-medium text-slate-200 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Đổi mật khẩu</span>
              </button>

              <div className="my-1 border-t border-white/[0.07]" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsUserMenuOpen(false);
                  void handleLogout();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-medium text-rose-300 hover:text-rose-200 hover:bg-rose-500/12 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Thoát</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <SidebarProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        username={user?.username}
        role={user?.role}
      />
    </>
  );
};
