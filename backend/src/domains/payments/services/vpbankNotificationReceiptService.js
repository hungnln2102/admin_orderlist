const { TABLES, COLS } = require("@/db");
const { RECEIPT_STATUS, TRANSFER_TYPE } = require("@/constants/receiptStatus");
const { publishEventInTrx, EVENTS } = require("@/events");
const { getVietnamDateString, getVietnamMonthString } = require("@/utils/time");

const R = COLS.PAYMENT_RECEIPT;
const A = COLS.FINANCIAL_ACCOUNTS;
const SOURCE = "VPBANK_APP_NOTIFICATION";

async function findVpbankReceiptByReference(trx, accountId, reference, transferType, amount) {
  if (!reference) return null;
  const matches = await trx(TABLES.PAYMENT_RECEIPT)
    .where(R.FINANCIAL_ACCOUNT_ID, accountId)
    .where(R.REFERENCE_CODE, reference)
    .where(R.TRANSFER_TYPE, transferType)
    .where(R.AMOUNT, amount)
    .limit(2);
  return matches.length === 1 ? matches[0] : null;
}

async function recordVpbankNotificationReceiptInTrx(trx, account, notification, options = {}) {
  if (account[A.ACCOUNT_SCOPE] !== "SHOP") throw new Error("Shop receipt requires a SHOP account");
  const source = notification.source || SOURCE;
  const accountId = account[A.ID];
  const transferType = notification.direction === "INFLOW" ? TRANSFER_TYPE.IN : TRANSFER_TYPE.OUT;
  const reference = notification.bankReference || notification.businessKey;
  const existing = await findVpbankReceiptByReference(trx, accountId, reference, transferType, notification.amount);
  if (existing) return existing[R.ID];

  const [receipt] = await trx(TABLES.PAYMENT_RECEIPT).insert({
    [R.FINANCIAL_ACCOUNT_ID]: accountId,
    [R.PAYMENT_DATE]: getVietnamDateString(notification.occurredAt),
    [R.AMOUNT]: notification.amount,
    [R.UNALLOCATED_AMOUNT]: notification.amount,
    [R.STATUS]: RECEIPT_STATUS.UNALLOCATED,
    [R.SENDER]: transferType === TRANSFER_TYPE.OUT ? account[A.ACCOUNT_NUMBER] : null,
    [R.RECEIVER]: transferType === TRANSFER_TYPE.IN ? account[A.ACCOUNT_NUMBER] : null,
    [R.GATEWAY]: "VPBank",
    [R.REFERENCE_CODE]: reference,
    [R.TRANSFER_TYPE]: transferType,
    [R.NOTE]: notification.content || null,
  }).returning("*");

  await publishEventInTrx(trx, {
    eventName: EVENTS.PAYMENT_RECEIPT_MUTATED,
    aggregateType: "PAYMENT_RECEIPT",
    aggregateId: receipt[R.ID],
    action: "VPBANK_NOTIFICATION_RECEIVED",
    afterState: receipt,
    source,
    idempotencyKey: `${source}:${accountId}:${notification.businessKey}`,
    payload: { receiptId: receipt[R.ID], amount: notification.amount, transferType, status: receipt[R.STATUS] },
  });

  if (source === "SEPAY") return receipt[R.ID];

  const isInbound = transferType === TRANSFER_TYPE.IN;
  const webhookEventType = isInbound ? EVENTS.WEBHOOK_MONEY_IN : EVENTS.WEBHOOK_MONEY_OUT;
  const occurredAt = notification.occurredAt instanceof Date
    ? notification.occurredAt.toISOString()
    : (notification.occurredAt || null);
  const lateAlreadyCovered = Boolean(options.lateAlreadyCovered);
  const signedBalanceDelta = lateAlreadyCovered ? 0 : (isInbound ? notification.amount : -notification.amount);
  const isPersonalScope = String(account[A.ACCOUNT_SCOPE] || "SHOP").toUpperCase() === "PERSONAL";
  const financeDelta = {
    monthKey: getVietnamMonthString(notification.occurredAt || new Date()),
    bankBalanceDelta: isPersonalScope ? 0 : signedBalanceDelta,
    personalAssetsDelta: isPersonalScope ? signedBalanceDelta : 0,
    unlistedAmountDelta: notification.amount,
    unlistedCountDelta: 1,
  };

  await publishEventInTrx(trx, {
    eventName: webhookEventType,
    aggregateType: "WEBHOOK",
    aggregateId: reference || String(receipt[R.ID]),
    action: "VPBANK_NOTIFICATION_RECEIVED",
    source,
    idempotencyKey: `vpbank-webhook:${accountId}:${notification.businessKey}`,
    payload: {
      id: reference || String(receipt[R.ID]),
      transaction_id: reference || null,
      amount: notification.amount,
      transferType,
      content: notification.content || "",
      referenceCode: reference || "",
      gateway: "VPBank",
      accountNumber: account[A.ACCOUNT_NUMBER] || "",
      accountMask: notification.accountMask || "",
      transactionDate: occurredAt,
      financeDelta,
      payment: {
        receiptId: receipt[R.ID],
        matched: false,
      },
    },
  });

  return receipt[R.ID];
}

module.exports = { findVpbankReceiptByReference, recordVpbankNotificationReceiptInTrx };
