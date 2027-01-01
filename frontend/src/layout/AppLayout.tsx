import React, { useState, useEffect } from "react";
import { matchPath, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { MobileRightDrawer } from "./MobileRightDrawer";
import { isMobileWebView } from "@/routes/mobileWebView";

interface AppLayoutProps {
  children: React.ReactNode;
}

/**
 * AppLayout — Kiến trúc L-YT4 Dual Slide-Over (Menu trượt trái kiểu YouTube + 100% chiều ngang).
 * Bảo toàn nguyên nhánh Mobile WebView và trang /login.
 */
export const AppLayout: React.FC<AppLayoutProps> = ({ children }) => {
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  useEffect(() => {
    setIsMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!isMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsMenuOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isMenuOpen]);

  const mobile = isMobileWebView();
  if (location.pathname === "/login" || (mobile && matchPath("/login", location.pathname))) {
    return <>{children}</>;
  }

  if (mobile) {
    return (
      <div
        className="min-h-[100dvh] overflow-x-clip bg-[#070B14] text-slate-100"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        <MobileRightDrawer />
        <main className="min-w-0 p-2.5 sm:p-4">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#070B14] text-slate-100 font-sans antialiased overflow-x-clip">
      {/* Fixed YouTube-style Topbar */}
      <Header
        isMenuOpen={isMenuOpen}
        onToggleMenu={() => setIsMenuOpen((prev) => !prev)}
      />

      {/* YouTube-style Left Slide-Over Navigation Drawer */}
      <Sidebar
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
      />

      {/* 100% Full-Width Main Workspace */}
      <main className="flex-1 min-w-0 w-full pt-[72px] sm:pt-[76px] pb-4 sm:pb-5 px-3 sm:px-5 lg:px-6">
        {children}
      </main>
    </div>
  );
};
