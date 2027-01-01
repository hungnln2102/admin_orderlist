const { db, TABLES, COLS, withTransaction } = require("@/db");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { hasPartialPayment, paymentSnapshot, paymentAmounts, applyOrderReceipt } = require("@/domains/orders/services/orderReceiptCycle");
const { processOrderPayment } = require("@/domains/orders/services/orderPaymentService");
const { RECEIPT_STATUS, TRANSFER_TYPE, ALLOCATION_TYPE, ALLOCATION_CREATOR } = require("@/constants/receiptStatus");
const { publishEventInTrx, EVENTS } = require("@/events");
const { getVietnamDateString } = require("@/utils/time");
const { processCompleteOrder } = require("@/domains/orders/services/orderService");
const { excludeLegacyPurchases } = require("@/domains/orders/services/orderStorage");
const { creditFinancialAccount, debitFinancialAccount } = require("@/domains/wallets/services/walletService");
const {
  PROVIDER_NAME,
  getRawConfig,
  getProviderState,
  updateProviderState,
} = require("@/domains/finance/services/binanceProviderConfigService");
const {
  fetchUsdtDeposits,
  fetchUsdtWithdraws,
} = require("@/domains/finance/services/binanceProviderClient");
const { getOnlineUsdtRate } = require("@/domains/finance/services/binanceProviderRateService");

const R = COLS.PAYMENT_RECEIPT;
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

const DEFAULT_INITIAL_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
const OVERLAP_WINDOW_MS = 5 * 60 * 1000;

function roundUsdt(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 10000) / 10000;
}

function maskAddress(address, network) {
  const addr = String(address || "").trim();
  const net = String(network || "").trim();
  const shortAddr = addr.length > 10 ? `${addr.slice(0, 5)}...${addr.slice(-4)}` : addr;
  if (net && shortAddr) return `${net} · ${shortAddr}`;
  return shortAddr || net || "ONCHAIN";
}

async function resolveUsdtWalletInTrx(trx, address = "", network = "") {
  const wallets = await trx(TABLES.FINANCIAL_ACCOUNTS)
    .where(A.ACCOUNT_TYPE, "usdt")
    .where(A.IS_DELETED, false)
    .orderBy(A.IS_ACTIVE, "desc")
    .orderBy(A.IS_DEFAULT, "desc")
    .orderBy(A.ID, "asc");

  if (!wallets || wallets.length === 0) return null;

  const activeWallets = wallets.filter((w) => w[A.IS_ACTIVE] !== false);
  const pool = activeWallets.length > 0 ? activeWallets : wallets;

  const cleanAddr = String(address || "").trim().toLowerCase();
  if (cleanAddr) {
    const byAddress = pool.find((w) => {
      if (String(w[A.ACCOUNT_NUMBER] || "").trim().toLowerCase() === cleanAddr) return true;
      const list = Array.isArray(w[A.NETWORK_ADDRESSES]) ? w[A.NETWORK_ADDRESSES] : [];
      return list.some((entry) => String(entry?.address || "").trim().toLowerCase() === cleanAddr);
    });
    if (byAddress) return byAddress;
  }

  const cleanNet = String(network || "").trim().toLowerCase();
  if (cleanNet) {
    const byNetwork = pool.find((w) => {
      const hint = `${w[A.BANK_SHORT_CODE] || ""} ${w[A.BANK_DISPLAY_NAME] || ""} ${w[A.LABEL] || ""}`.toLowerCase();
      if (hint.includes(cleanNet)) return true;
      const list = Array.isArray(w[A.NETWORK_ADDRESSES]) ? w[A.NETWORK_ADDRESSES] : [];
      return list.some((entry) => String(entry?.network || "").trim().toLowerCase().includes(cleanNet));
    });
    if (byNetwork) return byNetwork;
  }

  return pool.find((w) => w[A.IS_DEFAULT]) || pool[0];
}

