require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");

test("repayment outbox subscriber owns transaction, forwards exact proof and propagates retryable failure", async (t) => {
  const database = require("../../src/db");
  const finance = require("../../src/domains/finance/services/personalAssetService");
  const observed = [];
  const trx = () => ({
    where() { return this; }, whereRaw() { return this; },
    first() { return Promise.resolve(null); },
    then(resolve, reject) { return Promise.resolve([]).then(resolve, reject); },
  });
  const transaction = t.mock.method(database, "withTransaction", async (work) => work(trx));
  let busy = true;
  const payment = t.mock.method(finance, "payPersonalDebtFromVerifiedVpbankMovementInTrx", async (receivedTrx, debtId, options) => {
    assert.equal(receivedTrx, trx);
    observed.push({ debtId, options });
    if (busy) throw new Error("retryable lock contention");
    return { logId: 123, alreadyProcessed: true };
  });
  const path = require.resolve("../../src/events/subscribers/vpbankDebtRepaymentSubscriber");
  const previous = require.cache[path];
  delete require.cache[path];
  t.after(() => { if (previous) require.cache[path] = previous; else delete require.cache[path]; });
  const { handleVpbankDebtRepaymentRequest } = require(path);
  const data = { debtId: 1, transactionId: 69, emailReceiptId: 864, bankReference: "FTTEST1234", amount: 100000 };
  await assert.rejects(handleVpbankDebtRepaymentRequest(data), /retryable lock/);
  busy = false;
  const result = await handleVpbankDebtRepaymentRequest(data);
  assert.equal(result.logId, 123);
  assert.equal(result.alreadyProcessed, true);
  assert.equal(transaction.mock.callCount(), 2);
  assert.equal(payment.mock.callCount(), 2);
  assert.equal(observed[1].debtId, 1);
  assert.equal(observed[1].options.transactionId, 69);
  assert.equal(observed[1].options.emailReceiptId, 864);
  assert.equal(observed[1].options.bankReference, "FTTEST1234");
  assert.equal(observed[1].options.identityOverride, undefined);
});
