/**
 * VPBank App Notification Service
 *
 * Tiếp nhận biến động số dư VPBank NEO từ ứng dụng Android,
 * đối chiếu đúng tài khoản trong finance.financial_accounts (theo accountMask),
 * cập nhật số dư thực tế theo chuẩn ACID và phát Domain Event.
 */

const crypto = require("crypto");
const { TABLES, COLS, withTransaction } = require("@/db");
const { EVENTS, publishEventInTrx } = require("@/events");
const { recordPersonalDebitTransactionInTrx } = require("./personalDebitTransactionService");

const A = COLS.FINANCIAL_ACCOUNTS;
const L = COLS.FINANCIAL_ACCOUNT_LEDGER;
const C = COLS.PERSONAL_SPENDING_CATEGORIES;
const T = COLS.PERSONAL_DEBIT_TRANSACTION_LOGS;
const M = COLS.BANK_INSTRUMENT_MAPPINGS;

const VPBANK_SOURCE = "VPBANK_APP_NOTIFICATION";
const SHOP_LEDGER_REFERENCE_TYPE = "vpbank_app_notification";

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0111/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeDigits(value) {
  return String(value || "").replace(/\D/g, "");
}

function isVpbankAccountRow(row) {
  const shortCode = String(row[A.BANK_SHORT_CODE] || "").trim().toUpperCase();
  const bin = String(row[A.BANK_BIN] || "").trim();
  const display = normalizeText(row[A.BANK_DISPLAY_NAME]);
  const label = normalizeText(row[A.LABEL]);
  return (
    shortCode === "VPB"
    || shortCode === "VPBANK"
    || bin === "970432"
    || display.includes("vpbank")
    || display.includes("vp bank")
    || display.includes("viet nam thinh vuong")
    || label.includes("vpbank")
    || label.includes("vp bank")
  );
}

/**
 * Phân tích định dạng mask tài khoản VPBank (VD: "03****63", "****4963", "0378304963").
 */
function parseAccountMask(rawMask) {
  const compact = String(rawMask || "")
    .replace(/^(?:vpbank|tai khoan|tài khoản|tk)\s*[:\-]?\s*/i, "")
    .replace(/\s+/g, "")
    .trim();

  if (!compact || /[•]/.test(compact)) return null;

  const prefixSuffix = compact.match(/^(\d{2,})[*xX]{2,}(\d{2,})$/);
  if (prefixSuffix) {
    return { kind: "PREFIX_SUFFIX", prefix: prefixSuffix[1], suffix: prefixSuffix[2], raw: compact };
  }

  const suffixOnly = compact.match(/^[*xX]+(\d{3,})$/);
  if (suffixOnly) {
    return { kind: "SUFFIX", suffix: suffixOnly[1], raw: compact };
  }

  const exactDigits = compact.match(/^(\d{4,20})$/);
  if (exactDigits) {
    return { kind: "EXACT", digits: exactDigits[1], raw: compact };
  }

  return null;
}

function matchesAccountPattern(parsedMask, accountRow, activeMappings) {
  const accountDigits = normalizeDigits(accountRow[A.ACCOUNT_NUMBER]);
  const cardDigits = normalizeDigits(accountRow[A.CARD_LAST_DIGITS]);

  if (parsedMask.kind === "PREFIX_SUFFIX") {
    const minLen = parsedMask.prefix.length + parsedMask.suffix.length;
    if (accountDigits.length >= minLen
      && accountDigits.startsWith(parsedMask.prefix)
      && accountDigits.endsWith(parsedMask.suffix)) {
      return true;
    }
    return activeMappings.some((mapping) => {
      const mapDigits = normalizeDigits(mapping[M.ACCOUNT_NUMBER]);
      return mapDigits.length >= minLen
        && mapDigits.startsWith(parsedMask.prefix)
        && mapDigits.endsWith(parsedMask.suffix);
    });
  }

  if (parsedMask.kind === "SUFFIX") {
    if (accountDigits.endsWith(parsedMask.suffix) || cardDigits === parsedMask.suffix) {
      return true;
    }
    return activeMappings.some((mapping) => {
      const cleanSuffix = String(mapping[M.MASKED_SUFFIX] || "").replace(/^\*/, "").trim();
      const mapDigits = normalizeDigits(mapping[M.ACCOUNT_NUMBER]);
      return cleanSuffix === parsedMask.suffix || mapDigits.endsWith(parsedMask.suffix);
    });
  }

  if (parsedMask.kind === "EXACT") {
    if (accountDigits === parsedMask.digits) return true;
    return activeMappings.some((mapping) => normalizeDigits(mapping[M.ACCOUNT_NUMBER]) === parsedMask.digits);
  }

  return false;
}

