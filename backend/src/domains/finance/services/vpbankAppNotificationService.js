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
const { recordVpbankNotificationReceiptInTrx } = require("@/domains/payments/services/vpbankNotificationReceiptService");
const { isVpbankAccountRow } = require("@/domains/finance/services/vpbankBalanceSource");
const { resolveVpbankAppProductInTrx, matchesAppBankAccount, recordVpbankCreditObservationInTrx } = require("./vpbankAppProductService");
const { recordPersonalDebitTransactionInTrx } = require("./personalDebitTransactionService");

const A = COLS.FINANCIAL_ACCOUNTS;
const L = COLS.FINANCIAL_ACCOUNT_LEDGER;
const C = COLS.PERSONAL_SPENDING_CATEGORIES;
const T = COLS.PERSONAL_DEBIT_TRANSACTION_LOGS;
const M = COLS.BANK_INSTRUMENT_MAPPINGS;
const E = COLS.EMAIL_INGESTION_RECEIPTS;

const VPBANK_SOURCE = "VPBANK_APP_NOTIFICATION";
const SHOP_LEDGER_REFERENCE_TYPE = "vpbank_app_notification";
const TRANSFER_MATCH_WINDOW_MS = 10_000;

function transferWindow(occurredAt) {
  const time = new Date(occurredAt).getTime();
  return [-1, 1].map((sign) => new Date(time + sign * TRANSFER_MATCH_WINDOW_MS).toISOString());
}

async function matchManualTransferCategoryInTrx(trx, log, transfer) {
  if (log[T.CATEGORY_SOURCE] === "MANUAL") return null;
  const counterpartyKey = log[T.DIRECTION] === "OUTFLOW" ? "destinationAccountNumber" : "sourceAccountNumber";
  const counterparty = transfer[counterpartyKey];
  if (typeof counterparty !== "string" || !/^\d{4,20}$/.test(counterparty)) return null;

  const history = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS)
    .where(T.FINANCIAL_ACCOUNT_ID, log[T.FINANCIAL_ACCOUNT_ID])
    .where(T.DIRECTION, log[T.DIRECTION])
    .where(T.CATEGORY_SOURCE, "MANUAL")
    .whereIn(T.SOURCE, [VPBANK_SOURCE, "VPBANK_EMAIL_SYNC"])
    .whereIn(T.CATEGORY_ID, trx(TABLES.PERSONAL_SPENDING_CATEGORIES).where(C.IS_ACTIVE, true).select(C.ID))
    .whereRaw("?? #>> ? = ?", [T.METADATA, ["vpbankTransfer", counterpartyKey], counterparty])
    .whereRaw("(?? #>> ?) ~ '^[1-9][0-9]*$'", [T.METADATA, ["vpbankTransfer", "emailReceiptId"]])
    .distinct(T.CATEGORY_ID, trx.raw("?? #>> ? as ??", [T.METADATA, ["vpbankTransfer", "beneficiaryName"], "beneficiaryName"]));

  // Transfer emails lack a bank identifier. Never choose between conflicting matches.
  const categoryIds = new Set(history.map((row) => row[T.CATEGORY_ID]));
  const names = new Set([transfer, ...history].map((row) => normalizeText(row.beneficiaryName)).filter(Boolean));
  return categoryIds.size === 1 && names.size <= 1 ? history[0][T.CATEGORY_ID] : null;
}

