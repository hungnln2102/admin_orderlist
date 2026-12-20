const { TABLES, COLS } = require("@/db");

const L = COLS.FINANCIAL_ACCOUNT_LEDGER;
const T = COLS.PERSONAL_DEBIT_TRANSACTION_LOGS;
const APP = "VPBANK_APP_NOTIFICATION";

function movementEvidence(input, source, occurredAt) {
  return { source, key: input.businessKey, direction: input.direction, amount: input.amount,
    reference: String(input.bankReference || "").trim().toUpperCase() || null, occurredAt: occurredAt.toISOString(),
    observed: Number.isSafeInteger(input.balance) ? input.balance : null,
    content: String(input.content || "").trim().toUpperCase().replace(/\s+/g, " ").slice(0, 500) };
}

async function findMovement(trx, accountId, event) {
  const base = () => trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).where(L.FINANCIAL_ACCOUNT_ID, accountId)
    .whereRaw("??->'bankMovement' IS NOT NULL", [L.METADATA]);
  const exact = await base().where((qb) => {
    qb.whereRaw("?? #>> ? = ?", [L.METADATA, ["bankMovement", "events", event.source, "key"], event.key]);
    if (event.reference) qb.orWhereRaw("?? #>> ? = ?", [L.METADATA, ["bankMovement", "reference"], event.reference]);
  }).limit(2);
  if (exact.length) {
    const movement = exact[0][L.METADATA].bankMovement;
    const prior = movement.events[event.source];
    if (exact.length > 1 || movement.direction !== event.direction || movement.amount !== event.amount
        || (movement.reference && event.reference && movement.reference !== event.reference)
        || (prior && ["key", "reference", "observed", "occurredAt", "content"].some((field) => prior[field] !== event[field]))) {
      return { reason: "CONFLICTING_TRANSACTION" };
    }
    return { ledger: exact[0] };
  }
  const window = [-120000, 120000].map((offset) => new Date(Date.parse(event.occurredAt) + offset).toISOString());
  const nearby = await base().where(L.AMOUNT, event.amount)
    .whereRaw("?? #>> ? = ?", [L.METADATA, ["bankMovement", "direction"], event.direction])
    .whereRaw("?? #>> ? BETWEEN ? AND ?", [L.METADATA, ["bankMovement", "occurredAt"], ...window]);
  if (event.source === APP && nearby.some((row) => {
    const movement = row[L.METADATA].bankMovement;
    const prior = movement.events[APP];
    return prior && prior.observed === event.observed && prior.content === event.content
      && !(movement.reference && event.reference && movement.reference !== event.reference);
  })) return { reason: "AMBIGUOUS_TRANSACTION" };
  const candidates = nearby.filter((row) => {
    const movement = row[L.METADATA].bankMovement;
    return !movement.events[event.source] && !(movement.reference && event.reference && movement.reference !== event.reference);
  });
  if (!candidates.length) return {};
  if (candidates.length === 1) {
    const counterpart = Object.values(candidates[0][L.METADATA].bankMovement.events)[0];
    if (event.observed != null && counterpart.observed === event.observed
        && event.content && event.content === counterpart.content) {
      return { ledger: candidates[0] };
    }
  }
  return { reason: "AMBIGUOUS_TRANSACTION" };
}

async function reconcileMovement(trx, account, ledger, event, primary) {
  const A = COLS.FINANCIAL_ACCOUNTS;
  const meta = ledger[L.METADATA] || {};
  const previous = meta.bankMovement;
  if (previous?.events[event.source]) return false;
  const events = { ...previous?.events, [event.source]: event };
  const occurredAt = events[primary]?.occurredAt || event.occurredAt;
  const movement = { direction: event.direction, amount: event.amount, occurredAt, events,
    reference: previous?.reference || event.reference };
  await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).where(L.ID, ledger[L.ID]).update({
    [L.METADATA]: { ...meta, bankMovement: movement },
  });
  const start = previous && previous.occurredAt < occurredAt ? previous.occurredAt : occurredAt;
  const timeline = () => trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).where(L.FINANCIAL_ACCOUNT_ID, account[A.ID])
    .whereRaw("??->'bankMovement' IS NOT NULL", [L.METADATA]);
  const before = await timeline().whereRaw("?? #>> ? < ?", [L.METADATA, ["bankMovement", "occurredAt"], start])
    .select(trx.raw("sum(case when ?? #>> ? = 'INFLOW' then ?? else -?? end) as net", [
      L.METADATA, ["bankMovement", "direction"], L.AMOUNT, L.AMOUNT,
    ])).first();
  let systemBalance = Number(account[A.BANK_MOVEMENT_BASELINE].balance) + Number(before.net || 0);
  const rows = await timeline().whereRaw("?? #>> ? >= ?", [L.METADATA, ["bankMovement", "occurredAt"], start])
    .orderByRaw("?? #>> ? asc, ?? asc", [L.METADATA, ["bankMovement", "occurredAt"], L.ID]);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const metadata = row[L.METADATA];
    const current = metadata.bankMovement;
    const observation = current.events[APP];
    const primarySource = current.direction === "INFLOW" ? "SEPAY" : "VPBANK_EMAIL_SYNC";
    systemBalance += current.direction === "INFLOW" ? current.amount : -current.amount;
    const tied = [rows[i - 1], rows[i + 1]].some((neighbor) => neighbor?.[L.METADATA]?.bankMovement.occurredAt === current.occurredAt);
    const observedBalanceAfter = observation?.observed ?? null;
    const delta = tied || observedBalanceAfter == null ? null : observedBalanceAfter - systemBalance;
    const reconciliation = { source: current.events[primarySource] ? primarySource : APP, systemBalanceAfter: systemBalance,
      observedBalanceAfter, observedAt: observation?.occurredAt ?? null, observationSource: observation ? APP : null, delta,
      status: tied ? "UNVERIFIED_ORDER" : delta == null ? "AWAITING_OBSERVATION" : delta === 0 ? "MATCHED" : "DISCREPANCY" };
    await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).where(L.ID, row[L.ID]).update({
      [L.METADATA]: { ...metadata, bankReconciliation: reconciliation },
    });
    if (row[L.REFERENCE_TYPE] === "personal_debit_transaction") await updatePersonal(trx, row[L.REFERENCE_ID], reconciliation, current.reference, current.occurredAt);
  }
  return true;
}

async function updatePersonal(trx, id, reconciliation, reference, occurredAt) {
  await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where(T.ID, id).update({
    [T.METADATA]: trx.raw("coalesce(??, '{}'::jsonb) || ?::jsonb", [T.METADATA, JSON.stringify({ bankReconciliation: reconciliation, bankReference: reference })]),
    [T.OBSERVED_BALANCE_AFTER]: reconciliation.observedBalanceAfter,
    [T.OCCURRED_AT]: occurredAt,
    [T.UPDATED_AT]: trx.fn.now(),
  });
}

module.exports = { findMovement, movementEvidence, reconcileMovement };
