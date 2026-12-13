const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
require("module-alias/register");
const { TABLES, COLS } = require("../../src/db/tables");
const { getVietnamDateString } = require("../../src/utils/time");

function fixture(creditAccount = null) {
  const transfer = { referenceCode: "FT123", sourceAccountNumber: "0311111163", destinationAccountNumber: "9122222298", debitAmount: 100000, creditAmount: 100000, occurredAt: "2026-12-13T07:48:13Z" };
  const rows = {
    [TABLES.PERSONAL_DEBTS]: [{ id: 1, bank_name: "VPBank", debt_kind: "OVERDRAFT", debt_account_number: transfer.destinationAccountNumber, amount: 200000 }],
    [TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS]: [{ id: 69, financial_account_id: 1004, financial_account_ledger_id: 70, direction: "OUTFLOW", source: "VPBANK_APP_NOTIFICATION", amount: 100000, occurred_at: transfer.occurredAt, metadata: { vpbankTransfer: { ...transfer, emailReceiptId: 864 } } }],
    [TABLES.FINANCIAL_ACCOUNT_LEDGER]: [{ id: 70, financial_account_id: 1004, amount: 100000, entry_type: "personal_debit_out", reference_type: "personal_debit_transaction", reference_id: "69" }],
    [TABLES.FINANCIAL_ACCOUNTS]: [{ id: 1004, account_type: "bank", account_scope: "PERSONAL", account_number: transfer.sourceAccountNumber, balance: 6465340 }],
    [TABLES.EMAIL_INGESTION_RECEIPTS]: [{ id: 864, provider: "VPBANK_GMAIL", status: "APPLIED", metadata: { vpbankTransfer: transfer } }],
    [TABLES.DEBT_PAYMENT_LOGS]: [],
  };
  const events = [];
  let debitCalls = 0;
  let creditCalls = 0;
  function trx(table) {
    const conditions = [];
    let inserted;
    const matches = () => (rows[table] || []).filter(row => conditions.every(([key, value]) => row[key] === value));
    return {
      where(key, value) { conditions.push([key, value]); return this; },
      forUpdate() { return this; },
      noWait() { return this; },
      first() { return Promise.resolve(matches()[0]); },
      update(data) { for (const row of matches()) Object.assign(row, data); return Promise.resolve(matches().length); },
      insert(data) { inserted = { id: 42, ...data }; (rows[table] ||= []).push(inserted); return this; },
      returning() { return Promise.resolve([inserted]); },
    };
  }
  trx.fn = { now: () => new Date() };
  const originalLoad = Module._load;
  const servicePath = require.resolve("../../src/domains/finance/services/personalAssetService");
  Module._load = (request, parent, isMain) => {
    if (request === "@/db") return { TABLES, COLS, withTransaction: fn => fn(trx) };
    if (request === "@/events") return { EVENTS: {}, publishEventInTrx: async (_, event) => events.push(event) };
    if (request.includes("walletService")) return { debitFinancialAccount: async () => { debitCalls++; } };
    if (request.includes("invoiceService")) return {};
    if (request.includes("creditLedgerService")) return {
      getAccountForPersonalAssetInTrx: async () => creditAccount,
      recordPaymentInTrx: async () => { creditCalls++; return { unallocatedAmount: 0, balances: { total: 100000 } }; },
    };
    if (request.includes("profitObligationService")) return { resolveObligationIdInTrx: async () => 5, snapshotObligation: async (_, type, debt, month) => { rows.snapshotMonth = month; }, receiptMonth: receipt => getVietnamDateString(receipt.payment_date).slice(0, 7), syncFinancialObligationInTrx: async (_, type, debt) => { rows.obligation = { amount: debt.amount }; } };
    if (request.includes("financeNotifier") || request.includes("vpbankCreditProvider") || request.includes("vpbankOverdraftProvider")) return {};
    return originalLoad(request, parent, isMain);
  };
  let service;
  try { delete require.cache[servicePath]; service = require(servicePath); }
  finally { Module._load = originalLoad; delete require.cache[servicePath]; }
  const options = { transactionId: 69, emailReceiptId: 864, bankReference: "FT123", amount: 100000 };
  return { rows, events, trx, service, options, get debitCalls() { return debitCalls; }, get creditCalls() { return creditCalls; } };
}

