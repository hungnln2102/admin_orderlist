require("module-alias/register");
const express = require("express");
let compression;
try {
  compression = require("compression");
} catch {
  // compression is optional middleware
}
const cors = require("cors");
const session = require("express-session");
const PgSessionStore = require("connect-pg-simple")(session);
const { Pool: PgPool } = require("pg");
const crypto = require("crypto");
const { PORT, DATABASE_URL } = require("@/config/env");
const { db, SCHEMAS } = require("@/db");
const { registerAllSubscribers } = require("@/events");
const { requireAuthenticatedUser } = require("@/domains/auth/middleware/requireAuthenticatedUser");
const { requireAdmin } = require("@/domains/auth/middleware/requireAdmin");
const { getClientErrorMessage } = require("@/utils/clientError");

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", process.env.TRUST_PROXY === "0" ? false : 1);
if (typeof compression === "function") {
  app.use(compression({ level: 6 }));
}
const isProduction = process.env.NODE_ENV === "production";
const allowedOrigins = String(process.env.CORS_ORIGINS || process.env.FRONTEND_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const sessionSecret = process.env.SESSION_SECRET || (!isProduction ? crypto.randomBytes(32).toString("hex") : "");

if (isProduction && (!sessionSecret || allowedOrigins.length === 0 || !process.env.SEPAY_API_KEY)) {
  throw new Error("SESSION_SECRET, CORS_ORIGINS và SEPAY_API_KEY là bắt buộc khi chạy production.");
}

const defaultDevOrigins = ["http://localhost:3003", "http://127.0.0.1:3003", "http://localhost:5173", "http://127.0.0.1:5173"];
const isAllowedOrigin = (origin) =>
  !origin ||
  (!isProduction && (allowedOrigins.length === 0 || defaultDevOrigins.includes(origin))) ||
  allowedOrigins.includes(origin);

const requireTrustedMutationOrigin = (req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("Origin");
  if (origin && isAllowedOrigin(origin)) return next();
  return res.status(403).json({ error: "Trusted Origin is required for state-changing API requests." });
};

app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-site",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  });
  if (isProduction) {
    res.set("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  }
  next();
});

app.use((req, res, next) => {
  if (isAllowedOrigin(req.get("Origin"))) return next();
  return res.status(403).json({ error: "Origin không được phép truy cập API." });
});

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "1mb" }));

const sessionDbPool = new PgPool({
  connectionString: DATABASE_URL,
  max: Math.max(1, Math.min(20, Number(process.env.SESSION_DB_POOL_MAX) || 5)),
  idleTimeoutMillis: 30000,
});
sessionDbPool.on("error", (err) => console.error("[SessionPool]", err.message));

const sessionStore = new PgSessionStore({
  pool: sessionDbPool,
  schemaName: SCHEMAS.ADMIN,
  tableName: "user_sessions",
  pruneSessionInterval: 60 * 15,
  errorLog: (...args) => console.error("[SessionStore]", ...args),
});

const sessionMiddleware = session({
    name: "admin_orderlist_v2.sid",
    secret: sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      maxAge: 24 * 60 * 60 * 1000,
    },
});
app.use(sessionMiddleware);

// Khởi chạy và đăng ký Event Subscribers, Cấu hình, Scheduler & Outbox Worker khi khởi động Server
const backgroundServicesEnabled = process.env.BACKGROUND_SERVICES_ENABLED !== "false";
if (backgroundServicesEnabled) registerAllSubscribers();
else require("@/domains/realtime/subscribers/realtimeSubscriber").registerRealtimeSubscriber();
const systemConfigService = require("@/domains/system/services/systemConfigService");
const { initScheduler, stopWatchdog } = require("@/scheduler");
const { outboxDispatcherWorker } = require("@/domains/notifications");

async function bootstrapBackgroundServices() {
  try {
    await systemConfigService.initCache();
    if (!backgroundServicesEnabled) return;
    await initScheduler();
    outboxDispatcherWorker.start(3000);
    const { startWorker: startVpbankWorker } = require("@/domains/finance/workers/vpbankImapWorker");
    void startVpbankWorker().catch((err) => {
      console.error("[Bootstrap] Lỗi khởi động VPBank IMAP Worker:", err.message);
    });
    const { startWorker: startBinanceWorker } = require("@/domains/finance/workers/binanceProviderWorker");
    void startBinanceWorker().catch((err) => {
      console.error("[Bootstrap] Lỗi khởi động binance_Provider Worker:", err.message);
    });
  } catch (error) {
    console.error("[Bootstrap] Lỗi khởi động background services:", error);
  }
}
bootstrapBackgroundServices();

