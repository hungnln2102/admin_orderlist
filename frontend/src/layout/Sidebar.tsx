import React, { useState, useCallback, useEffect, useMemo } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { NAVIGATION_GROUPS, type NavGroupAccent } from "./navigation";
import { useAuth } from "@/shared/context/AuthContext";
import { preloadRoute } from "@/routes/routeLoaders";
import { SidebarRailTooltip, type RailTooltipState } from "./SidebarRailTooltip";
import { SidebarProfileModal } from "./SidebarProfileModal";
import {
  Search,
  ChevronDown,
  Sparkles,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
} from "lucide-react";

interface SidebarProps {
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

const OPEN_GROUP_STORAGE_KEY = "v2_sidebar_open_group";

const GROUP_ACCENT_STYLES: Record<
  NavGroupAccent,
  {
    dot: string;
    activeHeader: string;
    activeWrap: string;
    activeIconBox: string;
    activeBar: string;
    hoverIcon: string;
  }
> = {
  cyan: {
    dot: "bg-cyan-400",
    activeHeader: "text-cyan-300",
    activeWrap:
      "bg-gradient-to-r from-cyan-500/14 via-sky-500/8 to-transparent text-white border border-cyan-400/30 shadow-[0_6px_18px_-8px_rgba(34,211,238,0.45)]",
    activeIconBox: "bg-cyan-500/20 border-cyan-400/35 text-cyan-300",
    activeBar: "bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.85)]",
    hoverIcon: "group-hover:text-cyan-300",
  },
  emerald: {
    dot: "bg-emerald-400",
    activeHeader: "text-emerald-300",
    activeWrap:
      "bg-gradient-to-r from-emerald-500/14 via-teal-500/8 to-transparent text-white border border-emerald-400/30 shadow-[0_6px_18px_-8px_rgba(52,211,153,0.45)]",
    activeIconBox: "bg-emerald-500/20 border-emerald-400/35 text-emerald-300",
    activeBar: "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.85)]",
    hoverIcon: "group-hover:text-emerald-300",
  },
  amber: {
    dot: "bg-amber-400",
    activeHeader: "text-amber-300",
    activeWrap:
      "bg-gradient-to-r from-amber-500/14 via-orange-500/8 to-transparent text-white border border-amber-400/30 shadow-[0_6px_18px_-8px_rgba(251,191,36,0.45)]",
    activeIconBox: "bg-amber-500/20 border-amber-400/35 text-amber-300",
    activeBar: "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.85)]",
    hoverIcon: "group-hover:text-amber-300",
  },
  purple: {
    dot: "bg-purple-400",
    activeHeader: "text-purple-300",
    activeWrap:
      "bg-gradient-to-r from-purple-500/14 via-fuchsia-500/8 to-transparent text-white border border-purple-400/30 shadow-[0_6px_18px_-8px_rgba(192,132,252,0.45)]",
    activeIconBox: "bg-purple-500/20 border-purple-400/35 text-purple-300",
    activeBar: "bg-purple-400 shadow-[0_0_10px_rgba(192,132,252,0.85)]",
    hoverIcon: "group-hover:text-purple-300",
  },
  sky: {
    dot: "bg-sky-400",
    activeHeader: "text-sky-300",
    activeWrap:
      "bg-gradient-to-r from-sky-500/14 via-cyan-500/8 to-transparent text-white border border-sky-400/30 shadow-[0_6px_18px_-8px_rgba(56,189,248,0.45)]",
    activeIconBox: "bg-sky-500/20 border-sky-400/35 text-sky-300",
    activeBar: "bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]",
    hoverIcon: "group-hover:text-sky-300",
  },
  indigo: {
    dot: "bg-indigo-400",
    activeHeader: "text-indigo-300",
    activeWrap:
      "bg-gradient-to-r from-indigo-500/14 via-blue-500/8 to-transparent text-white border border-indigo-400/30 shadow-[0_6px_18px_-8px_rgba(129,140,248,0.45)]",
    activeIconBox: "bg-indigo-500/20 border-indigo-400/35 text-indigo-300",
    activeBar: "bg-indigo-400 shadow-[0_0_10px_rgba(129,140,248,0.85)]",
    hoverIcon: "group-hover:text-indigo-300",
  },
};

function isPathMatching(pathname: string, itemPath: string): boolean {
  return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
}

export const Sidebar: React.FC<SidebarProps> = ({
  isMobileOpen,
  onCloseMobile,
  isCollapsed,
  onToggleCollapse,
}) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchTerm, setSearchTerm] = useState("");
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [railTooltip, setRailTooltip] = useState<RailTooltipState | null>(null);

  // Trên Mobile Drawer (< lg), luôn hiển thị full sidebar (không thu gọn thành icon rail)
  const isRail = isCollapsed && !isMobileOpen;

  const activeGroupName = useMemo(() => {
    const matched = NAVIGATION_GROUPS.find((group) =>
      group.items.some((item) => isPathMatching(location.pathname, item.path))
    );
    return matched?.groupName ?? null;
  }, [location.pathname]);

  // Single-Accordion: lưu nhóm đang mở vào localStorage & ưu tiên nhóm chứa route hiện tại
  const [openGroup, setOpenGroup] = useState<string | null>(() => {
    if (activeGroupName) return activeGroupName;
    const saved = localStorage.getItem(OPEN_GROUP_STORAGE_KEY);
    if (saved && NAVIGATION_GROUPS.some((g) => g.groupName === saved)) {
      return saved;
    }
    return NAVIGATION_GROUPS[0]?.groupName ?? null;
  });

  // Tự động mở nhóm chứa trang đang xem khi chuyển route
  useEffect(() => {
    if (!activeGroupName) return;
    setOpenGroup(activeGroupName);
    localStorage.setItem(OPEN_GROUP_STORAGE_KEY, activeGroupName);
  }, [activeGroupName]);

  const toggleGroup = (groupName: string) => {
    setOpenGroup((prev) => {
      const next = prev === groupName ? null : groupName;
      if (next) {
        localStorage.setItem(OPEN_GROUP_STORAGE_KEY, next);
      } else {
        localStorage.removeItem(OPEN_GROUP_STORAGE_KEY);
      }
      return next;
    });
  };

  const handleLogout = async () => {
    setRailTooltip(null);
    await logout();
    navigate("/login");
  };

  const showRailTooltip = useCallback(
    (
      e: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>,
      label: string,
      groupName?: string,
      accent?: NavGroupAccent
    ) => {
      if (!isRail) return;
      const rect = e.currentTarget.getBoundingClientRect();
      setRailTooltip({
        label,
        groupName,
        accent,
        top: rect.top + rect.height / 2,
        left: rect.right + 12,
      });
    },
    [isRail]
  );

  const hideRailTooltip = useCallback(() => {
    setRailTooltip(null);
  }, []);

  const query = searchTerm.toLowerCase().trim();
  const isSearching = Boolean(query) && !isRail;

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
      setSearchTerm("");
      return;
    }
    if (e.key === "Enter" && filteredGroups.length > 0 && filteredGroups[0].items.length > 0) {
      const firstTarget = filteredGroups[0].items[0];
      setSearchTerm("");
      onCloseMobile();
      navigate(firstTarget.path);
    }
  };

  return (
    <>
      {/* Backdrop cho Mobile */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-sm lg:hidden transition-opacity duration-300"
        />
      )}

      <aside
        className={`fixed top-0 left-0 z-50 h-screen transition-all duration-300 ease-in-out select-none lg:p-2 ${
          isRail ? "lg:w-[76px]" : "lg:w-[272px]"
        } w-[272px] ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {/* Floating Bento Container */}
        <div className="h-full w-full lg:rounded-2xl bg-[#080d18]/95 backdrop-blur-2xl border-r lg:border border-white/[0.08] lg:shadow-[0_20px_50px_-14px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden">
          {/* Brand Header */}
          <div
            className={`h-14 border-b border-white/[0.06] flex items-center shrink-0 transition-all ${
              isRail ? "lg:justify-center lg:px-2 px-3.5 justify-between" : "justify-between px-3.5"
            }`}
          >
            <div className={`flex items-center min-w-0 ${isRail ? "lg:gap-0 gap-2.5" : "gap-2.5"}`}>
              <button
                type="button"
                onClick={() => {
                  if (isRail) {
                    hideRailTooltip();
                    onToggleCollapse();
                  }
                }}
                onMouseEnter={(e) =>
                  showRailTooltip(e, "MAVRYK STORE • Bấm để mở rộng menu")
                }
                onMouseLeave={hideRailTooltip}
                aria-label={isRail ? "Mở rộng menu sidebar" : "MAVRYK STORE"}
                className={`relative group shrink-0 ${
                  isRail ? "lg:cursor-pointer" : "cursor-default"
                }`}
              >
                <div className="absolute -inset-0.5 bg-gradient-to-br from-cyan-500/60 via-sky-500/40 to-indigo-500/60 rounded-xl blur-[3px] opacity-65 group-hover:opacity-100 transition duration-300" />
                <div className="relative w-8 h-8 rounded-xl bg-[#0b101d] flex items-center justify-center border border-white/[0.12] shadow-inner">
                  <Sparkles className="w-4 h-4 text-cyan-300" />
                </div>
              </button>

              <div className={`truncate ${isRail ? "lg:hidden" : ""}`}>
                <h1 className="font-black text-[13px] text-white tracking-wide leading-none gradient-text-cyan">
                  MAVRYK STORE
                </h1>
                <span className="text-[9.5px] font-bold text-cyan-400/80 tracking-[0.14em] uppercase block mt-1">
                  Hệ Thống Quản Lý
                </span>
              </div>
            </div>

            {/* Desktop Collapse Toggle tích hợp gọn trong Header */}
            {!isRail && (
              <button
                type="button"
                onClick={() => {
                  setRailTooltip(null);
                  onToggleCollapse();
                }}
                title="Thu gọn menu"
                aria-label="Thu gọn menu sidebar"
                className="hidden lg:flex items-center justify-center p-1.5 rounded-lg text-slate-500 hover:text-cyan-300 hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/[0.06] shrink-0 cursor-pointer"
              aria-label="Đóng menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Nút mở rộng nhỏ gọn khi đang ở chế độ Icon Rail */}
          {isRail && (
            <div className="hidden lg:flex justify-center py-2 border-b border-white/[0.05] shrink-0">
              <button
                type="button"
                onClick={() => {
                  setRailTooltip(null);
                  onToggleCollapse();
                }}
                onMouseEnter={(e) => showRailTooltip(e, "Mở rộng menu")}
                onMouseLeave={hideRailTooltip}
                aria-label="Mở rộng menu sidebar"
                className="w-10 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-cyan-300 hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Navigation Filter Search (Chỉ hiển thị khi mở rộng) */}
          {!isRail && (
            <div className="px-3 py-2 border-b border-white/[0.05] shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Tìm menu nhanh..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  className="w-full bg-white/[0.03] border border-white/[0.07] rounded-xl pl-8 pr-7 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/25 focus:border-cyan-400/45 focus:bg-white/[0.05] transition-all"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 cursor-pointer"
                    aria-label="Xóa từ khóa tìm kiếm"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Nav Menu Items List */}
          <nav
            aria-label="Điều hướng chính"
            onScroll={hideRailTooltip}
            className={`flex-1 overflow-y-auto custom-scrollbar ${
              isRail ? "lg:px-1.5 lg:py-2.5 p-2.5 space-y-2" : "px-2.5 py-2.5 space-y-1.5"
            }`}
          >
            {filteredGroups.map((group, groupIdx) => {
              const accent = GROUP_ACCENT_STYLES[group.accent];
              const hasActiveItem = group.items.some((item) =>
                isPathMatching(location.pathname, item.path)
              );
              const isOpen = isSearching || openGroup === group.groupName;

              return (
                <div
                  key={group.groupName}
                  className={`${
                    groupIdx > 0
                      ? isRail
                        ? "lg:pt-2 lg:border-t lg:border-white/[0.07] pt-2 border-t border-white/[0.05]"
                        : "pt-1.5 border-t border-white/[0.05]"
                      : ""
                  }`}
                >
                  {/* Tiêu đề khu vực: chế độ Mở rộng */}
                  {!isRail && (
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.groupName)}
                      aria-expanded={isOpen}
                      className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-[10.5px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                        hasActiveItem && !isOpen
                          ? `${accent.activeHeader} bg-white/[0.03]`
                          : isOpen
                            ? "text-slate-200 hover:bg-white/[0.04]"
                            : "text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${accent.dot} ${
                            isOpen || hasActiveItem ? "opacity-100" : "opacity-65"
                          }`}
                        />
                        <span className="truncate">{group.groupName}</span>
                      </span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 shrink-0 ${
                          isOpen ? "" : "-rotate-90"
                        }`}
                      />
                    </button>
                  )}

                  {(isOpen || isRail) && (
                    <div
                      className={
                        isRail
                          ? "lg:space-y-1 space-y-0.5 flex lg:flex-col lg:items-center flex-col"
                          : "space-y-0.5 mt-1"
                      }
                    >
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <NavLink
                            key={item.path}
                            to={item.path}
                            onClick={() => {
                              hideRailTooltip();
                              onCloseMobile();
                            }}
                            onPointerEnter={() => preloadRoute(item.path)}
                            onMouseEnter={(e) =>
                              showRailTooltip(e, item.name, group.groupName, group.accent)
                            }
                            onMouseLeave={hideRailTooltip}
                            onFocus={(e) => {
                              preloadRoute(item.path);
                              showRailTooltip(e, item.name, group.groupName, group.accent);
                            }}
                            onBlur={hideRailTooltip}
                            aria-label={item.name}
                            className={({ isActive }) =>
                              isRail
                                ? `relative group flex items-center lg:justify-center lg:w-10 lg:h-9 lg:px-0 justify-start gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all duration-200 select-none ${
                                    isActive
                                      ? `${accent.activeWrap} font-bold`
                                      : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] border border-transparent"
                                  }`
                                : `relative group flex items-center justify-start gap-2.5 px-2 py-1.5 rounded-xl text-[12.5px] font-medium transition-all duration-200 select-none ${
                                    isActive
                                      ? `${accent.activeWrap} font-semibold`
                                      : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent"
                                  }`
                            }
                          >
                            {({ isActive }) => (
                              <>
                                {isActive && (
                                  <span
                                    className={`absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full ${accent.activeBar}`}
                                  />
                                )}

                                {isRail ? (
                                  <Icon
                                    className={`w-[17px] h-[17px] shrink-0 transition-transform duration-200 ${
                                      isActive
                                        ? `${accent.activeHeader} scale-105`
                                        : `${accent.hoverIcon} group-hover:scale-105`
                                    }`}
                                  />
                                ) : (
                                  <span
                                    className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-all duration-200 ${
                                      isActive
                                        ? accent.activeIconBox
                                        : `bg-white/[0.03] border-white/[0.06] text-slate-400 ${accent.hoverIcon} group-hover:border-white/[0.12]`
                                    }`}
                                  >
                                    <Icon className="w-[15px] h-[15px]" />
                                  </span>
                                )}

                                <span
                                  className={`truncate flex-1 min-w-0 text-left ${
                                    isRail ? "lg:hidden" : ""
                                  }`}
                                >
                                  {item.name}
                                </span>

                                {item.badge && !isRail && (
                                  <span className="ml-auto px-1.5 py-0.5 text-[10px] font-bold rounded-md bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 shrink-0">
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

            {!isRail && filteredGroups.length === 0 && (
              <div className="px-3 py-6 text-center text-xs text-slate-500">
                Không tìm thấy mục nào khớp "{searchTerm}".
              </div>
            )}
          </nav>

          {/* User Footer Profile & Logout */}
          <div
            className={`border-t border-white/[0.06] bg-black/25 backdrop-blur-md shrink-0 ${
              isRail ? "lg:p-1.5 p-2.5" : "p-2.5"
            }`}
          >
            {isRail ? (
              <div className="hidden lg:flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    hideRailTooltip();
                    setShowProfileModal(true);
                  }}
                  onMouseEnter={(e) =>
                    showRailTooltip(
                      e,
                      `${user?.username || "Administrator"} (${user?.role || "admin"})`,
                      "Tài khoản & Đổi mật khẩu",
                      "emerald"
                    )
                  }
                  onMouseLeave={hideRailTooltip}
                  className="relative p-1 rounded-xl hover:bg-white/[0.06] transition-colors cursor-pointer"
                  aria-label="Thông tin tài khoản"
                >
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-400 via-sky-500 to-indigo-500 p-0.5 flex items-center justify-center font-black text-xs text-white shadow-md">
                    <div className="w-full h-full bg-[#0b0f19] rounded-[10px] flex items-center justify-center text-cyan-300 font-extrabold uppercase text-xs">
                      {user?.username ? user.username.charAt(0) : "A"}
                    </div>
                  </div>
                  <span className="absolute bottom-0.5 right-0.5 w-2 h-2 rounded-full bg-emerald-500 border-2 border-[#080d18]" />
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  onMouseEnter={(e) => showRailTooltip(e, "Đăng xuất khỏi hệ thống")}
                  onMouseLeave={hideRailTooltip}
                  className="w-9 h-8 flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 rounded-xl transition-all border border-transparent hover:border-rose-500/30 cursor-pointer"
                  aria-label="Đăng xuất"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : null}

            <div
              onClick={() => setShowProfileModal(true)}
              className={`${
                isRail ? "lg:hidden flex" : "flex"
              } items-center gap-2.5 p-2 rounded-xl bg-white/[0.025] border border-white/[0.06] hover:border-cyan-400/35 hover:bg-white/[0.045] transition-all cursor-pointer`}
              title="Xem thông tin tài khoản & Đổi mật khẩu"
            >
              <div className="relative shrink-0">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-400 via-sky-500 to-indigo-500 p-0.5 flex items-center justify-center font-black text-xs text-white shadow-md">
                  <div className="w-full h-full bg-[#0b0f19] rounded-[10px] flex items-center justify-center text-cyan-300 font-extrabold uppercase text-xs">
                    {user?.username ? user.username.charAt(0) : "A"}
                  </div>
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-[#080d18] shadow-sm" />
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-slate-100 truncate">
                  {user?.username || "Administrator"}
                </p>
                <p className="text-[10px] font-semibold text-emerald-400 flex items-center gap-1 mt-0.5 truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_6px_rgba(52,211,153,0.8)] shrink-0" />
                  <span className="truncate">{user?.role || "admin"}</span>
                </p>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleLogout();
                }}
                className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 rounded-xl transition-all border border-transparent hover:border-rose-500/30 shrink-0 cursor-pointer"
                title="Đăng xuất khỏi hệ thống"
                aria-label="Đăng xuất"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      <SidebarRailTooltip tooltip={isRail ? railTooltip : null} />

      <SidebarProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        username={user?.username}
        role={user?.role}
      />
    </>
  );
};
