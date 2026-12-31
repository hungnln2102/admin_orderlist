import React from "react";
import { Link2, RefreshCw, RotateCcw } from "lucide-react";
import { PageHeader } from "@/shared/components";
import { PortalUrlTable, usePortalUrlsConfig } from "@/features/website-urls";

export const WebsiteUrlConfigPage: React.FC = () => {
  const {
    config,
    loading,
    saving,
    loadConfig,
    validateRowSlug,
    saveRow,
    handleResetDefaults,
  } = usePortalUrlsConfig();

  const routeItems = config ? Object.values(config.routes) : [];
  const defaultRoute = config ? config.routes[config.defaultRouteKey] : null;

  return (
    <div className="p-3 sm:p-6 lg:p-8 max-w-[1600px] mx-auto space-y-5 pb-12 text-slate-100 animate-fadeIn">
      <PageHeader
        title="Quản lý URL"
        badge={
          !loading && config ? (
            <span className="rounded-full bg-sky-500/12 border border-sky-400/25 px-2.5 py-0.5 font-mono text-[11px] font-bold text-sky-200 tabular-nums">
              {routeItems.length} routes · {config.basePath}
            </span>
          ) : undefined
        }
        subtitle={
          !loading && defaultRoute
            ? `Tùy chỉnh slug hiển thị cho từng phân hệ cổng khách hàng · Mặc định: ${defaultRoute.label}`
            : "Tùy chỉnh slug hiển thị cho từng phân hệ cổng khách hàng"
        }
        icon={Link2}
        iconAccent="sky"
        actions={
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadConfig()}
              disabled={loading || saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sky-400/20 bg-white/[0.04] hover:bg-white/[0.09] text-xs font-semibold text-slate-200 hover:text-white transition disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? "animate-spin text-sky-400" : ""}`}
              />
              <span>Tải lại</span>
            </button>

            <button
              type="button"
              onClick={handleResetDefaults}
              disabled={loading || saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-400/35 bg-amber-500/12 hover:bg-amber-500/22 text-xs font-semibold text-amber-200 transition disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Khôi phục mặc định</span>
            </button>
          </div>
        }
      />

      <section className="outer-shell-3d rounded-3xl p-3 sm:p-5">
        {loading || !config ? (
          <div className="space-y-2.5 p-2">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-16 rounded-xl border border-sky-400/10 bg-[#111C31]/70 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <PortalUrlTable
            basePath={config.basePath}
            defaultRouteKey={config.defaultRouteKey}
            items={routeItems}
            saving={saving}
            validateRowSlug={validateRowSlug}
            onSaveRow={saveRow}
          />
        )}
      </section>
    </div>
  );
};