async function recordBinanceDepositInTrx(trx, deposit, { effectiveRate }) {
  const amountUsdt = roundUsdt(deposit?.amount);
  if (amountUsdt <= 0) {
    return { skipped: true, reason: "invalid_amount" };
  }

  const rawKey = String(deposit.txId || deposit.id || "").trim();
  if (!rawKey) {
    return { skipped: true, reason: "missing_tx_id" };
  }

  const externalTxId = `${PROVIDER_NAME}:in:${rawKey}`;
  const existing = await trx(TABLES.PAYMENT_RECEIPT)
    .where(R.SEPAY_TRANSACTION_ID, externalTxId)
    .first(R.ID, R.STATUS);
  if (existing) {
    return { skipped: true, reason: "duplicate", receiptId: existing[R.ID] };
  }

  const network = String(deposit.network || "").trim().toUpperCase() || "ONCHAIN";
  const address = String(deposit.address || "").trim();
  const occurredAt = deposit.insertTime ? new Date(Number(deposit.insertTime)) : new Date();
  const usdtWallet = await resolveUsdtWalletInTrx(trx, address, network);

  // Match pending order by exact usdt_amount_usd (4 decimal precision)
  const candidates = await trx(TABLES.ORDER_LIST)
    .whereIn(O.STATUS, PAYABLE_STATUSES)
    .modify(excludeLegacyPurchases)
    .whereNotNull(O.USDT_AMOUNT_USD)
    .whereRaw(`ABS(?? - ?) <= 0.0001`, [O.USDT_AMOUNT_USD, amountUsdt])
    .orderBy(O.ID, "asc")
    .forUpdate();

  const matchedOrder = candidates.length === 1 ? candidates[0] : null;
  const appliedRate = matchedOrder && Number(matchedOrder[O.USDT_EXCHANGE_RATE]) > 0
    ? Number(matchedOrder[O.USDT_EXCHANGE_RATE])
    : effectiveRate;
  const vndEquivalent = Math.round(amountUsdt * appliedRate);
  const transferLabel = Number(deposit.transferType) === 1 ? "Internal" : network;
  const noteContent = `[${PROVIDER_NAME}] Nạp +${amountUsdt} USDT (${transferLabel}) · Tỷ giá ${appliedRate.toLocaleString("vi-VN")} ₫ (~${vndEquivalent.toLocaleString("vi-VN")} ₫)`;

  const [receipt] = await trx(TABLES.PAYMENT_RECEIPT)
    .insert({
      [R.FINANCIAL_ACCOUNT_ID]: usdtWallet ? usdtWallet[A.ID] : null,
      [R.PAYMENT_DATE]: getVietnamDateString(occurredAt),
      [R.AMOUNT]: vndEquivalent,
      [R.UNALLOCATED_AMOUNT]: vndEquivalent,
      [R.STATUS]: RECEIPT_STATUS.UNALLOCATED,
      [R.RECEIVER]: address || usdtWallet?.[A.ACCOUNT_NUMBER] || PROVIDER_NAME,
      [R.GATEWAY]: PROVIDER_NAME,
      [R.REFERENCE_CODE]: rawKey,
      [R.SEPAY_TRANSACTION_ID]: externalTxId,
      [R.TRANSFER_TYPE]: TRANSFER_TYPE.IN,
      [R.NOTE]: noteContent,
    })
    .returning("*");

  const receiptId = receipt[R.ID];

  if (usdtWallet) {
    await creditFinancialAccount(trx, {
      accountId: usdtWallet[A.ID],
      gateway: PROVIDER_NAME,
      amount: amountUsdt,
      sourceKind: "payment_receipt",
      sourceId: externalTxId,
      receiptId,
      note: noteContent,
    });
  }

  let matchedOrderSummary = null;
  if (matchedOrder) {
    if (hasPartialPayment(matchedOrder)) {
      const { remaining_amount: remainingAmount } = paymentAmounts(paymentSnapshot(matchedOrder));
      const settledCycle = await applyOrderReceipt(trx, matchedOrder, remainingAmount);
      const allocNote =
        vndEquivalent !== remainingAmount
          ? `Tự động khớp ${PROVIDER_NAME} (#${matchedOrder[O.ID_ORDER]} · ${amountUsdt} USDT · phân bổ phần còn thiếu ${remainingAmount.toLocaleString("vi-VN")} ₫ / quy đổi ${vndEquivalent.toLocaleString("vi-VN")} ₫)`
          : `Tự động khớp ${PROVIDER_NAME} (#${matchedOrder[O.ID_ORDER]} · ${amountUsdt} USDT)`;

      await trx(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).insert({
        receipt_id: receiptId,
        allocation_type: ALLOCATION_TYPE.ORDER,
        target_code: matchedOrder[O.ID_ORDER],
        amount: remainingAmount,
        remaining_balance: 0,
        note: allocNote,
        created_by: ALLOCATION_CREATOR.SYSTEM_WEBHOOK,
        [COLS.PAYMENT_RECEIPT_ALLOCATIONS.ORDER_PAYMENT_CYCLE]: settledCycle,
      });

      await trx(TABLES.PAYMENT_RECEIPT)
        .where(R.ID, receiptId)
        .update({
          [R.STATUS]: RECEIPT_STATUS.FULLY_ALLOCATED,
          [R.UNALLOCATED_AMOUNT]: 0,
          [R.ID_ORDER]: matchedOrder[O.ID_ORDER],
        });

      await trx(TABLES.ORDER_LIST)
        .where(O.ID, matchedOrder[O.ID])
        .update({
          [O.USDT_EXCHANGE_RATE]: appliedRate,
        });

      const orderResult = await processOrderPayment(trx, matchedOrder, settledCycle.received, {
        receiptId,
        action: "WEBHOOK_PAYMENT_MATCH",
        cycle: settledCycle,
        transactionDate: getVietnamDateString(occurredAt),
      });

      matchedOrderSummary = {
        orderId: orderResult.order?.id ?? matchedOrder[O.ID],
        id_order: orderResult.order?.id_order ?? matchedOrder[O.ID_ORDER],
        isRenewal: Boolean(settledCycle.renewal),
      };
    } else {
      await trx(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).insert({
        receipt_id: receiptId,
        allocation_type: ALLOCATION_TYPE.ORDER,
        target_code: matchedOrder[O.ID_ORDER],
        amount: vndEquivalent,
        remaining_balance: 0,
        note: `Tự động khớp ${PROVIDER_NAME} (#${matchedOrder[O.ID_ORDER]} · ${amountUsdt} USDT)`,
        created_by: ALLOCATION_CREATOR.SYSTEM_WEBHOOK,
      });

      await trx(TABLES.PAYMENT_RECEIPT)
        .where(R.ID, receiptId)
        .update({
          [R.STATUS]: RECEIPT_STATUS.FULLY_ALLOCATED,
          [R.UNALLOCATED_AMOUNT]: 0,
        });

      await trx(TABLES.ORDER_LIST)
        .where(O.ID, matchedOrder[O.ID])
        .update({
          [O.PAYMENT_METHOD]: "usdt",
          [O.USDT_EXCHANGE_RATE]: appliedRate,
        });

      const { updatedOrder, isRenewal } = await processCompleteOrder(trx, matchedOrder, vndEquivalent, {
        receiptId,
        revenueAmount: Number(matchedOrder[O.PRICE] || vndEquivalent),
        action: "WEBHOOK_PAYMENT_MATCH",
        transactionDate: occurredAt.toISOString(),
      });

      matchedOrderSummary = {
        orderId: updatedOrder.id,
        id_order: updatedOrder.id_order,
        isRenewal,
      };
    }
  }

  const afterReceipt = await trx(TABLES.PAYMENT_RECEIPT).where(R.ID, receiptId).first();
  await publishEventInTrx(trx, {
    eventName: EVENTS.PAYMENT_RECEIPT_MUTATED,
    aggregateType: "PAYMENT_RECEIPT",
    aggregateId: receiptId,
    action: matchedOrderSummary ? "BINANCE_DEPOSIT_ALLOCATED" : "BINANCE_DEPOSIT_RECEIVED",
    afterState: afterReceipt,
    source: PROVIDER_NAME,
    idempotencyKey: `${PROVIDER_NAME}:receipt:${externalTxId}`,
    payload: {
      receiptId,
      amount: vndEquivalent,
      amountUsdt,
      transferType: TRANSFER_TYPE.IN,
      status: afterReceipt[R.STATUS],
      matchedOrder: matchedOrderSummary,
    },
  });

  await publishEventInTrx(trx, {
    eventName: EVENTS.WEBHOOK_MONEY_IN,
    aggregateType: "WEBHOOK",
    aggregateId: rawKey,
    action: "BINANCE_DEPOSIT_RECEIVED",
    source: PROVIDER_NAME,
    idempotencyKey: `${PROVIDER_NAME}:webhook:${externalTxId}`,
    payload: {
      id: externalTxId,
      transaction_id: externalTxId,
      amount: vndEquivalent,
      amountUsdt,
      transferType: TRANSFER_TYPE.IN,
      content: `+${amountUsdt} USDT (${transferLabel})`,
      referenceCode: rawKey,
      gateway: PROVIDER_NAME,
      accountNumber: address || usdtWallet?.[A.ACCOUNT_NUMBER] || "",
      accountMask: maskAddress(address, transferLabel),
      transactionDate: occurredAt.toISOString(),
      payment: {
        receiptId,
        matched: Boolean(matchedOrderSummary),
        id_order: matchedOrderSummary?.id_order || null,
      },
    },
  });

  return {
    skipped: false,
    direction: TRANSFER_TYPE.IN,
    receiptId,
    amountUsdt,
    vndEquivalent,
    matched: Boolean(matchedOrderSummary),
    matchedOrder: matchedOrderSummary,
  };
}

