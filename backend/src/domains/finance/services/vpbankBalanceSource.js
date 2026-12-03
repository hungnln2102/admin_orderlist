const { TABLES, COLS } = require("@/db");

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
  return Boolean(await trx(TABLES.BANK_INSTRUMENT_MAPPINGS)
    .where(M.LINKED_FINANCIAL_ACCOUNT_ID, account[A.ID])
    .where(M.PROVIDER, "VPBANK")
    .where(M.STATUS, "ACTIVE")
    .first(M.ID));
}

module.exports = { isVpbankAccountRow, usesVpbankNotificationBalance, VPBANK_APP_SOURCE };
