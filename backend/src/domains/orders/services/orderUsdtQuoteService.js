const { TABLES, COLS, withTransaction } = require("@/db");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { assertNoPartialPayment } = require("./orderReceiptCycle");
const { excludeLegacyPurchases } = require("@/domains/orders/services/orderStorage");
const { getRawConfig } = require("@/domains/finance/services/binanceProviderConfigService");
const { getOnlineUsdtRate } = require("@/domains/finance/services/binanceProviderRateService");
const {
  roundUsdt,
  resolveUsdtWalletInTrx,
} = require("@/domains/payments/services/binanceDepositIngestionService");

const O = COLS.ORDER_LIST;
const A = COLS.FINANCIAL_ACCOUNTS;

const PAYABLE_STATUSES = [
  ORDER_STATUS.UNPAID,
  ORDER_STATUS.RENEW_REQUIRED,
  ORDER_STATUS.PROCESSING,
  "Chưa Thanh Toán",
  "Cần Gia Hạn",
  "Đang Xử Lý",
];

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
    forceRefresh,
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
    assertNoPartialPayment(order);
    if (!PAYABLE_STATUSES.includes(order[O.STATUS])) {
      throw new Error(`Đơn hàng #${order[O.ID_ORDER]} đang ở trạng thái ${order[O.STATUS]}, không thể tạo báo giá USDT.`);
    }

    const creditPaid = Number(order[O.CREDIT_PAID_AMOUNT] || 0);
    const vndRemaining = Math.max(0, Number(order[O.PRICE] || 0) - creditPaid);
    if (vndRemaining <= 0) {
      throw new Error("Số tiền cần thanh toán của đơn hàng phải lớn hơn 0.");
    }

    const existingPendingRows = await trx(TABLES.ORDER_LIST)
      .modify(excludeLegacyPurchases)
      .whereIn(O.STATUS, PAYABLE_STATUSES)
      .whereNot(O.ID, numericId)
      .whereNotNull(O.USDT_AMOUNT_USD)
      .select(O.USDT_AMOUNT_USD);

    const usedAmounts = new Set(
      existingPendingRows.map((row) => roundUsdt(row[O.USDT_AMOUNT_USD]).toFixed(4))
    );

    const usdtAmount = selectUniqueUsdtAmount(vndRemaining, rateInfo.effectiveRate, usedAmounts);

    const [updatedOrder] = await trx(TABLES.ORDER_LIST)
      .where(O.ID, numericId)
      .update({
        [O.PAYMENT_METHOD]: "usdt",
        [O.USDT_AMOUNT_USD]: usdtAmount,
        [O.USDT_EXCHANGE_RATE]: rateInfo.effectiveRate,
        [O.UPDATED_AT]: trx.fn.now(),
      })
      .returning("*");

    const walletRow = await resolveUsdtWalletInTrx(trx, "", config.networkFilter || "");

    return {
      order: updatedOrder,
      usdtAmount,
      exchangeRate: rateInfo.effectiveRate,
      rateSource: rateInfo.source,
      wallet: walletRow
        ? {
            id: Number(walletRow[A.ID]),
            address: walletRow[A.ACCOUNT_NUMBER],
            network: walletRow[A.BANK_SHORT_CODE] || walletRow[A.BANK_DISPLAY_NAME] || "TRC20",
            label: walletRow[A.LABEL] || "Ví USDT",
          }
        : null,
    };
  });
}

module.exports = {
  selectUniqueUsdtAmount,
  generateOrderUsdtQuote,
};
