const { db, TABLES, COLS } = require("@/db");
const { EVENTS, publishEventInTrx } = require("@/events");
const { getLatestVpbankAppBalanceObservations, observationReconciliation } = require("./vpbankAppProductService");

const PROVIDER = "VPBANK_CREDIT";
const CARD_SUFFIX = "2340";
const RECEIPTS = COLS.EMAIL_INGESTION_RECEIPTS;
const ASSETS = COLS.PERSONAL_DEBTS;
const DEBT_LOGS = COLS.DEBT_PAYMENT_LOGS;
const CREDIT_OBSERVATIONS = COLS.CREDIT_RECONCILIATION_RECORDS;

function vietnamDate(instant) {
  return new Date(Date.parse(instant) + 7 * 3600000).toISOString().slice(0, 10);
}

function isVpbankCreditAsset(asset) {
  return (!asset.type || asset.type === "DEBT_PAYABLE")
    && (asset[ASSETS.DEBT_KIND] === "CREDIT_CARD"
      || (asset[ASSETS.DEBT_KIND] === "PERSONAL_EXTERNAL" && /^\d{4}$/.test(String(asset[ASSETS.CARD_LAST_DIGITS] || ""))))
    && /^vpbank$/i.test(String(asset[ASSETS.BANK_NAME] || "").trim())
    && Number(asset[ASSETS.DEBT_INITIAL_LIMIT]) > 0;
}

function providerReceipts(connection) {
  return connection(TABLES.EMAIL_INGESTION_RECEIPTS)
    .where(RECEIPTS.STATUS, "APPLIED")
    .whereRaw("?? ->> 'financeProvider' = ?", [RECEIPTS.METADATA, PROVIDER]);
}

async function recordVpbankCreditEmail(trx, { parsed, subject, receiptId, receivedAt, existingReceipt, linkedPersonalAssetId }) {
  const isStatement = parsed.documentKind === "CREDIT_CARD_STATEMENT";
  const isMovement = parsed.documentKind === "CREDIT_CARD_TRANSACTION";
  const matchesStatementProduct = isStatement
    && /\bVISA Super Shopee Platinum Credit\b/i.test(subject);
  if (!(isStatement || isMovement) || !parsed.senderValid) return null;
  if (!linkedPersonalAssetId && (parsed.maskedSuffix ? parsed.maskedSuffix !== CARD_SUFFIX : !matchesStatementProduct)) return null;

  const candidates = await trx(TABLES.PERSONAL_DEBTS)
    .where(linkedPersonalAssetId ? ASSETS.ID : ASSETS.CARD_LAST_DIGITS, linkedPersonalAssetId || CARD_SUFFIX)
    .whereILike(ASSETS.BANK_NAME, "VPBank").forUpdate();
  if (candidates.length > 1) return { failureCode: "AMBIGUOUS_BANK_INSTRUMENT" };
  const [asset] = candidates;
  if (!asset || !isVpbankCreditAsset(asset)) return null;

  const assetId = Number(asset[ASSETS.ID]);
  const limit = Number(asset[ASSETS.DEBT_INITIAL_LIMIT]);
  const effectiveAt = isStatement
    ? parsed.statementCycleEndDate && new Date(`${parsed.statementCycleEndDate}T23:59:59.999+07:00`)
    : parsed.occurredAt && new Date(parsed.occurredAt);
  const availableLimit = isStatement
    ? Number.isFinite(parsed.statementClosingBalance) ? limit + parsed.statementClosingBalance : null
    : parsed.availableLimitObserved;
  if (!effectiveAt || !Number.isFinite(effectiveAt.getTime()) || !Number.isFinite(availableLimit)
    || (!isStatement && !parsed.referenceCode)) return { failureCode: "VPBANK_CREDIT_EVIDENCE_INCOMPLETE" };

  const identity = isStatement ? parsed.statementCycleEndDate : parsed.referenceCode;
  const businessKey = `${PROVIDER}:${assetId}:${isStatement ? "STATEMENT" : "MOVEMENT"}:${identity}`;
  const existing = await providerReceipts(trx).where(RECEIPTS.BUSINESS_KEY, businessKey).first();
  if (existing) {
    const data = existing[RECEIPTS.METADATA];
    if (data.availableLimit !== availableLimit || data.effectiveAt !== effectiveAt.toISOString()
      || (!isStatement && (Number(existing[RECEIPTS.AMOUNT]) !== parsed.amount
        || existing[RECEIPTS.TRANSACTION_KIND] !== parsed.transactionKind))) {
      return { failureCode: "VPBANK_CREDIT_EVIDENCE_CONFLICT" };
    }
    return { businessKey, duplicate: true, metadata: { duplicateOf: existing[RECEIPTS.ID] } };
  }

  const metadata = {
    ...existingReceipt?.[RECEIPTS.METADATA],
    financeProvider: PROVIDER,
    assetId,
    effectiveAt: effectiveAt.toISOString(),
    availableLimit,
    receivedAt: new Date(receivedAt).toISOString(),
    ...(isStatement ? {
      cycleCloseDate: parsed.statementCycleEndDate,
      cycleStartDate: parsed.statementCycleStartDate,
      closingDebt: -parsed.statementClosingBalance,
    } : {
      referenceCode: parsed.referenceCode,
      merchantName: parsed.merchantNormalized || null,
    }),
  };
  await publishEventInTrx(trx, {
    eventName: EVENTS.FINANCE_DEBT_PROFILE_MUTATED,
    aggregateType: "PERSONAL_DEBT",
    aggregateId: assetId,
    action: isStatement ? "VPBANK_CREDIT_STATEMENT" : "VPBANK_CREDIT_MOVEMENT",
    source: PROVIDER,
    payload: { personalAssetId: assetId, receiptId },
  });
  return { businessKey, metadata, amount: isStatement ? metadata.closingDebt : parsed.amount };
}

