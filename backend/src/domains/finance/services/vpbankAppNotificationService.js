/**
 * VPBank App Notification Service
 *
 * Tiếp nhận biến động số dư VPBank NEO từ ứng dụng Android,
 * đối chiếu đúng tài khoản trong finance.financial_accounts (theo accountMask),
 * ghi biến động và lưu số dư quan sát để đối chiếu.
 */

const crypto = require("crypto");
const { TABLES, COLS, withTransaction } = require("@/db");
const { EVENTS, publishEventInTrx } = require("@/events");
const { recordVpbankNotificationReceiptInTrx } = require("@/domains/payments/services/vpbankNotificationReceiptService");
const { isVpbankAccountRow, usesVpbankNotificationBalance } = require("@/domains/finance/services/vpbankBalanceSource");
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
    .whereIn(T.SOURCE, [VPBANK_SOURCE, "VPBANK_EMAIL_SYNC", "SEPAY"])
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
  const logReference = log[T.METADATA]?.bankReference || log[T.BUSINESS_KEY]?.split(":REF:")[1]?.toUpperCase();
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
    .whereIn(T.SOURCE, [VPBANK_SOURCE, "VPBANK_EMAIL_SYNC", "SEPAY"])
    .whereBetween(T.OCCURRED_AT, transferWindow(transfer.occurredAt))
    .select(T.ID, T.BUSINESS_KEY, T.METADATA);
  const references = transfer.referenceCode?.toUpperCase().split(/\s*\/\s*/) ?? [];
  const exactLogs = matchingLogs.filter((row) => references.includes(row[T.METADATA]?.bankReference || row[T.BUSINESS_KEY]?.split(":REF:")[1]?.toUpperCase()));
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