async function linkPersonalVpbankTransferInTrx(trx, account, log) {
  if (!log || log[T.METADATA]?.vpbankTransfer || account[A.ACCOUNT_SCOPE] !== "PERSONAL") return;
  const accountNumber = normalizeDigits(account[A.ACCOUNT_NUMBER]);
  if (!accountNumber) return;

  const outgoing = log[T.DIRECTION] === "OUTFLOW";
  const accountKey = outgoing ? "sourceAccountNumber" : "destinationAccountNumber";
  const amountKey = outgoing ? "debitAmount" : "creditAmount";
  const logReference = log[T.BUSINESS_KEY]?.split(":REF:")[1]?.toUpperCase();
  // Transfer emails do not identify the destination bank. Require a shared
  // reference before attaching sender details to a destination-side log.
  if (!outgoing && !logReference) return;
  const receipts = await trx(TABLES.EMAIL_INGESTION_RECEIPTS)
    .where(E.PROVIDER, "VPBANK_GMAIL")
    .whereNot(E.STATUS, "REJECTED")
    .whereRaw("?? #>> ? = ?", [E.METADATA, ["vpbankTransfer", accountKey], accountNumber])
    .whereRaw("?? #>> ? = ?", [E.METADATA, ["vpbankTransfer", amountKey], String(Number(log[T.AMOUNT]))])
    .whereRaw("(?? #>> ?) BETWEEN ? AND ?", [E.METADATA, ["vpbankTransfer", "occurredAt"], ...transferWindow(log[T.OCCURRED_AT])])
    .select(E.ID, E.METADATA);
  const exactReceipts = logReference ? receipts.filter(({ metadata }) =>
    metadata.vpbankTransfer.referenceCode?.toUpperCase().split(/\s*\/\s*/).includes(logReference)) : [];
  const usableReceipts = exactReceipts.length ? exactReceipts
    : receipts.filter(({ metadata }) => outgoing && (!logReference || !metadata.vpbankTransfer.referenceCode));
  if (usableReceipts.length !== 1) return;
  const receipt = usableReceipts[0];
  const transfer = receipt[E.METADATA].vpbankTransfer;
  const matchingLogs = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS)
    .where(T.FINANCIAL_ACCOUNT_ID, account[A.ID])
    .where(T.DIRECTION, log[T.DIRECTION])
    .where(T.AMOUNT, log[T.AMOUNT])
    .whereIn(T.SOURCE, [VPBANK_SOURCE, "VPBANK_EMAIL_SYNC"])
    .whereBetween(T.OCCURRED_AT, transferWindow(transfer.occurredAt))
    .select(T.ID, T.BUSINESS_KEY);
  const references = transfer.referenceCode?.toUpperCase().split(/\s*\/\s*/) ?? [];
  const exactLogs = matchingLogs.filter((row) => references.includes(row[T.BUSINESS_KEY]?.split(":REF:")[1]?.toUpperCase()));
  const candidates = exactLogs.length ? exactLogs : matchingLogs.filter((row) => !row[T.BUSINESS_KEY]?.includes(":REF:") || !references.length);
  if (candidates.length !== 1 || candidates[0][T.ID] !== log[T.ID]) return;

  const matchedCategoryId = await matchManualTransferCategoryInTrx(trx, log, transfer);
  await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where(T.ID, log[T.ID]).update({
    [T.METADATA]: { ...log[T.METADATA], vpbankTransfer: { ...transfer, emailReceiptId: receipt[E.ID] } },
    [T.UPDATED_AT]: trx.fn.now(),
  });
  if (matchedCategoryId) {
    // Recheck at write time because a manual edit may have committed during reconciliation.
    await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where(T.ID, log[T.ID])
      .whereNot(T.CATEGORY_SOURCE, "MANUAL")
      .update({ [T.CATEGORY_ID]: matchedCategoryId, [T.CATEGORY_SOURCE]: "RULE" });
  }
  if (outgoing && transfer.sourceAccountNumber === accountNumber
      && /^\d{4,20}$/.test(String(transfer.destinationAccountNumber || ""))
      && transfer.debitAmount === transfer.creditAmount && (!transfer.currency || transfer.currency === "VND")) {
    const D = COLS.PERSONAL_DEBTS;
    const targets = await trx(TABLES.PERSONAL_DEBTS).where(D.DEBT_KIND, "OVERDRAFT")
      .whereRaw("LOWER(BTRIM(??)) = ?", [D.BANK_NAME, "vpbank"])
      .where(D.DEBT_ACCOUNT_NUMBER, transfer.destinationAccountNumber).limit(2).select(D.ID);
    const references = String(transfer.referenceCode || "").toUpperCase().split(/\s*\/\s*/)
      .filter((reference) => /^[A-Z0-9][A-Z0-9_-]{5,63}$/.test(reference));
    if (targets.length === 1 && references.length === 1) await publishEventInTrx(trx, {
      eventName: EVENTS.VPBANK_DEBT_REPAYMENT_REQUESTED, aggregateType: "PERSONAL_DEBT", aggregateId: targets[0][D.ID],
      action: "VERIFIED_TRANSFER", source: "VPBANK_EMAIL_SYNC",
      payload: { debtId: Number(targets[0][D.ID]), transactionId: Number(log[T.ID]), emailReceiptId: Number(receipt[E.ID]),
        bankReference: references[0], amount: Number(log[T.AMOUNT]) },
    });
  }
  await publishEventInTrx(trx, {
    eventName: EVENTS.FINANCE_PERSONAL_DEBIT_TRANSACTION_SYNCED,
    aggregateType: "FINANCE_PERSONAL_DEBIT",
    aggregateId: log[T.ID],
    action: "VPBANK_TRANSFER_DETAILS_LINKED",
    source: "VPBANK_EMAIL_SYNC",
    payload: { transactionId: Number(log[T.ID]), financialAccountId: Number(account[A.ID]) },
  });
}

