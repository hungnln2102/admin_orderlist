import React, { useState, useEffect, useMemo } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { NAVIGATION_GROUPS } from "./navigation";
import { useAuth } from "@/shared/context/AuthContext";
import { preloadRoute } from "@/routes/routeLoaders";
import { SidebarProfileModal } from "./SidebarProfileModal";
import { Search, ChevronDown, X, Menu, LogOut } from "lucide-react";

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

const OPEN_GROUP_STORAGE_KEY = "v2_sidebar_open_group";

function isPathMatching(pathname: string, itemPath: string): boolean {
  return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
}

/**
 * Sidebar — YouTube-style Left Slide-Over Navigation Drawer (G1 Ocean Sapphire Depth).
 * Trượt mượt từ cạnh trái khi bấm ☰, không xô lệch bảng dữ liệu bên dưới, 1 màu G1 đồng nhất.
 */
export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchTerm, setSearchTerm] = useState("");
  const [showProfileModal, setShowProfileModal] = useState(false);

  const activeGroupName = useMemo(() => {
    const matched = NAVIGATION_GROUPS.find((group) =>
      group.items.some((item) => isPathMatching(location.pathname, item.path))
    );
    return matched?.groupName ?? null;
  }, [location.pathname]);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    NAVIGATION_GROUPS.forEach((g) => {
      initial[g.groupName] = true;
    });
    const saved = localStorage.getItem(OPEN_GROUP_STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
          return { ...initial, ...parsed };
        }
      } catch {
        // ignore legacy string value
      }
    }
    return initial;
  });

  useEffect(() => {
    if (!activeGroupName) return;
    setOpenGroups((prev) => {
      if (prev[activeGroupName]) return prev;
      const next = { ...prev, [activeGroupName]: true };
      localStorage.setItem(OPEN_GROUP_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, [activeGroupName]);

  const toggleGroup = (groupName: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [groupName]: !prev[groupName] };
      localStorage.setItem(OPEN_GROUP_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const handleLogout = async () => {
    onClose();
    await logout();
    navigate("/login");
  };

  const query = searchTerm.toLowerCase().trim();
  const isSearching = Boolean(query);

  const filteredGroups = NAVIGATION_GROUPS.map((group) => {
    if (!isSearching) return group;
    const matchGroup = group.groupName.toLowerCase().includes(query);
    const items = matchGroup
      ? group.items
      : group.items.filter((item) => item.name.toLowerCase().includes(query));
    return { ...group, items };
  }).filter((group) => group.items.length > 0);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      if (searchTerm) {
        setSearchTerm("");
      } else {
        onClose();
      }
      return;
    }
    if (e.key === "Enter" && filteredGroups.length > 0 && filteredGroups[0].items.length > 0) {
      const firstTarget = filteredGroups[0].items[0];
      setSearchTerm("");
      onClose();
      navigate(firstTarget.path);
    }
  };

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        aria-hidden={!isOpen}
        className={`fixed inset-0 z-40 bg-[#03060c]/60 transition-opacity duration-300 ${
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* YouTube-Style Slide-Over Left Drawer */}
      <aside
        aria-label="Menu điều hướng"
        className={`fixed top-0 left-0 bottom-0 z-50 w-[272px] bg-[#0A111F] border-r border-sky-400/20 shadow-[16px_0_48px_-12px_rgba(0,0,0,0.88)] flex flex-col select-none transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Drawer Header (matches Topbar height 56px) */}
        <div className="h-14 px-3.5 border-b border-sky-400/15 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors shrink-0"
              aria-label="Đóng menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <span
              className="icon-3d-pedestal w-7 h-7 rounded-lg text-[11px] font-extrabold tracking-tight text-white shrink-0"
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

            <div className="truncate">
              <div className="text-sm font-bold text-white leading-none tracking-tight">
                Mavryk Store
              </div>
              <span className="text-[10px] font-medium text-slate-400 block mt-0.5">
                Quản trị hệ thống
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/[0.06] cursor-pointer shrink-0"
            aria-label="Đóng menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Menu Filter (Input M2) */}
        <div className="px-3 py-2.5 border-b border-white/[0.06] shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Tìm menu nhanh..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              className="input-m2 w-full rounded-xl pl-8 pr-7 py-1.5 text-xs placeholder:text-slate-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Xóa từ khóa"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Navigation Groups — Unified G1 Accent */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {filteredGroups.map((group, idx) => {
            const groupOpen = isSearching || Boolean(openGroups[group.groupName]);
            const hasActive = group.items.some((item) =>
              isPathMatching(location.pathname, item.path)
            );

            return (
              <div
                key={group.groupName}
                className={idx > 0 ? "pt-2 border-t border-white/[0.06]" : ""}
              >
                <button
                  type="button"
                  onClick={() => toggleGroup(group.groupName)}
                  aria-expanded={groupOpen}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    hasActive ? "text-sky-300" : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <span className="truncate">{group.groupName}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 shrink-0 ${
                      groupOpen ? "" : "-rotate-90"
                    }`}
                  />
                </button>

                {groupOpen && (
                  <div className="space-y-0.5 mt-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.path}
                          to={item.path}
                          onClick={onClose}
                          onPointerEnter={() => preloadRoute(item.path)}
                          onFocus={() => preloadRoute(item.path)}
                          className={({ isActive }) =>
                            `relative flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all duration-150 ${
                              isActive
                                ? "bg-sky-500/15 text-white font-semibold border border-sky-400/30 shadow-[inset_0_1px_0_rgba(186,230,253,0.16)]"
                                : "text-slate-300 hover:text-white hover:bg-white/[0.05] border border-transparent"
                            }`
                          }
                        >
                          {({ isActive }) => (
                            <>
                              <span
                                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                                  isActive
                                    ? "bg-sky-500/20 text-sky-300"
                                    : "bg-white/[0.04] text-slate-400"
                                }`}
                              >
                                <Icon className="w-4 h-4" />
                              </span>
                              <span className="truncate flex-1">{item.name}</span>
                              {item.badge && (
                                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-md bg-sky-500/20 text-sky-300 border border-sky-400/30 shrink-0">
                                  {item.badge}
                                </span>
                              )}
                            </>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {filteredGroups.length === 0 && (
            <div className="px-3 py-6 text-center text-xs text-slate-500">
              Không tìm thấy mục nào khớp "{searchTerm}".
            </div>
          )}
        </nav>

        {/* Footer Profile & Logout */}
        <div className="p-2.5 border-t border-sky-400/15 bg-black/25 shrink-0">
          <div
            onClick={() => setShowProfileModal(true)}
            className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.03] border border-white/[0.07] hover:border-sky-400/30 hover:bg-white/[0.05] transition-all cursor-pointer"
            title="Xem thông tin tài khoản & Đổi mật khẩu"
          >
            <div className="relative shrink-0">
              <div className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/35 text-sky-300 font-bold uppercase text-xs flex items-center justify-center">
                {user?.username ? user.username.charAt(0) : "A"}
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-[#0A111F]" />
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-white truncate">
                {user?.username || "Administrator"}
              </p>
              <p className="text-[10px] font-medium text-emerald-400 truncate mt-0.5">
                {user?.role || "admin"}
              </p>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleLogout();
              }}
              className="p-1.5 text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 rounded-lg transition-colors shrink-0 cursor-pointer"
              title="Đăng xuất khỏi hệ thống"
              aria-label="Đăng xuất"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <SidebarProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        username={user?.username}
        role={user?.role}
      />
    </>
  );
};
