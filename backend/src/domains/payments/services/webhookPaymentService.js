/**
 * webhookPaymentService.js (V2)
 * Xử lý Webhook thanh toán từ SePay / Ngân Hàng.
 *
 * Luồng xử lý:
 *  1. Kiểm tra Idempotency (Chống trùng lặp theo sepay_transaction_id).
 *  2. Lưu Biên lai mới vào bảng payment_receipt (status=UNALLOCATED).
 *  3. Nếu là Tiền ra (out): Lưu xong, trả về.
 *  4. Nếu là Tiền vào (in):
 *     a. Đối soát 2 Lớp với Đợt Gộp (Batch Payment Requests):
 *        - Lớp 1: Khớp theo mã batch (MBP-YYYYMMDD-XXXX) + xác thực STK nhận.
 *        - Lớp 2: Khớp theo số tiền độc nhất (kèm Slot Suffix 1..100) + xác thực STK nhận.
 *        - Phân bổ theo đúng bảng giá order_allocations (MAVT 0đ, MAVL 150k...).
 *        - Idempotent: Bỏ qua các đơn con đã PAID (chống double-counting).
 *     b. Nếu không khớp đợt gộp: Khớp đơn hàng lẻ theo số tiền thực chuyển (kèm slot suffix đơn lẻ).
 *     c. KHÔNG KHỚP: Giữ Biên lai ở UNALLOCATED.
 */
const { db, TABLES, COLS, withTransaction } = require("@/db");
const { RECEIPT_STATUS, TRANSFER_TYPE } = require("@/constants/receiptStatus");
const { publishEventInTrx, EVENTS } = require("@/events");
const { processOutboundReceiptInTrx } = require("./webhookOutboundReceiptService");
const { processInboundReceiptInTrx } = require("./webhookInboundOrderService");
const { resolveWebhookAccount } = require("@/domains/finance/services/receiptProfitService");
const { usesVpbankNotificationBalance } = require("@/domains/finance/services/vpbankBalanceSource");
const { findVpbankReceiptByReference } = require("./vpbankNotificationReceiptService");

const getReceiptTable = (trx = db) => trx(TABLES.PAYMENT_RECEIPT);
const R = COLS.PAYMENT_RECEIPT;
const A = COLS.FINANCIAL_ACCOUNTS;
const L = COLS.FINANCIAL_ACCOUNT_LEDGER;
const normalizeAccountNumber = (value) => String(value || "").replace(/\s+/g, "");


/**
 * Xử lý Webhook thanh toán từ SePay / Ngân Hàng.
 * @param {object} payload - Dữ liệu Webhook nhận được
 */
