const { excludeLegacyPurchases } = require("@/domains/orders/services/orderStorage");
const { TABLES, COLS } = require("@/db");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { hasPartialPayment, paymentAmounts } = require("@/domains/orders/services/orderReceiptCycle");
const { RECEIPT_STATUS, ALLOCATION_TYPE, ALLOCATION_CREATOR } = require("@/constants/receiptStatus");
const { processCompleteOrder } = require("@/domains/orders/services/orderService");
const { creditFinancialAccount } = require("@/domains/wallets/services/walletService");
const { resolveOrderCatalogPricing } = require("@/domains/products/services/catalogPricingService");
const { extractSlotSuffix, applySuffixToPrice } = require("@/domains/payments/services/slotSuffixService");
const { publishEventInTrx, EVENTS } = require("@/events");
const { isMavrykSupplier } = require("@/domains/suppliers/utils/supplierCheck");
const { resolveWebhookAccount } = require("@/domains/finance/services/receiptProfitService");
const { getVietnamMonthString } = require("@/utils/time");

const PAYABLE_STATUSES = [
  ORDER_STATUS.UNPAID,
  ORDER_STATUS.RENEW_REQUIRED,
  ORDER_STATUS.PROCESSING,
  "Chưa Thanh Toán",
  "Cần Gia Hạn",
  "Đang Xử Lý",
];

const getOrderTable = (trx) => trx(TABLES.ORDER_LIST);
const getReceiptTable = (trx) => trx(TABLES.PAYMENT_RECEIPT);
const getAllocationsTable = (trx) => trx(TABLES.PAYMENT_RECEIPT_ALLOCATIONS);
const orderColumns = COLS.ORDER_LIST;
const { CREDIT_PAID_AMOUNT: creditPaid, PRICE: price, GROSS_SELLING_PRICE: grossPrice } = orderColumns;

function partialCandidates(query, note, amount) {
  const cycle = orderColumns.PAYMENT_CYCLE;
  query.whereRaw("?? ->> 'settled' = 'false'", [cycle]).where((match) => {
    match.whereRaw("STRPOS(?, NULLIF(UPPER(BTRIM(??)), '')) > 0", [note, orderColumns.ID_ORDER]);
    if (amount != null) {
      match.orWhereRaw(`? IN (
        ??, ?? - COALESCE(??, 0),
        ?? - COALESCE(??, 0) - (?? ->> 'received')::numeric,
        ?? - COALESCE(??, 0) - (?? ->> 'received')::numeric
      )`, [
        amount, price, price, creditPaid,
        price, creditPaid, cycle,
        grossPrice, creditPaid, cycle,
      ]);
    }
  });
}

function matchesPartialPayment(order, note, amount) {
  const code = String(order[orderColumns.ID_ORDER] || "").trim().toUpperCase();
  if (code && note.includes(code)) return true;
  if (amount == null) return false;
  const cycle = order[orderColumns.PAYMENT_CYCLE];
  const amounts = paymentAmounts(cycle);
  return [cycle.price, cycle.price - cycle.credit, amounts.remaining_amount, amounts.base_remaining_amount].includes(amount);
}

