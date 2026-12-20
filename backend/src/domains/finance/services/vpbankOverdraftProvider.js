const { db, TABLES, COLS } = require("@/db");
const { EVENTS, publishEventInTrx } = require("@/events");
const { getLatestVpbankAppBalanceObservations, observationReconciliation } = require("./vpbankAppProductService");

const KIND = "OVERDRAFT_INTEREST_COLLECTION";
const ACCOUNT = COLS.CREDIT_ACCOUNTS;
const PROVIDER = "VPBANK_OVERDRAFT";
const LEDGER = COLS.CREDIT_ACCOUNT_LEDGER;
const RECEIPT = COLS.EMAIL_INGESTION_RECEIPTS;
const ASSET = COLS.PERSONAL_DEBTS;
const OBS = COLS.CREDIT_RECONCILIATION_RECORDS;

function bankDay(instant) {
  return new Date(new Date(instant).getTime() + 7 * 3600000).toISOString().slice(0, 10);
}

function collectionReceipts(connection) {
  return connection(TABLES.EMAIL_INGESTION_RECEIPTS)
    .where(RECEIPT.DOCUMENT_KIND, KIND)
    .where(RECEIPT.STATUS, "APPLIED")
    .whereRaw("?? ->> 'financeProvider' = ?", [RECEIPT.METADATA, PROVIDER]);
}

async function collectionDebtId(trx, account) {
  if (account?.[ACCOUNT.PERSONAL_DEBT_ID]) return account[ACCOUNT.PERSONAL_DEBT_ID];
  const legacyId = account?.[ACCOUNT.PERSONAL_ASSET_ID];
  if (!legacyId) return null;
  const debt = await trx(TABLES.PERSONAL_DEBTS).where(ASSET.LEGACY_PERSONAL_ASSET_ID, legacyId).first(ASSET.ID);
  return debt?.[ASSET.ID] ?? null;
}

// Both IMAP and manual settlement check the same keys under the target row lock.
async function findCollectionReceipt(trx, account, reference, assetId) {
  const accountId = account?.[ACCOUNT.ID];
  assetId ??= await collectionDebtId(trx, account);
  const keys = [];
  if (assetId) keys.push(`${PROVIDER}:DEBT:${assetId}:${reference}`);
  if (accountId) keys.push(`${PROVIDER}:${accountId}:${reference}`);
  return collectionReceipts(trx).whereIn(RECEIPT.BUSINESS_KEY, keys).first();
}