async function reconcileVpbankTransferEmailInTrx(trx, transfer, { destinationOnly = false } = {}) {
  const accounts = await trx(TABLES.FINANCIAL_ACCOUNTS)
    .where(A.ACCOUNT_SCOPE, "PERSONAL").where(A.IS_ACTIVE, true).where(A.IS_DELETED, false)
    .where(A.ACCOUNT_TYPE, "bank")
    .whereIn(A.ACCOUNT_NUMBER, destinationOnly ? [transfer.destinationAccountNumber] : [transfer.sourceAccountNumber, transfer.destinationAccountNumber])
    .orderBy(A.ID).forUpdate();
  const vpbankAccounts = accounts.filter(isVpbankAccountRow);
  for (const account of vpbankAccounts) {
    if (vpbankAccounts.some((row) => row[A.ID] !== account[A.ID] && row[A.ACCOUNT_NUMBER] === account[A.ACCOUNT_NUMBER])) continue;
    const outgoing = account[A.ACCOUNT_NUMBER] === transfer.sourceAccountNumber;
    const logs = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS)
      .where(T.FINANCIAL_ACCOUNT_ID, account[A.ID])
      .where(T.DIRECTION, outgoing ? "OUTFLOW" : "INFLOW")
      .where(T.AMOUNT, outgoing ? transfer.debitAmount : transfer.creditAmount)
      .whereIn(T.SOURCE, [VPBANK_SOURCE, "VPBANK_EMAIL_SYNC", "SEPAY"])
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

function validateAndNormalizePayload(payload = {}, { optionalBalance = false } = {}) {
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
  if (balance === null && !(optionalBalance && payload.balance == null)) {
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
  const occurredAt = receivedAtRaw instanceof Date ? receivedAtRaw : (typeof receivedAtRaw === "number" && Number.isSafeInteger(receivedAtRaw))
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

async function applyVpbankBankMovementInTrx(trx, accountId, normalized) {
  const account = await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, accountId)
    .where(A.ACCOUNT_TYPE, "bank").where(A.IS_ACTIVE, true).where(A.IS_DELETED, false).forUpdate().first();
  const reject = (reason, financialAccountId = null) => ({
    applied: false, duplicate: false, reason, accountMask: normalized.accountMask, financialAccountId,
  });
  if (!account || !await usesVpbankNotificationBalance(trx, account)) return reject("ACCOUNT_NOT_FOUND");
  const scope = account[A.ACCOUNT_SCOPE];
  if (!["SHOP", "PERSONAL"].includes(scope)) return reject("INVALID_ACCOUNT_SCOPE");
  const source = normalized.source || (normalized.fromEmail ? "VPBANK_EMAIL_SYNC" : VPBANK_SOURCE);
  const primary = normalized.direction === "INFLOW" ? "SEPAY" : "VPBANK_EMAIL_SYNC";
  if (source !== VPBANK_SOURCE && source !== primary) return reject("SECONDARY_SOURCE");
  const occurredAt = new Date(normalized.occurredAt);
  if (!Number.isFinite(occurredAt.getTime()) || !Number.isSafeInteger(normalized.amount) || normalized.amount <= 0
      || !["INFLOW", "OUTFLOW"].includes(normalized.direction) || !normalized.businessKey) return reject("INVALID_MOVEMENT");
  if (!account[A.BANK_MOVEMENT_CUTOVER_AT] || !Number.isSafeInteger(account[A.BANK_MOVEMENT_BASELINE]?.balance)) {
    const currentBalance = Math.round(Number(account[A.BALANCE]));
    if (source !== VPBANK_SOURCE || !Number.isSafeInteger(normalized.balance) || !Number.isSafeInteger(currentBalance)) {
      return reject("BASELINE_REQUIRED", accountId);
    }
    const cutoverAt = new Date(occurredAt.getTime() - 1);
    const baseline = {
      balance: currentBalance,
      observedAt: cutoverAt.toISOString(),
      evidenceId: normalized.businessKey,
      verifiedBy: "AUTO_VPBANK_APP",
      lastReference: normalized.bankReference ?? null,
    };
    await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, accountId).update({
      [A.BANK_MOVEMENT_CUTOVER_AT]: cutoverAt,
      [A.BANK_MOVEMENT_BASELINE]: baseline,
    });
    account[A.BANK_MOVEMENT_CUTOVER_AT] = cutoverAt;
    account[A.BANK_MOVEMENT_BASELINE] = baseline;
    await publishEventInTrx(trx, {
      eventName: EVENTS.FINANCIAL_ACCOUNT_MUTATED,
      aggregateType: "FINANCIAL_ACCOUNT",
      aggregateId: accountId,
      action: "VPBANK_BASELINE_VERIFIED",
      source: VPBANK_SOURCE,
      payload: { accountId, ...baseline },
    });
  }
  if (occurredAt <= new Date(account[A.BANK_MOVEMENT_CUTOVER_AT])) return reject("BEFORE_CUTOVER_REVIEW", accountId);
  const { findMovement, reconcileMovement, movementEvidence } = require("./vpbankBankMovementEvidence");
  const evidence = movementEvidence(normalized, source, occurredAt);
  const { ledger, reason } = await findMovement(trx, accountId, evidence);
  if (reason) return reject(reason);
  const current = Number(account[A.BALANCE]);
  const signedAmount = normalized.direction === "INFLOW" ? normalized.amount : -normalized.amount;
  let transactionId = null;
  let receiptId = null;
  let ledgerRow = ledger;
  if (ledger) {
    receiptId = ledger[L.RECEIPT_ID] ?? null;
    if (scope === "PERSONAL") transactionId = Number(ledger[L.REFERENCE_ID]);
  } else if (scope === "PERSONAL") {
    const { categoryId, categorySource } = await matchSpendingCategoryInTrx(trx, normalized.content);
    const result = await recordPersonalDebitTransactionInTrx(trx, {
      financialAccountId: accountId, direction: normalized.direction, amount: normalized.amount,
      merchantNormalized: (normalized.content || "VPBank").slice(0, 255), categoryId, categorySource,
      occurredAt, businessKey: normalized.businessKey, source, instrumentMask: normalized.accountMask,
    }, { verifiedBankMovement: true });
    transactionId = result.transaction.id;
    const log = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where(T.ID, transactionId).first();
    ledgerRow = await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).where(L.ID, log[T.FINANCIAL_ACCOUNT_LEDGER_ID]).first();
    if (result.alreadyProcessed && !ledgerRow?.[L.METADATA]?.bankMovement) return reject("LEGACY_TRANSACTION_REVIEW");
  } else {
    receiptId = normalized.receiptId ?? await recordVpbankNotificationReceiptInTrx(trx, account, { ...normalized, source, occurredAt });
    const prior = await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).where(L.FINANCIAL_ACCOUNT_ID, accountId).where(L.RECEIPT_ID, receiptId).first();
    if (prior) return reject("LEGACY_TRANSACTION_REVIEW");
    const after = current + signedAmount;
    await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, accountId).update({
      [A.BALANCE]: after, [A.TOTAL_RECEIVED]: Number(account[A.TOTAL_RECEIVED]) + Math.max(0, signedAmount),
      [A.TOTAL_WITHDRAWN]: Number(account[A.TOTAL_WITHDRAWN]) + Math.max(0, -signedAmount), [A.UPDATED_AT]: trx.fn.now(),
    });
    [ledgerRow] = await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).insert({
      [L.FINANCIAL_ACCOUNT_ID]: accountId, [L.AMOUNT]: normalized.amount, [L.BALANCE_AFTER]: after, [L.RECEIPT_ID]: receiptId,
      [L.ENTRY_TYPE]: normalized.direction === "INFLOW" ? "vpbank_app_in" : "vpbank_app_out",
      [L.REFERENCE_TYPE]: SHOP_LEDGER_REFERENCE_TYPE, [L.REFERENCE_ID]: normalized.businessKey,
      [L.DESCRIPTION]: normalized.content || "VPBank", [L.METADATA]: { signedAmount },
    }).returning("*");
  }
  const changed = await reconcileMovement(trx, account, ledgerRow, evidence, primary);
  if (transactionId) {
    const log = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where(T.ID, transactionId).first();
    await linkPersonalVpbankTransferInTrx(trx, account, log);
  }
  if (changed) await publishEventInTrx(trx, {
    eventName: EVENTS.FINANCIAL_ACCOUNT_MUTATED, aggregateType: "FINANCIAL_ACCOUNT", aggregateId: accountId,
    action: ledger ? "VPBANK_MOVEMENT_CORROBORATED" : "VPBANK_MOVEMENT_BOOKED", source,
    payload: { accountId, receiptId, transactionId, ledgerId: ledgerRow[L.ID], amount: normalized.amount, direction: normalized.direction },
  });
  const finalBalance = changed
    ? Number((await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, accountId).first(A.BALANCE))[A.BALANCE])
    : ledger ? current : Number(ledgerRow[L.BALANCE_AFTER]);
  return { applied: true, duplicate: Boolean(ledger), financialAccountId: accountId, accountLabel: account[A.LABEL],
    accountScope: scope, ledgerId: Number(ledgerRow[L.ID]), transactionId, receiptId,
    balanceAfter: finalBalance };
}

