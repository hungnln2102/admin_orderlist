const { randomUUID } = require("node:crypto");
const { TABLES, COLS } = require("@/db");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { extractSlotSuffix, applySuffixToPrice } = require("@/domains/payments/services/slotSuffixService");

const O = COLS.ORDER_LIST;
const MATCHABLE_ORDER_STATUSES = [ORDER_STATUS.UNPAID, ORDER_STATUS.RENEW_REQUIRED, ORDER_STATUS.PROCESSING];

function hasPartialPayment(order) {
  return order?.[O.PAYMENT_CYCLE]?.settled === false;
}

function assertNoPartialPayment(order) {
  if (hasPartialPayment(order)) {
    throw new Error(`Đơn ${order[O.ID_ORDER]} đã thanh toán một phần. Vui lòng phân bổ biên lai cho số tiền còn thiếu.`);
  }
}

// A settled snapshot is history once a new payable period opens.
function paymentSnapshot(order, catalogBasePrice = 0) {
  const current = order[O.PAYMENT_CYCLE];
  if (current && (!current.settled || !MATCHABLE_ORDER_STATUSES.includes(order[O.STATUS]))) return current;
  const renewal = order[O.STATUS] === ORDER_STATUS.RENEW_REQUIRED;
  const credit = current?.settled ? 0 : Number(order[O.CREDIT_PAID_AMOUNT] || 0);
  let price = Number(order[O.PRICE] || order[O.GROSS_SELLING_PRICE] || 0);
  let basePrice = Number(order[O.GROSS_SELLING_PRICE] || price);
  if (renewal && !credit && catalogBasePrice > 0) {
    basePrice = Number(catalogBasePrice);
    price = applySuffixToPrice(basePrice, extractSlotSuffix(order) || 0);
  }
  return { price, basePrice, credit, renewal, received: 0, waived: 0, settled: false };
}

function paymentAmounts(cycle) {
  const { price, basePrice, credit, received, waived, settled } = cycle;
  const paid = credit + received;
  const suffix = price - basePrice;
  return {
    payment_price: price,
    paid_amount: paid,
    remaining_amount: Math.max(0, price - paid - waived),
    base_remaining_amount: Number.isInteger(suffix) && suffix > 0 && suffix <= 100 && paid < basePrice
      ? basePrice - paid : null,
    suffix_waived_amount: waived,
    has_partial_payment: !settled && received > 0,
  };
}

async function replayPaymentAmounts(trx, saved) {
  const order = await trx(TABLES.ORDER_LIST).where(O.ID, saved.orderId).first(O.PAYMENT_CYCLE);
  const latest = order?.[O.PAYMENT_CYCLE];
  return paymentAmounts(latest?.id === saved.id ? latest : saved);
}

// Call only with a locked sales order. Each allocation saves the running snapshot,
// so a later renewal never needs to sum unrelated receipts by customer-visible code.
async function applyOrderReceipt(trx, order, amount) {
  if (!MATCHABLE_ORDER_STATUSES.includes(order[O.STATUS])) {
    throw new Error(`Đơn hàng ${order[O.ID_ORDER]} đang ở trạng thái ${order[O.STATUS]}, không thể phân bổ thanh toán.`);
  }
  let catalogPrice = 0;
  if (!hasPartialPayment(order) && order[O.STATUS] === ORDER_STATUS.RENEW_REQUIRED && !paymentSnapshot(order).credit) {
    const { resolveOrderCatalogPricing } = require("@/domains/products/services/catalogPricingService");
    catalogPrice = (await resolveOrderCatalogPricing(trx, order)).catalogBasePrice;
  }
  const previous = paymentSnapshot(order, catalogPrice);
  if (previous.renewal !== (order[O.STATUS] === ORDER_STATUS.RENEW_REQUIRED) ||
      (hasPartialPayment(order) && previous.credit !== Number(order[O.CREDIT_PAID_AMOUNT] || 0))) {
    throw new Error("Kỳ thanh toán hoặc số credit đã thay đổi, cần đối soát trước khi phân bổ.");
  }
  const { remaining_amount, base_remaining_amount } = paymentAmounts(previous);
  if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(remaining_amount) || amount > remaining_amount) {
    throw new Error(`Số tiền phân bổ phải là số nguyên dương và không vượt số còn thiếu (${remaining_amount.toLocaleString("vi-VN")} ₫).`);
  }
  const waived = amount === base_remaining_amount ? remaining_amount - amount : 0;
  return {
    ...previous,
    id: previous.id || randomUUID(),
    orderId: order[O.ID],
    received: previous.received + amount,
    waived,
    settled: amount + waived === remaining_amount,
  };
}

module.exports = {
  MATCHABLE_ORDER_STATUSES, hasPartialPayment, assertNoPartialPayment, paymentSnapshot, paymentAmounts,
  applyOrderReceipt, replayPaymentAmounts,
};