async function recordVpbankOverdraftEmail(trx, parsed, resolved, receiptId) {
  const effectiveAt = new Date(parsed.occurredAt ?? NaN);
  const reference = parsed.referenceCode?.trim().toUpperCase();
  if (parsed.direction !== "OUTFLOW" || !Number.isSafeInteger(parsed.amount) || parsed.amount <= 0
    || !reference || !Number.isFinite(effectiveAt.getTime())) {
    return { failureCode: "VPBANK_OVERDRAFT_EVIDENCE_INCOMPLETE" };
  }

  const accountId = resolved.creditAccount?.[ACCOUNT.ID]
    ?? resolved.mapping?.[COLS.BANK_INSTRUMENT_MAPPINGS.LINKED_CREDIT_ACCOUNT_ID];
  const mapped = resolved.creditAccount ?? (accountId && await trx(TABLES.CREDIT_ACCOUNTS).where(ACCOUNT.ID, accountId).first());
  const assetId = resolved.personalDebt?.[ASSET.ID] ?? await collectionDebtId(trx, mapped);
  const unmapped = { failureCode: "UNMAPPED_VPBANK_OVERDRAFT" };
  if ((!assetId && !accountId) || (resolved.target && resolved.target !== "OVERDRAFT")) return unmapped;
  const asset = assetId && await trx(TABLES.PERSONAL_DEBTS).where(ASSET.ID, assetId)
    .where(ASSET.DEBT_KIND, "OVERDRAFT").forUpdate().first();
  const account = accountId && await trx(TABLES.CREDIT_ACCOUNTS).where(ACCOUNT.ID, accountId)
    .where(ACCOUNT.PRODUCT_KIND, "OVERDRAFT").where(ACCOUNT.STATUS, "ACTIVE").forUpdate().first();
  if ((assetId && !asset) || (accountId && !account)
    || (account?.[ACCOUNT.PERSONAL_DEBT_ID] && String(account[ACCOUNT.PERSONAL_DEBT_ID]) !== String(assetId))) return unmapped;

  const businessKey = assetId ? `${PROVIDER}:DEBT:${assetId}:${reference}` : `${PROVIDER}:${accountId}:${reference}`;
  if (businessKey.length > 128) return { failureCode: "VPBANK_OVERDRAFT_EVIDENCE_INCOMPLETE" };
  const conflict = { failureCode: "VPBANK_OVERDRAFT_EVIDENCE_CONFLICT" };
  const existing = await findCollectionReceipt(trx, account, reference, assetId);
  if (existing) {
    if (Number(existing[RECEIPT.AMOUNT]) !== parsed.amount
      || existing[RECEIPT.METADATA].effectiveAt !== effectiveAt.toISOString()) return conflict;
    return { businessKey, duplicate: true, metadata: { duplicateOf: existing[RECEIPT.ID] } };
  }

  // Preserve the original journal when a manual or historical entry already settled this debit.
  if (accountId) {
    const entries = await trx(TABLES.CREDIT_ACCOUNT_LEDGER)
      .where(LEDGER.ACCOUNT_ID, accountId).where(LEDGER.EVENT_TYPE, "INTEREST_COLLECTION")
      .where((query) => query.where(LEDGER.IDEMPOTENCY_KEY, `${PROVIDER}:${accountId}:${reference}`)
        .orWhereRaw("upper(trim(??)) = ?", [LEDGER.SOURCE_REFERENCE, reference]))
      .limit(2);
    if (entries.length) {
      if (entries.length !== 1 || -Number(entries[0][LEDGER.INTEREST_DELTA]) !== parsed.amount
        || new Date(entries[0][LEDGER.EFFECTIVE_AT]).getTime() !== effectiveAt.getTime()) return conflict;
      return { businessKey, ledgerId: entries[0][LEDGER.ID], duplicate: true };
    }
  }

  const observations = await trx(TABLES.CREDIT_RECONCILIATION_RECORDS)
    .where((query) => {
      if (assetId) query.where(OBS.PERSONAL_DEBT_ID, assetId);
      if (accountId) query.orWhere(OBS.ACCOUNT_ID, accountId);
    })
    .whereIn(OBS.SOURCE_KIND, ["VPBANK_APP_NOTIFICATION", "VPBANK_MANUAL_LINK"])
    .whereRaw("upper(trim(?? ->> 'bankReference')) = ?", [OBS.EVIDENCE, reference])
    .limit(2);
  if (observations.length) {
    const evidence = observations[0][OBS.EVIDENCE];
    const observedAt = Date.parse(evidence.occurredAt);
    if (observations.length > 1 || Number(observations[0][OBS.OBSERVED_AMOUNT]) !== parsed.amount
      || evidence.direction !== parsed.direction || !Number.isFinite(observedAt)
      || Math.abs(observedAt - effectiveAt.getTime()) > 120_000) return conflict;
  }

  const metadata = {
    financeProvider: PROVIDER, referenceCode: reference, effectiveAt: effectiveAt.toISOString(),
    direction: parsed.direction, accountId: accountId ?? null, assetId: assetId ?? null,
    targetName: asset?.[ASSET.NAME] || account?.[ACCOUNT.DISPLAY_NAME],
    cardLastDigits: asset?.[ASSET.CARD_LAST_DIGITS] ?? null,
  };
  await publishEventInTrx(trx, {
    eventName: EVENTS.FINANCE_DEBT_PROFILE_MUTATED,
    aggregateType: assetId ? "PERSONAL_DEBT" : "CREDIT_ACCOUNT",
    aggregateId: assetId || accountId,
    action: "VPBANK_OVERDRAFT_INTEREST_COLLECTION",
    source: PROVIDER,
    payload: { receiptId, personalAssetId: assetId ?? null, creditAccountId: accountId ?? null },
  });
  return { businessKey, metadata };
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
  function joinDebt(hasObservation) {
    return function joinOverdraftDebt() {
      const debtId = hasObservation
        ? connection.raw("COALESCE(??, ??)", [`observation.${OBS.PERSONAL_DEBT_ID}`, `account.${ACCOUNT.PERSONAL_DEBT_ID}`])
        : `account.${ACCOUNT.PERSONAL_DEBT_ID}`;
      this.on(`asset.${ASSET.ID}`, "=", debtId).orOn(function legacyDebt() {
        this.onNull(`account.${ACCOUNT.PERSONAL_DEBT_ID}`)
          .andOn(`asset.${ASSET.LEGACY_PERSONAL_ASSET_ID}`, "=", `account.${ACCOUNT.PERSONAL_ASSET_ID}`);
        if (hasObservation) this.andOnNull(`observation.${OBS.PERSONAL_DEBT_ID}`);
      });
    };
  }
  const rows = await connection({ entry: TABLES.CREDIT_ACCOUNT_LEDGER })
    .join({ account: TABLES.CREDIT_ACCOUNTS }, `account.${ACCOUNT.ID}`, `entry.${LEDGER.ACCOUNT_ID}`)
    .leftJoin({ asset: TABLES.PERSONAL_DEBTS }, joinDebt(false))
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
  const receipts = await collectionReceipts(connection)
    .orderByRaw("?? ->> 'effectiveAt' DESC", [RECEIPT.METADATA])
    .select(RECEIPT.ID, RECEIPT.AMOUNT, RECEIPT.METADATA).limit(limit);
  const collected = receipts.map((row) => {
    const data = row[RECEIPT.METADATA];
    return {
      id: `vpbank-overdraft-email:${row[RECEIPT.ID]}`,
      targetType: "VPBANK_OVERDRAFT_INTEREST_COLLECTION",
      targetId: Number(data.assetId ?? data.accountId),
      targetName: data.targetName,
      amount: Number(row[RECEIPT.AMOUNT]),
      paymentDate: bankDay(data.effectiveAt),
      createdAt: data.effectiveAt,
      cardLastDigits: data.cardLastDigits,
      bankName: "VPBank",
      referenceCode: data.referenceCode,
      note: "",
    };
  });
  const observations = await connection({ observation: TABLES.CREDIT_RECONCILIATION_RECORDS })
    .leftJoin({ account: TABLES.CREDIT_ACCOUNTS }, `account.${ACCOUNT.ID}`, `observation.${OBS.ACCOUNT_ID}`)
    .leftJoin({ asset: TABLES.PERSONAL_DEBTS }, joinDebt(true))
    .whereRaw("COALESCE(??, ??) = ?", [`account.${ACCOUNT.PRODUCT_KIND}`, `asset.${ASSET.DEBT_KIND}`, "OVERDRAFT"])
    .whereIn(`observation.${OBS.SOURCE_KIND}`, ["VPBANK_APP_NOTIFICATION", "VPBANK_MANUAL_LINK"])
    .whereRaw("?? ->> 'observationKind' = ?", [`observation.${OBS.EVIDENCE}`, "OVERDRAFT_INTEREST_DEBIT"])
    .whereNotExists(collectionReceipts(connection)
      .whereColumn(RECEIPT.AMOUNT, `observation.${OBS.OBSERVED_AMOUNT}`)
      .whereRaw("?? ->> 'direction' = ?? ->> 'direction'", [RECEIPT.METADATA, `observation.${OBS.EVIDENCE}`])
      .whereRaw("?? ->> 'referenceCode' = upper(trim(?? ->> 'bankReference'))", [RECEIPT.METADATA, `observation.${OBS.EVIDENCE}`])
      .whereRaw("abs(extract(epoch from ((?? ->> 'effectiveAt')::timestamptz - (?? ->> 'occurredAt')::timestamptz))) <= 120",
        [RECEIPT.METADATA, `observation.${OBS.EVIDENCE}`])
      .where((query) => query.whereRaw("?? ->> 'assetId' = ??::text", [RECEIPT.METADATA, `asset.${ASSET.ID}`])
        .orWhereRaw("?? ->> 'accountId' = ??::text", [RECEIPT.METADATA, `account.${ACCOUNT.ID}`])))
    .whereNotExists(connection({ entry: TABLES.CREDIT_ACCOUNT_LEDGER })
      .join({ settled: TABLES.CREDIT_ACCOUNTS }, `settled.${ACCOUNT.ID}`, `entry.${LEDGER.ACCOUNT_ID}`)
      .where((query) => query.whereColumn(`entry.${LEDGER.ACCOUNT_ID}`, `observation.${OBS.ACCOUNT_ID}`)
        .orWhereColumn(`settled.${ACCOUNT.PERSONAL_DEBT_ID}`, `asset.${ASSET.ID}`)
        .orWhere((legacy) => legacy.whereNull(`settled.${ACCOUNT.PERSONAL_DEBT_ID}`)
          .whereColumn(`settled.${ACCOUNT.PERSONAL_ASSET_ID}`, `asset.${ASSET.LEGACY_PERSONAL_ASSET_ID}`)))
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
  return [...posted, ...collected, ...pending].sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt)).slice(0, limit);
}

module.exports = { KIND, findCollectionReceipt, recordVpbankOverdraftEmail, getVpbankOverdraftLogs, getVpbankOverdraftProfiles };
