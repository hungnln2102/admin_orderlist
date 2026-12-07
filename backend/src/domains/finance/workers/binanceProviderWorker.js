const {
  getRawConfig,
  updateProviderState,
} = require("../services/binanceProviderConfigService");
const {
  syncBinanceMovements,
} = require("@/domains/payments/services/binanceDepositIngestionService");

let pollTimer = null;
let isSyncing = false;
let isRunning = false;

async function runTick({ force = false } = {}) {
  if (isSyncing) return { skipped: true, reason: "already_syncing" };
  isSyncing = true;
  try {
    await updateProviderState({ workerState: "POLLING" });
    return await syncBinanceMovements({ force });
  } catch (error) {
    await updateProviderState({
      workerState: "ERROR",
      lastErrorCode: error.code || "BINANCE_POLL_ERROR",
      lastErrorMessage: error.message || String(error),
    });
    throw error;
  } finally {
    isSyncing = false;
  }
}

function stopWorker() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  isRunning = false;
}

async function startWorker() {
  stopWorker();
  const config = await getRawConfig();
  if (!config.isActive || !config.apiKey || !config.apiSecret) {
    await updateProviderState({ workerState: "STOPPED" });
    return { started: false, reason: "inactive_or_unconfigured" };
  }

  isRunning = true;
  const intervalMs = Math.max(10, Number(config.pollIntervalSeconds || 20)) * 1000;
  await updateProviderState({ workerState: "IDLE", lastErrorCode: null, lastErrorMessage: null });

  void runTick().catch((err) => {
    console.warn("[binance_Provider] Lỗi poll lần đầu:", err.message);
  });

  pollTimer = setInterval(() => {
    if (!isRunning) return;
    void runTick().catch((err) => {
      console.warn("[binance_Provider] Lỗi poll định kỳ:", err.message);
    });
  }, intervalMs);
  if (typeof pollTimer.unref === "function") {
    pollTimer.unref();
  }

  console.log(`✅ [binance_Provider] Worker polling đã khởi động (chu kỳ ${intervalMs / 1000}s).`);
  return { started: true, intervalSeconds: intervalMs / 1000 };
}

async function reloadWorker() {
  stopWorker();
  return startWorker();
}

async function syncNow() {
  return runTick({ force: true });
}

module.exports = {
  startWorker,
  stopWorker,
  reloadWorker,
  syncNow,
};
