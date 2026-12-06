import React, { Suspense } from "react";
import { Routes, Route, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/shared/context/AuthContext";
import { routeLoaders } from "./routeLoaders";
import { getDefaultAdminRoute, isMobileAdminRoute, isMobileWebView } from "./mobileWebView";

// Code-splitting bằng React.lazy giúp tối ưu tải trang và giảm bundle size ban đầu
const DashboardPage = React.lazy(routeLoaders["/dashboard"]);
const OrdersPage = React.lazy(routeLoaders["/orders"]);
const PricingPage = React.lazy(routeLoaders["/pricing"]);
const ActivationKeysPage = React.lazy(routeLoaders["/activation-keys"]);
const SuppliersPage = React.lazy(routeLoaders["/sources"]);
const CreditPage = React.lazy(routeLoaders["/credit"]);
const PaymentWalletsPage = React.lazy(routeLoaders["/shop-bank-accounts"]);
const PackageManagementPage = React.lazy(routeLoaders["/package-products"]);
const LoginPage = React.lazy(() => import("@/features/auth/pages/LoginPage").then(m => ({ default: m.LoginPage })));
const WarehousePage = React.lazy(routeLoaders["/warehouse"]);
const ReceiptsPage = React.lazy(routeLoaders["/invoices"]);
const SystemPage = React.lazy(routeLoaders["/system-config"]);
const FinanceHubPage = React.lazy(routeLoaders["/finance"]);
const TrafficPage = React.lazy(routeLoaders["/traffic"]);
const ExternalImportsPage = React.lazy(routeLoaders["/external-imports"]);
const SystemLogsPage = React.lazy(routeLoaders["/system-logs"]);
const ExternalApiConfigPage = React.lazy(routeLoaders["/external-api-config"]);
const OtpThemeConfigPage = React.lazy(routeLoaders["/otp-theme-config"]);
const WebsiteUrlConfigPage = React.lazy(routeLoaders["/website-urls"]);
const WebsiteProductsPage = React.lazy(routeLoaders["/website-products"]);

const PageLoadingSpinner = () => (
  <div className="min-h-[60vh] flex items-center justify-center text-slate-400">
    <div className="flex items-center gap-3">
      <div className="w-6 h-6 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin" />
      <span className="text-sm font-medium">Đang tải trang...</span>
    </div>
  </div>
);

const ProtectedRoute: React.FC = () => {
  const { isAuthenticated, loading } = useAuth();
  const { pathname } = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0f19] flex items-center justify-center text-slate-400 font-sans">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Đang kiểm tra quyền truy cập...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (isMobileWebView() && !isMobileAdminRoute(pathname)) {
    return <Navigate to={getDefaultAdminRoute()} replace />;
  }

  return <Outlet />;
};

const PublicOnlyRoute: React.FC = () => {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return null;
  }

  if (isAuthenticated) {
    return <Navigate to={getDefaultAdminRoute()} replace />;
  }

  return <Outlet />;
};

export const AppRoutes: React.FC = () => {
  return (
    <Suspense fallback={<PageLoadingSpinner />}>
      <Routes>
        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<LoginPage />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route path="/" element={<Navigate to={getDefaultAdminRoute()} replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />

          {/* 1. Tổng quan & Báo cáo */}
          <Route path="/finance" element={<FinanceHubPage />} />
          <Route path="/traffic" element={<TrafficPage />} />

          {/* 2. Bán hàng & Đơn hàng */}
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/credit" element={<CreditPage />} />
          <Route path="/invoices" element={<ReceiptsPage />} />

          {/* 3. Danh mục Sản phẩm & Giá */}
          <Route path="/package-products" element={<PackageManagementPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/activation-keys" element={<ActivationKeysPage />} />

          {/* 4. Nguồn hàng & Kho */}
          <Route path="/sources" element={<SuppliersPage />} />
          <Route path="/external-imports" element={<ExternalImportsPage />} />
          <Route path="/warehouse" element={<WarehousePage />} />

          {/* 5. Quản lý Website */}
          <Route path="/website-urls" element={<WebsiteUrlConfigPage />} />
          <Route path="/website-products" element={<WebsiteProductsPage />} />
          <Route path="/otp-theme-config" element={<OtpThemeConfigPage />} />

          {/* 6. Hệ thống & Ví */}
          <Route path="/system-config" element={<SystemPage />} />
          <Route path="/system-logs" element={<SystemLogsPage />} />
          <Route path="/shop-bank-accounts" element={<PaymentWalletsPage />} />
          <Route path="/payment-accounts" element={<Navigate to="/shop-bank-accounts" replace />} />
          <Route path="/usdt-wallets" element={<Navigate to="/shop-bank-accounts" replace />} />
          <Route path="/external-api-config" element={<ExternalApiConfigPage />} />
          {isMobileWebView() && <Route path="*" element={<Navigate to={getDefaultAdminRoute()} replace />} />}
        </Route>

        <Route path="*" element={<Navigate to={getDefaultAdminRoute()} replace />} />
      </Routes>
    </Suspense>
  );
};
