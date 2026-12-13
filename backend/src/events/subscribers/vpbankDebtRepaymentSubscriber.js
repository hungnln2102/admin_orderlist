const eventBus = require("../eventBus");
const EVENTS = require("../eventTypes");
const { withTransaction, TABLES, COLS } = require("@/db");

async function handleVpbankDebtRepaymentRequest(data) {
  // Own transaction: ingestion bank locks have committed, and Outbox retries reuse payment idempotency.
  return withTransaction(async (trx) => {
    const { payPersonalDebtFromVerifiedVpbankMovementInTrx } = require("@/domains/finance/services/personalAssetService");
    const result = await payPersonalDebtFromVerifiedVpbankMovementInTrx(trx, data.debtId, {
      transactionId: data.transactionId, emailReceiptId: data.emailReceiptId,
      bankReference: data.bankReference, amount: data.amount,
      note: `VPBank verified transfer ${data.bankReference}`,
    });
    const R = COLS.CREDIT_RECONCILIATION_RECORDS;
    const receipt = await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where(COLS.EMAIL_INGESTION_RECEIPTS.ID, data.emailReceiptId)
      .first(COLS.EMAIL_INGESTION_RECEIPTS.METADATA);
    const occurredAt = new Date(receipt?.[COLS.EMAIL_INGESTION_RECEIPTS.METADATA]?.vpbankTransfer?.occurredAt).getTime();
    const observations = Number.isFinite(occurredAt) ? await trx(TABLES.CREDIT_RECONCILIATION_RECORDS)
      .where(R.PERSONAL_DEBT_ID, data.debtId).where(R.OBSERVED_AMOUNT, data.amount)
      .whereRaw("?? ->> 'direction' = ?", [R.EVIDENCE, "INFLOW"])
      .whereRaw("(?? ->> 'occurredAt') BETWEEN ? AND ?", [R.EVIDENCE,
        new Date(occurredAt - 10000).toISOString(), new Date(occurredAt + 10000).toISOString()]) : [];
    const exact = observations.filter((row) => row[R.EVIDENCE]?.bankReference === data.bankReference
      || Number(row[R.EVIDENCE]?.emailReceiptId) === Number(data.emailReceiptId));
    const candidates = exact.length ? exact : observations.filter((row) => !row[R.EVIDENCE]?.bankReference);
    if (candidates.length === 1) {
      const observation = candidates[0];
      await trx(TABLES.CREDIT_RECONCILIATION_RECORDS).where(R.ID, observation[R.ID]).update({ [R.EVIDENCE]: {
        ...observation[R.EVIDENCE], debtPaymentLogId: result.logId, bankReference: data.bankReference,
        emailReceiptId: data.emailReceiptId, sourceBankTransactionId: data.transactionId, paymentVerified: true,
      } });
    }
    return result;
  });
}

function registerVpbankDebtRepaymentSubscriber() {
  eventBus.on(EVENTS.VPBANK_DEBT_REPAYMENT_REQUESTED, handleVpbankDebtRepaymentRequest);
}
module.exports = { registerVpbankDebtRepaymentSubscriber, handleVpbankDebtRepaymentRequest };
