/**
 * VPBank Email Ingestion Service
 * 
 * Điều phối luồng xử lý email giao dịch ngân hàng theo chuẩn ACID:
 * Checkpoint -> Parse -> Resolve Mapping -> Ghi Sổ Cái (Credit / Debit) -> Outbox & Domain Event.
 */

const crypto = require("crypto");
const { db, TABLES, COLS, withTransaction } = require("@/db");
const { parseVpbankEmail } = require("./vpbankEmailParser");
const { resolveVpbankProductMappingInTrx, resolveVpbankAppProductInTrx } = require("./vpbankAppProductService");
const { recordPrincipalInTrx, recordPaymentInTrx } = require("../credit/creditLedgerService");
const { applyVpbankBankMovementInTrx, reconcileVpbankTransferEmailInTrx, validateAndNormalizePayload } = require("./vpbankAppNotificationService");
const { usesVpbankNotificationBalance, isVpbankAccountRow } = require("./vpbankBalanceSource");
const { recordVpbankCreditObservationInTrx } = require("./vpbankAppProductService");
const { borrowPersonalAssetInTrx } = require("./financeHubService");
const { recordVpbankCreditEmail } = require("./vpbankCreditProvider");
const { KIND: OVERDRAFT_COLLECTION, recordVpbankOverdraftEmail } = require("./vpbankOverdraftProvider");

const C_REC = COLS.EMAIL_INGESTION_RECEIPTS;
const C_CHK = COLS.EMAIL_SYNC_CHECKPOINTS;
const C_MAP = COLS.BANK_INSTRUMENT_MAPPINGS;
const C_ASSET = COLS.PERSONAL_DEBTS;
const C_DEBT = COLS.DEBT_PAYMENT_LOGS;
const C_FA = COLS.FINANCIAL_ACCOUNTS;

function sha256(str) {
  if (!str) return null;
  return crypto.createHash("sha256").update(String(str)).digest("hex");
}

async function getOrCreateCheckpointInTrx(trx, { provider = "VPBANK_GMAIL", mailboxAlias, folderName = "INBOX", uidValidity }) {
  const identity = {
    [C_CHK.PROVIDER]: provider,
    [C_CHK.MAILBOX_ALIAS]: mailboxAlias,
    [C_CHK.FOLDER_NAME]: folderName,
  };
  await trx(TABLES.EMAIL_SYNC_CHECKPOINTS)
    .insert({ ...identity, [C_CHK.UID_VALIDITY]: uidValidity, [C_CHK.LAST_TERMINAL_UID]: 0, [C_CHK.WORKER_STATE]: "IDLE" })
    .onConflict([C_CHK.PROVIDER, C_CHK.MAILBOX_ALIAS, C_CHK.FOLDER_NAME])
    .ignore();

  let checkpoint = await trx(TABLES.EMAIL_SYNC_CHECKPOINTS).where(identity).forUpdate().first();
  if (checkpoint[C_CHK.UID_VALIDITY] !== uidValidity) {
    await trx(TABLES.EMAIL_SYNC_CHECKPOINTS).where(C_CHK.ID, checkpoint[C_CHK.ID]).update({
      [C_CHK.UID_VALIDITY]: uidValidity,
      [C_CHK.LAST_TERMINAL_UID]: 0,
      [C_CHK.LAST_SUCCESS_AT]: null,
      [C_CHK.LAST_ERROR_CODE]: null,
      [C_CHK.LAST_ERROR_MESSAGE]: null,
      [C_CHK.UPDATED_AT]: trx.fn.now(),
    });
    checkpoint = { ...checkpoint, [C_CHK.UID_VALIDITY]: uidValidity, [C_CHK.LAST_TERMINAL_UID]: 0 };
  }
  return checkpoint;
}

function normalizeAccountNumber(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits || null;
}

