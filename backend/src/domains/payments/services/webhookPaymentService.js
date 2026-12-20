const { createHash } = require("node:crypto");
const { TABLES, COLS, withTransaction } = require("@/db");
const { RECEIPT_STATUS, TRANSFER_TYPE } = require("@/constants/receiptStatus");
const { publishEventInTrx, EVENTS } = require("@/events");
const { processOutboundReceiptInTrx } = require("./webhookOutboundReceiptService");
const { processInboundReceiptInTrx } = require("./webhookInboundOrderService");
const { resolveWebhookAccount } = require("@/domains/finance/services/receiptProfitService");
const { usesVpbankNotificationBalance } = require("@/domains/finance/services/vpbankBalanceSource");
const { applyVpbankBankMovementInTrx } = require("@/domains/finance/services/vpbankAppNotificationService");
const { recordPersonalDebitTransactionInTrx } = require("@/domains/finance/services/personalDebitTransactionService");

const getReceiptTable = (trx) => trx(TABLES.PAYMENT_RECEIPT);
const R = COLS.PAYMENT_RECEIPT;
const A = COLS.FINANCIAL_ACCOUNTS;
const L = COLS.FINANCIAL_ACCOUNT_LEDGER;
const E = COLS.DOMAIN_EVENT_STORE;
const normalizeAccountNumber = (value) => String(value || "").replace(/\s+/g, "");

