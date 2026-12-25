const crypto = require("crypto");
const test = require("node:test");
const assert = require("node:assert/strict");

const testDatabaseUrl = String(process.env.TEST_DATABASE_URL || "");
const databaseName = testDatabaseUrl ? new URL(testDatabaseUrl).pathname : "";
if (!testDatabaseUrl || !/(^|[_-])test([_-]|$)/i.test(databaseName)) {
  test("VPBank app notification integration requires TEST_DATABASE_URL with a test database name", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = testDatabaseUrl;
  require("module-alias/register");
  const { db, TABLES, COLS, withTransaction } = require("@/db");
  const { applyVpbankBankMovementInTrx, processVpbankAppNotification, validateAndNormalizePayload } = require("@/domains/finance/services/vpbankAppNotificationService");
  const { processPaymentWebhook } = require("@/domains/payments/services/webhookPaymentService");
  const { processEmailMessageInTrx } = require("@/domains/finance/services/vpbankEmailIngestionService");

  const { activateVpbankBaselineInTrx } = require("@/domains/finance/services/vpbankBalanceSource");

  function activate(trx, accountId, balance) {
    return activateVpbankBaselineInTrx(trx, accountId, {
      balance, observedAt: "2026-12-01T00:00:00Z", evidenceId: "bank-fixture", verifiedBy: "integration",
    });
  }

  test.after(() => db.destroy());

  test("transfer email enriches an App log in either arrival order without changing its ledger", async () => {
    const rollback = new Error("Rollback transfer details fixture");
    await assert.rejects(withTransaction(async (trx) => {
      const accountNumber = "0399867512";
      const [account, other] = await trx(TABLES.FINANCIAL_ACCOUNTS).insert([accountNumber, "0399867513"].map((number) => ({
        label: "VPBank transfer details test", account_type: "bank", account_scope: "PERSONAL",
        account_number: number, bank_bin: "970432", bank_short_code: "VPB",
        bank_display_name: "VPBank", balance: 200000, is_active: true, is_deleted: false,
      }))).returning("id");
      await activate(trx, account.id, 200000);
      let expectedBalance = 200000;
      const [learned, keyword, manual, archived] = await trx(TABLES.PERSONAL_SPENDING_CATEGORIES)
        .insert(["learned", "keyword", "manual", "archived"].map((name) => ({
          name: `VPBank fixture ${name}`, code: `vpbank_fixture_${name}`, is_active: name !== "archived",
          keywords: JSON.stringify(name === "keyword" ? ["fixturekeyword"] : []),
        }))).returning("id");
      const cases = [
        { name: "outgoing before email", expected: learned },
        { name: "incoming after email", incoming: true, expected: learned },
        { name: "ambiguous app logs", ambiguous: true },
        { name: "manual before repeated email", manual: true, expected: manual },
        { name: "conflicting categories", conflict: true },
        { name: "other account", owner: other },
        { name: "opposite direction", direction: "INFLOW" },
        { name: "missing leading zero", remote: "938701457" },
        { name: "masked history", remote: "093***1458" },
        { name: "inactive category", category: archived },
        { name: "different beneficiary", beneficiary: "LE VAN B" },
        { name: "automatic history", source: "RULE" },
        { name: "unverified history", unverified: true },
      ];
      for (const [index, scenario] of cases.entries()) {
        const direction = scenario.incoming ? "INFLOW" : "OUTFLOW";
        const isOutgoing = direction === "OUTFLOW";
        const time = `2026-12-12T23:${20 + index}:46+07:00`;
        const reference = `FT2634348306361${index}`;
        const remoteAccount = String(938701450 + index).padStart(10, "0");
        const history = {
          financial_account_id: (scenario.owner || account).id, direction: scenario.direction || direction,
          source: "VPBANK_APP_NOTIFICATION", category_source: scenario.source || "MANUAL",
          category_id: (scenario.category || learned).id, occurred_at: "2026-12-10T00:00:00Z",
          amount: 20000, merchant_normalized: "fixture",
          metadata: { vpbankTransfer: {
            emailReceiptId: scenario.unverified ? null : index + 1, beneficiaryName: scenario.beneficiary || "Le Van A",
            [isOutgoing ? "destinationAccountNumber" : "sourceAccountNumber"]: scenario.remote || remoteAccount,
          } },
        };
        await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).insert(history);
        if (scenario.conflict) await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).insert({ ...history, category_id: manual.id });
        const email = () => processEmailMessageInTrx(trx, {
          uid: index + 1,
          subject: "Transfer successful",
          from: "vpbankonline@vpb.com.vn",
          authenticationResults: "mx.google.com; dkim=pass header.d=vpb.com.vn;",
          text: [
            `Ma giao dich: ${reference}`,
            `Ngay, gio giao dich: 12/12/2026 23:${20 + index}:46`,
            `Tai khoan trich no: ${isOutgoing ? accountNumber : remoteAccount}`,
            "So tien trich no: 10,000 VND",
            `Tai khoan ghi co: ${isOutgoing ? remoteAccount : accountNumber}`,
            "So tien ghi co: 10,000 VND",
            "Ten nguoi huong: LE VAN A",
          ].join("\n"),
        }, { mailboxAlias: "transfer-fixture@example.test", folderName: "INBOX", uidValidity: 1 });
        const app = (offset = 0) => applyVpbankBankMovementInTrx(trx, account.id, validateAndNormalizePayload({
          accountMask: accountNumber, direction, amount: 10000, content: "fixturekeyword",
          balance: expectedBalance + (isOutgoing ? -10000 : 10000) * (offset ? 2 : 1),
          occurredAt: new Date(new Date(time).getTime() + 3000 + offset).toISOString(),
          ...(!scenario.ambiguous ? { bankReference: reference } : {}),
        }));
        if (scenario.incoming) await email();
        const result = await app();
        if (scenario.ambiguous) await app(1000);
        if (scenario.manual) await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where("id", result.transactionId)
          .update({ category_source: "MANUAL", category_id: manual.id });
        if (!scenario.incoming) await email();
        if (scenario.manual) await email();
        const log = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where("id", result.transactionId).first();
        assert.equal(log.category_id, (scenario.expected || keyword).id, scenario.name);
        assert.equal(log.category_source, scenario.manual ? "MANUAL" : "RULE", scenario.name);
        if (scenario.ambiguous) {
          assert.equal(log.metadata.vpbankTransfer, undefined);
        } else {
          assert.equal(log.metadata.vpbankTransfer[isOutgoing ? "destinationAccountNumber" : "sourceAccountNumber"], remoteAccount);
          assert.equal(log.metadata.vpbankTransfer.beneficiaryName, "LE VAN A");
        }
        const transfers = await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", account.id);
        assert.equal(transfers.length, index + (index >= 2 ? 2 : 1));
        const current = await trx(TABLES.FINANCIAL_ACCOUNTS).where("id", account.id).first();
        expectedBalance += (isOutgoing ? -10000 : 10000) * (scenario.ambiguous ? 2 : 1);
        assert.equal(Number(current.balance), expectedBalance, scenario.name);
      }
      throw rollback;
    }), (error) => {
      if (error !== rollback) throw error;
      return true;
    });
  });

  test("VPBank app notifications update financial_accounts by mask, respect observed balance, prevent duplicates and guard late arrivals", async () => {
    const [ledgerSchema, ledgerTable] = TABLES.FINANCIAL_ACCOUNT_LEDGER.split(".");
    assert.ok(await db.schema.withSchema(ledgerSchema).hasColumn(ledgerTable, COLS.FINANCIAL_ACCOUNT_LEDGER.RECEIPT_ID),
      "Run pending migrations on TEST_DATABASE_URL before running this test");
    const suffix = String(Date.now()).slice(-4);
    const personalAccNum = `039900${suffix}`;
    const shopAccNum = `889900${suffix}`;
    const duplicatePrefixAccNum = `039911${suffix}`;
    const personalMask = `03****${suffix.slice(-2)}`;
    const shopMask = `88****${suffix.slice(-2)}`;
    const createdAccountIds = [];

    try {
      const [personalAcc] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
        label: `VPB Personal App Test ${suffix}`,
        account_type: "bank",
        account_scope: "PERSONAL",
        account_number: personalAccNum,
        bank_bin: "970432",
        bank_short_code: "VPB",
        bank_display_name: "VPBank (VPB)",
        balance: 1250000,
        total_received: 0,
        total_withdrawn: 0,
        is_active: true,
        is_deleted: false,
      }).returning("id");
      const personalId = Number(personalAcc.id || personalAcc);
      createdAccountIds.push(personalId);

      const [shopAcc] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
        label: `VPB Shop App Test ${suffix}`,
        account_type: "bank",
        account_scope: "SHOP",
        account_number: shopAccNum,
        bank_bin: "970432",
        bank_short_code: "VPB",
        bank_display_name: "VPBank (VPB)",
        balance: 500000,
        total_received: 0,
        total_withdrawn: 0,
        is_active: true,
        is_deleted: false,
      }).returning("id");
      const shopId = Number(shopAcc.id || shopAcc);
      createdAccountIds.push(shopId);
      await withTransaction(async (trx) => {
        await activate(trx, personalId, 1250000);
        await activate(trx, shopId, 500000);
      });

      // 1. Biến động trừ tiền trên tài khoản cá nhân: dùng số dư từ thông báo làm nguồn sự thật
      const fp1 = crypto.randomBytes(16).toString("hex");
      const firstReference = "VPB" + fp1;
      const t1 = new Date("2026-12-03T08:44:08+07:00").getTime();
      const firstResult = await processVpbankAppNotification({
        accountMask: personalMask,
        direction: "out",
        amount: 50000,
        balance: 1180000,
        content: "GrabFood an trua test",
        receivedAt: t1,
        fingerprint: fp1,
        bankReference: firstReference,
      });

      assert.equal(firstResult.applied, true);
      assert.equal(firstResult.duplicate, false);
      assert.equal(firstResult.financialAccountId, personalId);
      assert.equal(firstResult.balanceAfter, 1180000);
      assert.equal(firstResult.receiptId, null);

      const personalAfter1 = await db(TABLES.FINANCIAL_ACCOUNTS).where(COLS.FINANCIAL_ACCOUNTS.ID, personalId).first();
      assert.equal(Number(personalAfter1.balance), 1180000);
      assert.equal(Number(personalAfter1.total_withdrawn), 50000);

      const log1 = await db(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS)
        .where(COLS.PERSONAL_DEBIT_TRANSACTION_LOGS.ID, firstResult.transactionId)
        .first();
      assert.equal(log1.merchant_normalized, "GrabFood an trua test");
      assert.equal(Number(log1.observed_balance_after), 1180000);
      assert.equal(log1.source, "VPBANK_APP_NOTIFICATION");
      const personalLedger = await db(TABLES.FINANCIAL_ACCOUNT_LEDGER)
        .where(COLS.FINANCIAL_ACCOUNT_LEDGER.ID, log1.financial_account_ledger_id)
        .first();
      assert.equal(personalLedger.receipt_id, null);

      const emailEvidence = validateAndNormalizePayload({
        accountMask: personalAccNum,
        direction: "out",
        amount: 50000,
        balance: 1180000,
        occurredAt: new Date(t1 - 1000).toISOString(),
        bankReference: firstReference,
      });
      const emailMatch = await withTransaction((trx) =>
        applyVpbankBankMovementInTrx(trx, personalId, { ...emailEvidence, fromEmail: true }));
      assert.equal(emailMatch.duplicate, true);
      assert.equal(Number(emailMatch.transactionId), firstResult.transactionId);
      assert.equal(emailMatch.receiptId, null);

      // 2. Gửi lại cùng fingerprint -> idempotent
      const dupResult = await processVpbankAppNotification({
        accountMask: personalMask,
        direction: "out",
        amount: 50000,
        balance: 1180000,
        content: "GrabFood an trua test",
        receivedAt: t1,
        fingerprint: fp1,
        bankReference: firstReference,
      });
      assert.equal(dupResult.applied, true);
      assert.equal(dupResult.duplicate, true);
      assert.equal(dupResult.receiptId, firstResult.receiptId);
      const personalAfterDup = await db(TABLES.FINANCIAL_ACCOUNTS).where(COLS.FINANCIAL_ACCOUNTS.ID, personalId).first();
      assert.equal(Number(personalAfterDup.total_withdrawn), 50000);

      // 3. Thông báo cũ hơn đến muộn -> ghi log lịch sử LATE_ALREADY_COVERED nhưng không ghi đè số dư mới hơn
      const fpLate = crypto.randomBytes(16).toString("hex");
      const lateResult = await processVpbankAppNotification({
        accountMask: personalMask,
        direction: "in",
        amount: 100000,
        balance: 1230000,
        content: "Tin cu den muon",
        receivedAt: t1 - 60000,
        fingerprint: fpLate,
      });
      assert.equal(lateResult.applied, true);
      assert.equal(lateResult.balanceAfter, 1180000);
      const personalAfterLate = await db(TABLES.FINANCIAL_ACCOUNTS).where(COLS.FINANCIAL_ACCOUNTS.ID, personalId).first();
      assert.equal(Number(personalAfterLate.balance), 1180000);

      await Promise.all([
        processVpbankAppNotification({
          accountMask: personalMask, direction: "in", amount: 20000, balance: 1200000, receivedAt: t1 + 60000,
        }),
        processVpbankAppNotification({
          accountMask: personalMask, direction: "out", amount: 10000, balance: 1190000, receivedAt: t1 + 120000,
        }),
      ]);
      const personalAfterConcurrent = await db(TABLES.FINANCIAL_ACCOUNTS)
        .where(COLS.FINANCIAL_ACCOUNTS.ID, personalId)
        .first();
      assert.equal(Number(personalAfterConcurrent.balance), 1190000);
      assert.equal(Number(personalAfterConcurrent.total_received), 120000);
      assert.equal(Number(personalAfterConcurrent.total_withdrawn), 60000);

      for (const [index, fromEmail] of [false, true].entries()) {
        const interest = validateAndNormalizePayload({
          accountMask: personalAccNum,
          direction: fromEmail ? "out" : "in",
          amount: 8063,
          balance: 1190000 + (index + 1) * 8063,
          content: "VPBank daily interest",
          occurredAt: new Date(t1 + (index + 1) * 86400000).toISOString(),
        });
        const result = await withTransaction((trx) =>
          applyVpbankBankMovementInTrx(trx, personalId, { ...interest, fromEmail }));
        assert.equal(result.applied, true);
        assert.equal(result.duplicate, false);
        assert.equal(result.receiptId, null);
      }
      const personalReceipts = await db(TABLES.PAYMENT_RECEIPT)
        .where(COLS.PAYMENT_RECEIPT.FINANCIAL_ACCOUNT_ID, personalId);
      assert.equal(personalReceipts.length, 0);
      const event = COLS.DOMAIN_EVENT_STORE;
      const personalReceiptEvents = await db(TABLES.DOMAIN_EVENT_STORE)
        .where(event.ACTION, "VPBANK_NOTIFICATION_RECEIVED")
        .where((query) => query
          .whereLike(event.IDEMPOTENCY_KEY, `VPBANK_APP_NOTIFICATION:${personalId}:%`)
          .orWhereLike(event.IDEMPOTENCY_KEY, `vpbank-webhook:${personalId}:%`));
      assert.equal(personalReceiptEvents.length, 0);
      const interestLogs = await db(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS)
        .where(COLS.PERSONAL_DEBIT_TRANSACTION_LOGS.FINANCIAL_ACCOUNT_ID, personalId)
        .where(COLS.PERSONAL_DEBIT_TRANSACTION_LOGS.AMOUNT, 8063);
      assert.equal(interestLogs.length, 2);

      // 4. Biến động cộng tiền trên tài khoản SHOP -> tách biệt hoàn toàn với tài khoản cá nhân
      const fpShop = crypto.randomBytes(16).toString("hex");
      const shopResult = await processVpbankAppNotification({
        accountMask: shopMask,
        direction: "in",
        amount: 200000,
        balance: 700000,
        content: "CASHIN SHOP ORDER 01",
        receivedAt: t1,
        fingerprint: fpShop,
      });
      assert.equal(shopResult.applied, true);
      assert.equal(shopResult.financialAccountId, shopId);
      assert.equal(shopResult.balanceAfter, 700000);
      assert.ok(shopResult.receiptId);

      const notifyShop = (receivedAt, balance, fingerprint = crypto.randomBytes(16).toString("hex")) =>
        processVpbankAppNotification({
          accountMask: shopMask,
          direction: "in",
          amount: 10000,
          balance,
          receivedAt,
          fingerprint,
        });
      const earlyShop = await notifyShop(t1 - 120000, 600000);
      const middleShop = await notifyShop(t1 - 60000, 650000);
      assert.equal(earlyShop.balanceAfter, 700000);
      assert.equal(middleShop.balanceAfter, 700000);

      const concurrentFingerprint = crypto.randomBytes(16).toString("hex");
      const concurrent = await Promise.all([
        notifyShop(t1 + 120000, 710000, concurrentFingerprint),
        notifyShop(t1 + 120000, 710000, concurrentFingerprint),
      ]);
      assert.equal(concurrent.filter((result) => result.duplicate).length, 1);
      const shopAfter = await db(TABLES.FINANCIAL_ACCOUNTS).where(COLS.FINANCIAL_ACCOUNTS.ID, shopId).first();
      assert.equal(Number(shopAfter.balance), 710000);
      assert.equal(Number(shopAfter.total_received), 230000);

      for (const [index, appFirst] of [true, false].entries()) {
        const reference = `VPBTEST${crypto.randomBytes(8).toString("hex")}`;
        const observedShopBalance = 730000 + index;
        const notify = () => processVpbankAppNotification({
          accountMask: shopAccNum, direction: "in", amount: 10001, balance: observedShopBalance,
          bankReference: reference, receivedAt: t1 + (index + 3) * 60000,
        });
        const sepay = () => processPaymentWebhook({
          id: reference, gateway: "VPBank", accountNumber: shopAccNum, referenceCode: reference,
          transferAmount: 10001, transferType: "in", transactionDate: new Date(t1 + (index + 3) * 60000).toISOString(),
        });
        const first = await (appFirst ? notify() : sepay());
        const second = await (appFirst ? sepay() : notify());
        assert.equal(String(first.receiptId), String(second.receiptId));
        const receipts = await db(TABLES.PAYMENT_RECEIPT).where({ financial_account_id: shopId, reference_code: reference });
        assert.equal(receipts.length, 1);
        const ledgers = await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where({ receipt_id: first.receiptId });
        assert.equal(ledgers.length, 1);
        const account = await db(TABLES.FINANCIAL_ACCOUNTS).where({ id: shopId }).first();
        assert.equal(Number(account.balance), observedShopBalance);
        assert.equal(Number(account.total_received), 230000 + 10001 * (index + 1));
      }

      // 5. Không khớp tài khoản -> ACCOUNT_NOT_FOUND
      const unmapped = await processVpbankAppNotification({
        accountMask: "99****00",
        direction: "in",
        amount: 10000,
        balance: 10000,
        content: "Khong khop",
        receivedAt: t1,
      });
      assert.equal(unmapped.applied, false);
      assert.equal(unmapped.reason, "ACCOUNT_NOT_FOUND");

      // 6. Trùng mask giữa 2 tài khoản -> AMBIGUOUS_ACCOUNT, không cập nhật nhầm
      const [dupAcc] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
        label: `VPB Duplicate Mask ${suffix}`,
        account_type: "bank",
        account_scope: "PERSONAL",
        account_number: duplicatePrefixAccNum,
        bank_bin: "970432",
        bank_short_code: "VPB",
        balance: 900000,
        is_active: true,
        is_deleted: false,
      }).returning("id");
      createdAccountIds.push(Number(dupAcc.id || dupAcc));

      const ambiguous = await processVpbankAppNotification({
        accountMask: personalMask,
        direction: "out",
        amount: 20000,
        balance: 1160000,
        content: "Trung mask",
        receivedAt: t1 + 60000,
      });
      assert.equal(ambiguous.applied, false);
      assert.equal(ambiguous.reason, "AMBIGUOUS_ACCOUNT");
    } finally {
      if (createdAccountIds.length > 0) {
        const receiptIds = await db(TABLES.PAYMENT_RECEIPT)
          .whereIn(COLS.PAYMENT_RECEIPT.FINANCIAL_ACCOUNT_ID, createdAccountIds)
          .pluck(COLS.PAYMENT_RECEIPT.ID);
        await db(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).whereIn("financial_account_id", createdAccountIds).del();
        await db(TABLES.VPBANK_RECOVERY_CASES).whereIn(COLS.VPBANK_RECOVERY_CASES.ACCOUNT_ID, createdAccountIds).del();
        await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).whereIn("financial_account_id", createdAccountIds).del();
        await db(TABLES.DOMAIN_EVENT_STORE)
          .where("aggregate_type", "FINANCIAL_ACCOUNT")
          .whereIn("aggregate_id", createdAccountIds.map(String))
          .del();
        await db(TABLES.DOMAIN_EVENT_STORE)
          .where("aggregate_type", "FINANCE_PERSONAL_DEBIT")
          .whereRaw("payload->>'financialAccountId' = ANY(?)", [createdAccountIds.map(String)])
          .del();
        await db(TABLES.DOMAIN_EVENT_STORE)
          .where("aggregate_type", "PAYMENT_RECEIPT")
          .whereIn("aggregate_id", receiptIds.map(String))
          .del();
        await db(TABLES.DOMAIN_EVENT_STORE)
          .where("aggregate_type", "WEBHOOK")
          .whereRaw("payload->'payment'->>'receiptId' = ANY(?)", [receiptIds.map(String)])
          .del();
        await db(TABLES.PAYMENT_RECEIPT).whereIn(COLS.PAYMENT_RECEIPT.ID, receiptIds).del();
        await db(TABLES.FINANCIAL_ACCOUNTS).whereIn("id", createdAccountIds).del();
      }
    }
  });
}