async function resolveInstrumentMappingInTrx(trx, { instrumentKind, maskedSuffix, sourceAccountNumber, cardMask }) {
  const accountNumber = normalizeAccountNumber(sourceAccountNumber);
  const card = cardMask?.replace(/[*xX.\u2026\u2022]+/g, "*");
  const fragments = card?.match(/^(\d*)\*(\d+)$/);
  const parsedCard = fragments
    ? (fragments[1] ? { kind: "PREFIX_SUFFIX", prefix: fragments[1], suffix: fragments[2] }
      : { kind: "SUFFIX", suffix: fragments[2] })
    : card ? { kind: "EXACT", digits: card } : maskedSuffix ? { kind: "SUFFIX", suffix: maskedSuffix } : null;
  const isCard = instrumentKind === "DEBIT_CARD" || instrumentKind === "CREDIT_CARD";
  const cardResult = isCard && parsedCard && (cardMask || !accountNumber || instrumentKind === "CREDIT_CARD")
    ? await resolveVpbankProductMappingInTrx(trx, { instrumentKind, parsedMask: parsedCard }) : null;
  // The account debited for a credit card payment is a counterparty, not the credit profile.
  const accountResult = accountNumber && (instrumentKind !== "CREDIT_CARD" || !parsedCard)
    ? await resolveVpbankProductMappingInTrx(trx, {
      instrumentKind: "BANK_ACCOUNT", parsedMask: { kind: "EXACT", digits: accountNumber },
    }) : null;
  const results = [cardResult, accountResult].filter(Boolean);
  if (results.some(({ status }) => status === "AMBIGUOUS" || status === "INVALID_TARGET")) return { ambiguous: true };
  const matched = results.filter(({ status }) => status === "RESOLVED");
  if (matched.length) {
    const [first] = matched;
    if ((matched.length !== results.length && cardMask && accountNumber)
      || matched.some((candidate) => candidate.target !== first.target
        || String(candidate.personalDebt?.[C_ASSET.ID] ?? candidate.creditAccount?.[COLS.CREDIT_ACCOUNTS.PERSONAL_DEBT_ID]
          ?? candidate.mapping?.[C_MAP.LINKED_CREDIT_ACCOUNT_ID] ?? candidate.mapping?.[C_MAP.LINKED_FINANCIAL_ACCOUNT_ID])
          !== String(first.personalDebt?.[C_ASSET.ID] ?? first.creditAccount?.[COLS.CREDIT_ACCOUNTS.PERSONAL_DEBT_ID]
            ?? first.mapping?.[C_MAP.LINKED_CREDIT_ACCOUNT_ID] ?? first.mapping?.[C_MAP.LINKED_FINANCIAL_ACCOUNT_ID]))) return { ambiguous: true };
    return first;
  }
  if (cardMask && accountResult && cardResult) return { ambiguous: true };
  const baseQuery = trx(TABLES.BANK_INSTRUMENT_MAPPINGS).where({
    [C_MAP.PROVIDER]: "VPBANK",
    [C_MAP.STATUS]: "ACTIVE",
    [C_MAP.INSTRUMENT_KIND]: instrumentKind,
  });
  if (accountNumber) {
    const exact = await baseQuery.clone().where(C_MAP.ACCOUNT_NUMBER, accountNumber).limit(2);
    if (exact.length) return { mapping: exact.length === 1 ? exact[0] : null, ambiguous: exact.length > 1 };
  }
  if (!maskedSuffix) return {};
  const cleanSuffix = String(maskedSuffix).replace(/^\*/, "").trim();
  const matches = await baseQuery.whereIn(C_MAP.MASKED_SUFFIX, [cleanSuffix, `*${cleanSuffix}`]).limit(2);
  if (matches.length !== 1) return { ambiguous: matches.length > 1 };
  const [mapping] = matches;
  if (!accountNumber) return { mapping };
  if (normalizeAccountNumber(mapping[C_MAP.ACCOUNT_NUMBER]) || !mapping[C_MAP.LINKED_FINANCIAL_ACCOUNT_ID]) return {};
  const linkedAccount = await trx(TABLES.FINANCIAL_ACCOUNTS)
    .where(C_FA.ID, mapping[C_MAP.LINKED_FINANCIAL_ACCOUNT_ID])
    .first(C_FA.ACCOUNT_NUMBER);
  return normalizeAccountNumber(linkedAccount?.[C_FA.ACCOUNT_NUMBER]) === accountNumber ? { mapping } : {};
}

async function resolvePersonalDebtAssetInTrx(trx, { maskedSuffix, sourceAccountNumber }) {
  const accountNumber = normalizeAccountNumber(sourceAccountNumber);
  const candidates = trx(TABLES.PERSONAL_DEBTS)
    .whereILike(C_ASSET.BANK_NAME, "%VPBank%");
  if (accountNumber) {
    const assets = await candidates.where(C_ASSET.DEBT_ACCOUNT_NUMBER, accountNumber).limit(2).forUpdate();
    return { asset: assets.length === 1 ? assets[0] : null, ambiguous: assets.length > 1 };
  }
  if (!maskedSuffix) return {};
  const cleanSuffix = String(maskedSuffix).replace(/^\*/, "").trim();
  const assets = await candidates.where(C_ASSET.CARD_LAST_DIGITS, cleanSuffix).limit(2).forUpdate();
  return { asset: assets.length === 1 ? assets[0] : null, ambiguous: assets.length > 1 };
}
function observedValueNote(parsed) {
  if (Number.isFinite(Number(parsed.availableLimitObserved))) {
    return `H\u1ea1n m\u1ee9c c\u00f2n l\u1ea1i: ${Number(parsed.availableLimitObserved).toLocaleString("vi-VN")} VND`;
  }
  if (Number.isFinite(Number(parsed.observedBalanceAfter))) {
    return `S\u1ed1 d\u01b0 quan s\u00e1t: ${Number(parsed.observedBalanceAfter).toLocaleString("vi-VN")} VND`;
  }
  return null;
}

function canRecordPersonalDebtMovement(parsed) {
  return (parsed.instrumentKind === "CREDIT_CARD" && parsed.transactionKind === "CARD_SPEND")
    || (parsed.direction === "OUTFLOW" && Boolean(parsed.sourceAccountNumber || parsed.maskedSuffix));
}

/**
 * Xử lý một email message trong Knex Transaction
 */
