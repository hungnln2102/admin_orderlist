require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { db, TABLES, COLS, withTransaction } = require("../../src/db");
const { activateVpbankBaselineInTrx } = require("../../src/domains/finance/services/vpbankBalanceSource");
const { processVpbankAppNotification } = require("../../src/domains/finance/services/vpbankAppNotificationService");
const { ingestEmailMessage } = require("../../src/domains/finance/services/vpbankEmailIngestionService");
const eventBus = require("../../src/events/eventBus");
const EVENTS = require("../../src/events/eventTypes");
const { handleVpbankDebtRepaymentRequest } = require("../../src/events/subscribers/vpbankDebtRepaymentSubscriber");
const { dispatchPendingEvents } = require("../../src/events/eventStoreService");

test("committed App/email arrivals automatically repay exactly once through durable Outbox", { timeout: 30000 }, async (t) => {
  eventBus.on(EVENTS.VPBANK_DEBT_REPAYMENT_REQUESTED, handleVpbankDebtRepaymentRequest);
  t.after(async () => {
    eventBus.removeListener(EVENTS.VPBANK_DEBT_REPAYMENT_REQUESTED, handleVpbankDebtRepaymentRequest);
    await db.destroy();
  });
  for (const mode of ["APP_FIRST", "EMAIL_FIRST", "WRONG_DESTINATION", "NOWAIT_RETRY"]) await t.test(mode, async (fixture) => {
    const suffix = String(Date.now()).slice(-7) + String(Math.floor(Math.random() * 100));
    const source = `03${suffix}`;
    const destination = `91${suffix}`;
    const reference = `FT${randomUUID().replaceAll("-", "").slice(0, 22).toUpperCase()}`;
    const mailboxAlias = `${reference.toLowerCase()}@example.test`;
    const occurredAt = new Date("2026-12-13T07:48:13Z");
    const [account] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
      label: reference, account_type: "bank", account_scope: "PERSONAL", account_number: source,
      bank_short_code: "VPB", bank_bin: "970432", balance: 300000, is_active: true, is_deleted: false,
    }).returning("*");
    await withTransaction((trx) => activateVpbankBaselineInTrx(trx, account.id, {
      balance: 300000, observedAt: "2026-12-12T00:00:00Z", evidenceId: reference, verifiedBy: "integration",
    }));
    await db(TABLES.BANK_INSTRUMENT_MAPPINGS).insert({ provider: "VPBANK", instrument_kind: "BANK_ACCOUNT",
      account_number: source, linked_financial_account_id: account.id, status: "ACTIVE" });
    const [debt] = await db(TABLES.PERSONAL_DEBTS).insert({ name: reference,
      debt_kind: "OVERDRAFT", bank_name: "VPBank", debt_account_number: destination, amount: 200000,
    }).returning("*");
    fixture.after(async () => {
      await db(TABLES.DOMAIN_EVENT_STORE).where("event_name", EVENTS.VPBANK_DEBT_REPAYMENT_REQUESTED)
        .whereRaw("payload ->> 'debtId' = ?", [String(debt.id)]).del();
      await db(TABLES.EMAIL_INGESTION_RECEIPTS).where("mailbox_alias", mailboxAlias).del();
      await db(TABLES.EMAIL_SYNC_CHECKPOINTS).where("mailbox_alias", mailboxAlias).del();
      await db(TABLES.CREDIT_RECONCILIATION_RECORDS).where("personal_debt_id", debt.id).del();
      await db(TABLES.DEBT_PAYMENT_LOGS).where({ target_type: "PERSONAL_DEBT", target_id: debt.id }).del();
      await db(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where("financial_account_id", account.id).del();
      await db(TABLES.VPBANK_RECOVERY_CASES).where(COLS.VPBANK_RECOVERY_CASES.ACCOUNT_ID, account.id).del();
      await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", account.id).del();
      await db(TABLES.BANK_INSTRUMENT_MAPPINGS).where("linked_financial_account_id", account.id).del();
      await db(TABLES.FINANCIAL_OBLIGATIONS).where({ obligation_type: "PERSONAL_DEBT", legacy_target_id: debt.id }).del();
      await db(TABLES.PERSONAL_DEBTS).where("id", debt.id).del();
      await db(TABLES.FINANCIAL_ACCOUNTS).where("id", account.id).del();
    });
    const debit = () => processVpbankAppNotification({ instrumentKind: "BANK_ACCOUNT", accountMask: source,
      direction: "out", amount: 100000, balance: 200000, bankReference: reference, receivedAt: occurredAt.getTime(), content: reference });
    const email = () => ingestEmailMessage({ uid: 1, subject: "Transfer successful",
      from: "vpbankonline@vpb.com.vn", authenticationResults: "mx.google.com; dkim=pass header.d=vpb.com.vn;",
      text: [`Ma giao dich: ${reference}`, "Ngay, gio giao dich: 13/12/2026 14:48:13", `Tai khoan trich no: ${source}`,
        "So tien trich no: 100,000 VND", `Tai khoan ghi co: ${mode === "WRONG_DESTINATION" ? `99${suffix}` : destination}`,
        "So tien ghi co: 100,000 VND", "Ten nguoi huong: TEST"].join("\n"),
    }, { mailboxAlias, uidValidity: 1 });
    await processVpbankAppNotification({ instrumentKind: "BANK_ACCOUNT", accountMask: destination,
      direction: "in", amount: 100000, balance: -100000, receivedAt: occurredAt.getTime(), content: "Balance observation only" });
    if (mode === "NOWAIT_RETRY") eventBus.removeListener(EVENTS.VPBANK_DEBT_REPAYMENT_REQUESTED, handleVpbankDebtRepaymentRequest);
    if (mode === "EMAIL_FIRST") { await email(); await debit(); }
    else { await debit(); await email(); }
    const requests = await db(TABLES.DOMAIN_EVENT_STORE).where("event_name", EVENTS.VPBANK_DEBT_REPAYMENT_REQUESTED)
      .whereRaw("payload ->> 'debtId' = ?", [String(debt.id)]);
    if (mode === "WRONG_DESTINATION") {
      assert.equal(requests.length, 0);
      assert.equal(Number((await db(TABLES.PERSONAL_DEBTS).where("id", debt.id).first()).amount), 200000);
      return;
    }
    assert.equal(requests.length, 1);
    if (mode === "NOWAIT_RETRY") {
      eventBus.on(EVENTS.VPBANK_DEBT_REPAYMENT_REQUESTED, handleVpbankDebtRepaymentRequest);
      const holder = await db.transaction();
      try {
        await holder(TABLES.EMAIL_INGESTION_RECEIPTS).where("id", requests[0].payload.emailReceiptId).forUpdate().first();
        await db(TABLES.DOMAIN_EVENT_STORE).where("id", requests[0].id).update({ status: "PENDING" });
        // Subscriber must fail NOWAIT, retain durable PENDING, and roll back debt/payment changes.
        await dispatchPendingEvents().catch((error) => {
          assert.match(String(error.message), /lock|55P03|could not obtain/i);
        });
        const blocked = await db(TABLES.DOMAIN_EVENT_STORE).where("id", requests[0].id).first();
        assert.equal(blocked.status, "PENDING");
        assert.equal(Number((await db(TABLES.PERSONAL_DEBTS).where("id", debt.id).first()).amount), 200000);
        assert.equal((await db(TABLES.DEBT_PAYMENT_LOGS).where({ target_type: "PERSONAL_DEBT", target_id: debt.id })).length, 0);
        assert.equal((await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", account.id)).length, 1);
      } finally { await holder.rollback(); }
      await dispatchPendingEvents();
      requests[0] = await db(TABLES.DOMAIN_EVENT_STORE).where("id", requests[0].id).first();
    }
    assert.equal(requests[0].status, "PUBLISHED", JSON.stringify(requests[0]));
    assert.equal(Number((await db(TABLES.PERSONAL_DEBTS).where("id", debt.id).first()).amount), 100000);
    assert.equal(Number((await db(TABLES.FINANCIAL_ACCOUNTS).where("id", account.id).first()).balance), 200000);
    assert.equal((await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", account.id)).length, 1);
    const observation = await db(TABLES.CREDIT_RECONCILIATION_RECORDS).where("personal_debt_id", debt.id).first();
    assert.equal(observation.evidence.paymentVerified, true);
    assert.ok(observation.evidence.debtPaymentLogId);
    await db(TABLES.DOMAIN_EVENT_STORE).where("id", requests[0].id).update({ status: "PENDING" });
    await dispatchPendingEvents();
    await debit(); await email();
    assert.equal((await db(TABLES.DEBT_PAYMENT_LOGS).where({ target_type: "PERSONAL_DEBT", target_id: debt.id })).length, 1);
    assert.equal((await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", account.id)).length, 1);
    assert.equal(Number((await db(TABLES.PERSONAL_DEBTS).where("id", debt.id).first()).amount), 100000);
  });
});