async function getVpbankCreditHistory(assets, limit = 50, connection = db) {
  const assetIds = assets.filter(isVpbankCreditAsset).map((asset) => String(asset[ASSETS.ID]));
  if (!assetIds.length) return { profiles: new Map(), logs: [] };
  const appObservations = await getLatestVpbankAppBalanceObservations(connection, assetIds, "CREDIT_CARD");
  const appObservationByAsset = new Map(appObservations.map((row) => [Number(row.asset_id), row[CREDIT_OBSERVATIONS.EVIDENCE]]));
  const receipts = await providerReceipts(connection)
    .whereRaw("?? ->> 'assetId' = ANY(?::text[])", [RECEIPTS.METADATA, assetIds])
    .orderByRaw("?? ->> 'effectiveAt' DESC", [RECEIPTS.METADATA])
    .orderBy(RECEIPTS.ID, "desc");
  const manualPayments = await connection(TABLES.DEBT_PAYMENT_LOGS)
    .where(DEBT_LOGS.TARGET_TYPE, "PERSONAL_DEBT")
    .whereIn(DEBT_LOGS.TARGET_ID, assetIds)
    .whereNull(DEBT_LOGS.RECEIPT_ALLOCATION_ID)
    .where((query) => query.whereNull(DEBT_LOGS.REFERENCE_CODE)
      .orWhere(DEBT_LOGS.REFERENCE_CODE, "like", "manual-pay:%"))
    .whereNotExists(connection(TABLES.EMAIL_INGESTION_RECEIPTS)
      .whereColumn(RECEIPTS.PERSONAL_DEBT_PAYMENT_LOG_ID, `${TABLES.DEBT_PAYMENT_LOGS}.${DEBT_LOGS.ID}`))
    .select(DEBT_LOGS.TARGET_ID, DEBT_LOGS.AMOUNT, DEBT_LOGS.PAYMENT_DATE, DEBT_LOGS.CREATED_AT);
  const profiles = new Map();
  const logs = [];
  for (const asset of assets.filter(isVpbankCreditAsset)) {
    const id = Number(asset[ASSETS.ID]);
    const entries = receipts.filter((row) => row[RECEIPTS.METADATA].assetId === id);
    const movements = entries.filter((row) => !row[RECEIPTS.METADATA].cycleCloseDate);
    const statements = entries.filter((row) => row[RECEIPTS.METADATA].cycleCloseDate);
    const payments = manualPayments.filter((payment) => Number(payment[DEBT_LOGS.TARGET_ID]) === id)
      .map((payment) => {
        const date = String(payment[DEBT_LOGS.PAYMENT_DATE]);
        const recordedAt = payment[DEBT_LOGS.CREATED_AT];
        // Legacy manual writes use the UTC date of creation when no payment date was supplied.
        const effectiveDate = recordedAt && date === new Date(recordedAt).toISOString().slice(0, 10)
          ? vietnamDate(recordedAt)
          : date;
        return { date: effectiveDate, amount: Number(payment[DEBT_LOGS.AMOUNT]) };
      });
    const latestEmailMovement = movements[0]?.[RECEIPTS.METADATA];
    const latestAppObservation = appObservationByAsset.get(id);
    const appObservedAt = Date.parse(latestAppObservation?.occurredAt);
    const useAppLimit = Number.isFinite(latestAppObservation?.observedBalanceAfter)
      && Number.isFinite(appObservedAt)
      && (!latestEmailMovement || appObservedAt > Date.parse(latestEmailMovement.effectiveAt));
    const history = statements.map((row, index) => {
      const snapshot = row[RECEIPTS.METADATA];
      const prior = statements[index + 1]?.[RECEIPTS.METADATA];
      const [year, month] = snapshot.cycleCloseDate.split("-").map(Number);
      const previousMonth = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
      const consecutive = prior?.cycleCloseDate.startsWith(previousMonth);
      const cycleStart = consecutive
        ? new Date(Date.parse(prior.effectiveAt) + 1).toISOString()
        : new Date(`${snapshot.cycleStartDate}T00:00:00+07:00`).toISOString();
      const movement = movements.find(({ [RECEIPTS.METADATA]: data }) =>
        data.effectiveAt >= cycleStart && data.effectiveAt <= snapshot.effectiveAt)?.[RECEIPTS.METADATA];
      const earlierMovement = !movement && payments.some(({ date }) =>
        date >= vietnamDate(cycleStart) && date <= snapshot.cycleCloseDate)
        ? movements.find(({ [RECEIPTS.METADATA]: data }) => data.effectiveAt < cycleStart)?.[RECEIPTS.METADATA]
        : null;
      const baseline = movement ?? (consecutive ? prior : earlierMovement);
      const baselineDate = baseline ? vietnamDate(baseline.effectiveAt) : null;
      const manualRepaymentNeedsReview = Boolean(baseline && !baseline.cycleCloseDate
        && payments.some(({ date }) => date === baselineDate));
      const manualRepaymentsAmount = baselineDate
        ? payments.filter(({ date }) => date > baselineDate && date <= snapshot.cycleCloseDate)
          .reduce((sum, payment) => sum + payment.amount, 0)
        : 0;
      const expectedAvailableLimit = baseline
        ? baseline.availableLimit + manualRepaymentsAmount
        : null;
      const limitDifference = expectedAvailableLimit === null
        ? null
        : snapshot.availableLimit - expectedAvailableLimit;
      const closingDebtDifference = consecutive && !movement
        ? snapshot.closingDebt - prior.closingDebt
        : null;
      const estimatedInterest = !movement && !manualRepaymentNeedsReview
        && limitDifference !== null && limitDifference <= 0 && (consecutive || manualRepaymentsAmount > 0)
        ? Math.abs(limitDifference)
        : null;
      return {
        row,
        snapshot: {
          ...snapshot,
          manualRepaymentsAmount,
          manualRepaymentNeedsReview,
          expectedAvailableLimit,
          limitDifference,
          closingDebtDifference,
          estimatedInterest,
        },
      };
    });
    profiles.set(id, {
      availableLimit: useAppLimit ? latestAppObservation.observedBalanceAfter : latestEmailMovement?.availableLimit ?? null,
      availableLimitObservedAt: useAppLimit ? latestAppObservation.occurredAt : latestEmailMovement?.effectiveAt ?? null,
      appBalanceObservation: latestAppObservation ? {
        amount: latestAppObservation.observedBalanceAfter,
        observedAt: latestAppObservation.occurredAt,
      ...(observationReconciliation(latestAppObservation) ? { reconciliation: observationReconciliation(latestAppObservation) } : {}),
      } : null,
      latestStatement: history[0]?.snapshot ?? null,
    });
    logs.push(...history.slice(0, limit).map(({ row, snapshot }) => ({
      id: -Number(row[RECEIPTS.ID]),
      targetType: "VPBANK_CREDIT_STATEMENT",
      targetId: id,
      targetName: asset[ASSETS.NAME],
      periodMonth: snapshot.cycleCloseDate.slice(0, 7),
      amount: snapshot.limitDifference ?? 0,
      paymentDate: snapshot.cycleCloseDate,
      createdAt: snapshot.effectiveAt,
      cardLastDigits: asset[ASSETS.CARD_LAST_DIGITS],
      bankName: asset[ASSETS.BANK_NAME],
      statement: snapshot,
      note: "",
    })));
    logs.push(...movements.filter((row) => row[RECEIPTS.TRANSACTION_KIND] !== "CARD_PAYMENT"
        && !row[RECEIPTS.PERSONAL_DEBT_PAYMENT_LOG_ID] && !row[RECEIPTS.LEDGER_ID])
      .slice(0, limit).map((row) => {
        const data = row[RECEIPTS.METADATA];
        return {
          id: -Number(row[RECEIPTS.ID]),
          targetType: "PERSONAL_DEBT_BORROW",
          targetId: id,
          targetName: asset[ASSETS.NAME],
          amount: Number(row[RECEIPTS.AMOUNT]),
          paymentDate: vietnamDate(data.effectiveAt),
          createdAt: data.effectiveAt,
          cardLastDigits: asset[ASSETS.CARD_LAST_DIGITS],
          bankName: asset[ASSETS.BANK_NAME],
          referenceCode: data.referenceCode,
          merchantName: data.merchantName,
          note: `VPBank email | Hạn mức còn lại: ${data.availableLimit.toLocaleString("vi-VN")} VND`,
        };
      }));
  }
  return { profiles, logs };
}

module.exports = { getVpbankCreditHistory, recordVpbankCreditEmail };
