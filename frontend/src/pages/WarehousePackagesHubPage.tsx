import React, { lazy, Suspense, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Globe, Package, Settings, Warehouse } from "lucide-react";
import { PageHeader, TabSwitcher, type TabSwitcherItem } from "@/shared/components";
import {
  useBrowserSessionsOverview,
  WarehouseBrowserProfilesDrawer,
} from "@/features/warehouse/components/WarehouseBrowserProfilesDrawer";

const WarehousePage = lazy(() =>
  import("./WarehousePage").then((m) => ({ default: m.WarehousePage }))
);
const PackageManagementPage = lazy(() =>
  import("@/features/packages/PackageManagementPage").then((m) => ({
    default: m.PackageManagementPage,
  }))
);
const WarehouseConfigTab = lazy(() =>
  import("@/features/warehouse/components/WarehouseConfigTab").then((m) => ({
    default: m.WarehouseConfigTab,
  }))
);

export type WarehouseHubTab = "packages" | "warehouse" | "config";

const HUB_TABS: ReadonlyArray<TabSwitcherItem<WarehouseHubTab>> = [
  {
    key: "packages",
    label: "Gói Sản Phẩm & Key",
    shortLabel: "Gói & Key",
    icon: Package,
    accent: "sky",
  },
  {
    key: "warehouse",
    label: "Kho Hàng",
    shortLabel: "Kho",
    icon: Warehouse,
    accent: "emerald",
  },
  {
    key: "config",
    label: "Cấu Hình",
    shortLabel: "Cấu hình",
    icon: Settings,
    accent: "purple",
  },
];

export const WarehousePackagesHubPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [chromeDrawerOpen, setChromeDrawerOpen] = useState(false);

  const {
    overview: browserOverview,
    loading: browserLoading,
    refresh: refreshBrowserOverview,
  } = useBrowserSessionsOverview(chromeDrawerOpen);

  const rawTab = searchParams.get("tab");
  const activeTab: WarehouseHubTab =
    rawTab === "packages" || rawTab === "keys"
      ? "packages"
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

  const isChromeFull = browserOverview.activeCount >= browserOverview.limit;

  return (
    <div className="p-3 sm:p-6 lg:p-8 space-y-5 max-w-[1650px] mx-auto pb-12">
      <PageHeader
        title="Kho & Tài Nguyên"
        subtitle="Quản lý gói sản phẩm, mã kích hoạt, kho tài khoản, cấu hình dịch vụ và phiên trình duyệt Chrome"
        icon={Warehouse}
        iconAccent="sky"
        actions={
          <button
            type="button"
            onClick={() => {
              setChromeDrawerOpen(true);
              void refreshBrowserOverview();
            }}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              browserOverview.unavailable
                ? "border-amber-400/35 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20"
                : isChromeFull
                  ? "border-rose-400/45 bg-rose-500/15 text-rose-100 hover:bg-rose-500/25 shadow-[0_0_18px_-4px_rgba(244,63,94,0.45)]"
                  : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
            }`}
            title="Mở ngăn kéo quản lý Profile Chrome & Idle Timeout"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                browserOverview.unavailable
                  ? "bg-amber-400"
                  : isChromeFull
                    ? "bg-rose-400 animate-pulse"
                    : "bg-emerald-400"
              }`}
            />
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span>Profile Chrome</span>
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                browserOverview.unavailable
                  ? "bg-amber-500/20 text-amber-100"
                  : isChromeFull
                    ? "bg-rose-500/25 text-rose-100"
                    : "bg-emerald-500/20 text-emerald-100"
              }`}
            >
              {browserOverview.unavailable
                ? "Offline"
                : `${browserOverview.activeCount}/${browserOverview.limit}`}
            </span>
          </button>
        }
      />

      <TabSwitcher
        tabs={HUB_TABS}
        activeTab={activeTab}
        onChange={handleSelectTab}
      />

      <Suspense
        fallback={
          <div className="min-h-[40vh] flex items-center justify-center text-slate-400">
            <div className="flex items-center gap-3">
              <div className="w-5 h-5 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
              <span className="text-sm font-medium">Đang tải dữ liệu...</span>
            </div>
          </div>
        }
      >
        {activeTab === "packages" ? (
          <PackageManagementPage
            embedded
            onOpenChromeDrawer={() => {
              setChromeDrawerOpen(true);
              void refreshBrowserOverview();
            }}
          />
        ) : activeTab === "config" ? (
          <WarehouseConfigTab />
        ) : (
          <WarehousePage embedded />
        )}
      </Suspense>

      <WarehouseBrowserProfilesDrawer
        isOpen={chromeDrawerOpen}
        onClose={() => setChromeDrawerOpen(false)}
        overview={browserOverview}
        loading={browserLoading}
        onRefresh={() => refreshBrowserOverview(false)}
      />
    </div>
  );
};

export default WarehousePackagesHubPage;