async function reconcileVpbankTransferEmailInTrx(trx, transfer) {
  const accounts = await trx(TABLES.FINANCIAL_ACCOUNTS)
    .where(A.ACCOUNT_SCOPE, "PERSONAL").where(A.IS_ACTIVE, true).where(A.IS_DELETED, false)
    .whereIn(A.ACCOUNT_NUMBER, [transfer.sourceAccountNumber, transfer.destinationAccountNumber])
    .orderBy(A.ID).forUpdate();
  const vpbankAccounts = accounts.filter(isVpbankAccountRow);
  for (const account of vpbankAccounts) {
    if (vpbankAccounts.some((row) => row[A.ID] !== account[A.ID] && row[A.ACCOUNT_NUMBER] === account[A.ACCOUNT_NUMBER])) continue;
    const outgoing = account[A.ACCOUNT_NUMBER] === transfer.sourceAccountNumber;
    const logs = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS)
      .where(T.FINANCIAL_ACCOUNT_ID, account[A.ID])
      .where(T.DIRECTION, outgoing ? "OUTFLOW" : "INFLOW")
      .where(T.AMOUNT, outgoing ? transfer.debitAmount : transfer.creditAmount)
      .whereIn(T.SOURCE, [VPBANK_SOURCE, "VPBANK_EMAIL_SYNC"])
      .whereBetween(T.OCCURRED_AT, transferWindow(transfer.occurredAt));
    for (const log of logs) await linkPersonalVpbankTransferInTrx(trx, account, log);
  }
}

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

