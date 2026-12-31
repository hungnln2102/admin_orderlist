import React, { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Menu, LogOut } from "lucide-react";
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
      <header className="sticky top-0 z-30 h-14 px-3 sm:px-5 bg-[#070B14]/92 backdrop-blur-xl border-b border-sky-400/15 flex items-center justify-between gap-3 shrink-0">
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
            <span
              className="icon-3d-pedestal w-7 h-7 rounded-lg text-[11px] font-extrabold tracking-tight text-white"
              style={
                {
                  background: "linear-gradient(145deg, #38BDF8 0%, #0284C7 55%, #1D4ED8 100%)",
                  "--ic-lip": "#1E3A8A",
                  "--ic-shadow": "rgba(14, 165, 233, 0.42)",
                } as React.CSSProperties
              }
            >
              MV
            </span>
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

        {/* Right: User Profile + Logout */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-sky-400/30 transition-all cursor-pointer"
            title="Thông tin tài khoản & Đổi mật khẩu"
          >
            <span className="w-6 h-6 rounded-lg bg-sky-500/20 border border-sky-400/35 text-sky-300 text-[11px] font-bold uppercase flex items-center justify-center">
              {user?.username ? user.username.charAt(0) : "A"}
            </span>
            <span className="text-xs font-medium text-slate-200 hidden sm:inline max-w-[130px] truncate">
              {user?.username || "Administrator"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="p-2 rounded-xl text-slate-400 hover:text-rose-300 hover:bg-rose-500/12 border border-transparent hover:border-rose-500/25 transition-all cursor-pointer"
            title="Đăng xuất"
            aria-label="Đăng xuất"
          >
            <LogOut className="w-4 h-4" />
          </button>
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
