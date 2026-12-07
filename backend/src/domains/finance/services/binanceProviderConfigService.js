const { db, TABLES, COLS } = require("@/db");
const {
  encryptCredential,
  decryptCredential,
  maskCredential,
} = require("./binanceProviderSecret");

const PROVIDER_NAME = "binance_Provider";
const CONFIG_KEY = "BINANCE_PROVIDER_CONFIG";
const STATE_KEY = "BINANCE_PROVIDER_STATE";
const VALID_RATE_SOURCES = new Set(["BINANCE_P2P", "COINGECKO", "FIXED"]);
const C_CONFIG = COLS.SYSTEM_CONFIGS;

function parseJsonSafe(raw, fallback = {}) {
  if (!raw) return fallback;
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return fallback;
  }
}

async function getStoredConfigRow() {
  return db(TABLES.SYSTEM_CONFIGS)
    .where(C_CONFIG.CONFIG_KEY, CONFIG_KEY)
    .first();
}

async function getStoredStateRow() {
  return db(TABLES.SYSTEM_CONFIGS)
    .where(C_CONFIG.CONFIG_KEY, STATE_KEY)
    .first();
}

async function getStoredConfig() {
  const row = await getStoredConfigRow();
  return parseJsonSafe(row?.[C_CONFIG.CONFIG_VALUE], {});
}

async function getProviderState() {
  const row = await getStoredStateRow();
  const parsed = parseJsonSafe(row?.[C_CONFIG.CONFIG_VALUE], {});
  return {
    workerState: parsed.workerState || "STOPPED",
    lastDepositInsertTime: Number(parsed.lastDepositInsertTime || 0) || null,
    lastWithdrawApplyTime: Number(parsed.lastWithdrawApplyTime || 0) || null,
    lastSuccessAt: parsed.lastSuccessAt || null,
    lastErrorCode: parsed.lastErrorCode || null,
    lastErrorMessage: parsed.lastErrorMessage || null,
    lastSyncedSummary: parsed.lastSyncedSummary || null,
  };
}

async function updateProviderState(patch = {}) {
  const current = await getProviderState();
  const next = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  await upsertConfigRow(STATE_KEY, next, "BINANCE_PROVIDER", "Runtime checkpoint & state for binance_Provider");
  return next;
}

async function upsertConfigRow(key, valueObj, groupName, description) {
  const serialized = JSON.stringify(valueObj);
  const existing = await db(TABLES.SYSTEM_CONFIGS)
    .where(C_CONFIG.CONFIG_KEY, key)
    .first();

  if (existing) {
    await db(TABLES.SYSTEM_CONFIGS)
      .where(C_CONFIG.CONFIG_KEY, key)
      .update({
        [C_CONFIG.CONFIG_VALUE]: serialized,
        [C_CONFIG.UPDATED_AT]: db.fn.now(),
      });
  } else {
    await db(TABLES.SYSTEM_CONFIGS).insert({
      [C_CONFIG.CONFIG_KEY]: key,
      [C_CONFIG.CONFIG_VALUE]: serialized,
      [C_CONFIG.GROUP_NAME]: groupName,
      [C_CONFIG.DESCRIPTION]: description,
      [C_CONFIG.DATA_TYPE]: "json",
      [C_CONFIG.UPDATED_AT]: db.fn.now(),
    });
  }
}

function normalizeRateSource(value) {
  const upper = String(value || "").trim().toUpperCase();
  return VALID_RATE_SOURCES.has(upper) ? upper : "BINANCE_P2P";
}

function normalizePollInterval(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 20;
  return Math.max(10, Math.min(300, Math.round(num)));
}

function normalizeSpread(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num);
}

async function getRawConfig() {
  const stored = await getStoredConfig();
  const apiKey = stored.apiKeyEncrypted ? decryptCredential(stored.apiKeyEncrypted) : "";
  const apiSecret = stored.apiSecretEncrypted ? decryptCredential(stored.apiSecretEncrypted) : "";

  return {
    provider: PROVIDER_NAME,
    apiKey,
    apiSecret,
    isActive: stored.isActive === true,
    pollIntervalSeconds: normalizePollInterval(stored.pollIntervalSeconds),
    rateSource: normalizeRateSource(stored.rateSource),
    rateSpreadVnd: normalizeSpread(stored.rateSpreadVnd),
    networkFilter: String(stored.networkFilter || "").trim().toUpperCase(),
    recordOutbound: stored.recordOutbound !== false,
  };
}

