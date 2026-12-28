/**
 * syncUsdtRateTask.js
 * Tác vụ cron định kỳ mỗi 15 phút lấy tỷ giá USDT/VND trực tuyến (Binance P2P -> CoinGecko -> FIXED)
 * và đồng bộ vào cache bộ nhớ + system_configs.USDT_EXCHANGE_RATE (chỉ ghi DB khi tỷ giá thay đổi).
 */

const systemConfigService = require("@/domains/system/services/systemConfigService");
const { getRawConfig } = require("@/domains/finance/services/binanceProviderConfigService");
const { getOnlineUsdtRate } = require("@/domains/finance/services/binanceProviderRateService");

const USDT_EXCHANGE_RATE_KEY = "USDT_EXCHANGE_RATE";

let latestRateSnapshot = null;

function getLatestUsdtRateSnapshot() {
  return latestRateSnapshot;
}

function setLatestUsdtRateSnapshot(snapshot) {
  latestRateSnapshot = snapshot || null;
}

async function syncUsdtRateTask(options = {}) {
  const {
    startup = false,
    getConfigFn = getRawConfig,
    getRateFn = getOnlineUsdtRate,
    configService = systemConfigService,
  } = options;

  let config = { rateSource: "BINANCE_P2P", rateSpreadVnd: 0 };
  try {
    const raw = await getConfigFn();
    if (raw) {
      config = {
        rateSource: raw.rateSource || "BINANCE_P2P",
        rateSpreadVnd: Number.isFinite(Number(raw.rateSpreadVnd)) ? Math.round(Number(raw.rateSpreadVnd)) : 0,
      };
    }
  } catch (err) {
    console.warn("[UsdtRateCron] Không đọc được cấu hình Binance, dùng mặc định BINANCE_P2P:", err.message);
  }

  const rateInfo = await getRateFn({
    rateSource: config.rateSource,
    rateSpreadVnd: config.rateSpreadVnd,
    forceRefresh: true,
  });

  latestRateSnapshot = rateInfo;

  let persisted = false;
  const shouldPersist =
    String(config.rateSource).toUpperCase() !== "FIXED" &&
    rateInfo?.source !== "FIXED_FALLBACK" &&
    Number.isFinite(Number(rateInfo?.effectiveRate)) &&
    Number(rateInfo.effectiveRate) > 1000;

  if (shouldPersist) {
    const nextRate = Math.round(Number(rateInfo.effectiveRate));
    const currentRate = Number(configService.get(USDT_EXCHANGE_RATE_KEY));
    if (currentRate !== nextRate) {
      try {
        await configService.set(USDT_EXCHANGE_RATE_KEY, String(nextRate), "SYSTEM_CRON");
        persisted = true;
      } catch (err) {
        console.warn("[UsdtRateCron] Không thể lưu USDT_EXCHANGE_RATE vào system_configs:", err.message);
      }
    }
  }

  console.log(
    `[UsdtRateCron]${startup ? " (startup)" : ""} 1$ = ${Number(rateInfo.effectiveRate).toLocaleString("vi-VN")} VND (${rateInfo.source}${persisted ? ", đã cập nhật DB" : ""})`
  );

  return {
    success: true,
    startup,
    persisted,
    ...rateInfo,
  };
}

module.exports = {
  syncUsdtRateTask,
  getLatestUsdtRateSnapshot,
  setLatestUsdtRateSnapshot,
};
