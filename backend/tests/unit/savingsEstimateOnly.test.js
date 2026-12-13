const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
require("module-alias/register");
const { TABLES, COLS } = require("../../src/db/tables");

function loadWithMocks(path, mocks) {
  const original = Module._load;
  const resolved = require.resolve(path);
  delete require.cache[resolved];
  Module._load = function (name, ...args) {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    return original.call(this, name, ...args);
  };
  try { return require(path); }
  finally { Module._load = original; delete require.cache[resolved]; }
}

test("estimate-only task excludes candidates and rechecks locked rows without posting money", async () => {
  let excluded = false;
  const rows = [{ id: 1, profit_enabled: true, profit_destination: "ESTIMATE_ONLY" }];
  let writes = 0;
  let credits = 0;
  const builder = {
    where(column) { if (typeof column === "function") column(builder); return builder; },
    whereNull() { return builder; },
    orWhereNot(column, value) { excluded = column === COLS.PERSONAL_SAVINGS.PROFIT_DESTINATION && value === "ESTIMATE_ONLY"; return builder; },
    select() { return rows; }, forUpdate() { return builder; }, first() { return rows[0]; },
    update() { writes++; },
  };
  const task = loadWithMocks("../../src/scheduler/tasks/creditSavingsProfitTask", {
    "@/db": { db: () => builder, TABLES, COLS, withTransaction: fn => fn(() => builder) },
    "@/domains/wallets/services/walletService": { creditFinancialAccount: () => { credits++; } },
    "../withAdvisoryLock": { withAdvisoryLock: (_, fn) => fn() },
  });
  const result = await task.creditSavingsProfitTask("test", new Date("2026-12-13T01:00:00Z"));
  assert.equal(excluded, true);
  assert.equal(result.creditedCount, 0);
  assert.equal(credits, 0);
  assert.equal(writes, 0);
});

test("estimate-only configuration persists deduction on create, partial update and readback", async () => {
  let row;
  const builder = {
    insert(data) { row = { id: 91, ...data }; return builder; },
    returning() { return [row]; }, where() { return builder; }, forUpdate() { return builder; },
    first() { return row; }, update(data) { Object.assign(row, data); return builder; },
  };
  const trx = table => table === TABLES.PERSONAL_DEBTS
    ? { where() { return this; }, forUpdate() { return this; }, first() { return null; } }
    : builder;
  trx.fn = { now: () => new Date() };
  const service = loadWithMocks("../../src/domains/finance/services/personalAssetService", {
    "@/db": { TABLES, COLS, db: () => builder, withTransaction: fn => fn(trx) },
    "@/domains/wallets/services/walletService": {},
    "@/domains/invoices/services/invoiceService": {},
    "@/events": {}, "../credit/creditLedgerService": {},
    "./vpbankCreditProvider": {}, "./vpbankOverdraftProvider": {}, "./profitObligationService": {},
    "@/domains/notifications/telegram/dispatchers/financeNotifier": { scheduleMonthlyFinanceDeltaInTrx() {} },
  });
  const payload = { name: "Super", type: "SAVINGS", amount: 103262840, profitEnabled: true,
    annualInterestRate: 3, profitDestination: "ESTIMATE_ONLY", profitFrequency: "DAILY", profitDeductionRate: 5 };
  const created = await service.createPersonalAsset(payload);
  assert.equal(created.profitDestination, "ESTIMATE_ONLY");
  assert.equal(created.profitDeductionRate, 5);
  assert.equal(created.amount, 103262840);
  const updated = await service.updatePersonalAsset(91, { name: "Super renamed" });
  assert.equal(updated.profitDeductionRate, 5);
  assert.equal(updated.profitDestination, "ESTIMATE_ONLY");
  for (const value of [-1, 101, "abc"]) {
    await assert.rejects(service.createPersonalAsset({ ...payload, profitDeductionRate: value }));
  }
  for (const value of [0, 100]) {
    assert.equal((await service.createPersonalAsset({ ...payload, profitDeductionRate: value })).profitDeductionRate, value);
  }
});
