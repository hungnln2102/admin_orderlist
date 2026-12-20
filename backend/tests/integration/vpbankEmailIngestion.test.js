const crypto = require("crypto");
const test = require("node:test");
const assert = require("node:assert/strict");

const testDatabaseUrl = String(process.env.TEST_DATABASE_URL || "");
const databaseName = testDatabaseUrl ? new URL(testDatabaseUrl).pathname : "";
if (!testDatabaseUrl || !/(^|[_-])test([_-]|$)/i.test(databaseName)) {
  test("VPBank ingestion integration requires TEST_DATABASE_URL with a test database name", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = testDatabaseUrl;
  require("module-alias/register");
  const { db, TABLES, COLS } = require("@/db");
  const { saveMailboxConfig } = require("@/domains/finance/services/vpbankMailboxConfigService");
  const { ingestEmailMessage } = require("@/domains/finance/services/vpbankEmailIngestionService");
  const { getVpbankCreditHistory } = require("@/domains/finance/services/vpbankCreditProvider");
  let seededDebtIds = [];
  let seededMappings = [];
  test.before(async () => {
    seededDebtIds = await db(TABLES.PERSONAL_DEBTS).whereILike("bank_name", "VPBank").pluck("id");
    seededMappings = await db(TABLES.BANK_INSTRUMENT_MAPPINGS).where({ provider: "VPBANK", status: "ACTIVE" }).pluck("id");
    if (seededDebtIds.length) await db(TABLES.PERSONAL_DEBTS).whereIn("id", seededDebtIds).update({ bank_name: "Fixture isolated" });
    if (seededMappings.length) await db(TABLES.BANK_INSTRUMENT_MAPPINGS).whereIn("id", seededMappings).update({ status: "INACTIVE" });
  });
  test.after(async () => {
    if (seededDebtIds.length) await db(TABLES.PERSONAL_DEBTS).whereIn("id", seededDebtIds).update({ bank_name: "VPBank" });
    if (seededMappings.length) await db(TABLES.BANK_INSTRUMENT_MAPPINGS).whereIn("id", seededMappings).update({ status: "ACTIVE" });
    await db.destroy();
  });

  test("VPBank ingestion uses an isolated database and restores mailbox configuration", async () => {
    const originalKey = process.env.VPBANK_MAILBOX_ENCRYPTION_KEY;
    const configKey = "VPBANK_MAILBOX_CONFIG";
    const originalConfig = await db(TABLES.SYSTEM_CONFIGS).where(COLS.SYSTEM_CONFIGS.CONFIG_KEY, configKey).first();
    let accountId;
    let mappingId;
    let ambiguousMappingId;
    let ambiguousAccountId;
    let creditDebtAssetId;
    let replayDebtAssetId;
    const debitSuffix = String(Date.now()).slice(-4);
    const debitAccountNumber = `12344541${debitSuffix}`;
    const creditSuffix = String((Number(debitSuffix) + 1) % 10000).padStart(4, "0");
    const replaySuffix = String((Number(debitSuffix) + 2) % 10000).padStart(4, "0");
    const creditReference = `VPB${Date.now()}01`;
    const replayReference = `VPB${Date.now()}02`;
    try {
      process.env.VPBANK_MAILBOX_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");
      await saveMailboxConfig({ email: "test.vpbank@gmail.com", appPassword: "abcd efgh ijkl mnop", isActive: false });
      const [account] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
        label: `VPBank Ingestion Test ${debitSuffix}`, account_type: "bank", account_scope: "PERSONAL",
        account_number: debitAccountNumber, bank_short_code: "VPBANK", balance: 10000000, is_active: true, is_deleted: false,
      }).returning("id");
      accountId = account.id || account;
      const { activateVpbankBaselineInTrx } = require("@/domains/finance/services/vpbankBalanceSource");
      await require("@/db").withTransaction((trx) => activateVpbankBaselineInTrx(trx, accountId, {
        balance: 10000000, observedAt: "2026-11-01T00:00:00Z", evidenceId: "bank-fixture", verifiedBy: "integration",
      }));
      const [mapping] = await db(TABLES.BANK_INSTRUMENT_MAPPINGS).insert({
        provider: "VPBANK", instrument_kind: "DEBIT_CARD", masked_suffix: debitSuffix, linked_financial_account_id: accountId, status: "ACTIVE",
      }).returning("id");
      mappingId = mapping.id || mapping;
      const email = {
        uid: 99901, uidValidity: "test-uid-validity", subject: "Thông báo biến động số dư tài khoản thanh toán",
        from: "customercare@care.vpb.com.vn", authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
        text: `Tài khoản 4541xxxx${debitSuffix}\nSố tiền: - 1,500,000 VND\nThời gian: 02/11/2026 14:15:00\nMã giao dịch: FT99901`,
      };
      const [first, second] = await Promise.all([
        ingestEmailMessage(email, { mailboxAlias: "test.vpbank@gmail.com", uidValidity: "test-uid-validity" }),
        ingestEmailMessage(email, { mailboxAlias: "test.vpbank@gmail.com", uidValidity: "test-uid-validity" }),
      ]);
      assert.equal([first.status, second.status].includes("APPLIED"), true);
      assert.equal(first.alreadyProcessed || second.alreadyProcessed, true);
      const untrusted = await ingestEmailMessage({
        ...email, uid: 99912, authenticationResults: "mx.google.com; dkim=fail header.d=care.vpb.com.vn;",
        text: email.text.replace("FT99901", "FT99912"),
      }, { mailboxAlias: "test.vpbank@gmail.com", uidValidity: "test-uid-validity" });
      assert.equal(untrusted.status, "REJECTED");
      assert.equal(untrusted.failureCode, "INVALID_SENDER");
      assert.equal(Number((await db(TABLES.FINANCIAL_ACCOUNTS).where("id", accountId).first()).balance), 8500000);

      const manual = await ingestEmailMessage({
        ...email,
        uid: 99902,
        text: "Tài khoản 4541xxxx0001\nSố tiền: - 100,000 VND\nThời gian: 02/11/2026 14:15:00\nMã giao dịch: FT99902",
      }, { mailboxAlias: "test.vpbank@gmail.com", uidValidity: "test-uid-validity" });
      assert.equal(manual.status, "MANUAL_REVIEW");
      const checkpoint = await db(TABLES.EMAIL_SYNC_CHECKPOINTS).where("mailbox_alias", "test.vpbank@gmail.com").first();
      assert.equal(Number(checkpoint.last_terminal_uid), 99912);

      const fullAccountEmail = {
        ...email,
        uid: 99905,
        text: email.text.replace("FT99901", "FT99905") + `\nDebit Account: ${debitAccountNumber}`,
      };
      const legacyMappingResult = await ingestEmailMessage(fullAccountEmail, { mailboxAlias: "test.vpbank@gmail.com" });
      assert.equal(legacyMappingResult.status, "APPLIED");
      const wrongAccount = await ingestEmailMessage({
        ...fullAccountEmail,
        uid: 99906,
        text: fullAccountEmail.text.replace(debitAccountNumber, `92344541${debitSuffix}`),
      }, { mailboxAlias: "test.vpbank@gmail.com" });
      assert.equal(wrongAccount.failureCode, "UNMAPPED_BANK_INSTRUMENT");
      const debitAccountAfter = await db(TABLES.FINANCIAL_ACCOUNTS).where("id", accountId).first();
      assert.equal(Number(debitAccountAfter.balance), 7000000,
        "Two distinct verified email references must debit the account once each");

      const [otherAccount] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
        label: "VPBank competing debit account", account_type: "bank", account_scope: "PERSONAL",
        account_number: `88884541${debitSuffix}`, bank_short_code: "VPBANK",
      }).returning("id");
      ambiguousAccountId = otherAccount.id;
      const [ambiguousMapping] = await db(TABLES.BANK_INSTRUMENT_MAPPINGS).insert({
        provider: "VPBANK", instrument_kind: "DEBIT_CARD", masked_suffix: `*${debitSuffix}`, linked_financial_account_id: ambiguousAccountId, status: "ACTIVE",
      }).returning("id");
      ambiguousMappingId = ambiguousMapping.id || ambiguousMapping;
      const ambiguous = await ingestEmailMessage({ ...email, uid: 99907 }, { mailboxAlias: "test.vpbank@gmail.com" });
      assert.equal(ambiguous.failureCode, "AMBIGUOUS_BANK_INSTRUMENT");

      await ingestEmailMessage({ ...email, uid: 1, uidValidity: "test-uid-validity-2", from: "attacker@example.com" }, {
        mailboxAlias: "test.vpbank@gmail.com", uidValidity: "test-uid-validity-2",
      });
      const resetCheckpoint = await db(TABLES.EMAIL_SYNC_CHECKPOINTS).where("mailbox_alias", "test.vpbank@gmail.com").first();
      assert.equal(resetCheckpoint.uid_validity, "test-uid-validity-2");
      assert.equal(Number(resetCheckpoint.last_terminal_uid), 1);

      const [creditDebtAsset] = await db(TABLES.PERSONAL_DEBTS).insert({
        name: `VPBank Credit Card ${creditSuffix}`,
        amount: 6568258,
        bank_name: "VPBank",
        card_last_digits: creditSuffix,
      }).returning("id");
      creditDebtAssetId = creditDebtAsset.id || creditDebtAsset;
      const creditEmail = {
        uid: 99903,
        uidValidity: "test-uid-validity-2",
        subject: "VPBank xin thong bao bien dong so du The tin dung cua Quy khach",
        from: "customercare@care.vpb.com.vn",
        authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
        text: [
          "- 63,550 VND",
          "So tien thay doi / Changed Amount",
          "FOODY",
          "Noi dung / Transaction Content",
          "17,870,822 VND",
          "Han muc con lai / Available Limit",
          `VISA *${creditSuffix}`,
          "06/11/2026 13:13:37",
          creditReference,
          "Ma giao dich / Transaction Code",
        ].join("\n"),
      };
      const [creditFirst, creditSecond] = await Promise.all([
        ingestEmailMessage(creditEmail, { mailboxAlias: "test.vpbank@gmail.com", uidValidity: "test-uid-validity-2" }),
        ingestEmailMessage(creditEmail, { mailboxAlias: "test.vpbank@gmail.com", uidValidity: "test-uid-validity-2" }),
      ]);
      assert.equal([creditFirst.status, creditSecond.status].every((status) => status === "APPLIED"), true);
      const creditAssetAfter = await db(TABLES.PERSONAL_DEBTS).where("id", creditDebtAssetId).first();
      assert.equal(Number(creditAssetAfter.amount), 6631808);
      const creditReceipt = await db(TABLES.EMAIL_INGESTION_RECEIPTS).where("email_uid", 99903).first();
      assert.equal(creditReceipt.status, "APPLIED");
      assert.ok(creditReceipt.personal_debt_payment_log_id);
      const debtLog = await db(TABLES.DEBT_PAYMENT_LOGS).where("id", creditReceipt.personal_debt_payment_log_id).first();
      assert.equal(debtLog.reference_code, creditReference);
      assert.match(debtLog.note, /Hạn mức còn lại: 17[.]870[.]822 VND/);

      const debtOptions = { mailboxAlias: "test.vpbank@gmail.com" };
      const duplicateDebt = await ingestEmailMessage({ ...creditEmail, uid: 99908 }, debtOptions);
      assert.equal(duplicateDebt.status, "APPLIED");
      assert.equal(String(duplicateDebt.personalDebtPaymentLogId), String(debtLog.id));
      const changedDebt = await ingestEmailMessage({
        ...creditEmail,
        uid: 99909,
        text: creditEmail.text.replace("06/11/2026 13:13:37", "06/11/2026 13:14:37"),
      }, debtOptions);
      assert.equal(changedDebt.failureCode, "PERSONAL_DEBT_REFERENCE_CONFLICT");
      const missingDebtReference = await ingestEmailMessage({
        ...creditEmail,
        uid: 99910,
        text: creditEmail.text.replace(`\n${creditReference}\nMa giao dich / Transaction Code`, ""),
      }, debtOptions);
      assert.equal(missingDebtReference.failureCode, "PERSONAL_DEBT_REFERENCE_REQUIRED");
      const debtAfterRetries = await db(TABLES.PERSONAL_DEBTS).where("id", creditDebtAssetId).first();
      assert.equal(Number(debtAfterRetries.amount), 6631808);

      const replayEmail = { ...creditEmail, uid: 99904, text: creditEmail.text.replace(`*${creditSuffix}`, `*${replaySuffix}`).replace(creditReference, replayReference) };
      const awaitingMapping = await ingestEmailMessage(replayEmail, { mailboxAlias: "test.vpbank@gmail.com", uidValidity: "test-uid-validity-2" });
      assert.equal(awaitingMapping.status, "MANUAL_REVIEW");
      const [replayDebtAsset] = await db(TABLES.PERSONAL_DEBTS).insert({
        name: `VPBank Replay Card ${replaySuffix}`,
        amount: 100000,
        bank_name: "VPBank",
        card_last_digits: replaySuffix,
      }).returning("id");
      replayDebtAssetId = replayDebtAsset.id || replayDebtAsset;
      const crossAssetCollision = await ingestEmailMessage({
        ...creditEmail,
        uid: 99911,
        text: creditEmail.text.replace(`*${creditSuffix}`, `*${replaySuffix}`),
      }, debtOptions);
      assert.equal(crossAssetCollision.failureCode, "PERSONAL_DEBT_REFERENCE_CONFLICT");
      const replayed = await ingestEmailMessage(replayEmail, {
        mailboxAlias: "test.vpbank@gmail.com",
        uidValidity: "test-uid-validity-2",
        reprocessManualReview: true,
      });
      assert.equal(replayed.status, "APPLIED");
      const replayedAsset = await db(TABLES.PERSONAL_DEBTS).where("id", replayDebtAssetId).first();
      assert.equal(Number(replayedAsset.amount), 163550);
    } finally {
      await db(TABLES.EMAIL_INGESTION_RECEIPTS).where("mailbox_alias", "test.vpbank@gmail.com")
        .whereIn("email_uid", [1, 99901, 99902, 99903, 99904, 99905, 99906, 99907, 99908, 99909, 99910, 99911, 99912]).del();
      if (creditDebtAssetId || replayDebtAssetId) {
        await db(TABLES.DEBT_PAYMENT_LOGS).whereIn("reference_code", [creditReference, replayReference]).del();
      }
      for (const id of [creditDebtAssetId, replayDebtAssetId].filter(Boolean)) {
        await db(TABLES.CREDIT_RECONCILIATION_RECORDS).where("personal_debt_id", id).del();
        await db(TABLES.PERSONAL_DEBTS).where("id", id).del();
      }
      if (mappingId) await db(TABLES.BANK_INSTRUMENT_MAPPINGS).where("id", mappingId).del();
      if (ambiguousMappingId) await db(TABLES.BANK_INSTRUMENT_MAPPINGS).where("id", ambiguousMappingId).del();
      if (ambiguousAccountId) await db(TABLES.FINANCIAL_ACCOUNTS).where("id", ambiguousAccountId).del();
      if (accountId) {
        await db(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where("financial_account_id", accountId).del();
        await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", accountId).del();
        await db(TABLES.FINANCIAL_ACCOUNTS).where("id", accountId).del();
      }
      await db(TABLES.EMAIL_SYNC_CHECKPOINTS).where("mailbox_alias", "test.vpbank@gmail.com").del();
      if (originalConfig) await db(TABLES.SYSTEM_CONFIGS).where(COLS.SYSTEM_CONFIGS.CONFIG_KEY, configKey).update({ config_value: originalConfig.config_value, updated_at: db.fn.now() });
      else await db(TABLES.SYSTEM_CONFIGS).where(COLS.SYSTEM_CONFIGS.CONFIG_KEY, configKey).del();
      if (originalKey === undefined) delete process.env.VPBANK_MAILBOX_ENCRYPTION_KEY;
      else process.env.VPBANK_MAILBOX_ENCRYPTION_KEY = originalKey;
    }
  });

  test("VPBank overdraft collections use bank evidence without posting debt or requiring a statement", async () => {
    const ledgerService = require("@/domains/finance/credit/creditLedgerService");
    const { getDebtPaymentLogs } = require("@/domains/finance/services/personalAssetService");
    const mailboxAlias = `vpbank-overdraft-${Date.now()}@example.test`;
    const reference = `VPB${Date.now()}07`;
    const email = {
      uid: 94001, subject: "VPBank Thong bao bien dong so du tai khoan thanh toan",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      text: `Tai khoan 4541xxxx9401\nDebit Account: 123445419401\nSo tien: - 300 VND\nNoi dung: Thanh toan lai thau chi\nThoi gian: 03/11/2026 09:00:00\nMa giao dich: ${reference}`,
    };
    let accountId;
    try {
      const account = await ledgerService.createCreditAccount({
        productKind: "OVERDRAFT", displayName: "VPBank overdraft email fixture", openingPrincipal: 365000,
        effectiveAt: "2026-09-25T12:00:00+07:00", evidenceReference: reference,
        rule: { statementCloseDay: 26, dailyCutoffTime: "17:00", interestCollectionDay: 3,
          annualRatePercent: 30, dayCountBasis: 365, roundingPolicy: "HALF_UP", timezone: "Asia/Bangkok" },
      });
      accountId = Number(account.id);
      const missing = await ingestEmailMessage(email, { mailboxAlias });
      assert.equal(missing.status, "MANUAL_REVIEW");
      assert.equal(missing.failureCode, "UNMAPPED_VPBANK_OVERDRAFT");
      const ledgerQuery = () => db(TABLES.CREDIT_ACCOUNT_LEDGER).where({ account_id: accountId });
      assert.equal(await ledgerQuery().where({ event_type: "INTEREST_COLLECTION" }).first(), undefined);

      await db(TABLES.BANK_INSTRUMENT_MAPPINGS).insert({
        provider: "VPBANK", instrument_kind: "BANK_ACCOUNT", masked_suffix: "9401", account_number: "123445419401",
        linked_credit_account_id: accountId, status: "ACTIVE",
      });
      const concurrent = await Promise.all([
        ingestEmailMessage(email, { mailboxAlias, reprocessManualReview: true }),
        ingestEmailMessage(email, { mailboxAlias: `second-${mailboxAlias}` }),
      ]);
      assert.equal(concurrent.filter((result) => result.alreadyProcessed).length, 1);
      const applied = concurrent.find((result) => !result.alreadyProcessed);
      assert.equal(applied.status, "APPLIED");
      const replay = await ingestEmailMessage({ ...email, uid: 94002 }, { mailboxAlias });
      assert.equal(replay.alreadyProcessed, true);
      const conflict = await ingestEmailMessage({
        ...email, uid: 94004, text: email.text.replace("300 VND", "301 VND"),
      }, { mailboxAlias });
      assert.equal(conflict.status, "MANUAL_REVIEW");
      assert.equal(conflict.failureCode, "VPBANK_OVERDRAFT_EVIDENCE_CONFLICT");
      const receipt = await db(TABLES.EMAIL_INGESTION_RECEIPTS).where({ id: applied.receiptId }).first();
      assert.equal(receipt.transaction_kind, "OVERDRAFT_INTEREST_COLLECTION");
      assert.equal(receipt.metadata.referenceCode, reference);
      assert.equal(Number(receipt.amount), 300);
      assert.equal(receipt.ledger_id, null);
      assert.equal(await ledgerQuery().where({ event_type: "INTEREST_COLLECTION" }).first(), undefined);
      assert.equal(Number((await ledgerQuery().sum({ principal: "principal_delta" }).first()).principal), 365000);
      assert.equal(await db(TABLES.CREDIT_STATEMENTS).where({ account_id: accountId }).first(), undefined);
      await db(TABLES.CREDIT_RECONCILIATION_RECORDS).insert({
        account_id: accountId, observed_amount: 300, source_kind: "VPBANK_APP_NOTIFICATION", status: "OBSERVED",
        evidence: { observationKind: "OVERDRAFT_INTEREST_DEBIT", direction: "OUTFLOW", bankReference: reference.toLowerCase(),
          occurredAt: "2026-11-03T02:00:00.000Z" },
      });
      const targetType = "VPBANK_OVERDRAFT_INTEREST_COLLECTION";
      const journal = (await getDebtPaymentLogs({ targetType })).filter((row) => row.targetId === accountId);
      assert.equal(journal.length, 1);
      assert.equal(journal[0].targetType, targetType);
      assert.equal(journal[0].amount, 300);
      assert.equal(journal[0].referenceCode, reference);
      assert.equal(journal[0].paymentDate, "2026-11-03");
      assert.equal((await getDebtPaymentLogs({ targetType: "PERSONAL_DEBT" }))
        .some((row) => row.referenceCode === reference), false);

      // Manual statement settlement must remain available for unrelated historical entries.
      await ledgerService.accrueOverdraftInterestForDate("2026-10-25");
      const statements = await ledgerService.closeOverdraftStatements("2026-10-26");
      const statementId = statements.find((item) => item.accountId === accountId).statementId;

      const manual = {
        amount: 300, effectiveAt: "2026-11-03T09:00:00+07:00",
        idempotencyKey: `manual-overdraft-replay:${reference}`, sourceReference: reference,
      };
      await assert.rejects(ledgerService.recordOverdraftInterestCollection(statementId, manual), /email VPBank/);
      const historical = await ledgerService.recordOverdraftInterestCollection(statementId, {
        ...manual, sourceReference: `${reference}5`,
      });
      const linked = await ingestEmailMessage({
        ...email, uid: 94005, text: email.text.replace(reference, `${reference}5`),
      }, { mailboxAlias });
      assert.equal(linked.alreadyProcessed, true);
      assert.equal(String(linked.ledgerId), String(historical.ledger.id));
      assert.equal((await ledgerQuery().where({ event_type: "INTEREST_COLLECTION" })).length, 1);
      assert.equal((await getDebtPaymentLogs({ targetType })).filter((row) => row.referenceCode === `${reference}5`).length, 1);
    } finally {
      const aliases = [mailboxAlias, `second-${mailboxAlias}`];
      await db(TABLES.EMAIL_INGESTION_RECEIPTS).whereIn("mailbox_alias", aliases).del();
      await db(TABLES.EMAIL_SYNC_CHECKPOINTS).whereIn("mailbox_alias", aliases).del();
      if (accountId) {
        const ledgerIds = await db(TABLES.CREDIT_ACCOUNT_LEDGER).where({ account_id: accountId }).pluck("id");
        await db(TABLES.CREDIT_PAYMENT_ALLOCATIONS).whereIn("payment_ledger_id", ledgerIds).orWhereIn("target_ledger_id", ledgerIds).del();
        await db(TABLES.BANK_INSTRUMENT_MAPPINGS).where({ linked_credit_account_id: accountId }).del();
        await db(TABLES.CREDIT_RECONCILIATION_RECORDS).where({ account_id: accountId }).del();
        await db(TABLES.CREDIT_INTEREST_ACCRUALS).where({ account_id: accountId }).del();
        await db(TABLES.CREDIT_ACCOUNT_LEDGER).where({ account_id: accountId }).del();
        await db(TABLES.CREDIT_STATEMENTS).where({ account_id: accountId }).del();
        await db(TABLES.CREDIT_ACCOUNT_RULE_VERSIONS).where({ account_id: accountId }).del();
        await db(TABLES.CREDIT_ACCOUNTS).where({ id: accountId }).del();
      }
    }
  });

  test("VPBank direct overdraft profile reconciles app first and rolls back receipt, event and checkpoint together", async () => {
    const { withTransaction } = require("@/db");
    const { processEmailMessageInTrx } = require("@/domains/finance/services/vpbankEmailIngestionService");
    const { getVpbankOverdraftLogs } = require("@/domains/finance/services/vpbankOverdraftProvider");
    const reference = `VPB${Date.now()}08`;
    const mailboxAlias = `${reference}@example.test`;
    const email = {
      uid: 94006, subject: "VPBank Thong bao bien dong so du tai khoan thanh toan",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      text: `Debit Account: 123445419402\nSo tien: - 300 VND\nNoi dung: Thanh toan lai thau chi\nThoi gian: 03/11/2026 09:00:00\nMa giao dich: ${reference}`,
    };
    const rollback = new Error("rollback after outbox insert");
    let receiptId;
    const events = (connection) => connection(TABLES.DOMAIN_EVENT_STORE)
      .where(COLS.DOMAIN_EVENT_STORE.ACTION, "VPBANK_OVERDRAFT_INTEREST_COLLECTION")
      .whereRaw("?? ->> 'receiptId' = ?", [COLS.DOMAIN_EVENT_STORE.PAYLOAD, String(receiptId)]);
    await assert.rejects(withTransaction(async (trx) => {
      const [debt] = await trx(TABLES.PERSONAL_DEBTS).insert({
        name: "VPBank app first", bank_name: "VPBank", debt_kind: "OVERDRAFT",
        amount: 12345, debt_account_number: "123445419402",
      }).returning("*");
      await trx(TABLES.CREDIT_RECONCILIATION_RECORDS).insert({
        personal_debt_id: debt.id, observed_amount: 300, source_kind: "VPBANK_APP_NOTIFICATION", status: "OBSERVED",
        evidence: { observationKind: "OVERDRAFT_INTEREST_DEBIT", direction: "OUTFLOW", bankReference: reference,
          occurredAt: "2026-11-03T02:00:10.000Z" },
      });
      const conflict = await processEmailMessageInTrx(trx, {
        ...email, uid: 94005, text: email.text.replace("300 VND", "301 VND"),
      }, { mailboxAlias });
      assert.equal(conflict.status, "MANUAL_REVIEW");
      const result = await processEmailMessageInTrx(trx, email, { mailboxAlias });
      assert.equal(result.status, "APPLIED");
      receiptId = result.receiptId;
      assert.equal((await events(trx)).length, 1);
      assert.equal(Number((await trx(TABLES.PERSONAL_DEBTS).where("id", debt.id).first()).amount), 12345);
      const logs = (await getVpbankOverdraftLogs(50, trx)).filter((row) => row.referenceCode === reference);
      assert.equal(logs.length, 1);
      assert.equal(logs[0].id, `vpbank-overdraft-email:${receiptId}`);
      throw rollback;
    }), rollback);
    assert.equal((await events(db)).length, 0);
    assert.equal(await db(TABLES.EMAIL_INGESTION_RECEIPTS).where({ id: receiptId }).first(), undefined);
    assert.equal(await db(TABLES.EMAIL_SYNC_CHECKPOINTS).where({ mailbox_alias: mailboxAlias }).first(), undefined);
  });

  test("VPBank suffix and exact account share one collection after an outbox insert failure", async () => {
    const { withTransaction } = require("@/db");
    const { processEmailMessageInTrx } = require("@/domains/finance/services/vpbankEmailIngestionService");
    const reference = `VPB${Date.now()}09`;
    const mailboxAlias = `${reference}@example.test`;
    const email = {
      uid: 94007, subject: "VPBank Thong bao bien dong so du tai khoan thanh toan",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      text: `Tai khoan 4541xxxx9403\nSo tien: - 300 VND\nNoi dung: Thanh toan lai thau chi\nThoi gian: 03/11/2026 09:00:00\nMa giao dich: ${reference}`,
    };
    const rollback = new Error("rollback linked debt fixture");
    await assert.rejects(withTransaction(async (trx) => {
      const [debt] = await trx(TABLES.PERSONAL_DEBTS).insert({
        name: "VPBank linked", bank_name: "VPBank", debt_kind: "OVERDRAFT",
        amount: 12345, debt_account_number: "123445419403",
      }).returning("*");
      const [account] = await trx(TABLES.CREDIT_ACCOUNTS).insert({
        product_kind: "OVERDRAFT", display_name: "Linked account", personal_debt_id: debt.id, timezone: "Asia/Bangkok",
      }).returning("*");
      await trx(TABLES.BANK_INSTRUMENT_MAPPINGS).insert({
        provider: "VPBANK", instrument_kind: "BANK_ACCOUNT", masked_suffix: "9403", account_number: "123445419403",
        linked_credit_account_id: account.id, status: "ACTIVE",
      });
      const events = () => trx(TABLES.DOMAIN_EVENT_STORE).where({
        action: "VPBANK_OVERDRAFT_INTEREST_COLLECTION", aggregate_type: "PERSONAL_DEBT", aggregate_id: String(debt.id),
      });
      // Invalidate only this savepoint's event INSERT, leaving the database schema untouched.
      await assert.rejects(trx.transaction(async (savepoint) => {
        const failing = new Proxy(savepoint, {
          apply(target, self, args) {
            const query = Reflect.apply(target, self, args);
            if (args[0] === TABLES.DOMAIN_EVENT_STORE) {
              const insert = query.insert.bind(query);
              query.insert = (data) => insert({ ...data, [COLS.DOMAIN_EVENT_STORE.EVENT_NAME]: null });
            }
            return query;
          },
        });
        await processEmailMessageInTrx(failing, email, { mailboxAlias });
      }), { code: "23502", column: COLS.DOMAIN_EVENT_STORE.EVENT_NAME });
      assert.equal(await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where({ mailbox_alias: mailboxAlias }).first(), undefined);
      assert.equal(await trx(TABLES.EMAIL_SYNC_CHECKPOINTS).where({ mailbox_alias: mailboxAlias }).first(), undefined);
      assert.equal((await events()).length, 0);
      const first = await processEmailMessageInTrx(trx, email, { mailboxAlias });
      assert.equal(first.status, "APPLIED");
      const replay = await processEmailMessageInTrx(trx, {
        ...email, uid: 94008, text: email.text.replace("4541xxxx9403", "4541xxxx9403\nDebit Account: 123445419403"),
      }, { mailboxAlias });
      assert.equal(replay.alreadyProcessed, true);
      const rows = await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where({ mailbox_alias: mailboxAlias }).orderBy("email_uid");
      assert.equal(rows[0].business_key, `VPBANK_OVERDRAFT:DEBT:${debt.id}:${reference}`);
      assert.equal(rows[1].business_key, rows[0].business_key);
      assert.equal(rows[1].metadata.duplicateOf, rows[0].id);
      assert.equal((await events()).length, 1);
      throw rollback;
    }), rollback);
  });

  test("VPBank credit provider deduplicates statements, preserves newer movement, and rejects conflicts", async () => {
    const suffix = String(Date.now()).slice(-6);
    const mailboxAlias = `vpbank-credit-${suffix}@example.test`;
    let assetId;
    try {
      const [asset] = await db(TABLES.PERSONAL_DEBTS).insert({
        name: `VPBank credit observation ${suffix}`,
        amount: 1000000,
        debt_kind: "CREDIT_CARD",
        debt_initial_limit: 20000000,
        bank_name: "VPBank",
        card_last_digits: "2340",
      }).returning("id");
      assetId = asset.id || asset;

      const statement = {
        uid: 91001,
        subject: "VPBank VISA Super Shopee Platinum Credit statement",
        from: "customercare@care.vpb.com.vn",
        authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
        receivedAt: "2026-10-26T09:00:00+07:00",
        html: "<p>VISA *2340</p><p>Statement period: 26/09 to 25/10/2026</p><table><tr><td>Available limit</td><td>19,000,000 VND</td></tr><tr><td>Closing balance</td><td>-1,000,000 VND</td></tr><tr><td>Minimum due</td><td>50,000 VND</td></tr></table>",
      };
      const movement = {
        uid: 91003,
        subject: "VPBank xin thong bao bien dong so du The tin dung cua Quy khach",
        from: "customercare@care.vpb.com.vn",
        authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
        text: "- 200,000 VND\nSo tien thay doi / Changed Amount\nFOODY\nNoi dung / Transaction Content\n18,500,000 VND\nHan muc con lai / Available Limit\nVISA *2340\n06/11/2026 13:13:37\nVPB9100300000001\nMa giao dich / Transaction Code",
      };
      assert.equal((await ingestEmailMessage(movement, { mailboxAlias })).status, "APPLIED");
      const older = await ingestEmailMessage({ ...statement, receivedAt: "2026-11-07T09:00:00+07:00" }, { mailboxAlias });
      assert.equal(older.status, "APPLIED");
      const duplicate = await ingestEmailMessage({ ...statement, uid: 91002 }, { mailboxAlias });
      assert.equal(duplicate.status, "APPLIED");
      assert.equal(duplicate.alreadyProcessed, true);

      const changed = await ingestEmailMessage({ ...statement, uid: 91005, html: statement.html.replace("-1,000,000", "-1,100,000") }, { mailboxAlias });
      assert.equal(changed.status, "MANUAL_REVIEW");
      assert.equal(changed.failureCode, "VPBANK_CREDIT_EVIDENCE_CONFLICT");
      const duplicateReceipt = await db(TABLES.EMAIL_INGESTION_RECEIPTS).where("id", duplicate.receiptId).first();
      assert.equal(String(duplicateReceipt.metadata.duplicateOf), String(older.receiptId));
      const storedAsset = await db(TABLES.PERSONAL_DEBTS).where("id", assetId).first();
      const history = await getVpbankCreditHistory([storedAsset]);
      const profile = history.profiles.get(Number(assetId));
      assert.equal(profile.availableLimit, 18500000);
      assert.equal(profile.latestStatement.availableLimit, 19000000);
      assert.equal(history.logs.filter((row) => row.targetType === "VPBANK_CREDIT_STATEMENT").length, 1);
      assert.equal(Number(storedAsset.amount), 1000000);
    } finally {
      await db(TABLES.EMAIL_INGESTION_RECEIPTS).where({ mailbox_alias: mailboxAlias }).del();
      await db(TABLES.EMAIL_SYNC_CHECKPOINTS).where({ mailbox_alias: mailboxAlias }).del();
      if (assetId) {
        await db(TABLES.DOMAIN_EVENT_STORE).where({ source: "VPBANK_CREDIT", aggregate_id: String(assetId) }).del();
        await db(TABLES.CREDIT_RECONCILIATION_RECORDS).where("personal_debt_id", assetId).del();
        await db(TABLES.PERSONAL_DEBTS).where("id", assetId).del();
      }
    }
  });

  test("VPBank credit statements reconcile manual repayments against the applicable baseline", async () => {
    const mailboxAlias = `vpbank-manual-${Date.now()}@example.test`;
    const sender = {
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
    };
    let assetId;
    try {
      const [asset] = await db(TABLES.PERSONAL_DEBTS).insert({
        name: "VPBank manual payment fixture", amount: 1000000,
        debt_kind: "CREDIT_CARD", debt_initial_limit: 20000000, bank_name: "VPBank", card_last_digits: "2340",
      }).returning("*");
      assetId = asset.id;
      const statements = [
        [93001, "26/09/2026", "25/10/2026", "1,000,000"],
        [93002, "26/10/2026", "25/11/2026", "850,000"],
        [93004, "26/11/2026", "25/12/2026", "625,000"],
      ];
      for (const [uid, start, end, closing] of statements) {
        const result = await ingestEmailMessage({
          ...sender, uid,
          subject: "VPBank VISA Super Shopee Platinum Credit statement",
          html: `<p>VISA *2340</p><p>Statement period: ${start} to ${end}</p><table><tr><td>Closing balance</td><td>-${closing} VND</td></tr></table>`,
        }, { mailboxAlias });
        assert.equal(result.status, "APPLIED", JSON.stringify(result));
      }

      await db(TABLES.DEBT_PAYMENT_LOGS).insert([
        [100000, "2026-11-01"], [100000, "2026-11-25"],
        [150000, "2026-12-01"], [350000, "2026-12-10"], [100000, "2026-12-21"], [400000, "2026-12-26"],
      ].map(([amount, paymentDate]) => ({
        target_type: "PERSONAL_DEBT", target_id: assetId, amount, payment_date: paymentDate,
        reference_code: `manual-pay:${assetId}:${paymentDate}`,
        created_at: `${paymentDate}T09:00:00+07:00`,
      })));
      const movement = await ingestEmailMessage({
        ...sender, uid: 93003,
        subject: "VPBank xin thong bao bien dong so du The tin dung cua Quy khach",
        text: "+ 150,000 VND\nSo tien thay doi / Changed Amount\nThanh toan the tin dung\nNoi dung / Transaction Content\n19,300,000 VND\nHan muc con lai / Available Limit\nVISA *2340\n10/12/2026 13:13:37\nVPB9300300000001\nMa giao dich / Transaction Code",
      }, { mailboxAlias });
      assert.equal(movement.status, "APPLIED");

      const { logs } = await getVpbankCreditHistory([asset]);
      const november = logs.find((log) => log.statement?.cycleCloseDate === "2026-11-25").statement;
      assert.equal(november.manualRepaymentsAmount, 200000);
      assert.equal(november.limitDifference, -50000);
      assert.equal(november.estimatedInterest, 50000);
      const december = logs.find((log) => log.statement?.cycleCloseDate === "2026-12-25").statement;
      assert.equal(december.manualRepaymentsAmount, 100000);
      assert.equal(december.manualRepaymentNeedsReview, true);
      assert.equal(december.limitDifference, -25000);
      assert.equal(december.estimatedInterest, null);
    } finally {
      await db(TABLES.EMAIL_INGESTION_RECEIPTS).where({ mailbox_alias: mailboxAlias }).del();
      await db(TABLES.EMAIL_SYNC_CHECKPOINTS).where({ mailbox_alias: mailboxAlias }).del();
      if (assetId) {
        await db(TABLES.DEBT_PAYMENT_LOGS).where({ target_type: "PERSONAL_DEBT", target_id: assetId }).del();
        await db(TABLES.DOMAIN_EVENT_STORE).where({ source: "VPBANK_CREDIT", aggregate_id: String(assetId) }).del();
        await db(TABLES.CREDIT_RECONCILIATION_RECORDS).where("personal_debt_id", assetId).del();
        await db(TABLES.PERSONAL_DEBTS).where("id", assetId).del();
      }
    }
  });

  test("VPBank credit statements estimate interest only across consecutive no-movement cycles", async () => {
    const suffix = String(Date.now()).slice(-6);
    const mailboxAlias = `vpbank-interest-${suffix}@example.test`;
    let assetId;
    const statementEmail = (uid, start, end, closing) => ({
      uid,
      subject: "VPBank VISA Super Shopee Platinum Credit statement",
      from: "customercare@care.vpb.com.vn",
      authenticationResults: "mx.google.com; dkim=pass header.d=care.vpb.com.vn;",
      html: `<p>VISA *2340</p><p>Statement period: ${start} to ${end}</p><table><tr><td>Closing balance</td><td>${closing.toLocaleString("en-US")} VND</td></tr></table>`,
    });
    try {
      const [asset] = await db(TABLES.PERSONAL_DEBTS).insert({
        name: `VPBank interest observation ${suffix}`, amount: 1000000,
        debt_kind: "CREDIT_CARD", debt_initial_limit: 20000000, bank_name: "VPBank", card_last_digits: "2340",
      }).returning("*");
      assetId = asset.id;
      const statements = [
        statementEmail(92001, "26/09/2026", "25/10/2026", -1000000),
        statementEmail(92002, "26/10/2026", "25/11/2026", -1200000),
        statementEmail(92003, "26/11/2026", "25/12/2026", -1200000),
        statementEmail(92004, "26/12/2026", "25/01/2027", -1100000),
        statementEmail(92005, "26/02/2027", "25/03/2027", -1400000),
      ];
      for (const email of statements) {
        assert.equal((await ingestEmailMessage(email, { mailboxAlias })).status, "APPLIED");
      }

      const getStatements = async () => {
        const { logs } = await getVpbankCreditHistory([asset]);
        return new Map(logs.filter((log) => log.targetType === "VPBANK_CREDIT_STATEMENT")
          .map((log) => [log.paymentDate, log.statement]));
      };
      const before = await getStatements();
      assert.equal(before.get("2026-10-25").estimatedInterest, null);
      assert.equal(before.get("2026-11-25").estimatedInterest, 200000);
      assert.equal(before.get("2026-11-25").limitDifference, -200000);
      assert.equal(before.get("2026-12-25").estimatedInterest, 0);
      assert.equal(before.get("2026-12-25").limitDifference, 0);
      assert.equal(before.get("2027-01-25").estimatedInterest, null);
      assert.equal(before.get("2027-01-25").limitDifference, 100000);
      assert.equal(before.get("2027-03-25").estimatedInterest, null);
      assert.equal(before.get("2027-03-25").limitDifference, null);

      const lateMovement = {
        uid: 92006,
        subject: "VPBank xin thong bao bien dong so du The tin dung cua Quy khach",
        from: statements[0].from,
        authenticationResults: statements[0].authenticationResults,
        receivedAt: "2027-03-26T09:00:00+07:00",
        text: "- 100,000 VND\nSo tien thay doi / Changed Amount\nFOODY\nNoi dung / Transaction Content\n18,500,000 VND\nHan muc con lai / Available Limit\nVISA *2340\n20/11/2026 13:13:37\nVPB9200600000001\nMa giao dich / Transaction Code",
      };
      assert.equal((await ingestEmailMessage(lateMovement, { mailboxAlias })).status, "APPLIED");
      const after = await getStatements();
      assert.equal(after.get("2026-11-25").estimatedInterest, null);
      assert.equal(after.get("2026-11-25").limitDifference, 300000);
      assert.equal(after.get("2026-12-25").estimatedInterest, 0);
    } finally {
      await db(TABLES.EMAIL_INGESTION_RECEIPTS).where({ mailbox_alias: mailboxAlias }).del();
      await db(TABLES.EMAIL_SYNC_CHECKPOINTS).where({ mailbox_alias: mailboxAlias }).del();
      if (assetId) {
        await db(TABLES.DOMAIN_EVENT_STORE).where({ source: "VPBANK_CREDIT", aggregate_id: String(assetId) }).del();
        await db(TABLES.CREDIT_RECONCILIATION_RECORDS).where("personal_debt_id", assetId).del();
        await db(TABLES.PERSONAL_DEBTS).where("id", assetId).del();
      }
    }
  });
}


