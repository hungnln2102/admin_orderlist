const { TABLES, COLS, withTransaction } = require("@/db");

const A = COLS.FINANCIAL_ACCOUNTS;
const M = COLS.BANK_INSTRUMENT_MAPPINGS;
const VPBANK_APP_SOURCE = "VPBANK_APP_NOTIFICATION";

function isVpbankAccountRow(account) {
  const code = String(account[A.BANK_SHORT_CODE] || "").trim().toUpperCase();
  const names = [account[A.BANK_DISPLAY_NAME], account[A.LABEL]].join(" ")
    .normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
  return code === "VPB" || code === "VPBANK" || String(account[A.BANK_BIN]) === "970432"
    || /vp\s?bank|viet nam thinh vuong/.test(names);
}

async function usesVpbankNotificationBalance(trx, account) {
  if (account[A.ACCOUNT_TYPE] !== "bank") return false;
  if (isVpbankAccountRow(account) && /\d/.test(account[A.ACCOUNT_NUMBER] || "")) return true;
  if (String(account[A.BANK_SHORT_CODE] || "").trim() || String(account[A.BANK_BIN] || "").trim()) return false;
  return Boolean(await trx(TABLES.BANK_INSTRUMENT_MAPPINGS)
    .where(M.LINKED_FINANCIAL_ACCOUNT_ID, account[A.ID])
    .where(M.PROVIDER, "VPBANK")
    .where(M.STATUS, "ACTIVE")
    .first(M.ID));
}

async function activateVpbankBaselineInTrx(trx, accountId, { balance, observedAt, evidenceId, verifiedBy, lastReference = null }) {
  const at = new Date(observedAt);
  if (!Number.isSafeInteger(balance) || !observedAt || !Number.isFinite(at.getTime()) || at.getTime() > Date.now()
      || !String(evidenceId || "").trim() || !String(verifiedBy || "").trim()) throw new Error("INVALID_BASELINE_EVIDENCE");
  const account = await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, accountId)
    .where(A.ACCOUNT_TYPE, "bank").where(A.IS_ACTIVE, true).where(A.IS_DELETED, false).forUpdate().first();
  if (!account || !["SHOP", "PERSONAL"].includes(account[A.ACCOUNT_SCOPE]) || !await usesVpbankNotificationBalance(trx, account)) {
    throw new Error("INVALID_BASELINE_ACCOUNT");
  }
  if (account[A.BANK_MOVEMENT_CUTOVER_AT]) throw new Error("BASELINE_ALREADY_ACTIVE");
  if (Number(account[A.BALANCE]) !== balance) throw new Error("BASELINE_BALANCE_MISMATCH");
  const evidence = { balance, observedAt: at.toISOString(), evidenceId, verifiedBy, lastReference };
  await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, accountId).update({
    [A.BANK_MOVEMENT_CUTOVER_AT]: at, [A.BANK_MOVEMENT_BASELINE]: evidence,
  });
  const { publishEventInTrx, EVENTS } = require("@/events");
  await publishEventInTrx(trx, { eventName: EVENTS.FINANCIAL_ACCOUNT_MUTATED, aggregateType: "FINANCIAL_ACCOUNT",
    aggregateId: accountId, action: "VPBANK_BASELINE_VERIFIED", source: "FINANCE", payload: { accountId, ...evidence } });
  return evidence;
}

async function activateVpbankBaseline(accountId, payload = {}) {
  const id = Number(accountId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    const err = new Error("ID tài khoản VPBank không hợp lệ.");
    err.status = 400;
    throw err;
  }
  const balance = Number(payload.balance);
  try {
    return await withTransaction((trx) => activateVpbankBaselineInTrx(trx, id, {
      balance,
      observedAt: payload.observedAt,
      evidenceId: payload.evidenceId,
      verifiedBy: payload.verifiedBy,
      lastReference: payload.lastReference ?? null,
    }));
  } catch (error) {
    if (error.message === "INVALID_BASELINE_EVIDENCE") error.status = 400;
    else if (error.message === "INVALID_BASELINE_ACCOUNT") error.status = 404;
    else if (error.message === "BASELINE_ALREADY_ACTIVE" || error.message === "BASELINE_BALANCE_MISMATCH") error.status = 409;
    throw error;
  }
}

module.exports = {
  activateVpbankBaseline,
  activateVpbankBaselineInTrx,
  isVpbankAccountRow,
  usesVpbankNotificationBalance,
  VPBANK_APP_SOURCE,
};