async function getMaskedConfig() {
  const [stored, state] = await Promise.all([getStoredConfig(), getProviderState()]);
  let apiKeyMasked = "";
  if (stored.apiKeyEncrypted) {
    try {
      apiKeyMasked = maskCredential(decryptCredential(stored.apiKeyEncrypted));
    } catch {
      apiKeyMasked = "••••••";
    }
  }

  return {
    provider: PROVIDER_NAME,
    hasApiKey: Boolean(stored.apiKeyEncrypted),
    hasApiSecret: Boolean(stored.apiSecretEncrypted),
    apiKeyMasked,
    isActive: stored.isActive === true,
    pollIntervalSeconds: normalizePollInterval(stored.pollIntervalSeconds),
    rateSource: normalizeRateSource(stored.rateSource),
    rateSpreadVnd: normalizeSpread(stored.rateSpreadVnd),
    networkFilter: String(stored.networkFilter || "").trim().toUpperCase(),
    recordOutbound: stored.recordOutbound !== false,
    updatedAt: stored.updatedAt || null,
    ...state,
  };
}

async function saveConfig(payload = {}, { onConfigChanged } = {}) {
  const stored = await getStoredConfig();

  const rawApiKey = payload.apiKey === undefined ? "" : String(payload.apiKey).trim();
  const rawApiSecret = payload.apiSecret === undefined ? "" : String(payload.apiSecret).trim();

  const isMaskedKey = rawApiKey.includes("•");
  const isMaskedSecret = rawApiSecret.includes("•");

  let apiKeyEncrypted = stored.apiKeyEncrypted || null;
  if (rawApiKey && !isMaskedKey) {
    apiKeyEncrypted = encryptCredential(rawApiKey);
  }

  let apiSecretEncrypted = stored.apiSecretEncrypted || null;
  if (rawApiSecret && !isMaskedSecret) {
    apiSecretEncrypted = encryptCredential(rawApiSecret);
  }

  const nextActive = payload.isActive === undefined ? stored.isActive === true : payload.isActive === true;
  if (nextActive && (!apiKeyEncrypted || !apiSecretEncrypted)) {
    throw new Error("Cần nhập đủ API Key và Secret Key trước khi bật binance_Provider.");
  }

  const nextConfig = {
    provider: PROVIDER_NAME,
    apiKeyEncrypted,
    apiSecretEncrypted,
    isActive: nextActive,
    pollIntervalSeconds: normalizePollInterval(
      payload.pollIntervalSeconds !== undefined ? payload.pollIntervalSeconds : stored.pollIntervalSeconds
    ),
    rateSource: normalizeRateSource(
      payload.rateSource !== undefined ? payload.rateSource : stored.rateSource
    ),
    rateSpreadVnd: normalizeSpread(
      payload.rateSpreadVnd !== undefined ? payload.rateSpreadVnd : stored.rateSpreadVnd
    ),
    networkFilter: String(
      payload.networkFilter !== undefined ? payload.networkFilter : (stored.networkFilter || "")
    ).trim().toUpperCase(),
    recordOutbound: payload.recordOutbound !== undefined
      ? payload.recordOutbound !== false
      : stored.recordOutbound !== false,
    updatedAt: new Date().toISOString(),
  };

  await upsertConfigRow(
    CONFIG_KEY,
    nextConfig,
    "BINANCE_PROVIDER",
    "Encrypted Binance Read-Only API configuration for binance_Provider"
  );

  if (typeof onConfigChanged === "function") {
    onConfigChanged(nextConfig);
  }

  return getMaskedConfig();
}

module.exports = {
  PROVIDER_NAME,
  CONFIG_KEY,
  STATE_KEY,
  getRawConfig,
  getMaskedConfig,
  saveConfig,
  getProviderState,
  updateProviderState,
};