async function recordBinanceWithdrawInTrx(trx, withdraw, { effectiveRate }) {
  const amountUsdt = roundUsdt(withdraw?.amount);
  const feeUsdt = roundUsdt(withdraw?.transactionFee || 0);
  const totalOutUsdt = roundUsdt(amountUsdt + feeUsdt);
  if (totalOutUsdt <= 0) {
    return { skipped: true, reason: "invalid_amount" };
  }

  const rawKey = String(withdraw.id || withdraw.txId || "").trim();
  if (!rawKey) {
    return { skipped: true, reason: "missing_withdraw_id" };
  }

  const externalTxId = `${PROVIDER_NAME}:out:${rawKey}`;
  const existing = await trx(TABLES.PAYMENT_RECEIPT)
    .where(R.SEPAY_TRANSACTION_ID, externalTxId)
    .first(R.ID);
  if (existing) {
    return { skipped: true, reason: "duplicate", receiptId: existing[R.ID] };
  }

  const network = String(withdraw.network || "").trim().toUpperCase() || "ONCHAIN";
  const targetAddress = String(withdraw.address || "").trim();
  const occurredAt = withdraw.completeTime
    ? new Date(withdraw.completeTime)
    : (withdraw.applyTime ? new Date(withdraw.applyTime) : new Date());
  const usdtWallet = await resolveUsdtWalletInTrx(trx, "", network);

  const vndEquivalent = Math.round(totalOutUsdt * effectiveRate);
  const transferLabel = Number(withdraw.transferType) === 1 ? "Internal" : network;
  const noteContent = `[${PROVIDER_NAME}] Rút -${totalOutUsdt} USDT (${transferLabel}, phí ${feeUsdt} USDT) · Tỷ giá ${effectiveRate.toLocaleString("vi-VN")} ₫ (~${vndEquivalent.toLocaleString("vi-VN")} ₫)`;

  const [receipt] = await trx(TABLES.PAYMENT_RECEIPT)
    .insert({
      [R.FINANCIAL_ACCOUNT_ID]: usdtWallet ? usdtWallet[A.ID] : null,
      [R.PAYMENT_DATE]: getVietnamDateString(occurredAt),
      [R.AMOUNT]: vndEquivalent,
      [R.UNALLOCATED_AMOUNT]: vndEquivalent,
      [R.STATUS]: RECEIPT_STATUS.UNALLOCATED,
      [R.SENDER]: usdtWallet?.[A.ACCOUNT_NUMBER] || PROVIDER_NAME,
      [R.RECEIVER]: targetAddress || null,
      [R.GATEWAY]: PROVIDER_NAME,
      [R.REFERENCE_CODE]: String(withdraw.txId || rawKey),
      [R.SEPAY_TRANSACTION_ID]: externalTxId,
      [R.TRANSFER_TYPE]: TRANSFER_TYPE.OUT,
      [R.NOTE]: noteContent,
    })
    .returning("*");

  const receiptId = receipt[R.ID];

  if (usdtWallet) {
    await debitFinancialAccount(trx, {
      accountId: usdtWallet[A.ID],
      gateway: PROVIDER_NAME,
      allowNegativeBalance: true,
      amount: totalOutUsdt,
      sourceKind: "payment_receipt",
      sourceId: externalTxId,
      receiptId,
      note: noteContent,
    });
  }

  await publishEventInTrx(trx, {
    eventName: EVENTS.PAYMENT_RECEIPT_MUTATED,
    aggregateType: "PAYMENT_RECEIPT",
    aggregateId: receiptId,
    action: "BINANCE_WITHDRAW_RECEIVED",
    afterState: receipt,
    source: PROVIDER_NAME,
    idempotencyKey: `${PROVIDER_NAME}:receipt:${externalTxId}`,
    payload: {
      receiptId,
      amount: vndEquivalent,
      amountUsdt: totalOutUsdt,
      transferType: TRANSFER_TYPE.OUT,
      status: receipt[R.STATUS],
    },
  });

  await publishEventInTrx(trx, {
    eventName: EVENTS.WEBHOOK_MONEY_OUT,
    aggregateType: "WEBHOOK",
    aggregateId: rawKey,
    action: "BINANCE_WITHDRAW_RECEIVED",
    source: PROVIDER_NAME,
    idempotencyKey: `${PROVIDER_NAME}:webhook:${externalTxId}`,
    payload: {
      id: externalTxId,
      transaction_id: externalTxId,
      amount: vndEquivalent,
      amountUsdt: totalOutUsdt,
      transferType: TRANSFER_TYPE.OUT,
      content: `-${totalOutUsdt} USDT (${transferLabel}, phí ${feeUsdt})`,
      referenceCode: String(withdraw.txId || rawKey),
      gateway: PROVIDER_NAME,
      accountNumber: usdtWallet?.[A.ACCOUNT_NUMBER] || "",
      accountMask: maskAddress(targetAddress, transferLabel),
      transactionDate: occurredAt.toISOString(),
      payment: {
        receiptId,
        matched: false,
      },
    },
  });

  return {
    skipped: false,
    direction: TRANSFER_TYPE.OUT,
    receiptId,
    amountUsdt: totalOutUsdt,
    vndEquivalent,
  };
}