async function routeNotificationInTrx(trx, normalized) {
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
}

async function processVpbankAppNotification(payload = {}) {
  const normalized = validateAndNormalizePayload(payload);
  return withTransaction(async (trx) => {
    const E = COLS.VPBANK_APP_EVIDENCE;
    const evidence = {
      [E.MASK]: normalized.accountMask, [E.OCCURRED_AT]: normalized.occurredAt.toISOString(),
      [E.REFERENCE]: normalized.bankReference, [E.DIRECTION]: normalized.direction, [E.AMOUNT]: normalized.amount,
      [E.OBSERVED]: normalized.balance, [E.CONTENT]: normalized.content, [E.INSTRUMENT]: normalized.instrumentKind,
    };
    const key = crypto.createHash("sha256").update(JSON.stringify(evidence)).digest("hex");
    await trx(TABLES.VPBANK_APP_EVIDENCE).insert({ [E.KEY]: key, ...evidence, [E.STATUS]: "RECEIVED" }).onConflict(E.KEY).ignore();
    const prior = await trx(TABLES.VPBANK_APP_EVIDENCE).where(E.KEY, key).forUpdate().first();
    if (prior[E.STATUS] === "APPLIED") {
      const ledger = prior[E.LEDGER_ID] == null ? null : await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).where(L.ID, prior[E.LEDGER_ID]).first();
      return { applied: true, duplicate: true, financialAccountId: prior[E.ACCOUNT_ID] == null ? null : Number(prior[E.ACCOUNT_ID]),
        ledgerId: ledger ? Number(ledger[L.ID]) : null, receiptId: ledger?.[L.RECEIPT_ID] ?? null,
        transactionId: ledger?.[L.REFERENCE_TYPE] === "personal_debit_transaction" ? Number(ledger[L.REFERENCE_ID]) : null };
    }
    const result = await routeNotificationInTrx(trx, normalized);
    await trx(TABLES.VPBANK_APP_EVIDENCE).where(E.KEY, key).update({
      [E.STATUS]: result.applied ? "APPLIED" : "MANUAL_REVIEW", [E.REASON]: result.reason ?? null,
      [E.ACCOUNT_ID]: result.financialAccountId ?? null, [E.LEDGER_ID]: result.ledgerId ?? null,
    });
    return result;
  });
}

module.exports = {
  applyVpbankBankMovementInTrx,
  parseAccountMask,
  processVpbankAppNotification,
  reconcileVpbankTransferEmailInTrx,
  validateAndNormalizePayload,
};
