const { db, TABLES, COLS } = require("@/db");
const { recordOverdraftInterestCollectionInTrx } = require("../credit/creditLedgerService");
const { getLatestVpbankAppBalanceObservations, observationReconciliation } = require("./vpbankAppProductService");

const KIND = "OVERDRAFT_INTEREST_COLLECTION";
const ACCOUNT = COLS.CREDIT_ACCOUNTS;
const STATEMENT = COLS.CREDIT_STATEMENTS;
const LEDGER = COLS.CREDIT_ACCOUNT_LEDGER;
const ALLOCATION = COLS.CREDIT_PAYMENT_ALLOCATIONS;
const RECEIPT = COLS.EMAIL_INGESTION_RECEIPTS;
const ASSET = COLS.PERSONAL_DEBTS;
const OBS = COLS.CREDIT_RECONCILIATION_RECORDS;

function bankDay(instant) {
  return new Date(new Date(instant).getTime() + 7 * 3600000).toISOString().slice(0, 10);
}

async function recordVpbankOverdraftEmail(trx, parsed, accountId, receiptId) {
  const effectiveAt = new Date(parsed.occurredAt ?? NaN);
  if (parsed.direction !== "OUTFLOW" || !Number.isFinite(parsed.amount) || parsed.amount <= 0
    || !parsed.referenceCode || !Number.isFinite(effectiveAt.getTime())) {
    return { failureCode: "VPBANK_OVERDRAFT_EVIDENCE_INCOMPLETE" };
  }

  const account = accountId && await trx(TABLES.CREDIT_ACCOUNTS)
    .where({
      [ACCOUNT.ID]: accountId,
      [ACCOUNT.PRODUCT_KIND]: "OVERDRAFT",
      [ACCOUNT.STATUS]: "ACTIVE",
    })
    .forUpdate()
    .first();
  if (!account) return { failureCode: "UNMAPPED_VPBANK_OVERDRAFT" };

  const businessKey = `VPBANK_OVERDRAFT:${accountId}:${parsed.referenceCode}`;
  const existing = await trx(TABLES.CREDIT_ACCOUNT_LEDGER)
    .where({ [LEDGER.ACCOUNT_ID]: accountId, [LEDGER.EVENT_TYPE]: "INTEREST_COLLECTION" })
    .where((query) => query.where(LEDGER.IDEMPOTENCY_KEY, businessKey)
      .orWhere(LEDGER.SOURCE_REFERENCE, parsed.referenceCode))
    .limit(2);
  if (existing.length) {
    const [entry] = existing;
    if (existing.length !== 1 || -Number(entry[LEDGER.INTEREST_DELTA]) !== parsed.amount) {
      return { failureCode: "VPBANK_OVERDRAFT_EVIDENCE_CONFLICT" };
    }
    return { businessKey, ledgerId: entry[LEDGER.ID], duplicate: true };
  }

  const bankDate = bankDay(effectiveAt);
  const start = new Date(`${bankDate}T00:00:00+07:00`);
  const end = new Date(start.getTime() + 86400000);
  const candidates = await trx(TABLES.CREDIT_STATEMENTS)
    .where(STATEMENT.ACCOUNT_ID, accountId)
    .whereIn(STATEMENT.STATUS, ["INTEREST_PENDING_COLLECTION", "INTEREST_COLLECTION_PARTIAL"])
    .where(STATEMENT.EXPECTED_INTEREST_COLLECTION_AT, ">=", start)
    .where(STATEMENT.EXPECTED_INTEREST_COLLECTION_AT, "<", end)
    .where(STATEMENT.CYCLE_CLOSE_AT, "<=", effectiveAt)
    .limit(2);
  if (candidates.length !== 1) {
    return { failureCode: candidates.length ? "VPBANK_OVERDRAFT_STATEMENT_AMBIGUOUS" : "VPBANK_OVERDRAFT_STATEMENT_NOT_FOUND" };
  }
  const statementId = candidates[0][STATEMENT.ID];
  const interest = await trx(TABLES.CREDIT_ACCOUNT_LEDGER)
    .where({ [LEDGER.ACCOUNT_ID]: accountId, [LEDGER.STATEMENT_ID]: statementId, [LEDGER.EVENT_TYPE]: "INTEREST_POSTED" })
    .orderBy(LEDGER.ID, "asc")
    .first();
  if (!interest) return { failureCode: "VPBANK_OVERDRAFT_INTEREST_NOT_POSTED" };
  const collected = await trx(TABLES.CREDIT_PAYMENT_ALLOCATIONS)
    .where(ALLOCATION.TARGET_LEDGER_ID, interest[LEDGER.ID])
    .sum({ amount: ALLOCATION.AMOUNT })
    .first();
  if (parsed.amount > Number(interest[LEDGER.INTEREST_DELTA]) - Number(collected?.amount ?? 0)) {
    return { failureCode: "VPBANK_OVERDRAFT_AMOUNT_EXCEEDS_INTEREST" };
  }

  const result = await recordOverdraftInterestCollectionInTrx(trx, statementId, {
    amount: parsed.amount,
    effectiveAt,
    sourceReference: parsed.referenceCode,
    idempotencyKey: businessKey,
    evidence: { emailReceiptId: receiptId, provider: "VPBANK_OVERDRAFT" },
  });
  return { businessKey, ledgerId: result.ledger[LEDGER.ID] };
}

