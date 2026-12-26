const { db, withTransaction, TABLES, COLS } = require("@/db");
const { isVpbankAccountRow } = require("./vpbankBalanceSource");

const M = COLS.BANK_INSTRUMENT_MAPPINGS;
const A = COLS.FINANCIAL_ACCOUNTS;
const C = COLS.CREDIT_ACCOUNTS;

function invalid(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

async function resolveTarget(connection, { targetKind, targetId }, lock = false) {
  if (!/^[1-9]\d{0,17}$/.test(targetId)) throw invalid("Invalid VPBank profile ID");
  if (targetKind === "PERSONAL_BANK_ACCOUNT") {
    const query = connection(TABLES.FINANCIAL_ACCOUNTS).where({
      [A.ID]: targetId,
      [A.ACCOUNT_TYPE]: "bank",
      [A.IS_ACTIVE]: true,
      [A.IS_DELETED]: false,
    });
    const row = await (lock ? query.forUpdate() : query).first();
    if (!row || !isVpbankAccountRow(row)) throw invalid("VPBank bank account not found", 404);
    return { column: M.LINKED_FINANCIAL_ACCOUNT_ID, id: row[A.ID], cardKind: "DEBIT_CARD", accountRow: row };
  }
  if (!["CREDIT_CARD", "OVERDRAFT"].includes(targetKind)) throw invalid("Invalid VPBank profile type");
  const query = connection(TABLES.CREDIT_ACCOUNTS)
    .where((qb) => {
      qb.where(C.PERSONAL_DEBT_ID, targetId)
        .orWhere(C.PERSONAL_ASSET_ID, targetId);
    })
    .where({
      [C.PRODUCT_KIND]: targetKind,
      [C.STATUS]: "ACTIVE",
    });
  const row = await (lock ? query.forUpdate() : query).first();
  if (!row) throw invalid("VPBank credit profile not found", 404);
  const asset = COLS.PERSONAL_DEBTS;
  const profile = await connection(TABLES.PERSONAL_DEBTS).where(asset.ID, targetId).first(asset.BANK_NAME);
  if (![row[C.BANK_NAME], profile?.[asset.BANK_NAME]].some((bank) => /\bvp\s*bank\b/i.test(bank || ""))) {
    throw invalid("VPBank credit profile not found", 404);
  }
  return { column: M.LINKED_CREDIT_ACCOUNT_ID, id: row[C.ID], cardKind: "CREDIT_CARD" };
}

function activeMappings(connection, target) {
  return connection(TABLES.BANK_INSTRUMENT_MAPPINGS).where({
    [M.PROVIDER]: "VPBANK",
    [M.STATUS]: "ACTIVE",
    [target.column]: target.id,
  });
}

async function readInstrumentConfig(params) {
  const target = await resolveTarget(db, params);
  const rows = await activeMappings(db, target).orderBy(M.ID, "desc");
  const accounts = rows.filter((row) => row[M.ACCOUNT_NUMBER]);
  const cards = rows.filter((row) => row[M.INSTRUMENT_KIND] === target.cardKind && row[M.MASKED_SUFFIX]);
  if (accounts.length > 1 || cards.length > 1) throw invalid("Multiple active VPBank identifiers require review", 409);
  const storedCard = cards[0]?.[M.MASKED_SUFFIX] || null;
  const baseResult = {
    accountNumber: accounts[0]?.[M.ACCOUNT_NUMBER] || null,
    cardNumber: /^\d{4}$/.test(storedCard || "") ? `*${storedCard}` : storedCard,
  };
  if (params.targetKind === "PERSONAL_BANK_ACCOUNT" && target.accountRow) {
    baseResult.currentBalance = Number(target.accountRow[A.BALANCE]);
    baseResult.accountScope = target.accountRow[A.ACCOUNT_SCOPE];
    baseResult.baseline = target.accountRow[A.BANK_MOVEMENT_CUTOVER_AT]
      ? {
          ...(target.accountRow[A.BANK_MOVEMENT_BASELINE] || {}),
          cutoverAt: new Date(target.accountRow[A.BANK_MOVEMENT_CUTOVER_AT]).toISOString(),
        }
      : null;
  }
  return baseResult;
}

async function updateInstrumentConfig(params, body = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid("Invalid VPBank configuration");
  if ([body.accountNumber, body.cardNumber].some((value) => value != null && typeof value !== "string")) {
    throw invalid("VPBank identifiers must be strings");
  }
  const accountNumber = body.accountNumber?.replace(/\s+/g, "") || null;
  const cardInput = body.cardNumber?.replace(/\s+/g, "").replace(/[*xX.…•]+/g, "*") || null;
  const cardNumber = /^\d{4}$/.test(cardInput || "") ? `*${cardInput}`
    : /^\d{12,19}$/.test(cardInput || "") ? `${cardInput.slice(0, 6)}*${cardInput.slice(-4)}`
      : cardInput;
  if ((!accountNumber && !cardNumber)
    || (accountNumber && !/^\d{4,20}$/.test(accountNumber))
    || (cardNumber && !/^(?:\d{12,19}|(?:\d{2,8})?\*\d{4})$/.test(cardNumber))) {
    throw invalid("Supply a full account number or a full or masked card number");
  }
  try {
    await withTransaction(async (trx) => {
      const target = await resolveTarget(trx, params, true);
      const rows = await activeMappings(trx, target).forUpdate();
      const identifiers = [
        ...(accountNumber ? [{ [M.INSTRUMENT_KIND]: "BANK_ACCOUNT", [M.ACCOUNT_NUMBER]: accountNumber }] : []),
        ...(cardNumber ? [{ [M.INSTRUMENT_KIND]: target.cardKind, [M.MASKED_SUFFIX]: cardNumber }] : []),
      ];
      const keep = new Set();
      for (const identifier of identifiers) {
        const existing = rows.find((row) => Object.entries(identifier).every(([column, value]) => row[column] === value));
        if (existing) keep.add(existing[M.ID]);
      }
      const replaced = rows.filter((row) => !keep.has(row[M.ID])).map((row) => row[M.ID]);
      if (replaced.length) {
        await trx(TABLES.BANK_INSTRUMENT_MAPPINGS).whereIn(M.ID, replaced)
          .update({ [M.STATUS]: "INACTIVE", [M.EFFECTIVE_TO]: trx.fn.now(), [M.UPDATED_AT]: trx.fn.now() });
      }
      const inserts = identifiers.filter((identifier) => !rows.some((row) =>
        keep.has(row[M.ID]) && Object.entries(identifier).every(([column, value]) => row[column] === value)));
      if (inserts.length) {
        await trx(TABLES.BANK_INSTRUMENT_MAPPINGS).insert(inserts.map((identifier) => ({
          ...identifier, [M.PROVIDER]: "VPBANK", [target.column]: target.id,
        })));
      }
    });
  } catch (error) {
    if (error.code === "23505") throw invalid("VPBank identifier is already linked to another profile", 409);
    throw error;
  }
  return { accountNumber, cardNumber };
}

module.exports = { readInstrumentConfig, updateInstrumentConfig };