// Health Check Endpoint
app.get("/api/health", async (req, res) => {
  try {
    await db.raw("SELECT 1");
    res.json({
      status: "ok",
      version: "2.0.0",
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[Health] Database check failed:", err.message);
    res.status(500).json({
      status: "error",
      version: "2.0.0",
      database: "disconnected",
    });
  }
});

app.use("/api/auth", require("@/domains/auth/routes"));
app.use(require("@/domains/webhooks/routes"));
// Public API cho OTP Portal đọc cấu hình theme hiện hành & toàn bộ danh mục Themes SSOT
const { ALL_THEMES_CATALOG } = require("@/domains/system/constants/themeCatalog");
app.get(["/api/public/theme", "/api/public/themes"], async (req, res) => {
  try {
    const raw = systemConfigService.get("OTP_PORTAL_THEME");
    let config = { mode: "auto", theme: null };
    if (raw) {
      config = typeof raw === "string" ? JSON.parse(raw) : raw;
    }
    return res.json({ success: true, config, themes: ALL_THEMES_CATALOG });
  } catch (err) {
    console.error("[Public Theme API] Error:", err.message);
    return res.json({ success: true, config: { mode: "auto", theme: null }, themes: ALL_THEMES_CATALOG });
  }
});

// Public API cho OTP Portal.
app.use("/api/public", require("@/domains/system/routes/publicOtpRoutes"));
app.use("/api/public/product-descriptions", require("@/domains/products/routes/publicVariantDescriptionRoutes"));

// Native launcher exchanges its one-time ticket without a browser session.
app.post(
  "/api/warehouse/local-browser/redeem",
  require("@/domains/warehouse/controllers/warehouseController").redeemLocalBrowserLaunchTicket,
);

app.use("/api", requireAuthenticatedUser, requireAdmin);
app.use("/api", requireTrustedMutationOrigin);
const browserViewer = require('@/domains/warehouse/services/warehouseBrowserViewer');
app.get('/api/warehouse/browser-viewer/:id/*', browserViewer.proxyViewer);

// Domain Routers
app.use("/api/realtime", require("@/domains/realtime/routes"));
app.use("/api/orders", require("@/domains/orders/routes"));
app.use("/api/purchase-orders", require("@/domains/orders/routes").purchaseRouter);
app.use("/api/products", require("@/domains/products/routes"));
app.use("/api/suppliers", require("@/domains/suppliers/routes"));
app.use("/api/invoices", require("@/domains/invoices/routes"));
app.use("/api/credits", require("@/domains/credits/routes"));
app.use("/api/wallets", require("@/domains/wallets/routes"));
app.use("/api/system", require("@/domains/system/routes"));
app.use("/api/sepay-browser", require("@/domains/sepay-browser/routes"));
app.use("/api/dashboard", require("@/domains/dashboard/routes"));
app.use("/api/warehouse", require("@/domains/warehouse/routes"));
app.use("/api/finance", require("@/domains/finance/routes/financeHubRoutes"));
app.use("/api/store-profit-expenses", require("@/domains/finance/routes/storeProfitExpenseRoutes"));
app.use("/api/traffic", require("@/domains/traffic/routes/trafficRoutes"));

app.use("/api", (req, res) => {
  res.status(404).json({ error: "Không tìm thấy API." });
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, error: "Dữ liệu JSON không hợp lệ.", message: "Dữ liệu JSON không hợp lệ." });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ success: false, error: "Dữ liệu gửi lên quá lớn.", message: "Dữ liệu gửi lên quá lớn." });
  }

  console.error(`[API] ${req.method} ${req.originalUrl} failed:`, err);
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  const message = getClientErrorMessage(err, "Đã xảy ra lỗi máy chủ, vui lòng thử lại sau.");
  return res.status(status).json({ success: false, error: message, message });
});

const server = app.listen(PORT, () => {
  console.log(`=================================`);
  console.log(`🚀 Admin Order List Backend running on port ${PORT}`);
  console.log(`=================================`);
});
module.exports = app;
browserViewer.attachViewerUpgrade(server, sessionMiddleware, new Set(isProduction ? allowedOrigins : [...allowedOrigins, ...defaultDevOrigins]));

let shuttingDown = false;
async function shutdownGracefully(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Server] Nhận tín hiệu ${signal}, đang đóng kết nối an toàn...`);
  try {
    stopWatchdog();
    outboxDispatcherWorker.stop();
    if (typeof sessionStore.close === "function") sessionStore.close();
  } catch (err) {
    console.error("[Server] Lỗi dừng background services:", err.message);
  }
  await new Promise((resolve) => server.close(() => resolve()));
  await Promise.allSettled([
    db.destroy(),
    sessionDbPool.end(),
  ]);
  process.exit(0);
}

process.once("SIGTERM", () => void shutdownGracefully("SIGTERM"));
process.once("SIGINT", () => void shutdownGracefully("SIGINT"));
