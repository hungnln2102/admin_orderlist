const systemConfigService = require("@/domains/system/services/systemConfigService");

const BINANCE_P2P_URL = "https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search";
const COINGECKO_URL = "https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=vnd";
const RATE_CACHE_TTL_MS = 2 * 60 * 1000;
const DEFAULT_FALLBACK_RATE = 25400;

let cachedRate = null;

function clearRateCache() {
  cachedRate = null;
}

function getConfiguredFixedRate() {
  const raw = systemConfigService.get("USDT_EXCHANGE_RATE");
  const num = Number(raw);
  return Number.isFinite(num) && num > 1000 ? Math.round(num) : DEFAULT_FALLBACK_RATE;
}

async function fetchBinanceP2PRate() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(BINANCE_P2P_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: JSON.stringify({
        fiat: "VND",
        page: 1,
        rows: 10,
        tradeType: "SELL",
        asset: "USDT",
        countries: [],
        proMerchantAds: false,
        shieldMerchantAds: false,
        filterType: "all",
        periods: [],
        additionalKycVerifyFilter: 0,
        publisherType: "merchant",
        payTypes: [],
        classifies: ["mass", "profession", "fiat_trade"],
      }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Binance P2P HTTP ${res.status}`);
    const payload = await res.json();
    const ads = Array.isArray(payload?.data) ? payload.data : [];
    const prices = ads
      .map((item) => Number(item?.adv?.price))
      .filter((p) => Number.isFinite(p) && p > 15000 && p < 40000)
      .sort((a, b) => a - b);

    if (prices.length === 0) throw new Error("Binance P2P không trả giá hợp lệ");
    const mid = Math.floor(prices.length / 2);
    const median = prices.length % 2 === 0
      ? Math.round((prices[mid - 1] + prices[mid]) / 2)
      : Math.round(prices[mid]);
    return median;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchCoinGeckoRate() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(COINGECKO_URL, { signal: controller.signal });
    if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
    const payload = await res.json();
    const rate = Number(payload?.tether?.vnd);
    if (!Number.isFinite(rate) || rate <= 1000) {
      throw new Error("CoinGecko không trả tỷ giá hợp lệ");
    }
    return Math.round(rate);
  } finally {
    clearTimeout(timer);
  }
}

async function getOnlineUsdtRate({
  rateSource = "BINANCE_P2P",
  rateSpreadVnd = 0,
  forceRefresh = false,
} = {}) {
  const source = String(rateSource || "BINANCE_P2P").trim().toUpperCase();
  const spread = Number.isFinite(Number(rateSpreadVnd)) ? Math.round(Number(rateSpreadVnd)) : 0;

  if (source === "FIXED") {
    const baseRate = getConfiguredFixedRate();
    return {
      baseRate,
      spreadVnd: spread,
      effectiveRate: Math.max(1000, baseRate + spread),
      source: "FIXED",
      symbol: "USDT/VND",
      fetchedAt: new Date().toISOString(),
    };
  }

  const now = Date.now();
  if (
    !forceRefresh &&
    cachedRate &&
    cachedRate.requestedSource === source &&
    now - cachedRate.timestamp < RATE_CACHE_TTL_MS
  ) {
    return {
      ...cachedRate.value,
      spreadVnd: spread,
      effectiveRate: Math.max(1000, cachedRate.value.baseRate + spread),
      cached: true,
    };
  }

  let baseRate = null;
  let actualSource = source;

  if (source === "BINANCE_P2P") {
    try {
      baseRate = await fetchBinanceP2PRate();
      actualSource = "BINANCE_P2P";
    } catch {
      try {
        baseRate = await fetchCoinGeckoRate();
        actualSource = "COINGECKO_FALLBACK";
      } catch {
        baseRate = getConfiguredFixedRate();
        actualSource = "FIXED_FALLBACK";
      }
    }
  } else if (source === "COINGECKO") {
    try {
      baseRate = await fetchCoinGeckoRate();
      actualSource = "COINGECKO";
    } catch {
      baseRate = getConfiguredFixedRate();
      actualSource = "FIXED_FALLBACK";
    }
  } else {
    baseRate = getConfiguredFixedRate();
    actualSource = "FIXED";
  }

  const result = {
    baseRate,
    spreadVnd: spread,
    effectiveRate: Math.max(1000, baseRate + spread),
    source: actualSource,
    symbol: "USDT/VND",
    fetchedAt: new Date().toISOString(),
  };

  cachedRate = {
    requestedSource: source,
    timestamp: now,
    value: result,
  };

  return result;
}

module.exports = {
  getOnlineUsdtRate,
  fetchBinanceP2PRate,
  fetchCoinGeckoRate,
  clearRateCache,
};
