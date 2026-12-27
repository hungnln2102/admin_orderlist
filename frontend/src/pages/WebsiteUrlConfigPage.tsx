import React from "react";
import { RefreshCw, RotateCcw } from "lucide-react";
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
    <div className="max-w-[1440px] mx-auto space-y-5 pb-12 text-slate-100">
      {/* Header 1 dòng gọn gàng, đúng tông sáng cool-slate của hệ thống */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-white">
              Quản lý URL
            </h1>
            {!loading && config && (
              <span className="text-xs text-slate-400 font-mono">
                {routeItems.length} routes · {config.basePath}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-300">
            Tùy chỉnh slug hiển thị cho từng phân hệ cổng khách hàng
            {!loading && defaultRoute && (
              <>
                {" "}
                · Mặc định:{" "}
                <span className="text-cyan-300 font-semibold">{defaultRoute.label}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadConfig()}
            disabled={loading || saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-800/80 text-xs font-semibold text-slate-200 hover:text-white hover:bg-slate-700/80 hover:border-slate-600 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
            <span>Tải lại</span>
          </button>

          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={loading || saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-500/15 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 hover:border-amber-400/60 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Mặc định</span>
          </button>
        </div>
      </header>

      {/* Lưới 2 cột các thẻ route */}
      {loading || !config ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-[108px] rounded-2xl border border-slate-700/70 bg-slate-900/80 animate-pulse"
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
    </div>
  );
};
