require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { db, TABLES, withTransaction } = require("../../src/db");
const { recordVpbankCreditObservationInTrx, getLatestVpbankAppBalanceObservations } = require("../../src/domains/finance/services/vpbankAppProductService");
const { getVpbankOverdraftProfiles } = require("../../src/domains/finance/services/vpbankOverdraftProvider");
const { getVpbankCreditHistory } = require("../../src/domains/finance/services/vpbankCreditProvider");
test.after(() => db.destroy());
test("manual screenshot debt observation accepts later original App without duplicate debt and legacy card getter works", async () => {
  const rollback = new Error("rollback fixture");
  await assert.rejects(withTransaction(async (trx) => {
    const [debt] = await trx(TABLES.PERSONAL_DEBTS).insert({
      name: "Direct VPBank overdraft", bank_name: "VPBank", debt_kind: "OVERDRAFT", amount: 24000000,
      debt_account_number: "9112345698",
    }).returning("*");
    const resolved = { target: "OVERDRAFT", personalDebt: debt };
    const normalized = { sourceKind: "VPBANK_MANUAL_LINK", channel: "MANUAL", businessKey: "MANUAL:FTTEST1234",
      direction: "INFLOW", amount: 100000, balance: -24335652, bankReference: "FTTEST1234",
      accountMask: "91****98", occurredAt: new Date("2026-12-13T07:48:13Z"), content: "User screenshot evidence",
      evidence: { source: "USER_SCREENSHOT", debtPaymentLogId: 123, sourceBankTransactionId: 69,
        reconciliation: { status: "REVIEW_REQUIRED", difference: 10000, internalDebtAfter: 24325652, observedDebt: 24335652 } },
    };
    const manual = await recordVpbankCreditObservationInTrx(trx, resolved, normalized);
    const actualApp = await recordVpbankCreditObservationInTrx(trx, resolved, {
      ...normalized, sourceKind: undefined, channel: undefined, evidence: undefined,
      businessKey: "VPBANK_APP:original-fingerprint", bankReference: null,
    });
    assert.equal(actualApp.duplicate, true);
    assert.equal(actualApp.creditObservationId, manual.creditObservationId);
    const row = await trx(TABLES.CREDIT_RECONCILIATION_RECORDS).where("id", manual.creditObservationId).first();
    assert.equal(row.evidence.debtPaymentLogId, 123);
    assert.equal(row.evidence.channel, "MANUAL");
    assert.equal(row.evidence.matchedKey, "VPBANK_APP:original-fingerprint");
    const email = await recordVpbankCreditObservationInTrx(trx, resolved, {
      ...normalized, sourceKind: undefined, channel: undefined, evidence: undefined,
      businessKey: "VPBANK_APP:REF:FTTEST1234", fromEmail: true,
    });
    assert.equal(email.creditObservationId, manual.creditObservationId);
    assert.equal(email.duplicate, true);
    const replay = await recordVpbankCreditObservationInTrx(trx, resolved, {
      ...normalized, sourceKind: undefined, channel: undefined, evidence: undefined,
      businessKey: "VPBANK_APP:original-fingerprint", bankReference: null,
    });
    assert.equal(replay.creditObservationId, manual.creditObservationId);
    assert.equal(replay.duplicate, true);
    await assert.rejects(recordVpbankCreditObservationInTrx(trx, resolved, {
      ...normalized, amount: 200000,
    }), /conflicts with stored evidence/);
    assert.equal(Number((await trx(TABLES.PERSONAL_DEBTS).where("id", debt.id).first()).amount), 24000000);
    assert.equal((await getLatestVpbankAppBalanceObservations(trx, [debt.id], "OVERDRAFT")).length, 1);
    const profile = (await getVpbankOverdraftProfiles([debt], trx)).get(Number(debt.id));
    assert.equal(profile.appBalanceObservation.reconciliation.status, "REVIEW_REQUIRED");
    assert.equal(profile.appBalanceObservation.reconciliation.difference, 10000);
    await assert.rejects(trx.transaction(async (savepoint) => savepoint(TABLES.CREDIT_RECONCILIATION_RECORDS).insert({
      account_id: null, personal_debt_id: null, source_kind: "TEST", status: "OBSERVED",
    })), { code: "23514" });
    const [card] = await trx(TABLES.PERSONAL_DEBTS).insert({
      name: "Legacy VPBank card", bank_name: "VPBank", debt_kind: "PERSONAL_EXTERNAL",
      card_last_digits: "2340", amount: 1000000, debt_initial_limit: 20000000,
    }).returning("*");
    await recordVpbankCreditObservationInTrx(trx, { target: "CREDIT_CARD", personalDebt: card }, {
      businessKey: "CARD-OBS", direction: "INFLOW", amount: 100000, balance: 19000000,
      accountMask: "****2340", occurredAt: new Date("2026-12-13T07:48:13Z"),
    });
    const cardData = await getVpbankCreditHistory([card], 50, trx);
    assert.equal(cardData.profiles.get(Number(card.id)).availableLimit, 19000000);
    assert.equal(Number((await trx(TABLES.PERSONAL_DEBTS).where("id", card.id).first()).amount), 1000000);
    throw rollback;
  }), (error) => error === rollback);
});