function parseSafeInteger(value) {
  if (typeof value === "number") return Number.isSafeInteger(value) ? value : null;
  if (typeof value !== "string" || !/^[+-]?\d+$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/**
 * Phân tích định dạng mask tài khoản VPBank (VD: "03****63", "****4963", "0378304963").
 */
function parseAccountMask(rawMask) {
  const compact = String(rawMask || "")
    .replace(/^(?:vpbank|tai khoan|tài khoản|tk)\s*[:\-]?\s*/i, "")
    .replace(/\s+/g, "")
    .replace(/[.\u2026\u2022]+/g, "**")
    .trim();

  if (!compact || /[•]/.test(compact)) return null;

  const prefixSuffix = compact.match(/^(\d{2,})[*xX]+(\d{2,})$/);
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

function matchesAccountPattern(parsedMask, accountRow, activeMappings, instrumentKind) {
  const accountDigits = normalizeDigits(accountRow[A.ACCOUNT_NUMBER]);
  const cardDigits = normalizeDigits(accountRow[A.CARD_LAST_DIGITS]);

  if (instrumentKind === "BANK_ACCOUNT") {
    return matchesAppBankAccount(accountDigits, parsedMask)
      || activeMappings.some((mapping) => matchesAppBankAccount(normalizeDigits(mapping[M.ACCOUNT_NUMBER]), parsedMask));
  }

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
    if (accountDigits.endsWith(parsedMask.suffix) || (!instrumentKind && cardDigits === parsedMask.suffix)) {
      return true;
    }
    return activeMappings.some((mapping) => {
      const cleanSuffix = String(mapping[M.MASKED_SUFFIX] || "").replace(/^\*/, "").trim();
      const mapDigits = normalizeDigits(mapping[M.ACCOUNT_NUMBER]);
      return (!instrumentKind && cleanSuffix === parsedMask.suffix) || mapDigits.endsWith(parsedMask.suffix);
    });
  }

  if (parsedMask.kind === "EXACT") {
    if (accountDigits === parsedMask.digits) return true;
    return activeMappings.some((mapping) => normalizeDigits(mapping[M.ACCOUNT_NUMBER]) === parsedMask.digits);
  }

  return false;
}

function validateAndNormalizePayload(payload = {}) {
  const instrumentKindRaw = String(payload.instrumentKind || "").trim().toUpperCase();
  const instrumentKind = instrumentKindRaw === "BANK_ACCOUNT"
    ? "BANK_ACCOUNT"
    : instrumentKindRaw === "CARD"
      ? "CARD"
      : null;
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

  const amount = parseSafeInteger(payload.amount);
  if (amount === null || amount <= 0) {
    const err = new Error("Số tiền biến động (amount) phải lớn hơn 0.");
    err.status = 400;
    throw err;
  }

  const balance = parseSafeInteger(payload.balance);
  if (balance === null) {
    const err = new Error("Số dư (balance) phải là số nguyên VND hợp lệ.");
    err.status = 400;
    throw err;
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
  const occurredAt = (typeof receivedAtRaw === "number" && Number.isSafeInteger(receivedAtRaw))
    || (typeof receivedAtRaw === "string" && receivedAtRaw.trim())
    ? new Date(receivedAtRaw)
    : null;
  if (!occurredAt || Number.isNaN(occurredAt.getTime())) {
    const err = new Error("Thời gian nhận thông báo (receivedAt) không hợp lệ.");
    err.status = 400;
    throw err;
  }

  const explicitReference = typeof payload.bankReference === "string" ? payload.bankReference.trim() : "";
  const labeledReference = content.match(/(?:^|[\s(])(?:mã\s+(?:tham\s+chiếu|giao\s+dịch)|reference(?:\s+(?:code|number))?|transaction\s+id)\s*[:#]\s*([A-Z0-9][A-Z0-9_-]{5,63})(?![A-Z0-9_-])/i)?.[1];
  const bankReference = /^[A-Z0-9][A-Z0-9_-]{5,63}$/i.test(explicitReference)
    ? explicitReference
    : labeledReference || null;

  const rawFingerprint = String(payload.fingerprint || "").trim();
  const fingerprint = /^[a-f0-9]{16,128}$/i.test(rawFingerprint)
    ? rawFingerprint.toLowerCase()
    : crypto
      .createHash("sha256")
      .update([parsedMask.raw, direction, amount, balance, occurredAt.toISOString(), content].join("|"))
      .digest("hex");

  return {
    instrumentKind,
    direction,
    amount,
    balance,
    accountMask: parsedMask.raw,
    parsedMask,
    content,
    bankReference,
    occurredAt,
    fingerprint,
    businessKey: bankReference ? `VPBANK_APP:REF:${bankReference}` : `VPBANK_APP:${fingerprint}`,
  };
}

async function resolveVpbankAccountByMaskInTrx(trx, parsedMask, instrumentKind) {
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
    matchesAccountPattern(parsedMask, row, mappingsByAccountId.get(String(row[A.ID])) || [], instrumentKind)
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
      accountLabel: account[A.LABEL] || account[A.BANK_DISPLAY_NAME],
      accountScope: account[A.ACCOUNT_SCOPE],
      ledgerId: Number(existingLedger[L.ID]),
      receiptId: existingLedger[L.RECEIPT_ID] === null ? null : Number(existingLedger[L.RECEIPT_ID]),
      balanceAfter: Number(account[A.BALANCE]),
    };
  }

  const newerAppLedger = await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER)
    .where(L.FINANCIAL_ACCOUNT_ID, accountId)
    .where(L.REFERENCE_TYPE, SHOP_LEDGER_REFERENCE_TYPE)
    .whereRaw("??->>'occurredAt' >= ?", [L.METADATA, normalized.occurredAt.toISOString()])
    .first();

  const skipBalanceUpdate = Boolean(newerAppLedger);

  const currentBalance = Number(account[A.BALANCE]) || 0;
  const signedAmount = normalized.direction === "INFLOW" ? normalized.amount : -normalized.amount;
  const expectedBalance = currentBalance + signedAmount;
  const balanceAfter = normalized.balance;
  const receiptId = Number(await recordVpbankNotificationReceiptInTrx(trx, account, normalized, {
    lateAlreadyCovered: skipBalanceUpdate,
  }));

  const updates = {
    [A.TOTAL_RECEIVED]: (Number(account[A.TOTAL_RECEIVED]) || 0) + (normalized.direction === "INFLOW" ? normalized.amount : 0),
    [A.TOTAL_WITHDRAWN]: (Number(account[A.TOTAL_WITHDRAWN]) || 0) + (normalized.direction === "OUTFLOW" ? normalized.amount : 0),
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
      [L.RECEIPT_ID]: receiptId,
      [L.DESCRIPTION]: normalized.content || `VPBank App (${normalized.accountMask})`,
      [L.METADATA]: JSON.stringify({
      source: normalized.fromEmail ? "VPBANK_EMAIL_SYNC" : VPBANK_SOURCE,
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
    accountLabel: account[A.LABEL] || account[A.BANK_DISPLAY_NAME],
    accountScope: account[A.ACCOUNT_SCOPE],
    ledgerId: Number(ledger[L.ID]),
    receiptId,
    balanceAfter: skipBalanceUpdate ? currentBalance : balanceAfter,
    lateAlreadyCovered: skipBalanceUpdate,
  };
}

async function applyVpbankBankMovementInTrx(trx, accountId, normalized) {
  const account = await trx(TABLES.FINANCIAL_ACCOUNTS)
    .where(A.ID, accountId)
    .where(A.IS_ACTIVE, true)
    .where(A.IS_DELETED, false)
    .forUpdate()
    .first();
  if (!account) {
    return {
      applied: false,
      duplicate: false,
      reason: "ACCOUNT_NOT_FOUND",
      accountMask: normalized.accountMask,
    };
  }

  const scope = String(account[A.ACCOUNT_SCOPE] || "SHOP").toUpperCase();
  const isPersonal = scope === "PERSONAL";
  const fromEmail = Boolean(normalized.fromEmail);
  const oppositeSource = fromEmail ? VPBANK_SOURCE : "VPBANK_EMAIL_SYNC";
  const observedAt = normalized.occurredAt.getTime();
  const start = new Date(observedAt - 120_000).toISOString();
  const end = new Date(observedAt + 120_000).toISOString();
  const candidates = isPersonal
    ? await trx({ log: TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS })
      .leftJoin({ ledger: TABLES.FINANCIAL_ACCOUNT_LEDGER }, `ledger.${L.ID}`, `log.${T.FINANCIAL_ACCOUNT_LEDGER_ID}`)
      .where(`log.${T.FINANCIAL_ACCOUNT_ID}`, accountId)
      .where(`log.${T.DIRECTION}`, normalized.direction)
      .where(`log.${T.AMOUNT}`, normalized.amount)
      .where(`log.${T.OBSERVED_BALANCE_AFTER}`, normalized.balance)
      .whereBetween(`log.${T.OCCURRED_AT}`, [start, end])
      .where(`log.${T.SOURCE}`, oppositeSource)
      .select(`log.${T.BUSINESS_KEY} as match_key`, `log.${T.ID} as transaction_id`, `ledger.${L.ID} as ledger_id`, `ledger.${L.RECEIPT_ID} as receipt_id`, `ledger.${L.METADATA} as match_metadata`)
    : await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER)
      .where(L.FINANCIAL_ACCOUNT_ID, accountId)
      .where(L.REFERENCE_TYPE, SHOP_LEDGER_REFERENCE_TYPE)
      .where(L.ENTRY_TYPE, normalized.direction === "INFLOW" ? "vpbank_app_in" : "vpbank_app_out")
      .where(L.AMOUNT, normalized.amount)
      .where(L.BALANCE_AFTER, normalized.balance)
      .whereRaw("(??->>'occurredAt') between ? and ?", [L.METADATA, start, end])
      .whereRaw("??->>'source' = ?", [L.METADATA, oppositeSource])
      .select(`${L.REFERENCE_ID} as match_key`, `${L.ID} as ledger_id`, `${L.RECEIPT_ID} as receipt_id`, `${L.METADATA} as match_metadata`);
  const matches = candidates.filter((candidate) => {
    const linkedKey = candidate.match_metadata?.vpbankMatchedKey;
    if (linkedKey) return linkedKey === normalized.businessKey;
    return !normalized.bankReference || !candidate.match_key.includes(":REF:") || candidate.match_key === normalized.businessKey;
  });
  if (matches.length > 1) {
    return { applied: false, duplicate: false, reason: "AMBIGUOUS_TRANSACTION", accountMask: normalized.accountMask };
  }
  if (matches.length === 1) {
    const match = matches[0];
    if (match.ledger_id && !match.match_metadata?.vpbankMatchedKey) {
      await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).where(L.ID, match.ledger_id).update({
        [L.METADATA]: JSON.stringify({ ...match.match_metadata, vpbankMatchedKey: normalized.businessKey }),
      });
    }
    if (isPersonal && match.transaction_id) {
      const log = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where(T.ID, match.transaction_id).first();
      await linkPersonalVpbankTransferInTrx(trx, account, log);
    }
    return {
      applied: true,
      duplicate: true,
      financialAccountId: accountId,
      accountLabel: account[A.LABEL],
      accountScope: scope,
      transactionId: match.transaction_id ?? null,
      ledgerId: match.ledger_id ?? null,
      receiptId: isPersonal ? null : match.receipt_id,
      balanceAfter: Number(account[A.BALANCE]),
    };
  }
  if (scope !== "PERSONAL") {
    return applyShopAccountNotificationInTrx(trx, account, normalized);
  }

  const existingPersonalLog = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS)
    .where(T.FINANCIAL_ACCOUNT_ID, accountId)
    .where(T.BUSINESS_KEY, normalized.businessKey)
    .first();
  if (existingPersonalLog) {
    await linkPersonalVpbankTransferInTrx(trx, account, existingPersonalLog);
    return {
      applied: true,
      duplicate: true,
      financialAccountId: accountId,
      accountLabel: account[A.LABEL],
      accountScope: scope,
      transactionId: Number(existingPersonalLog[T.ID]),
      receiptId: null,
      balanceAfter: Number(account[A.BALANCE]),
    };
  }

  const newerLog = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS)
    .where(T.FINANCIAL_ACCOUNT_ID, accountId)
    .where(T.OCCURRED_AT, ">=", normalized.occurredAt)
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
    source: fromEmail ? "VPBANK_EMAIL_SYNC" : VPBANK_SOURCE,
    instrumentMask: `VPBank ${normalized.accountMask}`,
    note: `VPBank App (${normalized.accountMask})`,
  }, { vpbankEmailFallback: fromEmail });
  if (result.transaction?.id) {
    const log = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where(T.ID, result.transaction.id).first();
    await linkPersonalVpbankTransferInTrx(trx, account, log);
  }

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
    receiptId: null,
    balanceAfter: updatedAccount ? Number(updatedAccount[A.BALANCE]) : normalized.balance,
    lateAlreadyCovered: Boolean(newerLog),
  };
}

