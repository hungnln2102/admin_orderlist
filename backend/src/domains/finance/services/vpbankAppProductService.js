const { TABLES, COLS } = require("@/db");
const { EVENTS, publishEventInTrx } = require("@/events");

const M = COLS.BANK_INSTRUMENT_MAPPINGS;
const C = COLS.CREDIT_ACCOUNTS;
const R = COLS.CREDIT_RECONCILIATION_RECORDS;
const SOURCE = "VPBANK_APP_NOTIFICATION";

function digits(value) {
  return String(value || "").replace(/\D/g, "");
}

function maskMatches(mapping, parsedMask) {
  if (!parsedMask) return false;
  const account = digits(mapping[M.ACCOUNT_NUMBER]);
  const suffix = digits(mapping[M.MASKED_SUFFIX]);
  if (parsedMask.kind === "EXACT") return account === parsedMask.digits;
  if (parsedMask.kind === "SUFFIX") {
    return account.endsWith(parsedMask.suffix) || suffix === parsedMask.suffix;
  }
  if (parsedMask.kind === "PREFIX_SUFFIX") {
    return account.startsWith(parsedMask.prefix) && account.endsWith(parsedMask.suffix);
  }
  return false;
}

/**
 * Resolves the VPBank product target without changing any balance or ledger.
 * BANK_ACCOUNT mappings may intentionally target a credit account for an overdraft.
 */
async function resolveVpbankProductMappingInTrx(trx, { parsedMask, accountId = null } = {}) {
  const mappings = await trx(TABLES.BANK_INSTRUMENT_MAPPINGS)
    .where(M.PROVIDER, "VPBANK")
    .where(M.STATUS, "ACTIVE")
    .select("*");

  const matches = mappings.filter((mapping) => {
    if (accountId && Number(mapping[M.LINKED_FINANCIAL_ACCOUNT_ID]) !== Number(accountId)) return false;
    return maskMatches(mapping, parsedMask);
  });
  if (matches.length === 0) return { status: "UNMAPPED", target: null, mapping: null };
  if (matches.length > 1) return { status: "AMBIGUOUS", target: null, mapping: null };

  const mapping = matches[0];
  const creditAccountId = mapping[M.LINKED_CREDIT_ACCOUNT_ID];
  if (creditAccountId !== null && creditAccountId !== undefined) {
    const credit = await trx(TABLES.CREDIT_ACCOUNTS).where(C.ID, creditAccountId).first();
    if (!credit || credit[C.STATUS] !== "ACTIVE") return { status: "INVALID_TARGET", target: null, mapping };
    const productKind = String(credit[C.PRODUCT_KIND] || "").toUpperCase();
    if (productKind !== "CREDIT_CARD" && productKind !== "OVERDRAFT") {
      return { status: "INVALID_TARGET", target: null, mapping };
    }
    return { status: "RESOLVED", target: productKind, mapping, creditAccount: credit };
  }

  return {
    status: mapping[M.LINKED_FINANCIAL_ACCOUNT_ID] ? "RESOLVED" : "INVALID_TARGET",
    target: mapping[M.LINKED_FINANCIAL_ACCOUNT_ID] ? "PERSONAL_BANK_ACCOUNT" : null,
    mapping,
  };
}

/** Stores an observation for a card/overdraft notification without creating debt. */
async function recordVpbankCreditObservationInTrx(trx, resolved, normalized) {
  if (!resolved || !resolved.creditAccount || !normalized?.businessKey) {
    throw new Error("VPBank credit observation requires a resolved mapping and business key");
  }
  const accountId = Number(resolved.creditAccount[C.ID]);
  const account = await trx(TABLES.CREDIT_ACCOUNTS)
    .where(C.ID, accountId)
    .where(C.STATUS, "ACTIVE")
    .forUpdate()
    .first(C.ID, C.PERSONAL_ASSET_ID);
  if (!account) return { applied: false, duplicate: false, reason: "INVALID_PRODUCT_TARGET" };

  const result = (row, duplicate) => ({
    applied: true,
    duplicate,
    creditAccountId: accountId,
    creditObservationId: Number(row[R.ID]),
    productKind: resolved.target,
  });
  const existing = await trx(TABLES.CREDIT_RECONCILIATION_RECORDS)
    .where(R.ACCOUNT_ID, accountId)
    .where(R.SOURCE_KIND, SOURCE)
    .where(R.SOURCE_REFERENCE, normalized.businessKey)
    .first();
  if (existing) return result(existing, true);

  const isOverdraftInterest = resolved.target === "OVERDRAFT"
    && normalized.direction === "OUTFLOW"
    && /\blai thau chi\b/.test(String(normalized.content || "")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " "));

  const [observation] = await trx(TABLES.CREDIT_RECONCILIATION_RECORDS).insert({
    [R.ACCOUNT_ID]: accountId,
    [R.SOURCE_KIND]: SOURCE,
    [R.SOURCE_REFERENCE]: normalized.businessKey,
    [R.OBSERVED_AMOUNT]: normalized.amount,
    [R.STATUS]: "OBSERVED",
    [R.EVIDENCE]: {
      observationKind: isOverdraftInterest ? "OVERDRAFT_INTEREST_DEBIT" : "BALANCE_NOTIFICATION",
      direction: normalized.direction,
      observedBalanceAfter: normalized.balance,
      bankReference: normalized.bankReference ?? normalized.referenceCode ?? null,
      accountMask: normalized.accountMask,
      content: normalized.content,
      occurredAt: normalized.occurredAt instanceof Date
        ? normalized.occurredAt.toISOString()
        : normalized.occurredAt,
    },
  }).returning("*");

  const assetId = account[C.PERSONAL_ASSET_ID];
  if (assetId) {
    await publishEventInTrx(trx, {
      eventName: EVENTS.FINANCE_DEBT_PROFILE_MUTATED,
      aggregateType: "PERSONAL_DEBT",
      aggregateId: assetId,
      action: "VPBANK_APP_OBSERVATION",
      source: SOURCE,
      payload: { personalAssetId: Number(assetId), creditObservationId: Number(observation[R.ID]) },
    });
  }
  return result(observation, false);
}

function getLatestVpbankAppBalanceObservations(connection, assetIds, productKind) {
  if (!assetIds.length) return Promise.resolve([]);
  const assetColumn = `c.${C.PERSONAL_ASSET_ID}`;
  return connection({ o: TABLES.CREDIT_RECONCILIATION_RECORDS })
    .join({ c: TABLES.CREDIT_ACCOUNTS }, `c.${C.ID}`, `o.${R.ACCOUNT_ID}`)
    .whereIn(assetColumn, assetIds)
    .where(`c.${C.PRODUCT_KIND}`, productKind)
    .where(`o.${R.SOURCE_KIND}`, SOURCE)
    .distinctOn(assetColumn)
    .orderBy(assetColumn)
    .orderByRaw("?? ->> 'occurredAt' DESC NULLS LAST, ?? DESC", [`o.${R.EVIDENCE}`, `o.${R.ID}`])
    .select(`${assetColumn} as asset_id`, `o.${R.EVIDENCE}`);
}

module.exports = {
  resolveVpbankProductMappingInTrx,
  recordVpbankCreditObservationInTrx,
  getLatestVpbankAppBalanceObservations,
};
