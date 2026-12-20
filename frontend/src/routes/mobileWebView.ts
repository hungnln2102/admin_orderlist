export const MOBILE_PRIMARY_ROUTES = [
  "/dashboard",
  "/finance",
  "/orders",
  "/credit",
  "/invoices",
] as const;

export const MOBILE_MORE_ROUTES = [
  "/pricing",
  "/sources",
  "/warehouse",
] as const;

const mobileRoutes = new Set<string>([
  ...MOBILE_PRIMARY_ROUTES,
  ...MOBILE_MORE_ROUTES,
  "/package-products",
  "/activation-keys",
]);

export const isMobileWebView = () =>
  typeof navigator !== "undefined" && /(?:^|\s)MavrykAdminMobile\/1(?:\s|$)/.test(navigator.userAgent);

export const getDefaultAdminRoute = () => "/dashboard";

export const isMobileAdminRoute = (pathname: string) =>
  mobileRoutes.has(pathname.toLowerCase().replace(/\/+$/, ""));
