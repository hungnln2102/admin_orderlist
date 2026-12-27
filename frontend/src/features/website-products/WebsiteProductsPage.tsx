import { useState } from "react";
import { FileText, Images } from "lucide-react";
import { VariantDescriptionsTab } from "./components/VariantDescriptionsTab";
import { ProductImagesTab } from "./components/ProductImagesTab";
import type { WebsiteProductsTab } from "./types";

const TABS = [
  { id: "descriptions", label: "Nội dung biến thể", icon: FileText },
  { id: "images", label: "Thư viện ảnh", icon: Images },
] as const;

export function WebsiteProductsPage() {
  const [tab, setTab] = useState<WebsiteProductsTab>("descriptions");
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  return (
    <div className="max-w-[1440px] mx-auto space-y-5 pb-12 text-slate-100">
      {/* Header 1 dòng gọn gàng đúng tông sáng cool-slate của hệ thống */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="min-w-0 space-y-1">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
            Thông tin sản phẩm
          </h1>
          <p className="text-xs text-slate-300">
            Biên tập mô tả hiển thị cho các biến thể gói và quản lý kho ảnh sản phẩm trên website
          </p>
        </div>

        {/* Tab switcher đồng bộ màu hệ thống */}
        <div
          role="group"
          aria-label="Thông tin sản phẩm"
          className={
            workspaceOpen
              ? "hidden"
              : "inline-flex self-start sm:self-auto items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/90 p-1 shrink-0"
          }
        >
          {TABS.map(({ id, label, icon: Icon }) => {
            const isActive = tab === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  isActive
                    ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-md shadow-cyan-500/20"
                    : "text-slate-300 hover:text-white hover:bg-slate-800/80"
                }`}
              >
                <Icon aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {tab === "descriptions" ? (
        <VariantDescriptionsTab onWorkspaceChange={setWorkspaceOpen} />
      ) : (
        <ProductImagesTab />
      )}
    </div>
  );
}