async function syncBinanceMovements({ force = false } = {}) {
  const config = await getRawConfig();
  if (!config.apiKey || !config.apiSecret) {
    throw new Error("Chưa cấu hình API Key / Secret Key cho binance_Provider.");
  }
  if (!force && !config.isActive) {
    return { skipped: true, reason: "inactive" };
  }

  const state = await getProviderState();
  const nowMs = Date.now();
  const depositStartTime = state.lastDepositInsertTime
    ? Math.max(0, state.lastDepositInsertTime - OVERLAP_WINDOW_MS)
    : nowMs - DEFAULT_INITIAL_LOOKBACK_MS;
  const withdrawStartTime = state.lastWithdrawApplyTime
    ? Math.max(0, state.lastWithdrawApplyTime - OVERLAP_WINDOW_MS)
    : nowMs - DEFAULT_INITIAL_LOOKBACK_MS;

  const rateInfo = await getOnlineUsdtRate({
    rateSource: config.rateSource,
    rateSpreadVnd: config.rateSpreadVnd,
  });

  const credentials = { apiKey: config.apiKey, apiSecret: config.apiSecret };
  const [rawDeposits, rawWithdraws] = await Promise.all([
    fetchUsdtDeposits(credentials, { startTime: depositStartTime, status: 1, limit: 100 }),
    config.recordOutbound
      ? fetchUsdtWithdraws(credentials, { startTime: withdrawStartTime, status: 6, limit: 100 })
      : Promise.resolve([]),
  ]);

  const filterNetwork = (row) => {
    if (!config.networkFilter) return true;
    const net = String(row?.network || "").trim().toUpperCase();
    return net === config.networkFilter;
  };

  const deposits = rawDeposits.filter((d) => String(d?.coin || "").toUpperCase() === "USDT" && Number(d?.status) === 1 && filterNetwork(d));
  const withdraws = rawWithdraws.filter((w) => String(w?.coin || "").toUpperCase() === "USDT" && Number(w?.status) === 6 && filterNetwork(w));

  let inboundApplied = 0;
  let inboundMatched = 0;
  let outboundApplied = 0;
  let maxDepositInsertTime = state.lastDepositInsertTime || 0;
  let maxWithdrawApplyTime = state.lastWithdrawApplyTime || 0;

  for (const deposit of deposits) {
    const insertMs = Number(deposit.insertTime || 0);
    if (insertMs > maxDepositInsertTime) maxDepositInsertTime = insertMs;
    const res = await withTransaction((trx) =>
      recordBinanceDepositInTrx(trx, deposit, { effectiveRate: rateInfo.effectiveRate })
    );
    if (!res.skipped) {
      inboundApplied += 1;
      if (res.matched) inboundMatched += 1;
    }
  }

  for (const withdraw of withdraws) {
    const applyMs = withdraw.applyTime ? Date.parse(withdraw.applyTime) : 0;
    if (Number.isFinite(applyMs) && applyMs > maxWithdrawApplyTime) maxWithdrawApplyTime = applyMs;
    const res = await withTransaction((trx) =>
      recordBinanceWithdrawInTrx(trx, withdraw, { effectiveRate: rateInfo.effectiveRate })
    );
    if (!res.skipped) {
      outboundApplied += 1;
    }
  }

  const summary = {
    inboundScanned: deposits.length,
    inboundApplied,
    inboundMatched,
    outboundScanned: withdraws.length,
    outboundApplied,
    rateUsed: rateInfo.effectiveRate,
    rateSource: rateInfo.source,
  };

  await updateProviderState({
    workerState: config.isActive ? "IDLE" : "STOPPED",
    lastDepositInsertTime: maxDepositInsertTime || state.lastDepositInsertTime || nowMs,
    lastWithdrawApplyTime: maxWithdrawApplyTime || state.lastWithdrawApplyTime || nowMs,
    lastSuccessAt: new Date().toISOString(),
    lastErrorCode: null,
    lastErrorMessage: null,
    lastSyncedSummary: summary,
  });

  return summary;
}

module.exports = {
  roundUsdt,
  resolveUsdtWalletInTrx,
  recordBinanceDepositInTrx,
  recordBinanceWithdrawInTrx,
  syncBinanceMovements,
};