async function processVpbankAppNotification(payload = {}) {
  const normalized = validateAndNormalizePayload(payload);

  return withTransaction(async (trx) => {
    const product = await resolveVpbankAppProductInTrx(trx, normalized);
    const bankMatch = normalized.instrumentKind === "BANK_ACCOUNT"
      ? await resolveVpbankAccountByMaskInTrx(trx, normalized.parsedMask, normalized.instrumentKind)
      : null;
    if (bankMatch?.reason === "AMBIGUOUS_ACCOUNT"
      || (bankMatch?.account && (product.target === "OVERDRAFT" || product.status === "MISSING_CREDIT_ACCOUNT"
        || (product.target === "PERSONAL_BANK_ACCOUNT"
          && String(bankMatch.account[A.ID]) !== String(product.mapping[M.LINKED_FINANCIAL_ACCOUNT_ID]))))) {
      return { applied: false, duplicate: false, reason: "AMBIGUOUS_ACCOUNT", accountMask: normalized.accountMask };
    }
    if (product.status === "AMBIGUOUS" || product.status === "INVALID_TARGET") {
      return {
        applied: false,
        duplicate: false,
        reason: product.status === "AMBIGUOUS" ? "AMBIGUOUS_ACCOUNT" : "INVALID_PRODUCT_TARGET",
        accountMask: normalized.accountMask,
      };
    }
    if (product.target === "CREDIT_CARD" || product.target === "OVERDRAFT") {
      const legacy = !normalized.instrumentKind && await resolveVpbankAccountByMaskInTrx(trx, normalized.parsedMask);
      if (legacy && (legacy.reason === "AMBIGUOUS_ACCOUNT" || legacy.account)) {
        return {
          applied: false,
          duplicate: false,
          reason: "AMBIGUOUS_ACCOUNT",
          accountMask: normalized.accountMask,
        };
      }
      return recordVpbankCreditObservationInTrx(trx, product, normalized);
    }
    const { account: matchedAccount, reason } = product.status === "RESOLVED"
      ? { account: { [A.ID]: product.mapping[M.LINKED_FINANCIAL_ACCOUNT_ID] }, reason: null }
      : normalized.instrumentKind === "CARD"
        ? { account: null, reason: "ACCOUNT_NOT_FOUND" }
        : bankMatch ?? await resolveVpbankAccountByMaskInTrx(trx, normalized.parsedMask, normalized.instrumentKind);
    if (!matchedAccount) {
      return {
        applied: false,
        duplicate: false,
        reason,
        accountMask: normalized.accountMask,
      };
    }

    return applyVpbankBankMovementInTrx(trx, Number(matchedAccount[A.ID]), normalized);
  });
}

module.exports = {
  applyVpbankBankMovementInTrx,
  parseAccountMask,
  processVpbankAppNotification,
  reconcileVpbankTransferEmailInTrx,
  validateAndNormalizePayload,
};
