import React from "react";
import { Menu } from "lucide-react";

interface HeaderProps {
  onToggleMobileSidebar: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onToggleMobileSidebar }) => {
  return (
    <header className="lg:hidden h-14 bg-[#070a11]/80 backdrop-blur-xl border-b border-slate-800/80 px-4 flex items-center justify-between sticky top-0 z-30">
      <button
        onClick={onToggleMobileSidebar}
        className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/60 transition-colors"
        title="Mở Menu Mobile"
      >
        <Menu className="w-5 h-5" />
      </button>
    </header>
  );
};
