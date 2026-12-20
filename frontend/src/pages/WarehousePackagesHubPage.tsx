import React, { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { KeyRound, Package, Settings, Warehouse } from "lucide-react";

const WarehousePage = lazy(() =>
  import("./WarehousePage").then((m) => ({ default: m.WarehousePage }))
);
const PackageManagementPage = lazy(() =>
  import("@/features/packages/PackageManagementPage").then((m) => ({
    default: m.PackageManagementPage,
  }))
);
const ActivationKeysPage = lazy(() =>
  import("./ActivationKeysPage").then((m) => ({
    default: m.ActivationKeysPage,
  }))
);
const WarehouseConfigTab = lazy(() =>
  import("@/features/warehouse/components/WarehouseConfigTab").then((m) => ({
    default: m.WarehouseConfigTab,
  }))
);

export type WarehouseHubTab = "packages" | "warehouse" | "keys" | "config";

const HUB_TABS: Array<{
  id: WarehouseHubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "packages", label: "Gói Sản Phẩm", icon: Package },
  { id: "warehouse", label: "Kho Hàng", icon: Warehouse },
  { id: "keys", label: "Quản Lý Key", icon: KeyRound },
  { id: "config", label: "Cấu Hình", icon: Settings },
];

export const WarehousePackagesHubPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const activeTab: WarehouseHubTab =
    rawTab === "packages"
      ? "packages"
      : rawTab === "keys"
      ? "keys"
      : rawTab === "config"
      ? "config"
      : "warehouse";

  const handleSelectTab = (tab: WarehouseHubTab) => {
    const next = new URLSearchParams(searchParams);
    next.delete("page");
    if (tab === "warehouse") {
      next.delete("tab");
    } else {
      next.set("tab", tab);
    }
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="p-3 sm:p-6 lg:p-8 space-y-5 max-w-[1650px] mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-900/50 border border-slate-800/80 px-4 py-3.5 rounded-2xl backdrop-blur-xl shadow-lg">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
            <Warehouse className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-wide">Kho</h1>
            <p className="text-xs text-slate-400">
              Quản lý gói sản phẩm, kho tài khoản, mã kích hoạt và cấu hình dịch vụ tập trung
            </p>
          </div>
        </div>

        <div
          className="inline-flex flex-wrap gap-1.5 rounded-2xl border border-slate-800/80 bg-slate-950/60 p-1.5"
          role="tablist"
          aria-label="Phân hệ Kho"
        >
          {HUB_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  isActive
                    ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-md shadow-cyan-500/20"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <Suspense
        fallback={
          <div className="min-h-[40vh] flex items-center justify-center text-slate-400">
            <div className="flex items-center gap-3">
              <div className="w-5 h-5 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
              <span className="text-sm font-medium">Đang tải dữ liệu...</span>
            </div>
          </div>
        }
      >
        {activeTab === "packages" ? (
          <PackageManagementPage embedded />
        ) : activeTab === "keys" ? (
          <ActivationKeysPage embedded />
        ) : activeTab === "config" ? (
          <WarehouseConfigTab />
        ) : (
          <WarehousePage embedded />
        )}
      </Suspense>
    </div>
  );
};

export default WarehousePackagesHubPage;
