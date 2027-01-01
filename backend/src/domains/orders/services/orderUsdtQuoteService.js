const { TABLES, COLS, withTransaction } = require("@/db");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { paymentSnapshot, paymentAmounts } = require("./orderReceiptCycle");
const { excludeLegacyPurchases } = require("@/domains/orders/services/orderStorage");
const { getRawConfig } = require("@/domains/finance/services/binanceProviderConfigService");
const { getOnlineUsdtRate, getConfiguredFixedRate } = require("@/domains/finance/services/binanceProviderRateService");

const O = COLS.ORDER_LIST;
const A = COLS.FINANCIAL_ACCOUNTS;
const USDT_QUOTE_ADVISORY_LOCK_KEY = 9042026;

function roundUsdt(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 10000) / 10000;
}

const PAYABLE_STATUSES = [
  ORDER_STATUS.UNPAID,
  ORDER_STATUS.RENEW_REQUIRED,
  ORDER_STATUS.PROCESSING,
  "Chưa Thanh Toán",
  "Cần Gia Hạn",
  "Đang Xử Lý",
];

async function getSafeUsdtRate({ forceRefresh = false } = {}) {
  try {
    const config = await getRawConfig();
    return await getOnlineUsdtRate({
      rateSource: config.rateSource,
      rateSpreadVnd: config.rateSpreadVnd,
      forceRefresh,
    });
  } catch {
    const fallback = getConfiguredFixedRate();
    return {
      baseRate: fallback,
      spreadVnd: 0,
      effectiveRate: fallback,
      source: "FIXED_FALLBACK",
      symbol: "USDT/VND",
      fetchedAt: new Date().toISOString(),
    };
  }
}

async function assignOrderUsdtQuoteInTrx(
  trx,
  { orderId = null, vndAmount, lockedRate = null, fallbackRate = null } = {}
) {
  const amount = Number(vndAmount || 0);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const rate =
    Number(lockedRate) > 0
      ? Number(lockedRate)
      : Number(fallbackRate) > 0
        ? Number(fallbackRate)
        : getConfiguredFixedRate();

  await trx.raw("SELECT pg_advisory_xact_lock(?)", [USDT_QUOTE_ADVISORY_LOCK_KEY]);

  const query = trx(TABLES.ORDER_LIST)
    .modify(excludeLegacyPurchases)
    .whereIn(O.STATUS, PAYABLE_STATUSES)
    .whereNotNull(O.USDT_AMOUNT_USD);
  if (orderId != null) {
    query.whereNot(O.ID, Number(orderId));
  }
  const existingPendingRows = await query.select(O.USDT_AMOUNT_USD);

  const usedAmounts = new Set(
    existingPendingRows.map((row) => roundUsdt(row[O.USDT_AMOUNT_USD]).toFixed(4))
  );

  const usdtAmount = selectUniqueUsdtAmount(amount, rate, usedAmounts);
  return {
    usdtAmount,
    exchangeRate: rate,
  };
}

function selectUniqueUsdtAmount(baseVnd, effectiveRate, usedAmountsSet) {
  const baseUsdt = Math.ceil((Number(baseVnd) / effectiveRate) * 100) / 100;
  for (let step = 0; step < 100; step += 1) {
    const candidate = roundUsdt(baseUsdt + step * 0.01);
    if (!usedAmountsSet.has(candidate.toFixed(4))) {
      return candidate;
    }
  }
  for (let step = 1; step < 1000; step += 1) {
    const candidate = roundUsdt(baseUsdt + step * 0.001);
    if (!usedAmountsSet.has(candidate.toFixed(4))) {
      return candidate;
    }
  }
  throw new Error("Không thể cấp phát số lẻ USDT duy nhất lúc này. Vui lòng thử lại.");
}

async function generateOrderUsdtQuote(orderId, { forceRefresh = false } = {}) {
  const numericId = Number(orderId);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) {
    throw new Error("ID đơn hàng không hợp lệ.");
  }

  const config = await getRawConfig();
  const rateInfo = await getOnlineUsdtRate({
    rateSource: config.rateSource,
    rateSpreadVnd: config.rateSpreadVnd,
    forceRefresh: false,
  });

  return withTransaction(async (trx) => {
    const order = await trx(TABLES.ORDER_LIST)
      .modify(excludeLegacyPurchases)
      .where(O.ID, numericId)
      .forUpdate()
      .first();

    if (!order) {
      throw new Error("Không tìm thấy đơn hàng.");
    }
    if (!PAYABLE_STATUSES.includes(order[O.STATUS])) {
      throw new Error(`Đơn hàng #${order[O.ID_ORDER]} đang ở trạng thái ${order[O.STATUS]}, không thể tạo báo giá USDT.`);
    }

    const { remaining_amount: vndRemaining } = paymentAmounts(paymentSnapshot(order));
    if (vndRemaining <= 0) {
      throw new Error("Số tiền cần thanh toán của đơn hàng phải lớn hơn 0.");
    }

    const existingAmount = Number(order[O.USDT_AMOUNT_USD] || 0);
    const existingRate = Number(order[O.USDT_EXCHANGE_RATE] || 0);
    const { resolveUsdtWalletInTrx } = require("@/domains/payments/services/binanceDepositIngestionService");
    const walletRow = await resolveUsdtWalletInTrx(trx, "", config.networkFilter || "");
    const walletPayload = walletRow
      ? {
          id: Number(walletRow[A.ID]),
          address: walletRow[A.ACCOUNT_NUMBER],
          network: walletRow[A.BANK_SHORT_CODE] || walletRow[A.BANK_DISPLAY_NAME] || "TRC20",
          label: walletRow[A.LABEL] || "Ví USDT",
        }
      : null;

    // Giữ cố định giá USDT đã chốt trên đơn (không thay đổi theo biến động tỷ giá về sau)
    if (!forceRefresh && existingAmount > 0 && existingRate > 0) {
      return {
        order,
        usdtAmount: existingAmount,
        exchangeRate: existingRate,
        rateSource: "LOCKED",
        wallet: walletPayload,
      };
    }

    const quote = await assignOrderUsdtQuoteInTrx(trx, {
      orderId: numericId,
      vndAmount: vndRemaining,
      lockedRate: existingRate > 0 ? existingRate : null,
      fallbackRate: rateInfo.effectiveRate,
    });

    const [updatedOrder] = await trx(TABLES.ORDER_LIST)
      .where(O.ID, numericId)
      .update({
        [O.USDT_AMOUNT_USD]: quote.usdtAmount,
        [O.USDT_EXCHANGE_RATE]: quote.exchangeRate,
        [O.UPDATED_AT]: trx.fn.now(),
      })
      .returning("*");

    return {
      order: updatedOrder,
      usdtAmount: quote.usdtAmount,
      exchangeRate: quote.exchangeRate,
      rateSource: existingRate > 0 ? "LOCKED" : rateInfo.source,
      wallet: walletPayload,
    };
  });
}

module.exports = {
  PAYABLE_STATUSES,
  selectUniqueUsdtAmount,
  getSafeUsdtRate,
  assignOrderUsdtQuoteInTrx,
  generateOrderUsdtQuote,
};