async function getVpbankOverdraftProfiles(assets, connection = db) {
  const ids = assets.filter((asset) => asset[ASSET.DEBT_KIND] === "OVERDRAFT").map((asset) => asset[ASSET.ID]);
  const rows = await getLatestVpbankAppBalanceObservations(connection, ids, "OVERDRAFT");
  return new Map(rows.map((row) => [Number(row.asset_id), {
    appBalanceObservation: {
      amount: row[OBS.EVIDENCE].observedBalanceAfter,
      observedAt: row[OBS.EVIDENCE].occurredAt,
      ...(observationReconciliation(row[OBS.EVIDENCE]) ? { reconciliation: observationReconciliation(row[OBS.EVIDENCE]) } : {}),
    },
  }]));
}

async function getVpbankOverdraftLogs(limit, connection = db) {
  const rows = await connection({ entry: TABLES.CREDIT_ACCOUNT_LEDGER })
    .join({ account: TABLES.CREDIT_ACCOUNTS }, `account.${ACCOUNT.ID}`, `entry.${LEDGER.ACCOUNT_ID}`)
    .leftJoin({ asset: TABLES.PERSONAL_DEBTS }, function joinDebt() {
      this.on(`asset.${ASSET.ID}`, "=", connection.raw("COALESCE(??, ??)", [`account.${ACCOUNT.PERSONAL_DEBT_ID}`, `account.${ACCOUNT.PERSONAL_ASSET_ID}`]));
    })
    .where(`entry.${LEDGER.EVENT_TYPE}`, "INTEREST_COLLECTION")
    .whereExists(connection(TABLES.EMAIL_INGESTION_RECEIPTS)
      .where(RECEIPT.DOCUMENT_KIND, KIND)
      .where(RECEIPT.STATUS, "APPLIED")
      .whereColumn(RECEIPT.LEDGER_ID, `entry.${LEDGER.ID}`))
    .select({
      ledgerId: `entry.${LEDGER.ID}`,
      accountId: `account.${ACCOUNT.ID}`,
      assetId: `asset.${ASSET.ID}`,
      assetName: `asset.${ASSET.NAME}`,
      accountName: `account.${ACCOUNT.DISPLAY_NAME}`,
      cardLastDigits: `asset.${ASSET.CARD_LAST_DIGITS}`,
      interestDelta: `entry.${LEDGER.INTEREST_DELTA}`,
      effectiveAt: `entry.${LEDGER.EFFECTIVE_AT}`,
      referenceCode: `entry.${LEDGER.SOURCE_REFERENCE}`,
    })
    .orderBy(`entry.${LEDGER.EFFECTIVE_AT}`, "desc")
    .orderBy(`entry.${LEDGER.ID}`, "desc")
    .limit(limit);
  const posted = rows.map((entry) => ({
    id: `vpbank-overdraft:${entry.ledgerId}`,
    targetType: "VPBANK_OVERDRAFT_INTEREST_COLLECTION",
    targetId: Number(entry.assetId ?? entry.accountId),
    targetName: entry.assetName || entry.accountName,
    amount: -Number(entry.interestDelta),
    paymentDate: bankDay(entry.effectiveAt),
    createdAt: entry.effectiveAt,
    cardLastDigits: entry.cardLastDigits,
    bankName: "VPBank",
    referenceCode: entry.referenceCode,
    note: "",
  }));
  const observations = await connection({ observation: TABLES.CREDIT_RECONCILIATION_RECORDS })
    .leftJoin({ account: TABLES.CREDIT_ACCOUNTS }, `account.${ACCOUNT.ID}`, `observation.${OBS.ACCOUNT_ID}`)
    .leftJoin({ asset: TABLES.PERSONAL_DEBTS }, function joinDebt() {
      this.on(`asset.${ASSET.ID}`, "=", connection.raw("COALESCE(??, ??, ??)", [`observation.${OBS.PERSONAL_DEBT_ID}`, `account.${ACCOUNT.PERSONAL_DEBT_ID}`, `account.${ACCOUNT.PERSONAL_ASSET_ID}`]));
    })
    .whereRaw("COALESCE(??, ??) = ?", [`account.${ACCOUNT.PRODUCT_KIND}`, `asset.${ASSET.DEBT_KIND}`, "OVERDRAFT"])
    .whereIn(`observation.${OBS.SOURCE_KIND}`, ["VPBANK_APP_NOTIFICATION", "VPBANK_MANUAL_LINK"])
    .whereRaw("?? ->> 'observationKind' = ?", [`observation.${OBS.EVIDENCE}`, "OVERDRAFT_INTEREST_DEBIT"])
    .whereNotExists(connection({ entry: TABLES.CREDIT_ACCOUNT_LEDGER })
      .whereColumn(`entry.${LEDGER.ACCOUNT_ID}`, `observation.${OBS.ACCOUNT_ID}`)
      .where(`entry.${LEDGER.EVENT_TYPE}`, "INTEREST_COLLECTION")
      .whereRaw("-?? = ??", [`entry.${LEDGER.INTEREST_DELTA}`, `observation.${OBS.OBSERVED_AMOUNT}`])
      .whereRaw("upper(??) = upper(?? ->> 'bankReference')", [
        `entry.${LEDGER.SOURCE_REFERENCE}`, `observation.${OBS.EVIDENCE}`,
      ])
      .whereExists(connection(TABLES.EMAIL_INGESTION_RECEIPTS)
        .where(RECEIPT.DOCUMENT_KIND, KIND)
        .where(RECEIPT.STATUS, "APPLIED")
        .whereColumn(RECEIPT.LEDGER_ID, `entry.${LEDGER.ID}`)))
    .select({
      id: `observation.${OBS.ID}`,
      accountId: `account.${ACCOUNT.ID}`,
      assetId: `asset.${ASSET.ID}`,
      name: `asset.${ASSET.NAME}`,
      accountName: `account.${ACCOUNT.DISPLAY_NAME}`,
      cardLastDigits: `asset.${ASSET.CARD_LAST_DIGITS}`,
      amount: `observation.${OBS.OBSERVED_AMOUNT}`,
      evidence: `observation.${OBS.EVIDENCE}`,
    })
    .orderByRaw("?? ->> 'occurredAt' DESC NULLS LAST, ?? DESC", [`observation.${OBS.EVIDENCE}`, `observation.${OBS.ID}`])
    .limit(limit);
  const pending = observations.map((row) => ({
    id: `vpbank-overdraft-app:${row.id}`,
    targetType: "VPBANK_OVERDRAFT_INTEREST_COLLECTION",
    targetId: Number(row.assetId ?? row.accountId),
    targetName: row.name || row.accountName,
    amount: Number(row.amount),
    paymentDate: bankDay(row.evidence.occurredAt),
    createdAt: row.evidence.occurredAt,
    cardLastDigits: row.cardLastDigits,
    bankName: "VPBank",
    referenceCode: row.evidence.bankReference,
    note: "VPBank Android - ch\u1edd \u0111\u1ed1i so\u00e1t",
  }));
  return [...posted, ...pending].sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt)).slice(0, limit);
}

module.exports = { KIND, recordVpbankOverdraftEmail, getVpbankOverdraftLogs, getVpbankOverdraftProfiles };