test("verified VPBank repayment reuses cash debit and duplicate cannot reduce debt twice", async () => {
  const f = fixture();
  const pay = () => f.service.payPersonalDebtFromVerifiedVpbankMovementInTrx(f.trx, 1, f.options);
  assert.equal((await pay()).newAmount, 100000);
  assert.equal((await pay()).alreadyProcessed, true);
  assert.equal(f.rows[TABLES.DEBT_PAYMENT_LOGS].length, 1);
  assert.equal(f.rows[TABLES.DEBT_PAYMENT_LOGS][0].obligation_id, 5);
  assert.equal(f.rows[TABLES.DEBT_PAYMENT_LOGS][0].payment_date, "2026-12-13");
  assert.equal(f.rows[TABLES.FINANCIAL_ACCOUNTS][0].balance, 6465340);
  assert.equal(f.debitCalls, 0);
  assert.equal(f.events.length, 1);
  assert.equal(f.rows.obligation.amount, 100000);
});

test("verified VPBank repayment rejects reference mismatch and debit reuse", async () => {
  const f = fixture();
  await assert.rejects(f.service.payPersonalDebtFromVerifiedVpbankMovementInTrx(f.trx, 1, { ...f.options, bankReference: "OTHER" }), /evidence mismatch/);
  f.rows[TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS][0].metadata.vpbankDebtPayment = { debtId: 2, bankReference: "FT123" };
  await assert.rejects(f.service.payPersonalDebtFromVerifiedVpbankMovementInTrx(f.trx, 1, f.options), /another debt/);
  assert.equal(f.rows[TABLES.DEBT_PAYMENT_LOGS].length, 0);
});

test("identity exception is explicit audited and does not change configured account", async () => {
  const f = fixture();
  f.rows[TABLES.PERSONAL_DEBTS][0].debt_account_number = "9133333398";
  await assert.rejects(f.service.payPersonalDebtFromVerifiedVpbankMovementInTrx(f.trx, 1, f.options), /identity mismatch/);
  await f.service.payPersonalDebtFromVerifiedVpbankMovementInTrx(f.trx, 1, { ...f.options, identityOverride: { approved: true, reason: "Approved individual reconciliation", expectedConfiguredAccountNumber: "9133333398", expectedDestinationAccountNumber: "9122222298" } });
  assert.equal(f.rows[TABLES.PERSONAL_DEBTS][0].debt_account_number, "9133333398");
  assert.equal(f.rows[TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS][0].metadata.vpbankDebtPayment.identityMismatch, true);
});

test("ordinary API payload cannot forge verified cash bypass", async () => {
  const f = fixture();
  await f.service.payPersonalAsset(1, { financialAccountId: 1004, amount: 100000, verifiedBankMovement: true, skipDebit: true });
  assert.equal(f.debitCalls, 1);
});

test("verified repayment preserves an existing optional credit engine", async () => {
  const f = fixture({ id: 7, product_kind: "OVERDRAFT" });
  const result = await f.service.payPersonalDebtFromVerifiedVpbankMovementInTrx(f.trx, 1, f.options);
  assert.equal(result.newAmount, 100000);
  assert.equal(f.creditCalls, 1);
  assert.equal(f.debitCalls, 0);
  assert.equal(f.rows[TABLES.DEBT_PAYMENT_LOGS].length, 1);
  assert.equal(f.events.length, 0, "credit engine owns its durable ledger mutation event");
});

test("verified repayment rejects a cash log without its booked ledger", async () => {
  const f = fixture();
  f.rows[TABLES.FINANCIAL_ACCOUNT_LEDGER] = [];
  await assert.rejects(f.service.payPersonalDebtFromVerifiedVpbankMovementInTrx(f.trx, 1, f.options), /evidence mismatch/);
  assert.equal(f.rows[TABLES.PERSONAL_DEBTS][0].amount, 200000);
  assert.equal(f.rows[TABLES.DEBT_PAYMENT_LOGS].length, 0);
});

test("verified repayment uses Bangkok movement date and month across midnight and year boundary", async () => {
  for (const [instant, expectedDate] of [["2026-12-31T16:59:59Z", "2026-12-31"], ["2026-12-31T17:00:00Z", "2027-01-01"]]) {
    const f = fixture();
    const log = f.rows[TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS][0];
    log.occurred_at = instant;
    log.metadata.vpbankTransfer.occurredAt = instant;
    f.rows[TABLES.EMAIL_INGESTION_RECEIPTS][0].metadata.vpbankTransfer.occurredAt = instant;
    await f.service.payPersonalDebtFromVerifiedVpbankMovementInTrx(f.trx, 1, f.options);
    assert.equal(f.rows[TABLES.DEBT_PAYMENT_LOGS][0].payment_date, expectedDate);
    assert.equal(f.rows.snapshotMonth, expectedDate.slice(0, 7));
  }
});
