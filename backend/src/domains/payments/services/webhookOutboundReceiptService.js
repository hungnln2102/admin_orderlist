const { TABLES, COLS } = require("@/db");
const { TRANSFER_TYPE } = require("@/constants/receiptStatus");
const { SUPPLIER_PAYMENT_STATUS } = require("@/constants/supplierStatus");
const { debitFinancialAccount } = require("@/domains/wallets/services/walletService");
const { settleSupplierDebtTransaction } = require("@/domains/suppliers/services/supplierSettlementService");
const { supplierOrderRemainingSql } = require("@/domains/suppliers/services/supplierOrderDebt");
const { resolveWebhookAccount, startReceiptProfit } = require("@/domains/finance/services/receiptProfitService");
const { getVietnamMonthString } = require("@/utils/time");


async function processOutboundReceiptInTrx({
  trx,
  payload,
  receipt,
  receiptId,
  transferAmount,
  gateway,
  noteContent,
  bankTransactionId,
  isReplay = false,
}) {
  const outgoingAccount = await resolveWebhookAccount(trx, payload.accountNumber, gateway);
  const linkedAccountId = receipt[COLS.PAYMENT_RECEIPT.FINANCIAL_ACCOUNT_ID];
  if (outgoingAccount?.[COLS.FINANCIAL_ACCOUNTS.ACCOUNT_SCOPE] !== "SHOP"
    || (linkedAccountId != null && String(linkedAccountId) !== String(outgoingAccount.id))) {
    return { success: true, matched: false, receiptId, transferType: TRANSFER_TYPE.OUT, amount: transferAmount, reason: "ACCOUNT_NOT_RESOLVED" };
  }
  const debit = await debitFinancialAccount(trx, {
  accountId: outgoingAccount.id,
  gateway,
  accountScope: "SHOP",
  allowNegativeBalance: true,
  amount: transferAmount,
  sourceKind: "payment_receipt",
  sourceId: bankTransactionId || `receipt:${receiptId}`,
    receiptId,
  note: noteContent || `Webhook Tiền ra #${receiptId}`,
  });
  if (debit.skipped) {
    return { success: true, matched: false, receiptId, transferType: TRANSFER_TYPE.OUT, amount: transferAmount, reason: "DEBIT_NOT_APPLIED" };
  }
  const monthKey = getVietnamMonthString(payload.transactionDate || receipt?.payment_date || new Date());
  const bankBalanceDelta = !debit.awaitingBankNotification ? -transferAmount : 0;
  await trx(TABLES.PAYMENT_RECEIPT).where(COLS.PAYMENT_RECEIPT.ID, receiptId)
    .update({ [COLS.PAYMENT_RECEIPT.FINANCIAL_ACCOUNT_ID]: outgoingAccount.id });

  const markers = Array.from(String(noteContent || "").matchAll(/(?<![\p{L}\p{M}\p{N}_])N([1-9]\d*)C(?![\p{L}\p{M}\p{N}_])/giu));
  const supplierId = markers.length === 1 ? Number(markers[0][1]) : null;
  // PostgreSQL stores supply_id as a signed 32-bit integer.
  const validSupplierId = Number.isSafeInteger(supplierId) && supplierId <= 2147483647;
  const candidate = validSupplierId && await trx(`${TABLES.SUPPLIER_ORDER_COST_LOG} as l`)
    .where(`l.${COLS.SUPPLIER_ORDER_COST_LOG.SUPPLY_ID}`, supplierId)
    .where(`l.${COLS.SUPPLIER_ORDER_COST_LOG.NCC_PAYMENT_STATUS}`, SUPPLIER_PAYMENT_STATUS.UNPAID)
    .groupBy(`l.${COLS.SUPPLIER_ORDER_COST_LOG.SUPPLY_ID}`)
    .havingRaw(`SUM(${supplierOrderRemainingSql("l")}) = ?`, [transferAmount])
    .first(`l.${COLS.SUPPLIER_ORDER_COST_LOG.SUPPLY_ID}`);

if (candidate) {
  const settlement = await settleSupplierDebtTransaction({
    trx,
    supplierId,
    receiptId,
    bankPaidAmount: transferAmount,
    source: "WEBHOOK",
    hasBankTransferNotification: !isReplay,
  });
  return {
    success: true,
    matched: settlement.settled,
    receiptId,
    supplierId,
    transferType: TRANSFER_TYPE.OUT,
    amount: transferAmount,
    settlement,
    financeDelta: {
      monthKey,
      bankBalanceDelta,
    },
  };
}

await startReceiptProfit(trx, receipt, outgoingAccount);
return {
  success: true,
  matched: false,
  receiptId,
  transferType: TRANSFER_TYPE.OUT,
  amount: transferAmount,
  reason: `Đã lưu Biên lai Tiền ra #${receiptId} chưa phân bổ NCC`,
  financeDelta: {
    monthKey,
    bankBalanceDelta,
    operationalExpensesDelta: transferAmount,
    profitDelta: -transferAmount,
    unlistedAmountDelta: transferAmount,
    unlistedCountDelta: 1,
  },
};
}

module.exports = { processOutboundReceiptInTrx };
