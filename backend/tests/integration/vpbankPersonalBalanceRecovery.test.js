const test = require("node:test");
const assert = require("node:assert/strict");
const { randomInt, randomUUID } = require("node:crypto");

const database = process.env.TEST_DATABASE_URL;
if (!database || !/(^|[_-])test([_-]|$)/i.test(new URL(database).pathname)) {
  test.skip("VPBank recovery requires TEST_DATABASE_URL pointing to a test database", () => {});
} else {
  process.env.DATABASE_URL = database;
  require("module-alias/register");
  const { db, TABLES, COLS, withTransaction } = require("@/db");
  const { activateVpbankBaselineInTrx } = require("@/domains/finance/services/vpbankBalanceSource");
  const { applyVpbankBankMovementInTrx, processVpbankAppNotification } = require("@/domains/finance/services/vpbankAppNotificationService");
  const { listRecoveryCases, allocateRecovery, reverseRecoveryAllocation } = require("@/domains/finance/services/vpbankPersonalBalanceRecoveryService");

  const C = COLS.VPBANK_RECOVERY_CASES;
  const P = COLS.VPBANK_RECOVERY_ALLOCATIONS;
  const opening = 10000;
  const cutover = "2026-10-01T00:00:00.000Z";
  const earlier = "2026-10-01T00:03:00.000Z";
  const observedAt = "2026-10-01T00:10:00.000Z";

  async function fixture(t) {
    const reference = randomUUID().replaceAll("-", "");
    const number = String(randomInt(1000000000, 9999999999));
    const [account] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
      account_type: "bank", account_scope: "PERSONAL", account_number: number,
      bank_bin: "970432", bank_short_code: "VPB", label: "VPBank recovery test",
      balance: opening, is_active: true, is_deleted: false,
    }).returning("id");
    const cases = () => db(TABLES.VPBANK_RECOVERY_CASES).where(C.ACCOUNT_ID, account.id);
    const ledgers = () => db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", account.id);
    const state = () => db(TABLES.FINANCIAL_ACCOUNTS).where("id", account.id).first();
    t.after(async () => {
      await db(TABLES.VPBANK_RECOVERY_ALLOCATIONS).whereIn(P.CASE_ID, cases().select(C.ID)).del();
      await cases().del();
      await db(TABLES.VPBANK_APP_EVIDENCE).where("account_mask", number).del();
      await db(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where("financial_account_id", account.id).del();
      await ledgers().del();
      await db(TABLES.DOMAIN_EVENT_STORE).where("aggregate_type", "FINANCIAL_ACCOUNT").where("aggregate_id", String(account.id)).del();
      await db(TABLES.DOMAIN_EVENT_STORE).whereRaw("payload->>'financialAccountId' = ?", [String(account.id)]).del();
      await db(TABLES.FINANCIAL_ACCOUNTS).where("id", account.id).del();
    });
    await withTransaction((trx) => activateVpbankBaselineInTrx(trx, account.id, {
      balance: opening, observedAt: cutover, evidenceId: reference, verifiedBy: "integration",
    }));
    return {
      latest: async () => (await listRecoveryCases({ accountId: account.id })).cases[0],
      notify: (delta, overrides = {}) => processVpbankAppNotification({
        accountMask: number, amount: 100, direction: "in", balance: opening + 100 + delta,
        occurredAt: observedAt, bankReference: reference, ...overrides,
      }),
      lateInflow: (amount, occurredAt = earlier) => withTransaction((trx) => applyVpbankBankMovementInTrx(trx, account.id, {
        source: "SEPAY", direction: "INFLOW", amount, occurredAt,
        businessKey: reference + "LATE", bankReference: reference + "LATE", accountMask: number,
      })),
      state,
      adjustments: () => ledgers().where("entry_type", "vpbank_recovery_adj").orderBy("id"),
    };
  }

  function allocation(amount, key, description = "Fixture allocation") {
    return { amount, description, idempotencyKey: key, actorId: "1" };
  }

  test.after(() => db.destroy());

  for (const delta of [300, -300]) {
    test(`a signed recovery adjustment of ${delta} applies once without increasing movement totals`, async (t) => {
      const account = await fixture(t);
      const original = await account.notify(delta);
      const repeat = await account.notify(delta);
      assert.equal(repeat.duplicate, true);
      assert.equal(repeat.ledgerId, original.ledgerId);
      const recovery = await account.latest();
      assert.equal(recovery.adjustmentAmount, delta);
      assert.equal(recovery.observedBalance, opening + 100 + delta);
      assert.equal(recovery.systemBalanceAtCheckpoint, opening + 100);
      assert.equal(recovery.direction, delta < 0 ? "OUTFLOW" : "INFLOW");
      assert.equal(recovery.remainingAmount, Math.abs(delta));
      const adjustments = await account.adjustments();
      assert.deepEqual(adjustments.map((row) => row.metadata.signedAmount), [delta]);
      const state = await account.state();
      assert.equal(Number(state.balance), opening + 100 + delta);
      assert.equal(Number(state.total_received), 100);
      assert.equal(Number(state.total_spent ?? 0), 0);
    });
  }

  test("split allocations, idempotent replay and reversal leave bank balance unchanged", async (t) => {
    const account = await fixture(t);
    await account.notify(-300);
    const { id } = await account.latest();
    const first = allocation(120, "first");
    const opened = await allocateRecovery(id, first);
    assert.equal(opened.remainingAmount, 180);
    assert.equal(opened.allocations[0].direction, "OUTFLOW");
    assert.deepEqual(await allocateRecovery(id, first), opened);
    await assert.rejects(allocateRecovery(id, { ...first, amount: 121 }), { code: "IDEMPOTENCY_CONFLICT" });
    await assert.rejects(allocateRecovery(id, allocation(181, "over")), { code: "ALLOCATION_EXCEEDS_REMAINING" });
    const resolved = await allocateRecovery(id, allocation(180, "second"));
    assert.equal(resolved.status, "RESOLVED");
    assert.equal(resolved.remainingAmount, 0);
    assert.equal(resolved.allocations.length, 2);

    const request = { reason: "Fixture correction", idempotencyKey: "reverse-first", actorId: "1" };
    const reversed = await reverseRecoveryAllocation(id, opened.allocations[0].id, request);
    assert.equal(reversed.status, "OPEN");
    assert.equal(reversed.remainingAmount, 120);
    assert.equal(reversed.allocatedAmount, 180);
    assert.equal(reversed.allocations[0].reversalReason, request.reason);
    assert.ok(reversed.allocations[0].reversedAt);
    assert.deepEqual(await reverseRecoveryAllocation(id, opened.allocations[0].id, request), reversed);
    assert.equal(Number((await account.state()).balance), opening - 200);
    assert.equal((await account.adjustments()).length, 1);
  });

  test("concurrent allocations for the same case cannot exceed its remaining amount", async (t) => {
    const account = await fixture(t);
    await account.notify(300);
    const { id } = await account.latest();
    const outcomes = await Promise.allSettled([
      allocateRecovery(id, allocation(200, "one")),
      allocateRecovery(id, allocation(200, "two")),
    ]);
    assert.equal(outcomes.filter(({ status }) => status === "fulfilled").length, 1);
    const rejected = outcomes.find(({ status }) => status === "rejected");
    assert.equal(rejected.reason.code, "ALLOCATION_EXCEEDS_REMAINING");
    const latest = await account.latest();
    assert.equal(latest.allocatedAmount, 200);
    assert.equal(latest.remainingAmount, 100);
    assert.equal(latest.allocations.length, 1);
  });

  test("late movement reduces the original adjustment and flags over-allocated history", async (t) => {
    const account = await fixture(t);
    await account.notify(300);
    const original = await account.latest();
    await allocateRecovery(original.id, allocation(200, "allocated"));
    await account.lateInflow(150);

    const latest = await account.latest();
    assert.equal(latest.id, original.id);
    assert.equal(latest.adjustmentAmount, 150);
    assert.equal(latest.allocatedAmount, 200);
    assert.equal(latest.status, "REVIEW_REQUIRED");
    assert.equal(latest.remainingAmount, 0);
    assert.equal(latest.allocations.length, 1);
    assert.equal(Number((await account.state()).balance), opening + 400);
    assert.deepEqual((await account.adjustments()).map((row) => row.metadata.signedAmount), [300, -150]);

    assert.equal((await account.lateInflow(150)).duplicate, true);
    assert.equal((await account.adjustments()).length, 2);
  });

  test("two checkpoints apply incremental adjustments against their preceding balances", async (t) => {
    const account = await fixture(t);
    await account.notify(300);
    await account.notify(0, {
      balance: opening + 550,
      occurredAt: "2026-10-01T00:15:00.000Z",
      bankReference: randomUUID(),
    });
    const latest = await account.latest();
    assert.equal(latest.systemBalanceAtCheckpoint, opening + 500);
    assert.equal(latest.adjustmentAmount, 50);
    assert.deepEqual((await account.adjustments()).map((row) => row.metadata.signedAmount), [300, 50]);
    assert.equal(Number((await account.state()).balance), opening + 550);
  });

  test("an older notification contributes its movement without adopting its observed balance", async (t) => {
    const account = await fixture(t);
    await account.notify(300);
    const original = await account.latest();
    const older = await account.notify(0, {
      amount: 100,
      balance: opening - 1000,
      occurredAt: earlier,
      bankReference: randomUUID(),
    });
    assert.equal(older.duplicate, false);
    const latest = await account.latest();
    assert.equal(latest.id, original.id);
    assert.equal(latest.observedBalance, opening + 400);
    assert.equal(latest.adjustmentAmount, 200);
    assert.equal(Number((await account.state()).balance), opening + 400);
    assert.deepEqual((await account.adjustments()).map((row) => row.metadata.signedAmount), [300, -100]);
  });

  test("an equal-time movement keeps observed balance as source of truth and flags review", async (t) => {
    const account = await fixture(t);
    await account.notify(300);
    const original = await account.latest();
    await account.lateInflow(150, observedAt);
    const latest = await account.latest();
    assert.equal(latest.id, original.id);
    assert.equal(latest.status, "REVIEW_REQUIRED");
    assert.equal(latest.adjustmentAmount, 150);
    assert.equal(latest.remainingAmount, 0);
    assert.equal(Number((await account.state()).balance), opening + 400);
    assert.deepEqual((await account.adjustments()).map((row) => row.metadata.signedAmount), [300, -150]);
  });

  test("SHOP account syncs balance to observed VPBank notification balance", async (t) => {
    const reference = randomUUID().replaceAll("-", "");
    const number = String(randomInt(1000000000, 9999999999));
    const [shop] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
      account_type: "bank", account_scope: "SHOP", account_number: number,
      bank_bin: "970432", bank_short_code: "VPB", label: "VPBank SHOP recovery test",
      balance: opening, is_active: true, is_deleted: false,
    }).returning("id");
    t.after(async () => {
      const C = COLS.VPBANK_RECOVERY_CASES;
      const P = COLS.VPBANK_RECOVERY_ALLOCATIONS;
      const cases = () => db(TABLES.VPBANK_RECOVERY_CASES).where(C.ACCOUNT_ID, shop.id);
      await db(TABLES.VPBANK_RECOVERY_ALLOCATIONS).whereIn(P.CASE_ID, cases().select(C.ID)).del();
      await cases().del();
      await db(TABLES.VPBANK_APP_EVIDENCE).where("account_mask", number).del();
      await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", shop.id).del();
      await db(TABLES.PAYMENT_RECEIPT).where("financial_account_id", shop.id).del();
      await db(TABLES.DOMAIN_EVENT_STORE).where("aggregate_type", "FINANCIAL_ACCOUNT").where("aggregate_id", String(shop.id)).del();
      await db(TABLES.DOMAIN_EVENT_STORE).where("aggregate_type", "PAYMENT_RECEIPT").del();
      await db(TABLES.DOMAIN_EVENT_STORE).where("aggregate_type", "WEBHOOK").del();
      await db(TABLES.FINANCIAL_ACCOUNTS).where("id", shop.id).del();
    });
    await withTransaction((trx) => activateVpbankBaselineInTrx(trx, shop.id, {
      balance: opening, observedAt: cutover, evidenceId: reference, verifiedBy: "integration",
    }));
    const result = await processVpbankAppNotification({
      accountMask: number, amount: 100, direction: "in", balance: opening + 250,
      occurredAt: observedAt, bankReference: reference,
    });
    assert.equal(result.applied, true);
    assert.equal(result.balanceAfter, opening + 250);
    const state = await db(TABLES.FINANCIAL_ACCOUNTS).where("id", shop.id).first();
    assert.equal(Number(state.balance), opening + 250);
    assert.equal(Number(state.total_received), 100);
    const latest = (await listRecoveryCases({ accountId: shop.id })).cases[0];
    assert.equal(latest.adjustmentAmount, 150);
    assert.equal(latest.observedBalance, opening + 250);
    assert.equal(latest.systemBalanceAtCheckpoint, opening + 100);
  });
}