function parseBankTransactionTime(value) {
  const text = String(value || "").trim();
  const parts = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})?$/.exec(text);
  if (!parts) return null;
  const [, year, month, day, hour, minute, second, fraction = "", zone = "+07:00"] = parts;
  const calendar = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (calendar.getUTCFullYear() !== Number(year) || calendar.getUTCMonth() + 1 !== Number(month)
    || calendar.getUTCDate() !== Number(day) || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return null;
  if (zone !== "Z") {
    const [zoneHour, zoneMinute] = zone.slice(1).split(":").map(Number);
    if (zoneHour > 14 || zoneMinute > 59 || zoneHour === 14 && zoneMinute !== 0) return null;
  }
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}${fraction}${zone}`);
  return Number.isFinite(date.getTime()) ? date : null;
}


/**
 * Xử lý Webhook thanh toán từ SePay / Ngân Hàng.
 * @param {object} payload - Dữ liệu Webhook nhận được
 */
async function processPaymentWebhook(payload = {}) {
  const rawAmount = payload.transferAmount ?? payload.amount;
  const transferAmount = Math.abs(Number(rawAmount));

  if (!Number.isSafeInteger(transferAmount) || transferAmount <= 0) {
    return { success: false, matched: false, reason: "Số tiền chuyển khoản phải là số nguyên dương." };
  }

  const rawTransferType = String(
    payload.transferType || payload.transfer_type || (Number(rawAmount) < 0 ? TRANSFER_TYPE.OUT : TRANSFER_TYPE.IN)
  ).toLowerCase();
  const suppliedDirection = payload.rawPayload?.transferType ?? payload.rawPayload?.transfer_type ?? rawTransferType;
  if (!["in", "out"].includes(String(suppliedDirection).toLowerCase())) {
    return { success: false, matched: false, reason: "Chiều chuyển khoản không hợp lệ." };
  }
  const isOutbound = rawTransferType === TRANSFER_TYPE.OUT || Number(rawAmount) < 0;

  const rawTransactionId = payload.transaction_id
    ?? payload.sepay_transaction_id
    ?? payload.transactionId
    ?? payload.id
    ?? null;
  const bankTransactionId = rawTransactionId == null || String(rawTransactionId).trim() === ""
    ? null
    : String(rawTransactionId).trim();
  const referenceCode = payload.referenceCode || payload.code || bankTransactionId || null;
  const gateway = payload.gateway || payload.bankBrandName || "SEPAY";
  const noteContent = payload.content || payload.transactionContent || payload.note || "";
  const paymentDate = payload.transactionDate || payload.payment_date || new Date().toISOString().split("T")[0];
  const eventType = isOutbound ? EVENTS.WEBHOOK_MONEY_OUT : EVENTS.WEBHOOK_MONEY_IN;
  const eventData = {
    id: bankTransactionId,
    transaction_id: bankTransactionId,
    amount: transferAmount,
    transferType: isOutbound ? TRANSFER_TYPE.OUT : TRANSFER_TYPE.IN,
    content: noteContent,
    referenceCode: referenceCode || "",
    gateway,
    accountNumber: payload.accountNumber || "",
    transactionDate: payload.transactionDate || paymentDate,
    rawPayload: payload,
  };
  const toDuplicateResult = (receipt) => ({
    success: true,
    duplicate: true,
    receiptId: receipt.id,
    matched: receipt.status === RECEIPT_STATUS.FULLY_ALLOCATED,
    amount: transferAmount,
    status: receipt.status,
  });
  const handleExistingReceipt = async (trx, receipt) => {
    if (!isOutbound || receipt[R.TRANSFER_TYPE] !== TRANSFER_TYPE.OUT
      || receipt[R.STATUS] !== RECEIPT_STATUS.UNALLOCATED
      || receipt[R.FINANCIAL_ACCOUNT_ID] != null
      || receipt[R.SHOP_OUT_EXPENSE_ID] != null
      || Number(receipt[R.UNALLOCATED_AMOUNT]) !== transferAmount
    ) return toDuplicateResult(receipt);
    const accountNumber = normalizeAccountNumber(payload.accountNumber);
    const receiptId = receipt[R.ID];
    const ledger = await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER)
      .where(L.RECEIPT_ID, receiptId)
      .orWhere((legacy) => legacy.whereNull(L.RECEIPT_ID)
        .where(L.REFERENCE_TYPE, "payment_receipt")
        .where(L.ENTRY_TYPE, "receipt_out")
        .whereIn(L.REFERENCE_ID, [bankTransactionId, `receipt:${receiptId}`, String(receiptId)]))
      .first(L.ID);
    if (ledger) return toDuplicateResult(receipt);

    const payment = await processOutboundReceiptInTrx({
      trx, payload: { accountNumber }, receipt, receiptId, transferAmount, bankTransactionId,
      gateway: receipt[R.GATEWAY], noteContent: receipt[R.NOTE], isReplay: true,
    });
    if (payment.reason === "ACCOUNT_NOT_RESOLVED" || payment.reason === "DEBIT_NOT_APPLIED") {
      return toDuplicateResult(receipt);
    }

    const afterState = await getReceiptTable(trx).where(R.ID, receiptId).first();
    await publishEventInTrx(trx, {
      eventName: EVENTS.PAYMENT_RECEIPT_MUTATED,
      aggregateType: "PAYMENT_RECEIPT",
      aggregateId: receiptId,
      action: "WEBHOOK_OUT_REPLAYED",
      beforeState: receipt,
      afterState,
      source: "PAYMENT_WEBHOOK",
      idempotencyKey: `webhook-out-replay:${receiptId}`,
      payload: { receiptId, amount: transferAmount, transferType: TRANSFER_TYPE.OUT, status: afterState[R.STATUS] },
    });
    return { ...payment, replayed: true };
  };

  const raw = payload.rawPayload || payload;
  const accountNumber = normalizeAccountNumber(payload.accountNumber);
  const transferType = isOutbound ? TRANSFER_TYPE.OUT : TRANSFER_TYPE.IN;
  const date = String(raw.transactionDate || raw.payment_date || "").trim();
  const occurredAt = parseBankTransactionTime(date);
  const hasTime = occurredAt !== null;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([bankTransactionId, String(gateway).trim().toUpperCase(), accountNumber,
      hasTime ? occurredAt.toISOString() : date, transferAmount, transferType, raw.referenceCode || null, noteContent]))
    .digest("hex");
  const evidenceKey = bankTransactionId ? "provider:" + bankTransactionId : "missing:" + fingerprint;
  const I = COLS.SEPAY_WEBHOOK_INBOX;

  return withTransaction(async (trx) => {
    await trx.raw("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", ["sepay:" + evidenceKey]);
    const account = await resolveWebhookAccount(trx, accountNumber, gateway);
    const accountScope = account?.[A.ACCOUNT_SCOPE];
    const scope = ["SHOP", "PERSONAL"].includes(accountScope) ? accountScope : null;
    const inbox = () => trx(TABLES.SEPAY_WEBHOOK_INBOX);
    const prior = await inbox().where(I.TRANSACTION_ID, evidenceKey).forUpdate().first();
    const conflict = prior && (prior[I.PAYLOAD_FINGERPRINT] !== fingerprint
      || (prior[I.FINANCIAL_ACCOUNT_ID] != null && String(prior[I.FINANCIAL_ACCOUNT_ID]) !== String(account?.[A.ID]))
      || (prior[I.ACCOUNT_SCOPE] != null && prior[I.ACCOUNT_SCOPE] !== scope));
    const inboxKey = conflict ? "conflict:" + fingerprint : evidenceKey;
    if (!prior || conflict) {
      await inbox().insert({
        [I.TRANSACTION_ID]: inboxKey, [I.PAYLOAD_FINGERPRINT]: fingerprint,
        [I.ACCOUNT_NUMBER]: accountNumber || null, [I.GATEWAY]: gateway,
        [I.DIRECTION]: transferType.toUpperCase(), [I.AMOUNT]: transferAmount,
        [I.BANK_REFERENCE]: raw.referenceCode || null, [I.CONTENT]: noteContent || null,
        [I.OCCURRED_AT]: hasTime ? occurredAt : null, [I.STATUS]: "PENDING",
      }).onConflict(I.TRANSACTION_ID).ignore();
    }
    async function setState(status, reason = null) {
      await inbox().where(I.TRANSACTION_ID, inboxKey).update({ [I.STATUS]: status, [I.REASON]: reason, [I.UPDATED_AT]: trx.fn.now(),
        [I.ACCOUNT_SCOPE]: scope || null, [I.FINANCIAL_ACCOUNT_ID]: account?.[A.ID] || null });
    }
    async function storeEvidence(reason, review = true) {
      const eventName = review ? EVENTS.SEPAY_WEBHOOK_REVIEW : EVENTS.SEPAY_WEBHOOK_EVIDENCE;
      const result = { success: true, matched: false, reviewRequired: review, reason, accountScope: scope || null };
      await setState(review ? "REVIEW" : "PENDING", reason);
      const key = "sepay:" + inboxKey + ":" + reason;
      const existing = await trx(TABLES.DOMAIN_EVENT_STORE).where(E.EVENT_NAME, eventName)
        .where(E.IDEMPOTENCY_KEY, key).first(E.ID);
      if (existing) return { ...result, duplicate: true };
      await publishEventInTrx(trx, { eventName, aggregateType: "SEPAY_WEBHOOK", aggregateId: evidenceKey,
        action: review ? "REVIEW_REQUIRED" : "EVIDENCE_RECEIVED", source: "SEPAY", reason,
        idempotencyKey: key, payload: { amount: transferAmount, transferType, gateway, referenceCode,
          accountSuffix: accountNumber.slice(-4), accountScope: scope || null, financialAccountId: account?.[A.ID] || null,
          transactionDate: raw.transactionDate || null } });
      return result;
    }

    if (conflict) return storeEvidence("TRANSACTION_ID_CONFLICT");
    if (!scope) return storeEvidence("ACCOUNT_NOT_RESOLVED");
    if (!bankTransactionId) return storeEvidence("MISSING_TRANSACTION_ID");
    const vpbank = await usesVpbankNotificationBalance(trx, account);
    if (vpbank && isOutbound) return storeEvidence("AWAITING_PRIMARY_OUTFLOW", false);

    const existing = await getReceiptTable(trx).where(R.SEPAY_TRANSACTION_ID, bankTransactionId).forUpdate().first();
    if (existing) {
      const existingAccountNumber = normalizeAccountNumber(isOutbound ? existing[R.SENDER] : (existing[R.RECEIVER] || existing[R.SENDER]));
      const sameAccount = existing[R.FINANCIAL_ACCOUNT_ID] != null
        ? String(existing[R.FINANCIAL_ACCOUNT_ID]) === String(account[A.ID])
        : existingAccountNumber === accountNumber && String(existing[R.GATEWAY]).toUpperCase() === String(gateway).toUpperCase();
      if (scope !== "SHOP" || !sameAccount || existing[R.TRANSFER_TYPE] !== transferType
        || Number(existing[R.AMOUNT]) !== transferAmount) return storeEvidence("TRANSACTION_ID_CONFLICT");
      await setState("APPLIED");
      return vpbank ? toDuplicateResult(existing) : handleExistingReceipt(trx, existing);
    }

    // A manually recorded credit payout already booked the cash movement. Reconcile
    // only an exact bank reference + account + direction + amount, never amount/date alone.
    if(isOutbound && scope==='SHOP' && raw.referenceCode) {
      const candidates=await getReceiptTable(trx).where(R.FINANCIAL_ACCOUNT_ID,account[A.ID])
        .where(R.REFERENCE_CODE,String(raw.referenceCode).trim()).where(R.GATEWAY,'MANUAL_CREDIT_REFUND')
        .where(R.TRANSFER_TYPE,TRANSFER_TYPE.OUT).forUpdate().limit(2);
      if(candidates.length) {
        const manual=candidates[0];
        if(candidates.length!==1 || Number(manual[R.AMOUNT])!==transferAmount || manual[R.SEPAY_TRANSACTION_ID]
          || !await trx(TABLES.REFUND_CREDIT_PAYOUTS).where(COLS.REFUND_CREDIT_PAYOUTS.RECEIPT_ID,manual[R.ID]).first(COLS.REFUND_CREDIT_PAYOUTS.ID))
          return storeEvidence('MANUAL_REFUND_REFERENCE_CONFLICT');
        await getReceiptTable(trx).where(R.ID,manual[R.ID]).update({[R.SEPAY_TRANSACTION_ID]:bankTransactionId});
        await setState('APPLIED');
        await publishEventInTrx(trx,{eventName:EVENTS.PAYMENT_RECEIPT_MUTATED,aggregateType:'PAYMENT_RECEIPT',aggregateId:manual[R.ID],
          action:'CREDIT_REFUND_BANK_CONFIRMED',source:'PAYMENT_WEBHOOK',idempotencyKey:`refund-bank:${bankTransactionId}`,
          payload:{receiptId:manual[R.ID],amount:transferAmount,bankBalanceDelta:0}});
        return {...toDuplicateResult(manual),reconciled:true};
      }
    }

    if (!hasTime && (vpbank || scope === "PERSONAL")) return storeEvidence("MISSING_TRANSACTION_TIME");
    const businessKey = "SEPAY:" + bankTransactionId;
    let movement;
    if (vpbank) {
      movement = await applyVpbankBankMovementInTrx(trx, account[A.ID], {
        source: "SEPAY", direction: "INFLOW", amount: transferAmount, occurredAt, businessKey,
        bankReference: raw.referenceCode || null, accountMask: accountNumber.slice(-4), content: noteContent,
      });
      if (!movement.applied && !movement.duplicate) return storeEvidence(movement.reason || "MOVEMENT_REVIEW");
    }
    if (scope === "PERSONAL") {
      if (!vpbank) {
        const personal = await recordPersonalDebitTransactionInTrx(trx, { financialAccountId: account[A.ID],
          direction: isOutbound ? "OUTFLOW" : "INFLOW", amount: transferAmount, occurredAt, businessKey,
          source: "SEPAY", merchant: noteContent || gateway, categorySource: "UNCLASSIFIED" });
        movement = { duplicate: personal.alreadyProcessed, transactionId: personal.transaction?.id };
      }
      await setState("APPLIED");
      return { success: true, matched: false, accountScope: scope, duplicate: Boolean(movement.duplicate),
        transactionId: movement.transactionId || null, amount: transferAmount };
    }

    let receipt;
    if (vpbank) {
      if (!movement.receiptId) throw new Error("VPBank SHOP movement requires a receipt");
      receipt = await getReceiptTable(trx).where(R.ID, movement.receiptId).forUpdate().first();
      if (!receipt || String(receipt[R.FINANCIAL_ACCOUNT_ID]) !== String(account[A.ID])) throw new Error("VPBank receipt account mismatch");
      if (receipt[R.SEPAY_TRANSACTION_ID] && String(receipt[R.SEPAY_TRANSACTION_ID]) !== bankTransactionId)
        return storeEvidence("RECEIPT_ALREADY_LINKED");
      await getReceiptTable(trx).where(R.ID, receipt[R.ID]).update({ [R.SEPAY_TRANSACTION_ID]: bankTransactionId });
      if (receipt[R.STATUS] !== RECEIPT_STATUS.UNALLOCATED || Number(receipt[R.UNALLOCATED_AMOUNT]) !== transferAmount) {
        await setState("APPLIED");
        return toDuplicateResult(receipt);
      }
    } else {
      [receipt] = await getReceiptTable(trx).insert({
        [R.PAYMENT_DATE]: paymentDate, [R.AMOUNT]: transferAmount, [R.UNALLOCATED_AMOUNT]: transferAmount,
        [R.STATUS]: RECEIPT_STATUS.UNALLOCATED, [R.SENDER]: isOutbound ? accountNumber : raw.sender || null,
        [R.RECEIVER]: isOutbound ? raw.receiver || null : accountNumber, [R.GATEWAY]: gateway,
        [R.REFERENCE_CODE]: referenceCode, [R.SEPAY_TRANSACTION_ID]: bankTransactionId,
        [R.TRANSFER_TYPE]: transferType, [R.NOTE]: noteContent, [R.FINANCIAL_ACCOUNT_ID]: account[A.ID],
      }).returning("*");
    }
    const receiptId = receipt[R.ID];
    if (!vpbank) {
      await publishEventInTrx(trx, {
        eventName: EVENTS.PAYMENT_RECEIPT_MUTATED,
        aggregateType: "PAYMENT_RECEIPT",
        aggregateId: receiptId,
        action: "WEBHOOK_RECEIVED",
        afterState: receipt,
        source: "PAYMENT_WEBHOOK",
        idempotencyKey: bankTransactionId || referenceCode || `receipt:${receiptId}`,
        payload: {
          receiptId,
          amount: transferAmount,
          transferType: isOutbound ? TRANSFER_TYPE.OUT : TRANSFER_TYPE.IN,
          gateway,
          referenceCode,
          status: RECEIPT_STATUS.UNALLOCATED,
        },
      });
    }

    const paymentResult = isOutbound
      ? await processOutboundReceiptInTrx({
        trx, payload, receipt, receiptId, transferAmount, gateway, noteContent, bankTransactionId,
      })
      : await processInboundReceiptInTrx({
        trx, payload, receipt, receiptId, transferAmount, gateway, noteContent, bankTransactionId, referenceCode, account, movement,
      });

    if (movement?.duplicate && paymentResult.financeDelta) {
      paymentResult.financeDelta.unlistedAmountDelta = (paymentResult.financeDelta.unlistedAmountDelta || 0) - transferAmount;
      paymentResult.financeDelta.unlistedCountDelta = (paymentResult.financeDelta.unlistedCountDelta || 0) - 1;
    }
    await publishEventInTrx(trx, {
      eventName: eventType,
      aggregateType: "WEBHOOK",
      aggregateId: eventData.referenceCode || eventData.accountNumber || "UNKNOWN",
      action: "PAYMENT_PROCESSED",
      source: "PAYMENT_WEBHOOK",
      idempotencyKey: `webhook:${bankTransactionId || `receipt:${receiptId}`}`,
      payload: { ...eventData, financeDelta: paymentResult.financeDelta || null, payment: paymentResult },
    });

    await setState("APPLIED");
    return paymentResult;
  });
}

module.exports = { processPaymentWebhook };