async function processInboundReceiptInTrx({
  trx,
  payload,
  receipt,
  receiptId,
  transferAmount,
  gateway,
  noteContent,
  bankTransactionId,
  referenceCode,
  account,
  movement,
}) {
  account ??= await resolveWebhookAccount(trx, payload.accountNumber, gateway);
  const linkedAccountId = receipt[COLS.PAYMENT_RECEIPT.FINANCIAL_ACCOUNT_ID];
  if (account?.[COLS.FINANCIAL_ACCOUNTS.ACCOUNT_SCOPE] !== "SHOP"
    || (linkedAccountId != null && String(linkedAccountId) !== String(account.id))) {
    return { success: true, matched: false, receiptId, reason: "ACCOUNT_NOT_RESOLVED" };
  }
  const creditRes = movement ? { accountId: account.id, skipped: !movement.applied || movement.duplicate } : await creditFinancialAccount(trx, {
    accountId: account.id,
    accountNumber: payload.accountNumber || payload.receiver || null,
    gateway,
    accountScope: "SHOP",
    amount: transferAmount,
    sourceKind: "payment_receipt",
    sourceId: bankTransactionId || `receipt:${receiptId}`,
    receiptId,
    note: noteContent || `Webhook Tiền vào #${receiptId}`,
  });
  const receivingAccountId = creditRes?.accountId || null;
  const bankBalanceDelta = !creditRes?.skipped && !creditRes?.awaitingBankNotification && receivingAccountId
    ? transferAmount
    : 0;
  const monthKey = getVietnamMonthString(payload.transactionDate || receipt?.payment_date || new Date());
  const unmatchedFinanceDelta = {
    monthKey,
    bankBalanceDelta,
    unlistedAmountDelta: transferAmount,
    unlistedCountDelta: 1,
  };
  if (creditRes?.awaitingBankNotification) {
    await getReceiptTable(trx).where(COLS.PAYMENT_RECEIPT.ID, receiptId)
      .update({ [COLS.PAYMENT_RECEIPT.FINANCIAL_ACCOUNT_ID]: receivingAccountId });
  }

  const batchColumns = COLS.BATCH_PAYMENT_REQUESTS;
  const transferNote = String(noteContent || "").toUpperCase();
  const batchCode = String(noteContent).match(/MBP-[A-Z0-9-]+/i)?.[0].toUpperCase();
  const batchQuery = trx(TABLES.BATCH_PAYMENT_REQUESTS)
    .where(batchColumns.STATUS, "PENDING")
    .where(batchColumns.EXPIRES_AT, ">=", trx.fn.now());
  if (batchCode) batchQuery.where(batchColumns.BATCH_CODE, batchCode);
  else batchQuery.where(batchColumns.TOTAL_AMOUNT, transferAmount);

  const batchCandidates = await batchQuery.orderBy(batchColumns.ID).forUpdate();
  const verifiedAccount = account;
  const eligibleBatches = batchCandidates.filter((batch) =>
    verifiedAccount?.is_active && String(verifiedAccount.id) === String(receivingAccountId) &&
    Number(batch[batchColumns.TOTAL_AMOUNT]) === transferAmount &&
    (batch[batchColumns.FINANCIAL_ACCOUNT_ID] == null ||
      String(batch[batchColumns.FINANCIAL_ACCOUNT_ID]) === String(receivingAccountId)));
  if (eligibleBatches.length !== 1 && (batchCode || batchCandidates.length > 0)) {
    return {
      success: true, matched: false, receiptId, amount: transferAmount,
      reason: eligibleBatches.length > 1 ? "AMBIGUOUS_BATCH_AMOUNT" : "BATCH_PAYMENT_NOT_MATCHED",
      financeDelta: unmatchedFinanceDelta,
    };
  }
  const matchedBatch = eligibleBatches[0];

if (matchedBatch) {
  // A balance QR names the order. Without an explicit batch code the amount
  // alone cannot distinguish its payment from an unrelated pending batch.
  const ambiguousAmount = batchCode ? null : transferAmount;
  const partialOrders = await getOrderTable(trx)
    .select(orderColumns.ID_ORDER, orderColumns.PAYMENT_CYCLE)
    .whereIn(orderColumns.STATUS, PAYABLE_STATUSES)
    .modify(excludeLegacyPurchases)
    .modify(partialCandidates, transferNote, ambiguousAmount);
  if (partialOrders.some((order) => matchesPartialPayment(order, transferNote, ambiguousAmount))) {
    return { success: true, matched: false, receiptId, amount: transferAmount, reason: "PARTIAL_ORDER_PAYMENT", financeDelta: unmatchedFinanceDelta };
  }
  const orderCodes = Array.isArray(matchedBatch.order_codes)
    ? matchedBatch.order_codes
    : JSON.parse(matchedBatch.order_codes || "[]");
  const savedAllocations = Array.isArray(matchedBatch.order_allocations)
    ? matchedBatch.order_allocations
    : JSON.parse(matchedBatch.order_allocations || "[]");
  const allocMap = new Map(savedAllocations.map((a) => [a.orderCode, Number(a.basePrice)]));
  const lockedOrders = await getOrderTable(trx)
    .whereIn(COLS.ORDER_LIST.ID_ORDER, orderCodes)
    .modify(excludeLegacyPurchases)
    .orderBy(COLS.ORDER_LIST.ID)
    .forUpdate();
  const ordersByCode = new Map(lockedOrders.map((order) => [order.id_order, order]));
  const subOrders = orderCodes.map((code) => ordersByCode.get(code));
  const slotSuffix = Number(matchedBatch[batchColumns.SLOT_SUFFIX]);
  const amounts = orderCodes.map((code, index) =>
    allocMap.get(code) + (index === orderCodes.length - 1 ? slotSuffix : 0));
  if (!subOrders.length || ordersByCode.size !== orderCodes.length ||
      allocMap.size !== orderCodes.length ||
      subOrders.some((order) => !order || hasPartialPayment(order) || !PAYABLE_STATUSES.includes(order.status) ||
        Number(order[COLS.ORDER_LIST.CREDIT_PAID_AMOUNT] || 0) > 0) ||
      amounts.some((amount) => !Number.isFinite(amount) || amount < 0) ||
      amounts.reduce((sum, amount) => sum + amount, 0) !== transferAmount) {
    return { success: true, matched: false, receiptId, amount: transferAmount, reason: "BATCH_ORDERS_CHANGED", financeDelta: unmatchedFinanceDelta };
  }

  await trx(TABLES.BATCH_PAYMENT_REQUESTS).where(batchColumns.ID, matchedBatch.id).update({
    [batchColumns.STATUS]: "COMPLETED",
    [batchColumns.PAYMENT_RECEIPT_ID]: receiptId,
    [batchColumns.UPDATED_AT]: trx.fn.now(),
  });

  let totalBatchCost = 0;
  const totalAllocated = transferAmount;
  const updatedOrders = [];
  const failedOrders = [];
  for (const [index, subOrder] of subOrders.entries()) {
    if (!(await isMavrykSupplier(trx, subOrder))) totalBatchCost += Number(subOrder.cost || 0);
    const allocAmount = amounts[index];
    await getAllocationsTable(trx).insert({
      receipt_id: receiptId,
      allocation_type: ALLOCATION_TYPE.ORDER,
      target_code: subOrder.id_order,
      amount: allocAmount,
      remaining_balance: 0,
      note: `Batch payment #${matchedBatch.batch_code} (${subOrder.id_order})`,
      created_by: ALLOCATION_CREATOR.SYSTEM_WEBHOOK,
    });
    const { updatedOrder, isRenewal } = await processCompleteOrder(trx, subOrder, allocAmount, {
      receiptId,
      action: "BATCH_WEBHOOK_PAYMENT_MATCH",
      skipFinanceNotification: true,
      isBatch: true,
    });
    updatedOrders.push({
      id: updatedOrder.id,
      id_order: updatedOrder.id_order,
      customer: updatedOrder.customer,
      amount: allocAmount,
      previousStatus: subOrder.status,
      newStatus: updatedOrder.status,
      newExpiredAt: updatedOrder.expired_at,
      information_order: updatedOrder.information_order,
      isRenewal,
    });
  }

  const unallocatedAmount = 0;
  const finalReceiptStatus = RECEIPT_STATUS.FULLY_ALLOCATED;

  await getReceiptTable(trx)
    .where({ id: receiptId })
    .update({
      status: finalReceiptStatus,
      unallocated_amount: unallocatedAmount,
    });

  // Bắn DUY NHẤT 1 sự kiện cấp Đợt Gộp qua EventBus sau khi commit transaction!
  const batchEventPayload = {
    batchId: matchedBatch.id,
    batchCode: matchedBatch.batch_code,
    receiptId,
    transferAmount,
    totalRevenue: transferAmount,
    totalCost: totalBatchCost,
    transactionDate: payload.transactionDate,
    customerName: matchedBatch.customer_name,
    ordersCount: subOrders.length,
    orders: updatedOrders,
    failedOrders,
  };

  await publishEventInTrx(trx, {
    eventName: EVENTS.BATCH_PAYMENT_COMPLETED,
    aggregateType: "BATCH_PAYMENT_REQUEST",
    aggregateId: matchedBatch.id,
    action: "WEBHOOK_COMPLETE",
    beforeState: matchedBatch,
    afterState: { ...matchedBatch, status: "COMPLETED", payment_receipt_id: receiptId },
    changedFields: { status: { old: matchedBatch.status, new: "COMPLETED" }, payment_receipt_id: { old: matchedBatch.payment_receipt_id, new: receiptId } },
    source: "PAYMENT_WEBHOOK",
    idempotencyKey: bankTransactionId || referenceCode || `batch:${matchedBatch.id}:receipt:${receiptId}`,
    payload: batchEventPayload,
  });

  const updatedReceipt = await getReceiptTable(trx).where({ id: receiptId }).first();
  await publishEventInTrx(trx, {
    eventName: EVENTS.PAYMENT_RECEIPT_MUTATED,
    aggregateType: "PAYMENT_RECEIPT",
    aggregateId: receiptId,
    action: "BATCH_ALLOCATED",
    beforeState: receipt,
    afterState: updatedReceipt,
    changedFields: { status: { old: receipt.status, new: updatedReceipt.status }, unallocated_amount: { old: receipt.unallocated_amount, new: updatedReceipt.unallocated_amount } },
    source: "PAYMENT_WEBHOOK",
    payload: { receiptId, batchId: matchedBatch.id, batchCode: matchedBatch.batch_code, transferAmount, totalAllocated, unallocatedAmount },
  });

  return {
    success: true,
    matched: true,
    isBatch: true,
    batchId: matchedBatch.id,
    batchCode: matchedBatch.batch_code,
    receiptId,
    amount: transferAmount,
    ordersCount: updatedOrders.length,
    orders: updatedOrders,
    failedOrders,
    financeDelta: {
      monthKey,
      revenueDelta: transferAmount,
      importDelta: totalBatchCost,
      profitDelta: transferAmount - totalBatchCost,
      bankBalanceDelta,
    },
  };
}

// 6. Nếu không khớp đợt gộp nào: Tìm đơn hàng lẻ
const renewalStatuses = [ORDER_STATUS.RENEW_REQUIRED, "Cần Gia Hạn"];
const candidates = await getOrderTable(trx)
  .whereIn(orderColumns.STATUS, PAYABLE_STATUSES)
  .modify(excludeLegacyPurchases)
  .where((query) => {
    query.whereRaw("?? - COALESCE(??, 0) = ?", [price, creditPaid, transferAmount])
      .orWhere((partial) => partialCandidates(partial, transferNote, transferAmount))
      .orWhereIn(orderColumns.STATUS, renewalStatuses);
  })
  .orderBy(orderColumns.ID)
  .forUpdate();

const matches = [];
let partialMatch = false;
for (const order of candidates) {
  if (hasPartialPayment(order)) {
    if (matchesPartialPayment(order, transferNote, transferAmount)) {
      partialMatch = true;
    }
    continue;
  }
  const appliedCredit = Number(order[creditPaid] || 0);
  let expectedPrice = Number(order[price]);
  let renewalPricing;
  if (appliedCredit === 0 && renewalStatuses.includes(order[orderColumns.STATUS])) {
    const { catalogBasePrice, catalogCostPrice } = await resolveOrderCatalogPricing(trx, order);
    if (catalogBasePrice > 0) {
      expectedPrice = applySuffixToPrice(catalogBasePrice, extractSlotSuffix(order) || 0);
      renewalPricing = { [grossPrice]: catalogBasePrice, [price]: expectedPrice };
      if (Number.isFinite(catalogCostPrice) && catalogCostPrice > 0) {
        renewalPricing[orderColumns.COST] = catalogCostPrice;
      }
    }
  }
  if (expectedPrice - appliedCredit === transferAmount) matches.push({ order, renewalPricing });
}

if (matches.length > 1 || (partialMatch && matches.length)) {
  return { success: true, matched: false, receiptId, amount: transferAmount, reason: "AMBIGUOUS_ORDER_AMOUNT", financeDelta: unmatchedFinanceDelta };
}
if (partialMatch) {
  return { success: true, matched: false, receiptId, amount: transferAmount, reason: "PARTIAL_ORDER_PAYMENT", financeDelta: unmatchedFinanceDelta };
}
const matchedOrder = matches[0]?.order;
const renewalPricing = matches[0]?.renewalPricing;
if (renewalPricing) {
  await getOrderTable(trx).where(orderColumns.ID, matchedOrder[orderColumns.ID]).update(renewalPricing);
  Object.assign(matchedOrder, renewalPricing);
}

// KHÔNG KHỚP ĐƠN NÀO — Giữ Biên lai ở UNALLOCATED
if (!matchedOrder) {
  return {
    success: true,
    matched: false,
    receiptId,
    amount: transferAmount,
    reason: `Đã lưu Biên lai #${receiptId} chưa phân bổ (Không khớp đơn hàng nào)`,
    financeDelta: unmatchedFinanceDelta,
  };
}

// KHỚP ĐƠN HÀNG LẺ THÀNH CÔNG — Cập nhật Biên lai, Phân bổ, Đơn hàng
await getReceiptTable(trx)
  .where({ id: receiptId })
  .update({ status: RECEIPT_STATUS.FULLY_ALLOCATED, unallocated_amount: 0 });

await getAllocationsTable(trx).insert({
  receipt_id: receiptId,
  allocation_type: ALLOCATION_TYPE.ORDER,
  target_code: matchedOrder.id_order,
  amount: transferAmount,
  remaining_balance: 0,
  note: `Tự động khớp Webhook (#${matchedOrder.id_order})`,
  created_by: ALLOCATION_CREATOR.SYSTEM_WEBHOOK,
});

const updatedReceipt = await getReceiptTable(trx).where({ id: receiptId }).first();
await publishEventInTrx(trx, {
  eventName: EVENTS.PAYMENT_RECEIPT_MUTATED,
  aggregateType: "PAYMENT_RECEIPT",
  aggregateId: receiptId,
  action: "ORDER_ALLOCATED",
  beforeState: receipt,
  afterState: updatedReceipt,
  changedFields: { status: { old: receipt.status, new: updatedReceipt.status }, unallocated_amount: { old: receipt.unallocated_amount, new: updatedReceipt.unallocated_amount } },
  source: "PAYMENT_WEBHOOK",
  payload: { receiptId, orderId: matchedOrder.id, id_order: matchedOrder.id_order, amount: transferAmount },
});
const appliedCredit = Number(matchedOrder[creditPaid] || 0);
const orderRevenueDelta = appliedCredit > 0 ? Number(matchedOrder[price]) : transferAmount;
const orderImportDelta = (await isMavrykSupplier(trx, matchedOrder)) ? 0 : Number(matchedOrder.cost || 0);
const { updatedOrder, isRenewal } = await processCompleteOrder(trx, matchedOrder, transferAmount, {
  receiptId,
  revenueAmount: appliedCredit > 0 ? Number(matchedOrder[price]) : undefined,
  action: "WEBHOOK_PAYMENT_MATCH",
  transactionDate: payload.transactionDate,
});

return {
  success: true,
  matched: true,
  receiptId,
  orderId: updatedOrder.id,
  id_order: updatedOrder.id_order,
  customer: updatedOrder.customer,
  amount: transferAmount,
  previousStatus: matchedOrder.status,
  newStatus: updatedOrder.status,
  isRenewal,
  financeDelta: {
    monthKey,
    revenueDelta: orderRevenueDelta,
    importDelta: orderImportDelta,
    profitDelta: orderRevenueDelta - orderImportDelta,
    bankBalanceDelta,
  },
};

}

module.exports = { processInboundReceiptInTrx };
