const {
  getMaskedConfig,
  getRawConfig,
  saveConfig,
} = require("../services/binanceProviderConfigService");
const { testConnection } = require("../services/binanceProviderClient");
const { getOnlineUsdtRate } = require("../services/binanceProviderRateService");
const { reloadWorker, syncNow } = require("../workers/binanceProviderWorker");
const { getClientErrorMessage } = require("@/utils/clientError");

async function getConfigHandler(req, res) {
  try {
    const config = await getMaskedConfig();
    return res.json({ success: true, data: config });
  } catch (error) {
    return res.status(500).json({ success: false, error: getClientErrorMessage(error, "Không thể tải cấu hình Binance.") });
  }
}

async function updateConfigHandler(req, res) {
  try {
    const payload = req.body || {};
    const updated = await saveConfig(payload, {
      onConfigChanged: () => {
        void reloadWorker();
      },
    });
    return res.json({
      success: true,
      message: "Đã lưu cấu hình binance_Provider thành công!",
      data: updated,
    });
  } catch (error) {
    return res.status(400).json({ success: false, error: getClientErrorMessage(error, "Không thể lưu cấu hình Binance.") });
  }
}

async function testConnectionHandler(req, res) {
  try {
    const body = req.body || {};
    const stored = await getRawConfig();
    const rawKey = body.apiKey && !String(body.apiKey).includes("•")
      ? String(body.apiKey).trim()
      : stored.apiKey;
    const rawSecret = body.apiSecret && !String(body.apiSecret).includes("•")
      ? String(body.apiSecret).trim()
      : stored.apiSecret;

    if (!rawKey || !rawSecret) {
      return res.status(400).json({
        success: false,
        error: "Vui lòng nhập đầy đủ API Key và Secret Key trước khi kiểm tra.",
      });
    }

    const result = await testConnection({ apiKey: rawKey, apiSecret: rawSecret });
    return res.json({ success: true, data: result });
  } catch (error) {
    return res.status(400).json({ success: false, error: getClientErrorMessage(error, "Không thể kiểm tra kết nối Binance.") });
  }
}

async function syncNowHandler(req, res) {
  try {
    const result = await syncNow();
    return res.json({
      success: true,
      message: "Đã quét giao dịch binance_Provider thành công!",
      data: result,
    });
  } catch (error) {
    return res.status(400).json({ success: false, error: getClientErrorMessage(error, "Không thể đồng bộ giao dịch Binance.") });
  }
}

async function getRateHandler(req, res) {
  try {
    const forceRefresh = req.query.refresh === "true";
    const config = await getRawConfig();
    const rate = await getOnlineUsdtRate({
      rateSource: config.rateSource,
      rateSpreadVnd: config.rateSpreadVnd,
      forceRefresh,
    });
    return res.json({ success: true, data: rate });
  } catch (error) {
    return res.status(500).json({ success: false, error: getClientErrorMessage(error, "Không thể tải tỷ giá USDT.") });
  }
}

module.exports = {
  getConfigHandler,
  updateConfigHandler,
  testConnectionHandler,
  syncNowHandler,
  getRateHandler,
};