function validateAndNormalizePayload(payload = {}) {
  const directionRaw = String(payload.direction || "").trim().toLowerCase();
  const direction = directionRaw === "in" || directionRaw === "inflow"
    ? "INFLOW"
    : directionRaw === "out" || directionRaw === "outflow"
      ? "OUTFLOW"
      : null;
  if (!direction) {
    const err = new Error("Chiều biến động (direction) phải là 'in' hoặc 'out'.");
    err.status = 400;
    throw err;
  }

  const amount = Math.round(Number(payload.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    const err = new Error("Số tiền biến động (amount) phải lớn hơn 0.");
    err.status = 400;
    throw err;
  }

  let balance = null;
  if (payload.balance !== undefined && payload.balance !== null && payload.balance !== "") {
    const parsedBalance = Math.round(Number(payload.balance));
    if (!Number.isFinite(parsedBalance)) {
      const err = new Error("Số dư (balance) không hợp lệ.");
      err.status = 400;
      throw err;
    }
    balance = parsedBalance;
  }

  const accountMaskRaw = String(payload.accountMask || "").trim();
  const parsedMask = parseAccountMask(accountMaskRaw);
  if (!parsedMask) {
    const err = new Error("Thiếu hoặc sai định dạng accountMask để phân biệt tài khoản VPBank.");
    err.status = 400;
    throw err;
  }

  const content = String(payload.content || "").replace(/\s+/g, " ").trim().slice(0, 500);
  const receivedAtRaw = payload.receivedAt ?? payload.occurredAt;
  const occurredAt = receivedAtRaw !== undefined && receivedAtRaw !== null && receivedAtRaw !== ""
    ? new Date(receivedAtRaw)
    : new Date();
  if (Number.isNaN(occurredAt.getTime())) {
    const err = new Error("Thời gian nhận thông báo (receivedAt) không hợp lệ.");
    err.status = 400;
    throw err;
  }

  const rawFingerprint = String(payload.fingerprint || "").trim();
  const fingerprint = /^[a-f0-9]{16,128}$/i.test(rawFingerprint)
    ? rawFingerprint.toLowerCase()
    : crypto
      .createHash("sha256")
      .update([parsedMask.raw, direction, amount, balance ?? "", occurredAt.toISOString(), content].join("|"))
      .digest("hex");

  return {
    direction,
    amount,
    balance,
    accountMask: parsedMask.raw,
    parsedMask,
    content,
    occurredAt,
    fingerprint,
    businessKey: `VPBANK_APP:${fingerprint}`,
  };
}

async function resolveVpbankAccountByMaskInTrx(trx, parsedMask) {
  const bankAccounts = await trx(TABLES.FINANCIAL_ACCOUNTS)
    .where(A.ACCOUNT_TYPE, "bank")
    .where(A.IS_ACTIVE, true)
    .where(A.IS_DELETED, false)
    .select("*");

  const vpbankAccounts = bankAccounts.filter(isVpbankAccountRow);
  if (vpbankAccounts.length === 0) {
    return { account: null, reason: "ACCOUNT_NOT_FOUND" };
  }

  const accountIds = vpbankAccounts.map((row) => row[A.ID]);
  const mappings = await trx(TABLES.BANK_INSTRUMENT_MAPPINGS)
    .where(M.PROVIDER, "VPBANK")
    .where(M.STATUS, "ACTIVE")
    .whereIn(M.LINKED_FINANCIAL_ACCOUNT_ID, accountIds)
    .select("*");

  const mappingsByAccountId = new Map();
  for (const mapping of mappings) {
    const key = String(mapping[M.LINKED_FINANCIAL_ACCOUNT_ID]);
    if (!mappingsByAccountId.has(key)) mappingsByAccountId.set(key, []);
    mappingsByAccountId.get(key).push(mapping);
  }

  const matched = vpbankAccounts.filter((row) =>
    matchesAccountPattern(parsedMask, row, mappingsByAccountId.get(String(row[A.ID])) || [])
  );

  if (matched.length === 0) return { account: null, reason: "ACCOUNT_NOT_FOUND" };
  if (matched.length > 1) return { account: null, reason: "AMBIGUOUS_ACCOUNT" };
  return { account: matched[0], reason: null };
}

async function matchSpendingCategoryInTrx(trx, content) {
  const normalizedContent = normalizeText(content);
  if (!normalizedContent) return { categoryId: null, categorySource: "UNCLASSIFIED" };

  const categories = await trx(TABLES.PERSONAL_SPENDING_CATEGORIES)
    .where(C.IS_ACTIVE, true)
    .orderBy(C.SORT_ORDER, "asc")
    .orderBy(C.ID, "asc")
    .select(C.ID, C.KEYWORDS);

  for (const category of categories) {
    const keywords = Array.isArray(category[C.KEYWORDS]) ? category[C.KEYWORDS] : [];
    const hit = keywords.some((kw) => {
      const normalizedKw = normalizeText(kw);
      return normalizedKw && normalizedContent.includes(normalizedKw);
    });
    if (hit) {
      return { categoryId: Number(category[C.ID]), categorySource: "RULE" };
    }
  }
  return { categoryId: null, categorySource: "UNCLASSIFIED" };
}

async function applyShopAccountNotificationInTrx(trx, account, normalized) {
  const accountId = Number(account[A.ID]);
  const locked = await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, accountId).forUpdate().first();

  const existingLedger = await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER)
    .where(L.FINANCIAL_ACCOUNT_ID, accountId)
    .where(L.REFERENCE_TYPE, SHOP_LEDGER_REFERENCE_TYPE)
    .where(L.REFERENCE_ID, normalized.businessKey)
    .first();

  if (existingLedger) {
    return {
      applied: true,
      duplicate: true,
      financialAccountId: accountId,
      accountLabel: locked[A.LABEL] || locked[A.BANK_DISPLAY_NAME],
      accountScope: locked[A.ACCOUNT_SCOPE],
      ledgerId: Number(existingLedger[L.ID]),
      balanceAfter: Number(locked[A.BALANCE]),
    };
  }

  const latestAppLedger = await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER)
    .where(L.FINANCIAL_ACCOUNT_ID, accountId)
    .where(L.REFERENCE_TYPE, SHOP_LEDGER_REFERENCE_TYPE)
    .orderBy(L.ID, "desc")
    .first();

  const latestOccurredAt = latestAppLedger?.[L.METADATA]?.occurredAt
    ? new Date(latestAppLedger[L.METADATA].occurredAt)
    : null;
  const skipBalanceUpdate = Boolean(
    latestOccurredAt && !Number.isNaN(latestOccurredAt.getTime()) && latestOccurredAt > normalized.occurredAt
  );

  const currentBalance = Number(locked[A.BALANCE]) || 0;
  const signedAmount = normalized.direction === "INFLOW" ? normalized.amount : -normalized.amount;
  const expectedBalance = currentBalance + signedAmount;
  const hasObservedBalance = normalized.balance !== null;
  const balanceAfter = hasObservedBalance ? normalized.balance : expectedBalance;

  const updates = {
    [A.TOTAL_RECEIVED]: (Number(locked[A.TOTAL_RECEIVED]) || 0) + (normalized.direction === "INFLOW" ? normalized.amount : 0),
    [A.TOTAL_WITHDRAWN]: (Number(locked[A.TOTAL_WITHDRAWN]) || 0) + (normalized.direction === "OUTFLOW" ? normalized.amount : 0),
    [A.UPDATED_AT]: trx.fn.now(),
  };
  if (!skipBalanceUpdate) {
    updates[A.BALANCE] = balanceAfter;
  }
  await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, accountId).update(updates);

  const [ledger] = await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER)
    .insert({
      [L.FINANCIAL_ACCOUNT_ID]: accountId,
      [L.AMOUNT]: normalized.amount,
      [L.BALANCE_AFTER]: balanceAfter,
      [L.ENTRY_TYPE]: normalized.direction === "INFLOW" ? "vpbank_app_in" : "vpbank_app_out",
      [L.REFERENCE_TYPE]: SHOP_LEDGER_REFERENCE_TYPE,
      [L.REFERENCE_ID]: normalized.businessKey,
      [L.DESCRIPTION]: normalized.content || `VPBank App (${normalized.accountMask})`,
      [L.METADATA]: JSON.stringify({
        source: VPBANK_SOURCE,
        accountMask: normalized.accountMask,
        occurredAt: normalized.occurredAt.toISOString(),
        signedAmount,
        expectedBalanceAfter: expectedBalance,
        observedBalanceAfter: normalized.balance,
        lateAlreadyCovered: skipBalanceUpdate,
      }),
    })
    .returning("*");

  await publishEventInTrx(trx, {
    eventName: EVENTS.FINANCIAL_ACCOUNT_MUTATED,
    aggregateType: "FINANCIAL_ACCOUNT",
    aggregateId: accountId,
    action: "VPBANK_APP_SYNC",
    beforeState: { balance: currentBalance },
    afterState: { balance: skipBalanceUpdate ? currentBalance : balanceAfter },
    source: VPBANK_SOURCE,
    payload: {
      accountType: "bank",
      accountId,
      accountMask: normalized.accountMask,
      direction: normalized.direction,
      amount: normalized.amount,
      balanceAfter: skipBalanceUpdate ? currentBalance : balanceAfter,
    },
  });

  return {
    applied: true,
    duplicate: false,
    financialAccountId: accountId,
    accountLabel: locked[A.LABEL] || locked[A.BANK_DISPLAY_NAME],
    accountScope: locked[A.ACCOUNT_SCOPE],
    ledgerId: Number(ledger[L.ID]),
    balanceAfter: skipBalanceUpdate ? currentBalance : balanceAfter,
    lateAlreadyCovered: skipBalanceUpdate,
  };
}

