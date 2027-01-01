const crypto = require("crypto");

const BINANCE_API_BASE = "https://api.binance.com";
const DEFAULT_TIMEOUT_MS = 12000;
const TIME_SYNC_TTL_MS = 5 * 60 * 1000;

let cachedTimeOffsetMs = 0;
let lastTimeSyncAt = 0;

function signQueryString(queryString, apiSecret) {
  return crypto
    .createHmac("sha256", String(apiSecret || ""))
    .update(queryString)
    .digest("hex");
}

function buildSignedQuery(params = {}, apiSecret, offsetMs = cachedTimeOffsetMs) {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      search.set(k, String(v));
    }
  }
  if (!search.has("recvWindow")) {
    search.set("recvWindow", "10000");
  }
  search.set("timestamp", String(Date.now() + offsetMs));
  const queryString = search.toString();
  const signature = signQueryString(queryString, apiSecret);
  return `${queryString}&signature=${signature}`;
}

async function syncServerTimeOffset(force = false) {
  const now = Date.now();
  if (!force && now - lastTimeSyncAt < TIME_SYNC_TTL_MS) {
    return cachedTimeOffsetMs;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(`${BINANCE_API_BASE}/api/v3/time`, {
      method: "GET",
      signal: controller.signal,
    });
    if (!res.ok) return cachedTimeOffsetMs;
    const data = await res.json();
    if (Number.isFinite(Number(data?.serverTime))) {
      cachedTimeOffsetMs = Number(data.serverTime) - Date.now();
      lastTimeSyncAt = Date.now();
    }
    return cachedTimeOffsetMs;
  } catch {
    return cachedTimeOffsetMs;
  } finally {
    clearTimeout(timer);
  }
}

async function signedRequest(method, path, params, { apiKey, apiSecret }, retriedForTime = false) {
  if (!apiKey || !apiSecret) {
    throw new Error("Thiếu API Key hoặc Secret Key của binance_Provider.");
  }

  await syncServerTimeOffset(false);
  const signedQuery = buildSignedQuery(params, apiSecret, cachedTimeOffsetMs);
  const url = `${BINANCE_API_BASE}${path}?${signedQuery}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method,
      headers: {
        "X-MBX-APIKEY": apiKey,
      },
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      if (data?.code === -1021 && !retriedForTime) {
        await syncServerTimeOffset(true);
        return signedRequest(method, path, params, { apiKey, apiSecret }, true);
      }
      const errMsg = data?.msg || `Binance API lỗi HTTP ${res.status}`;
      const error = new Error(errMsg);
      error.code = data?.code ? `BINANCE_${data.code}` : `HTTP_${res.status}`;
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function signedGet(path, params, credentials, retriedForTime = false) {
  return signedRequest("GET", path, params, credentials, retriedForTime);
}

async function signedPost(path, params, credentials, retriedForTime = false) {
  return signedRequest("POST", path, params, credentials, retriedForTime);
}

async function fetchUsdtBalance(credentials) {
  const round4 = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
  };

  let spotUsdt = 0;
  try {
    const spotRows = await signedPost("/sapi/v3/asset/getUserAsset", { asset: "USDT" }, credentials);
    if (Array.isArray(spotRows)) {
      for (const row of spotRows) {
        if (String(row?.asset || "").toUpperCase() === "USDT") {
          spotUsdt += Number(row.free || 0) + Number(row.locked || 0) + Number(row.freeze || 0);
        }
      }
    }
  } catch {
    const account = await signedGet("/api/v3/account", { omitZeroBalances: "true" }, credentials);
    const balances = Array.isArray(account?.balances) ? account.balances : [];
    for (const b of balances) {
      if (String(b?.asset || "").toUpperCase() === "USDT") {
        spotUsdt += Number(b.free || 0) + Number(b.locked || 0);
      }
    }
  }

  let fundingUsdt = 0;
  try {
    const fundingRows = await signedPost("/sapi/v1/asset/get-funding-asset", { asset: "USDT" }, credentials);
    if (Array.isArray(fundingRows)) {
      for (const row of fundingRows) {
        if (String(row?.asset || "").toUpperCase() === "USDT") {
          fundingUsdt += Number(row.free || 0) + Number(row.locked || 0) + Number(row.freeze || 0);
        }
      }
    }
  } catch {
    // Funding endpoint không bắt buộc nếu tài khoản chưa bật ví Funding
  }

  spotUsdt = round4(spotUsdt);
  fundingUsdt = round4(fundingUsdt);
  const totalUsdt = round4(spotUsdt + fundingUsdt);
  return { spotUsdt, fundingUsdt, totalUsdt };
}

async function getApiRestrictions(credentials) {
  return signedGet("/sapi/v1/account/apiRestrictions", {}, credentials);
}

async function fetchUsdtDeposits(credentials, { startTime, endTime, status = 1, limit = 100 } = {}) {
  const rows = await signedGet(
    "/sapi/v1/capital/deposit/hisrec",
    {
      coin: "USDT",
      status,
      startTime,
      endTime,
      limit,
    },
    credentials
  );
  return Array.isArray(rows) ? rows : [];
}

async function fetchUsdtWithdraws(credentials, { startTime, endTime, status = 6, limit = 100 } = {}) {
  const rows = await signedGet(
    "/sapi/v1/capital/withdraw/history",
    {
      coin: "USDT",
      status,
      startTime,
      endTime,
      limit,
    },
    credentials
  );
  return Array.isArray(rows) ? rows : [];
}

async function testConnection(credentials) {
  const startedAt = Date.now();
  await syncServerTimeOffset(true);

  const [restrictions, deposits, withdraws] = await Promise.all([
    getApiRestrictions(credentials),
    fetchUsdtDeposits(credentials, { limit: 1 }),
    fetchUsdtWithdraws(credentials, { limit: 1 }),
  ]);

  const riskyPermissions = [];
  if (restrictions?.enableSpotAndMarginTrading) riskyPermissions.push("Spot/Margin Trading");
  if (restrictions?.enableWithdrawals) riskyPermissions.push("Withdrawals");
  if (restrictions?.enableFutures) riskyPermissions.push("Futures");
  if (restrictions?.permitsUniversalTransfer) riskyPermissions.push("Universal Transfer");

  return {
    connected: true,
    latencyMs: Date.now() - startedAt,
    enableReading: Boolean(restrictions?.enableReading),
    ipRestrict: Boolean(restrictions?.ipRestrict),
    isReadOnlySafe: Boolean(restrictions?.enableReading) && riskyPermissions.length === 0,
    riskyPermissions,
    depositSampleCount: deposits.length,
    withdrawSampleCount: withdraws.length,
  };
}

module.exports = {
  BINANCE_API_BASE,
  signQueryString,
  buildSignedQuery,
  syncServerTimeOffset,
  signedGet,
  signedPost,
  getApiRestrictions,
  fetchUsdtBalance,
  fetchUsdtDeposits,
  fetchUsdtWithdraws,
  testConnection,
};