async function processEmailMessageInTrx(trx, emailData, options = {}) {
  const provider = options.provider || "VPBANK_GMAIL";
  const mailboxAlias = options.mailboxAlias || "default";
  const folderName = options.folderName || "INBOX";
  const emailUid = Number(emailData.uid || emailData.emailUid || 0);
  const uidValidity = String(emailData.uidValidity || options.uidValidity || "1");

  const checkpoint = await getOrCreateCheckpointInTrx(trx, { provider, mailboxAlias, folderName, uidValidity });

  // 1. Kiểm tra tính Idempotency trên receipt identity
  const existingReceipt = await trx(TABLES.EMAIL_INGESTION_RECEIPTS)
    .where({
      [C_REC.PROVIDER]: provider,
      [C_REC.MAILBOX_ALIAS]: mailboxAlias,
      [C_REC.FOLDER_NAME]: folderName,
      [C_REC.UID_VALIDITY]: uidValidity,
      [C_REC.EMAIL_UID]: emailUid,
    })
    .first();

  const canReprocessManualReview = options.reprocessManualReview
    && existingReceipt?.status === "MANUAL_REVIEW"
    && (["UNMAPPED_BANK_INSTRUMENT", "BASELINE_REQUIRED", "AMBIGUOUS_BANK_INSTRUMENT", "INVALID_BANK_ACCOUNT"].includes(existingReceipt.failure_code)
      || existingReceipt[C_REC.DOCUMENT_KIND] === OVERDRAFT_COLLECTION);
  const canReprocessVpbankCredit = options.reprocessVpbankCredit
    && existingReceipt?.[C_REC.DOCUMENT_KIND] !== OVERDRAFT_COLLECTION
    && (existingReceipt?.status !== "REJECTED" || existingReceipt?.failure_code === "NON_FINANCIAL_DOCUMENT")
    && !existingReceipt?.metadata?.financeProvider
    && !existingReceipt?.metadata?.duplicateOf;
  if (existingReceipt && !canReprocessManualReview && !canReprocessVpbankCredit
    && (existingReceipt.status === "APPLIED" || existingReceipt.status === "REJECTED" || existingReceipt.status === "MANUAL_REVIEW")) {
    return {
      status: existingReceipt.status,
      alreadyProcessed: true,
      receiptId: existingReceipt.id,
    };
  }

  // 2. Chạy bộ bóc tách Pure Parser
  const parsed = parseVpbankEmail(emailData);
  const subject = String(emailData.subject || "").trim();
  const bodyText = String(emailData.text || "").trim();
  const bodyHtml = String(emailData.html || "").trim();
  const subjectHash = sha256(subject);
  const bodyHash = sha256(bodyText && bodyHtml ? JSON.stringify([bodyText, bodyHtml]) : bodyText || bodyHtml);
  const rawSender = emailData.from ? (typeof emailData.from === "object" ? (emailData.from.text || emailData.from.value?.[0]?.address) : String(emailData.from)) : "";

  // 3. Khởi tạo / cập nhật receipt dạng PARSED
  let receiptId = existingReceipt ? existingReceipt.id : null;
  if (!receiptId) {
    const [newRec] = await trx(TABLES.EMAIL_INGESTION_RECEIPTS)
      .insert({
        [C_REC.PROVIDER]: provider,
        [C_REC.MAILBOX_ALIAS]: mailboxAlias,
        [C_REC.FOLDER_NAME]: folderName,
        [C_REC.UID_VALIDITY]: uidValidity,
        [C_REC.EMAIL_UID]: emailUid,
        [C_REC.MESSAGE_ID]: emailData.messageId || null,
        [C_REC.SENDER_ADDRESS]: rawSender,
        [C_REC.SUBJECT]: subject,
        [C_REC.RECEIVED_AT]: new Date(emailData.receivedAt || emailData.date || Date.now()),
        [C_REC.SUBJECT_HASH]: subjectHash,
        [C_REC.BODY_HASH]: bodyHash,
        [C_REC.PARSE_VERSION]: "1.0",
        [C_REC.DOCUMENT_KIND]: parsed.documentKind,
        [C_REC.INSTRUMENT_KIND]: parsed.instrumentKind,
        [C_REC.INSTRUMENT_MASK]: parsed.maskedSuffix ? `*${parsed.maskedSuffix}` : null,
        [C_REC.SOURCE_ACCOUNT_NUMBER]: normalizeAccountNumber(parsed.sourceAccountNumber),
        [C_REC.STATUS]: "PARSED",
        [C_REC.AMOUNT]: parsed.amount || null,
      })
      .returning("id");
    receiptId = newRec.id || newRec;
  }

  // 4. Nếu không phải giao dịch tài chính hoặc người gửi giả mạo -> REJECTED
  if (!parsed.isFinancial || !parsed.senderValid) {
    const failureCode = !parsed.senderValid ? "INVALID_SENDER" : "NON_FINANCIAL_DOCUMENT";
    await trx(TABLES.EMAIL_INGESTION_RECEIPTS)
      .where("id", receiptId)
      .update({
        [C_REC.STATUS]: "REJECTED",
        [C_REC.FAILURE_CODE]: failureCode,
        [C_REC.TERMINAL_AT]: trx.fn.now(),
        [C_REC.UPDATED_AT]: trx.fn.now(),
      });

    // Advance terminal uid nếu UID này lớn hơn
    if (emailUid > Number(checkpoint[C_CHK.LAST_TERMINAL_UID])) {
      await trx(TABLES.EMAIL_SYNC_CHECKPOINTS)
        .where(C_CHK.ID, checkpoint[C_CHK.ID])
        .update({ [C_CHK.LAST_TERMINAL_UID]: emailUid, [C_CHK.UPDATED_AT]: trx.fn.now() });
    }
    return { status: "REJECTED", failureCode, receiptId };
  }

  const transferMetadata = parsed.transferDetails ? { vpbankTransfer: parsed.transferDetails } : {};
  if (parsed.transferDetails) {
    await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where(C_REC.ID, receiptId).update({
      [C_REC.METADATA]: { ...existingReceipt?.[C_REC.METADATA], ...transferMetadata },
    });
  }

  if (parsed.documentKind === OVERDRAFT_COLLECTION) {
    const digits = normalizeAccountNumber(parsed.sourceAccountNumber);
    const resolved = digits
      ? await resolveVpbankAppProductInTrx(trx, { instrumentKind: "BANK_ACCOUNT", parsedMask: { kind: "EXACT", digits } })
      : await resolveInstrumentMappingInTrx(trx, { ...parsed, instrumentKind: "BANK_ACCOUNT" });
    const { mapping } = resolved;
    const result = resolved.ambiguous || ["AMBIGUOUS", "INVALID_TARGET"].includes(resolved.status)
      ? { failureCode: "AMBIGUOUS_BANK_INSTRUMENT" }
      : await recordVpbankOverdraftEmail(trx, parsed, resolved, receiptId);
    const status = result.failureCode ? "MANUAL_REVIEW" : "APPLIED";
    await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where(C_REC.ID, receiptId).update({
      [C_REC.STATUS]: status,
      [C_REC.DOCUMENT_KIND]: OVERDRAFT_COLLECTION,
      [C_REC.TRANSACTION_KIND]: OVERDRAFT_COLLECTION,
      [C_REC.INSTRUMENT_MAPPING_ID]: mapping?.[C_MAP.ID] ?? null,
      [C_REC.BUSINESS_KEY]: result.businessKey ?? null,
      [C_REC.AMOUNT]: parsed.amount ?? null,
      [C_REC.METADATA]: { ...existingReceipt?.[C_REC.METADATA], ...transferMetadata, ...result.metadata },
      [C_REC.LEDGER_ID]: result.ledgerId ?? null,
      [C_REC.FAILURE_CODE]: result.failureCode ?? null,
      [C_REC.FAILURE_MESSAGE]: null,
      [C_REC.TERMINAL_AT]: trx.fn.now(),
      [C_REC.UPDATED_AT]: trx.fn.now(),
    });
    if (emailUid > Number(checkpoint[C_CHK.LAST_TERMINAL_UID])) {
      await trx(TABLES.EMAIL_SYNC_CHECKPOINTS).where(C_CHK.ID, checkpoint[C_CHK.ID]).update({
        [C_CHK.LAST_TERMINAL_UID]: emailUid,
        [C_CHK.UPDATED_AT]: trx.fn.now(),
      });
    }
    return { status, receiptId, alreadyProcessed: result.duplicate, failureCode: result.failureCode, ledgerId: result.ledgerId };
  }

  const configured = await resolveInstrumentMappingInTrx(trx, parsed);
  const vpbankCredit = parsed.instrumentKind === "CREDIT_CARD" && configured.ambiguous
    ? { failureCode: "AMBIGUOUS_BANK_INSTRUMENT" }
    : await recordVpbankCreditEmail(trx, {
    parsed, subject, receiptId, existingReceipt,
    linkedPersonalAssetId: configured.personalDebt?.[C_ASSET.ID] ?? configured.creditAccount?.[COLS.CREDIT_ACCOUNTS.PERSONAL_DEBT_ID]
      ?? configured.creditAccount?.[COLS.CREDIT_ACCOUNTS.PERSONAL_ASSET_ID],
    receivedAt: emailData.receivedAt || existingReceipt?.[C_REC.RECEIVED_AT] || emailData.date || Date.now(),
  });
  if (vpbankCredit) {
    let failureCode = vpbankCredit.failureCode || null;
    let creditObservationId = null;
    const creditMask = parsed.cardMask || (parsed.maskedSuffix ? `*${parsed.maskedSuffix}` : null);
    if (!failureCode && (configured.creditAccount || configured.personalDebt) && creditMask
      && parsed.documentKind === "CREDIT_CARD_TRANSACTION" && Number.isSafeInteger(parsed.availableLimitObserved)) {
      const normalized = validateAndNormalizePayload({
        accountMask: creditMask,
        instrumentKind: "CARD",
        direction: parsed.direction,
        amount: parsed.amount,
        balance: parsed.availableLimitObserved,
        occurredAt: parsed.occurredAt,
        bankReference: parsed.referenceCode,
        content: parsed.merchantNormalized,
      });
      const observation = await recordVpbankCreditObservationInTrx(trx, {
        target: "CREDIT_CARD",
        creditAccount: configured.creditAccount,
        personalDebt: configured.personalDebt,
      }, { ...normalized, fromEmail: true, emailReceiptId: receiptId });
      creditObservationId = observation.creditObservationId ?? null;
      if (!observation.applied) failureCode = observation.reason;
    }
    const status = failureCode ? "MANUAL_REVIEW" : "APPLIED";
    await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where(C_REC.ID, receiptId).update({
      [C_REC.STATUS]: status,
      [C_REC.DOCUMENT_KIND]: parsed.documentKind,
      [C_REC.INSTRUMENT_KIND]: parsed.instrumentKind,
      [C_REC.INSTRUMENT_MASK]: parsed.maskedSuffix ? `*${parsed.maskedSuffix}` : null,
      [C_REC.INSTRUMENT_MAPPING_ID]: configured.mapping?.[C_MAP.ID] ?? null,
      [C_REC.BUSINESS_KEY]: vpbankCredit.businessKey || null,
      [C_REC.TRANSACTION_KIND]: parsed.transactionKind || "VPBANK_CREDIT_STATEMENT",
      [C_REC.AMOUNT]: vpbankCredit.amount ?? existingReceipt?.[C_REC.AMOUNT] ?? null,
      [C_REC.FAILURE_CODE]: failureCode,
      [C_REC.FAILURE_MESSAGE]: null,
      [C_REC.METADATA]: {
        ...(vpbankCredit.metadata || existingReceipt?.[C_REC.METADATA] || {}),
        ...transferMetadata,
        ...(creditObservationId ? { creditObservationId } : {}),
      },
      [C_REC.TERMINAL_AT]: trx.fn.now(),
      [C_REC.UPDATED_AT]: trx.fn.now(),
    });
    if (emailUid > Number(checkpoint[C_CHK.LAST_TERMINAL_UID])) {
      await trx(TABLES.EMAIL_SYNC_CHECKPOINTS).where(C_CHK.ID, checkpoint[C_CHK.ID]).update({
        [C_CHK.LAST_TERMINAL_UID]: emailUid,
        [C_CHK.UPDATED_AT]: trx.fn.now(),
      });
    }
    return { status, receiptId, alreadyProcessed: vpbankCredit.duplicate, failureCode };
  }
  if (options.reprocessVpbankCredit) throw new Error("Email does not match the configured VPBank credit card");

  // Sao kê chưa được ánh xạ cần người dùng đối soát.
  if (parsed.requiresManualStatementImport) {
    await trx(TABLES.EMAIL_INGESTION_RECEIPTS)
      .where("id", receiptId)
      .update({
        [C_REC.STATUS]: "MANUAL_REVIEW",
        [C_REC.FAILURE_CODE]: "STATEMENT_REQUIRES_MANUAL_IMPORT",
        [C_REC.TERMINAL_AT]: trx.fn.now(),
        [C_REC.UPDATED_AT]: trx.fn.now(),
      });
    if (emailUid > Number(checkpoint[C_CHK.LAST_TERMINAL_UID])) {
      await trx(TABLES.EMAIL_SYNC_CHECKPOINTS).where(C_CHK.ID, checkpoint[C_CHK.ID]).update({
        [C_CHK.LAST_TERMINAL_UID]: emailUid,
        [C_CHK.UPDATED_AT]: trx.fn.now(),
      });
    }
    return { status: "MANUAL_REVIEW", failureCode: "STATEMENT_REQUIRES_MANUAL_IMPORT", receiptId };
  }

  // 6. Tìm mapping thẻ trong database
  // Resolve the full debit account first; suffix matching remains legacy fallback only.
  const { asset: resolvedDebtAsset, ambiguous: ambiguousDebtAsset } = await resolvePersonalDebtAssetInTrx(trx, {
    maskedSuffix: parsed.maskedSuffix,
    sourceAccountNumber: parsed.sourceAccountNumber,
  });
  const personalDebtAsset = resolvedDebtAsset
    && !["CREDIT_CARD", "OVERDRAFT"].includes(resolvedDebtAsset[C_ASSET.DEBT_KIND])
    ? resolvedDebtAsset
    : null;
  const { mapping: configuredMapping, ambiguous: ambiguousMapping } = configured;
  let mapping = configuredMapping;
  let failureCode = ambiguousDebtAsset || ambiguousMapping ? "AMBIGUOUS_BANK_INSTRUMENT" : null;
  const debitNumber = normalizeAccountNumber(parsed.sourceAccountNumber);
  if (debitNumber && parsed.instrumentKind !== "CREDIT_CARD") {
    const directAccounts = (await trx(TABLES.FINANCIAL_ACCOUNTS)
      .where(C_FA.ACCOUNT_TYPE, "bank").where(C_FA.IS_ACTIVE, true).where(C_FA.IS_DELETED, false)
      .where(C_FA.ACCOUNT_NUMBER, debitNumber)).filter(isVpbankAccountRow);
    if (directAccounts.length > 1) failureCode = "AMBIGUOUS_BANK_INSTRUMENT";
    if (directAccounts.length === 1) {
      const accountId = directAccounts[0][C_FA.ID];
      if ((mapping && String(mapping[C_MAP.LINKED_FINANCIAL_ACCOUNT_ID]) !== String(accountId))
          || resolvedDebtAsset || configured.personalDebt) failureCode = "AMBIGUOUS_BANK_INSTRUMENT";
      else if (!mapping) mapping = { [C_MAP.LINKED_FINANCIAL_ACCOUNT_ID]: accountId };
    }
  }
  if (resolvedDebtAsset && !personalDebtAsset) {
    const linkedCreditAccount = await trx(TABLES.CREDIT_ACCOUNTS)
      .where((qb) => {
        qb.where(COLS.CREDIT_ACCOUNTS.PERSONAL_DEBT_ID, resolvedDebtAsset[C_ASSET.ID])
          .orWhere(COLS.CREDIT_ACCOUNTS.PERSONAL_ASSET_ID, resolvedDebtAsset[C_ASSET.ID]);
      })
      .first();
    if (linkedCreditAccount) {
      const linkedId = linkedCreditAccount[COLS.CREDIT_ACCOUNTS.ID];
      if (mapping && String(mapping[C_MAP.LINKED_CREDIT_ACCOUNT_ID]) !== String(linkedId)) {
        failureCode = "AMBIGUOUS_BANK_INSTRUMENT";
      } else if (!mapping) {
        mapping = { [C_MAP.LINKED_CREDIT_ACCOUNT_ID]: linkedId };
      }
    }
  }
  let existingDebtLog = null;
  if (!failureCode && personalDebtAsset) {
    if (mapping) {
      failureCode = "AMBIGUOUS_BANK_INSTRUMENT";
    } else if (!canRecordPersonalDebtMovement(parsed)) {
      failureCode = "PAYMENT_SOURCE_ACCOUNT_REQUIRED";
    } else if (!parsed.referenceCode) {
      failureCode = "PERSONAL_DEBT_REFERENCE_REQUIRED";
    } else {
      // The debt log reference is globally unique, including across different mailboxes and assets.
      await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?), hashtext(?))", ["vpbank-personal-debt", parsed.referenceCode]);
      existingDebtLog = await trx(TABLES.DEBT_PAYMENT_LOGS).where(C_DEBT.REFERENCE_CODE, parsed.referenceCode).first();
      if (existingDebtLog) {
        const matchesAsset = existingDebtLog[C_DEBT.TARGET_TYPE] === "PERSONAL_DEBT_BORROW"
          && String(existingDebtLog[C_DEBT.TARGET_ID]) === String(personalDebtAsset[C_ASSET.ID])
          && Number(existingDebtLog[C_DEBT.AMOUNT]) === parsed.amount;
        const priorReceipt = matchesAsset && bodyHash && await trx(TABLES.EMAIL_INGESTION_RECEIPTS)
          .where({
            [C_REC.STATUS]: "APPLIED",
            [C_REC.PERSONAL_DEBT_PAYMENT_LOG_ID]: existingDebtLog[C_DEBT.ID],
            [C_REC.SUBJECT_HASH]: subjectHash,
            [C_REC.BODY_HASH]: bodyHash,
            [C_REC.TRANSACTION_KIND]: parsed.transactionKind,
          })
          .first(C_REC.ID);
        if (!priorReceipt) failureCode = "PERSONAL_DEBT_REFERENCE_CONFLICT";
      }
    }
  }
  if (!failureCode && !mapping && !personalDebtAsset && !configured.personalDebt) failureCode = "UNMAPPED_BANK_INSTRUMENT";
  if (failureCode) {
    if (failureCode === "UNMAPPED_BANK_INSTRUMENT" && parsed.transferDetails?.referenceCode) {
      await reconcileVpbankTransferEmailInTrx(trx, parsed.transferDetails, { destinationOnly: true });
    }
    await trx(TABLES.EMAIL_INGESTION_RECEIPTS)
      .where("id", receiptId)
      .update({
        [C_REC.STATUS]: "MANUAL_REVIEW",
        [C_REC.FAILURE_CODE]: failureCode,
        [C_REC.TERMINAL_AT]: trx.fn.now(),
        [C_REC.UPDATED_AT]: trx.fn.now(),
      });
    if (emailUid > Number(checkpoint[C_CHK.LAST_TERMINAL_UID])) {
      await trx(TABLES.EMAIL_SYNC_CHECKPOINTS).where(C_CHK.ID, checkpoint[C_CHK.ID]).update({
        [C_CHK.LAST_TERMINAL_UID]: emailUid,
        [C_CHK.UPDATED_AT]: trx.fn.now(),
      });
    }
    return {
      status: "MANUAL_REVIEW",
      failureCode,
      maskedSuffix: parsed.maskedSuffix,
      receiptId,
    };
  }

  // 7. Tạo businessKey duy nhất chống hạch toán 2 lần
  const businessKey = parsed.referenceCode
    ? `${parsed.instrumentKind}:${parsed.sourceAccountNumber || parsed.maskedSuffix}:${parsed.referenceCode}`
    : `${parsed.instrumentKind}:${parsed.sourceAccountNumber || parsed.maskedSuffix}:${parsed.occurredAt}:${parsed.amount}`;

  let ledgerId = null;
  let personalDebitLogId = null;
  let personalDebtPaymentLogId = null;
  let bankMovementReceiptId = null;
  let overdraftObservationId = null;

  // 8. Hạch toán theo Loại Dụng Cụ (Credit Card vs Debit Card)
  if (existingDebtLog) {
    personalDebtPaymentLogId = existingDebtLog[C_DEBT.ID];
  } else if (personalDebtAsset) {
    const debtBusinessKey = `PERSONAL_DEBT:${personalDebtAsset[C_ASSET.ID]}:${parsed.referenceCode}`;
    const observations = observedValueNote(parsed);
    const debtResult = await borrowPersonalAssetInTrx(trx, personalDebtAsset[C_ASSET.ID], {
      amount: parsed.amount,
      merchantName: parsed.merchantNormalized,
      effectiveAt: parsed.occurredAt,
      referenceCode: parsed.referenceCode,
      idempotencyKey: debtBusinessKey,
      directExpense: true,
      note: [
        `VPBank email ${parsed.transactionKind || parsed.direction || "OUTFLOW"}`,
        parsed.merchantNormalized || null,
        observations,
      ].filter(Boolean).join(" | "),
    });
    if (debtResult.alreadyProcessed) {
      throw new Error("Personal debt reference appeared during ingestion. Retry for reconciliation.");
    }
    personalDebtPaymentLogId = debtResult.logId;
  } else if (mapping?.linked_credit_account_id || configured.personalDebt) {
    const creditAccountId = Number(mapping?.linked_credit_account_id || configured.creditAccount?.[COLS.CREDIT_ACCOUNTS.ID]);
    const creditAccount = configured.creditAccount || (creditAccountId ? await trx(TABLES.CREDIT_ACCOUNTS)
      .where(COLS.CREDIT_ACCOUNTS.ID, creditAccountId).first() : null);
    if (configured.target === "OVERDRAFT" || creditAccount?.[COLS.CREDIT_ACCOUNTS.PRODUCT_KIND] === "OVERDRAFT") {
      const hasEvidence = Number.isSafeInteger(parsed.observedBalanceAfter) && parsed.occurredAt
        && (parsed.direction === "INFLOW" || parsed.direction === "OUTFLOW");
      let result;
      if (hasEvidence) {
        const normalized = validateAndNormalizePayload({
          accountMask: parsed.sourceAccountNumber || `*${parsed.maskedSuffix}`,
          direction: parsed.direction,
          amount: parsed.amount,
          balance: parsed.observedBalanceAfter,
          occurredAt: parsed.occurredAt,
          bankReference: parsed.referenceCode,
          content: parsed.merchantNormalized,
        });
        result = await recordVpbankCreditObservationInTrx(trx, { target: "OVERDRAFT", creditAccount, personalDebt: configured.personalDebt },
          { ...normalized, fromEmail: true, emailReceiptId: receiptId });
      }
      if (!result?.applied) {
        const failureCode = result?.reason || "VPBANK_OVERDRAFT_EVIDENCE_INCOMPLETE";
        await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where(C_REC.ID, receiptId).update({
          [C_REC.STATUS]: "MANUAL_REVIEW",
          [C_REC.INSTRUMENT_MAPPING_ID]: mapping?.[C_MAP.ID] ?? null,
          [C_REC.FAILURE_CODE]: failureCode,
          [C_REC.TERMINAL_AT]: trx.fn.now(),
          [C_REC.UPDATED_AT]: trx.fn.now(),
        });
        if (emailUid > Number(checkpoint[C_CHK.LAST_TERMINAL_UID])) {
          await trx(TABLES.EMAIL_SYNC_CHECKPOINTS).where(C_CHK.ID, checkpoint[C_CHK.ID]).update({
            [C_CHK.LAST_TERMINAL_UID]: emailUid,
            [C_CHK.UPDATED_AT]: trx.fn.now(),
          });
        }
        return { status: "MANUAL_REVIEW", failureCode, receiptId };
      }
      overdraftObservationId = result.creditObservationId;
    } else {
      const isPayment = parsed.transactionKind === "CARD_PAYMENT";
      const res = isPayment
        ? await recordPaymentInTrx(trx, creditAccountId, {
          amount: parsed.amount,
          effectiveAt: parsed.occurredAt,
          sourceReference: parsed.referenceCode || `VPB_EMAIL_${emailUid}`,
          idempotencyKey: businessKey,
          note: `VPBank Email: ${parsed.merchantNormalized}`,
        })
        : await recordPrincipalInTrx(trx, creditAccountId, {
          amount: parsed.amount,
          eventType: "CARD_SPEND",
          effectiveAt: parsed.occurredAt,
          sourceReference: parsed.referenceCode || `VPB_EMAIL_${emailUid}`,
          idempotencyKey: businessKey,
          metadata: { merchant: parsed.merchantNormalized, emailUid, receiptId, sourceAccountNumber: parsed.sourceAccountNumber || null },
        });
      ledgerId = res.ledger?.id || res.ledgerId || null;
    }

  } else if (mapping?.linked_financial_account_id) {
    const financialAccountId = Number(mapping.linked_financial_account_id);
    const account = await trx(TABLES.FINANCIAL_ACCOUNTS).where(C_FA.ID, financialAccountId).first();
    if (account && await usesVpbankNotificationBalance(trx, account)) {
      const normalized = validateAndNormalizePayload({
        accountMask: parsed.sourceAccountNumber || `*${parsed.maskedSuffix}`,
        direction: parsed.direction,
        amount: parsed.amount,
        balance: parsed.observedBalanceAfter,
        occurredAt: parsed.occurredAt,
        bankReference: parsed.referenceCode,
        content: parsed.merchantNormalized,
      }, { optionalBalance: true });
      const result = await applyVpbankBankMovementInTrx(trx, financialAccountId, { ...normalized, fromEmail: true });
      if (!result.applied && result.reason !== "SECONDARY_SOURCE") {
        await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where(C_REC.ID, receiptId).update({
          [C_REC.STATUS]: "MANUAL_REVIEW",
          [C_REC.INSTRUMENT_MAPPING_ID]: mapping?.[C_MAP.ID] ?? null,
          [C_REC.FAILURE_CODE]: result.reason,
          [C_REC.TERMINAL_AT]: trx.fn.now(),
          [C_REC.UPDATED_AT]: trx.fn.now(),
        });
        if (emailUid > Number(checkpoint[C_CHK.LAST_TERMINAL_UID])) {
          await trx(TABLES.EMAIL_SYNC_CHECKPOINTS).where(C_CHK.ID, checkpoint[C_CHK.ID]).update({
            [C_CHK.LAST_TERMINAL_UID]: emailUid,
            [C_CHK.UPDATED_AT]: trx.fn.now(),
          });
        }
        return { status: "MANUAL_REVIEW", failureCode: result.reason, receiptId };
      }
      personalDebitLogId = result.transactionId ?? null;
      bankMovementReceiptId = result.receiptId ?? null;
      if (result.applied && parsed.transferDetails) await reconcileVpbankTransferEmailInTrx(trx, parsed.transferDetails);
    } else {
      const failureCode = "INVALID_BANK_ACCOUNT";
      await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where(C_REC.ID, receiptId).update({
        [C_REC.STATUS]: "MANUAL_REVIEW", [C_REC.FAILURE_CODE]: failureCode, [C_REC.TERMINAL_AT]: trx.fn.now(),
      });
      if (emailUid > Number(checkpoint[C_CHK.LAST_TERMINAL_UID])) {
        await trx(TABLES.EMAIL_SYNC_CHECKPOINTS).where(C_CHK.ID, checkpoint[C_CHK.ID]).update({
          [C_CHK.LAST_TERMINAL_UID]: emailUid, [C_CHK.UPDATED_AT]: trx.fn.now(),
        });
      }
      return { status: "MANUAL_REVIEW", failureCode, receiptId };
    }
  } else {
    throw new Error("Mapped bank instrument has no valid target");
  }
  // 9. Cập nhật Receipt thành APPLIED
  await trx(TABLES.EMAIL_INGESTION_RECEIPTS)
    .where("id", receiptId)
    .update({
      [C_REC.STATUS]: "APPLIED",
      [C_REC.INSTRUMENT_MAPPING_ID]: mapping ? mapping.id : null,
      [C_REC.BUSINESS_KEY]: businessKey,
      [C_REC.TRANSACTION_KIND]: parsed.transactionKind,
      [C_REC.LEDGER_ID]: ledgerId,
      [C_REC.PERSONAL_DEBIT_TRANSACTION_LOG_ID]: personalDebitLogId,
      [C_REC.PERSONAL_DEBT_PAYMENT_LOG_ID]: personalDebtPaymentLogId,
      [C_REC.FAILURE_CODE]: null,
      [C_REC.FAILURE_MESSAGE]: null,
      [C_REC.METADATA]: {
        ...transferMetadata,
        availableLimitObserved: parsed.availableLimitObserved ?? null,
        observedBalanceAfter: parsed.observedBalanceAfter ?? null,
        ...(bankMovementReceiptId ? { bankMovementReceiptId } : {}),
        ...(overdraftObservationId ? { overdraftObservationId } : {}),
      },
      [C_REC.TERMINAL_AT]: trx.fn.now(),
      [C_REC.UPDATED_AT]: trx.fn.now(),
    });

  // 10. Cập nhật checkpoint terminal UID
  if (emailUid > Number(checkpoint[C_CHK.LAST_TERMINAL_UID])) {
    await trx(TABLES.EMAIL_SYNC_CHECKPOINTS)
      .where(C_CHK.ID, checkpoint[C_CHK.ID])
      .update({
        [C_CHK.LAST_TERMINAL_UID]: emailUid,
        [C_CHK.LAST_SUCCESS_AT]: trx.fn.now(),
        [C_CHK.LAST_ERROR_CODE]: null,
        [C_CHK.LAST_ERROR_MESSAGE]: null,
        [C_CHK.UPDATED_AT]: trx.fn.now(),
      });
  }

  return {
    status: "APPLIED",
    receiptId,
    businessKey,
    ledgerId,
    personalDebitLogId,
    personalDebtPaymentLogId,
    amount: parsed.amount,
  };
}

async function ingestEmailMessage(emailData, options = {}) {
  return withTransaction((trx) => processEmailMessageInTrx(trx, emailData, options));
}

module.exports = {
  ingestEmailMessage,
  processEmailMessageInTrx,
};