async function processVpbankAppNotification(payload = {}) {
  const normalized = validateAndNormalizePayload(payload);

  return withTransaction(async (trx) => {
    const { account, reason } = await resolveVpbankAccountByMaskInTrx(trx, normalized.parsedMask);
    if (!account) {
      return {
        applied: false,
        duplicate: false,
        reason,
        accountMask: normalized.accountMask,
      };
    }

    const scope = String(account[A.ACCOUNT_SCOPE] || "SHOP").toUpperCase();
    if (scope !== "PERSONAL") {
      return applyShopAccountNotificationInTrx(trx, account, normalized);
    }

    const accountId = Number(account[A.ID]);
    const newerLog = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS)
      .where(T.FINANCIAL_ACCOUNT_ID, accountId)
      .where(T.OCCURRED_AT, ">", normalized.occurredAt)
      .first(T.ID);

    const { categoryId, categorySource } = await matchSpendingCategoryInTrx(trx, normalized.content);
    const merchant = normalized.content || "Biến động VPBank App";
    const result = await recordPersonalDebitTransactionInTrx(trx, {
      financialAccountId: accountId,
      direction: normalized.direction,
      amount: normalized.amount,
      merchantNormalized: merchant,
      categoryId,
      categorySource,
      occurredAt: normalized.occurredAt.toISOString(),
      observedBalanceAfter: normalized.balance,
      allowNegativeObservedBalance: true,
      skipAccountBalanceUpdate: Boolean(newerLog),
      businessKey: normalized.businessKey,
      source: VPBANK_SOURCE,
      instrumentMask: `VPBank ${normalized.accountMask}`,
      note: `VPBank App (${normalized.accountMask})`,
    });

    if (!result.alreadyProcessed && !newerLog) {
      await publishEventInTrx(trx, {
        eventName: EVENTS.FINANCIAL_ACCOUNT_MUTATED,
        aggregateType: "FINANCIAL_ACCOUNT",
        aggregateId: accountId,
        action: "VPBANK_APP_SYNC",
        source: VPBANK_SOURCE,
        payload: {
          accountType: "bank",
          accountId,
          accountMask: normalized.accountMask,
          direction: normalized.direction,
          amount: normalized.amount,
          balanceAfter: normalized.balance ?? result.transaction?.observedBalanceAfter ?? null,
        },
      });
    }

    const updatedAccount = await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, accountId).first(A.BALANCE, A.LABEL);
    return {
      applied: true,
      duplicate: Boolean(result.alreadyProcessed),
      financialAccountId: accountId,
      accountLabel: updatedAccount?.[A.LABEL] || account[A.LABEL],
      accountScope: scope,
      transactionId: result.transaction?.id || null,
      balanceAfter: updatedAccount ? Number(updatedAccount[A.BALANCE]) : normalized.balance,
      lateAlreadyCovered: Boolean(newerLog),
    };
  });
}

module.exports = {
  parseAccountMask,
  processVpbankAppNotification,
  validateAndNormalizePayload,
};