async function processPaymentWebhook(payload = {}) {
  const rawAmount = payload.transferAmount ?? payload.amount ?? payload.accumulatedAmount ?? payload.price ?? 0;
  const transferAmount = Math.round(Math.abs(Number(rawAmount)));

  if (!Number.isFinite(transferAmount) || transferAmount <= 0) {
    return { success: false, matched: false, reason: "Số tiền chuyển khoản không hợp lệ (<= 0)" };
  }

  const rawTransferType = String(
    payload.transferType || payload.transfer_type || (Number(rawAmount) < 0 ? TRANSFER_TYPE.OUT : TRANSFER_TYPE.IN)
  ).toLowerCase();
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
  const handleExistingReceipt = (existing) => {
    if (!isOutbound || existing[R.TRANSFER_TYPE] !== TRANSFER_TYPE.OUT) {
      return toDuplicateResult(existing);
    }

    return withTransaction(async (trx) => {
      const receipt = await getReceiptTable(trx)
        .where(R.SEPAY_TRANSACTION_ID, bankTransactionId)
        .forUpdate()
        .first();
      if (!receipt) return toDuplicateResult(existing);

      const accountNumber = normalizeAccountNumber(receipt[R.SENDER]);
      if (
        receipt[R.TRANSFER_TYPE] !== TRANSFER_TYPE.OUT
        || receipt[R.STATUS] !== RECEIPT_STATUS.UNALLOCATED
        || receipt[R.FINANCIAL_ACCOUNT_ID] != null
        || receipt[R.SHOP_OUT_EXPENSE_ID] != null
        || Number(receipt[R.AMOUNT]) !== transferAmount
        || Number(receipt[R.UNALLOCATED_AMOUNT]) !== transferAmount
        || !accountNumber
        || accountNumber !== normalizeAccountNumber(payload.accountNumber)
        || String(receipt[R.GATEWAY]).toUpperCase() !== String(gateway).toUpperCase()
      ) return toDuplicateResult(receipt);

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
    });
  };

  // 1. Kiểm tra trùng lặp (Idempotency check)
  if (bankTransactionId) {
    const existing = await getReceiptTable()
      .where(R.SEPAY_TRANSACTION_ID, bankTransactionId)
      .first();

    if (existing) {
      return handleExistingReceipt(existing);
    }
  }

  try {
    return await withTransaction(async (trx) => {
      const transferType = isOutbound ? TRANSFER_TYPE.OUT : TRANSFER_TYPE.IN;
      const candidate = await resolveWebhookAccount(trx, payload.accountNumber || payload.receiver, gateway);
      const vpbankAccount = candidate && await usesVpbankNotificationBalance(trx, candidate)
        ? await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, candidate[A.ID]).forUpdate().first()
        : null;
      const sharedReference = payload.referenceCode || payload.code || null;
      const linkedReceipt = vpbankAccount && sharedReference && bankTransactionId
        ? await findVpbankReceiptByReference(trx, vpbankAccount[A.ID], sharedReference, transferType, transferAmount)
        : null;
      if (linkedReceipt?.[R.SEPAY_TRANSACTION_ID]) return toDuplicateResult(linkedReceipt);

      // 2. Tạo Biên lai mới — Luôn bắt đầu ở UNALLOCATED
      const [receiptIdRes] = linkedReceipt
        ? await getReceiptTable(trx).where(R.ID, linkedReceipt[R.ID])
          .update({ [R.SEPAY_TRANSACTION_ID]: bankTransactionId }).returning(R.ID)
        : await getReceiptTable(trx)
        .insert({
          payment_date: paymentDate,
          amount: transferAmount,
          unallocated_amount: transferAmount,
          status: RECEIPT_STATUS.UNALLOCATED,
          sender: payload.accountNumber || payload.sender || gateway || null,
          receiver: payload.receiver || null,
          gateway,
          reference_code: referenceCode,
          sepay_transaction_id: bankTransactionId,
          transfer_type: isOutbound ? TRANSFER_TYPE.OUT : TRANSFER_TYPE.IN,
          note: noteContent,
          ...(vpbankAccount ? { [R.FINANCIAL_ACCOUNT_ID]: vpbankAccount[A.ID] } : {}),
        })
        .returning("id");

      const receiptId = typeof receiptIdRes === "object" ? receiptIdRes.id : receiptIdRes;
      const receipt = await getReceiptTable(trx).where({ id: receiptId }).first();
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

      if (linkedReceipt && (
        receipt[R.STATUS] !== RECEIPT_STATUS.UNALLOCATED
        || Number(receipt[R.UNALLOCATED_AMOUNT]) !== transferAmount
        || receipt[R.SHOP_OUT_EXPENSE_ID] != null
      )) return toDuplicateResult(receipt);

      // 3. Tiền ra (OUT) — ghi sổ cái và chỉ tất toán NCC khi khớp duy nhất.
      const paymentResult = isOutbound
        ? await processOutboundReceiptInTrx({
          trx, payload, receipt, receiptId, transferAmount, gateway, noteContent, bankTransactionId,
        })
        : await processInboundReceiptInTrx({
          trx, payload, receipt, receiptId, transferAmount, gateway, noteContent, bankTransactionId, referenceCode,
        });

      await publishEventInTrx(trx, {
        eventName: eventType,
        aggregateType: "WEBHOOK",
        aggregateId: eventData.referenceCode || eventData.accountNumber || "UNKNOWN",
        action: "PAYMENT_PROCESSED",
        source: "PAYMENT_WEBHOOK",
        idempotencyKey: `webhook:${bankTransactionId || `receipt:${receiptId}`}`,
        payload: { ...eventData, financeDelta: paymentResult.financeDelta || null, payment: paymentResult },
      });

      return paymentResult;
    });
  } catch (error) {
    if (bankTransactionId && error?.code === "23505") {
      const existing = await getReceiptTable().where(R.SEPAY_TRANSACTION_ID, bankTransactionId).first();
      if (existing) return handleExistingReceipt(existing);
    }
    throw error;
  }
}

module.exports = { processPaymentWebhook };
