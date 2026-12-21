const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, randomInt } = require("node:crypto");

const database = process.env.TEST_DATABASE_URL;
if (!database || !/(^|[_-])test([_-]|$)/i.test(new URL(database).pathname)) {
  test.skip("VPBank ownership requires TEST_DATABASE_URL pointing to a test database", () => {});
} else {
  process.env.DATABASE_URL = database;
  require("module-alias/register");
  const { db, TABLES, COLS, withTransaction } = require("@/db");
  const { processPaymentWebhook } = require("@/domains/payments/services/webhookPaymentService");
  const { handleIncomingWebhook } = require("@/domains/webhooks/services/webhookService");
  const { activateVpbankBaselineInTrx } = require("@/domains/finance/services/vpbankBalanceSource");
  const { processVpbankAppNotification, applyVpbankBankMovementInTrx } = require("@/domains/finance/services/vpbankAppNotificationService");
  const { ORDER_STATUS } = require("@/constants/orderStatus");
  const cutover = "2026-10-01T00:00:00.000Z";
  const stamp = randomUUID().replaceAll("-", "").slice(0, 12);
  const number = String(randomInt(1000000000, 9999999999));
  const amount = 17221;
  function incoming(reference, minute = 1) {
    return { transaction_id: stamp + reference, referenceCode: stamp + reference, accountNumber: number,
      gateway: "VPBank", transferType: "in", transferAmount: amount, content: "TEST-" + stamp,
      transactionDate: new Date(Date.parse(cutover) + minute * 60000).toISOString() };
  }
  let account;
  let order;
  test.before(async () => {
    [account] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
      account_type: "bank", account_scope: "PERSONAL", account_number: number, bank_bin: "970432",
      bank_short_code: "VPB", label: "VPBank ownership test", balance: 100000, is_active: true, is_deleted: false,
    }).returning("*");
    [order] = await db(TABLES.ORDER_LIST).insert({
      id_order: "TEST-" + stamp, customer: "Fixture", status: ORDER_STATUS.UNPAID, price: amount, days: 30,
    }).returning("*");
  });
  const allLedgers = () => db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", account.id);
  const ledgers = () => allLedgers().whereNot("entry_type", "vpbank_recovery_adj");
  const accountState = () => db(TABLES.FINANCIAL_ACCOUNTS).where("id", account.id).first();
  test.after(async () => {
    try {
      await db(TABLES.SEPAY_WEBHOOK_INBOX).where("content", "TEST-" + stamp).del();
      await db(TABLES.VPBANK_APP_EVIDENCE).where("account_mask", number).del();
      if (order) await db(TABLES.ORDER_LIST).where("id", order.id).del();
      if (account) {
        await db(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where("financial_account_id", account.id).del();
        const C = COLS.VPBANK_RECOVERY_CASES;
        const P = COLS.VPBANK_RECOVERY_ALLOCATIONS;
        const cases = () => db(TABLES.VPBANK_RECOVERY_CASES).where(C.ACCOUNT_ID, account.id);
        await db(TABLES.VPBANK_RECOVERY_ALLOCATIONS).whereIn(P.CASE_ID, cases().select(C.ID)).del();
        await cases().del();
        await allLedgers().del();
        await db(TABLES.DOMAIN_EVENT_STORE).where("aggregate_type", "FINANCIAL_ACCOUNT").where("aggregate_id", String(account.id)).del();
        await db(TABLES.DOMAIN_EVENT_STORE).whereRaw("payload->>'financialAccountId' = ?", [String(account.id)]).del();
        await db(TABLES.DOMAIN_EVENT_STORE).whereLike("aggregate_id", stamp + "%").del();
        await db(TABLES.FINANCIAL_ACCOUNTS).where("id", account.id).del();
      }
    } finally {
      await db.destroy();
    }
  });

  test("PERSONAL webhook waits for verified cutover, reconciles Android once in all orders, shields shop order", async () => {
    const pending = incoming("PENDING");
    assert.equal((await processPaymentWebhook(pending)).reason, "BASELINE_REQUIRED");
    await withTransaction((trx) => activateVpbankBaselineInTrx(trx, account.id, {
      balance: 100000, observedAt: cutover, evidenceId: stamp, verifiedBy: "integration",
    }));
    for (const minute of [-1, 0]) {
      assert.equal((await processPaymentWebhook(incoming("HISTORY" + Math.abs(minute), minute))).reason, "BEFORE_CUTOVER_REVIEW");
    }
    assert.equal((await ledgers()).length, 0);
    for (const [index, mode] of ["app-first", "sepay-first", "simultaneous"].entries()) {
      const payload = incoming("MATCH" + index, index + 2);
      const webhook = () => processPaymentWebhook(payload);
      const app = () => processVpbankAppNotification({ accountMask: number, amount, direction: "in",
        occurredAt: payload.transactionDate, balance: 100001 + amount * (index + 1), bankReference: payload.referenceCode });
      if (mode === "app-first") { await app(); await webhook(); }
      if (mode === "sepay-first") { await webhook(); await app(); }
      if (mode === "simultaneous") await Promise.all([app(), webhook()]);
      const replay = await webhook();
      assert.equal(replay.duplicate, true, mode);
      assert.equal((await ledgers()).length, index + 1, mode);
      const row = await ledgers().orderBy("id", "desc").first();
      assert.equal(row.metadata.bankReconciliation.status, index === 0 ? "DISCREPANCY" : "MATCHED", mode);
      assert.equal(row.metadata.bankReconciliation.delta, index === 0 ? 1 : 0, mode);
      assert.equal(row.metadata.bankReconciliation.source, "SEPAY", mode);
      assert.equal(Number((await accountState()).balance), 100001 + amount * (index + 1), mode);
    }
    const other = incoming("DISTINCT", 4);
    await processPaymentWebhook(other);
    assert.equal((await ledgers()).length, 4);
    assert.equal(Number((await accountState()).total_received), amount * 4);
    for (const patch of [{ gateway: "MBBANK" }, { accountNumber: "00009991" }, { transferType: "out" }, { transferAmount: amount + 1 }]) {
      assert.equal((await processPaymentWebhook({ ...other, ...patch })).reviewRequired, true);
    }
    assert.equal((await ledgers()).length, 4);
    assert.equal(Number((await accountState()).balance), 100001 + amount * 4);
    const original = await db(TABLES.SEPAY_WEBHOOK_INBOX).where("transaction_id", "provider:" + other.transaction_id).first();
    assert.equal(original.account_number, number);
    assert.equal(Number(original.amount), amount);
    assert.equal((await db(TABLES.ORDER_LIST).where("id", order.id).first()).status, ORDER_STATUS.UNPAID);
    assert.equal((await db(TABLES.PAYMENT_RECEIPT).where("financial_account_id", account.id)
      .orWhereLike("sepay_transaction_id", stamp + "%")).length, 0);
  });

  test("unknown account and missing bank are retained in review before any shop allocation", async () => {
    for (const [suffix, fields] of [["BANK", { gateway: "" }], ["ACCOUNT", { accountNumber: "000" + number }]]) {
      const payload = { ...incoming(suffix), ...fields };
      const result = await processPaymentWebhook(payload);
      assert.equal(result.reviewRequired, true);
      const review = await db(TABLES.SEPAY_WEBHOOK_INBOX).where("transaction_id", "provider:" + payload.transaction_id).first();
      assert.equal(review.status, "REVIEW");
      assert.equal(review.account_number, payload.accountNumber);
      assert.equal(Number(review.amount), amount);
      assert.equal(await db(TABLES.PAYMENT_RECEIPT).where("sepay_transaction_id", payload.transaction_id).first(), undefined);
    }
    for (const [suffix, date] of [["DATE", "2026-11-03"], ["INVALID", "2026-02-30T09:14:00+07:00"]]) {
      const { payment } = await handleIncomingWebhook({ ...incoming(suffix), transactionDate: date });
      assert.equal(payment.reason, "MISSING_TRANSACTION_TIME");
    }
    const countBefore = (await ledgers()).length;
    const { transferAmount, ...noAmount } = incoming("NOAMOUNT");
    const { payment } = await handleIncomingWebhook({ ...noAmount, accumulatedAmount: transferAmount });
    assert.equal(payment.success, false);
    assert.equal((await ledgers()).length, countBefore);
  });

  test("a failed outbox insert rolls back the bank movement and allows one retry", async () => {
    const movement = { source: "VPBANK_EMAIL_SYNC", direction: "OUTFLOW", amount, occurredAt: incoming("ROLLBACK", 8).transactionDate,
      businessKey: stamp + "ROLLBACK", bankReference: stamp + "ROLLBACK", accountMask: number };
    const before = await accountState();
    const rows = (await ledgers()).length;
    await assert.rejects(withTransaction(async (trx) => {
      const failing = new Proxy(trx, { apply(target, self, args) {
        const query = Reflect.apply(target, self, args);
        if (args[0] === TABLES.DOMAIN_EVENT_STORE) {
          const insert = query.insert.bind(query);
          query.insert = (data) => insert({ ...data, [COLS.DOMAIN_EVENT_STORE.EVENT_NAME]: null });
        }
        return query;
      } });
      await applyVpbankBankMovementInTrx(failing, account.id, movement);
    }), { code: "23502", column: COLS.DOMAIN_EVENT_STORE.EVENT_NAME });
    assert.equal((await ledgers()).length, rows);
    assert.equal((await accountState()).balance, before.balance);
    const retry = () => withTransaction((trx) => applyVpbankBankMovementInTrx(trx, account.id, movement));
    assert.equal((await retry()).duplicate, false);
    assert.equal((await retry()).duplicate, true);
    assert.equal((await ledgers()).length, rows + 1);
    assert.equal(Number((await accountState()).balance), Number(before.balance) - amount);
  });

  test("ambiguous owner holds the webhook before creating any receipt or ledger", async () => {
    const [shop] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
      account_type: "bank", account_scope: "SHOP", account_number: number.slice(0, 3) + " " + number.slice(3),
      bank_short_code: "VPB", label: "VPBank duplicate routing fixture", balance: 100000, is_active: true, is_deleted: false,
    }).returning("id");
    try {
      const payload = incoming("AMBIGUOUS", 11);
      const before = await accountState();
      assert.equal((await processPaymentWebhook(payload)).reviewRequired, true);
      assert.equal((await accountState()).balance, before.balance);
      assert.equal((await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", shop.id)).length, 0);
      assert.equal(await db(TABLES.PAYMENT_RECEIPT).where("sepay_transaction_id", payload.transaction_id).first(), undefined);
    } finally {
      await db(TABLES.FINANCIAL_ACCOUNTS).where("id", shop.id).del();
    }
  });

  test("late unique movement recomputes the later discrepancy and indistinguishable app retries remain in review", async () => {
    const opening = Number((await accountState()).balance);
    const lateApp = { accountMask: number, direction: "in", amount: 321, content: "bank fixture",
      occurredAt: incoming("LATER", 20).transactionDate, balance: opening + 321 + 197 };
    const later = await processVpbankAppNotification(lateApp);
    const projection = async () => (await ledgers().where("id", later.ledgerId).first()).metadata.bankReconciliation;
    assert.equal((await projection()).delta, 197);
    const repeat = await processVpbankAppNotification({ ...lateApp, occurredAt: incoming("LATER", 21).transactionDate });
    assert.equal(repeat.reason, "AMBIGUOUS_TRANSACTION");
    assert.equal(Number((await accountState()).balance), opening + 518);
    await processPaymentWebhook({ ...incoming("EARLIER", 15), transferAmount: 197 });
    assert.equal((await projection()).delta, 0);
    assert.equal((await projection()).status, "MATCHED");
    assert.equal(Number((await accountState()).balance), opening + 518);
  });

  test("an applied Android notification remains bound to its original account after reassignment", async () => {
    const notification = { accountMask: number, amount: 591, direction: "in", balance: 100591,
      occurredAt: incoming("ORIGINAL", 10).transactionDate, bankReference: stamp + "ORIGINAL" };
    const first = await processVpbankAppNotification(notification);
    assert.equal(first.financialAccountId, Number(account.id));
    await db(TABLES.FINANCIAL_ACCOUNTS).where("id", account.id).update({ is_active: false, account_number: "0" + number });
    const [replacement] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
      account_scope: "PERSONAL", account_type: "bank", bank_short_code: "VPB", account_number: number,
      label: "VPBank replacement", balance: 100000, is_active: true, is_deleted: false,
    }).returning("id");
    try {
      await withTransaction((trx) => activateVpbankBaselineInTrx(trx, replacement.id, {
        balance: 100000, observedAt: cutover, evidenceId: stamp, verifiedBy: "integration",
      }));
      const replay = await processVpbankAppNotification(notification);
      assert.equal(replay.duplicate, true);
      assert.equal(replay.financialAccountId, Number(account.id));
      assert.equal((await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", replacement.id)).length, 0);
      assert.equal(Number((await db(TABLES.FINANCIAL_ACCOUNTS).where("id", replacement.id).first()).balance), 100000);
    } finally {
      await db(TABLES.DOMAIN_EVENT_STORE).where("aggregate_type", "FINANCIAL_ACCOUNT").where("aggregate_id", String(replacement.id)).del();
      await db(TABLES.FINANCIAL_ACCOUNTS).where("id", replacement.id).del();
    }
  });
}
