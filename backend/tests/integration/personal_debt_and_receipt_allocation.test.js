const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
require("module-alias/register");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

if (!process.env.TEST_DATABASE_URL || process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL
    || !new URL(process.env.TEST_DATABASE_URL).pathname.toLowerCase().includes("test")) {
  throw new Error("Requires an isolated test database via tests/run-integration.js");
}

const { db, TABLES, COLS } = require("@/db");
const financeHubService = require("@/domains/finance/services/financeHubService");
const invoiceService = require("@/domains/invoices/services/invoiceService");
const creditLedgerService = require("@/domains/finance/credit/creditLedgerService");

test("Personal Debt - Nợ không thời hạn / Thẻ tín dụng & Phân bổ biên lai 1tr vào 2 cục nợ", async () => {
  const testMonth = "2026-11";
  const suffix = Date.now();
  const debt1Name = `Test_CreditCard_${suffix}`;
  const debt2Name = `Test_OpenEndedLoan_${suffix}`;

  // 1. Tạo khoản nợ 1: Thẻ tín dụng (không có ngày tất toán, có lãi suất 24%/năm, hạn ngày 15)
  const debt1 = await financeHubService.createPersonalAsset({
    name: debt1Name,
    type: "DEBT_PAYABLE",
    amount: 800000,
    note: "Thẻ tín dụng test không ngày tất toán",
    debtInterestEnabled: true,
    debtInterestFrequency: "DAILY",
    debtAnnualInterestRate: 24,
    debtDueDay: 15,
    debtEndDate: null, // Không có ngày tất toán!
    debtRepaymentFrequency: "MONTHLY",
  });
  assert.ok(debt1.id, "Tạo khoản nợ thẻ tín dụng không thời hạn thành công");
  assert.equal(debt1.debtEndDate, null, "debtEndDate phải là null");

  // 2. Tạo khoản nợ 2: Nợ người quen (không lãi, không ngày tất toán)
  const debt2 = await financeHubService.createPersonalAsset({
    name: debt2Name,
    type: "DEBT_PAYABLE",
    amount: 500000,
    note: "Nợ người quen test",
    debtInterestEnabled: false,
    debtDueDay: 20,
    debtEndDate: null,
  });
  assert.ok(debt2.id, "Tạo khoản nợ không lãi không thời hạn thành công");

  // 3. Tạo biên lai SePay tiền ra giả lập 1.000.000 ₫
  const [receipt] = await db(TABLES.PAYMENT_RECEIPT)
    .insert({
      payment_date: "2026-11-03",
      amount: 1000000,
      unallocated_amount: 1000000,
      status: "UNALLOCATED",
      sender: "Shop Account",
      transfer_type: "out",
      note: `Rút tiền shop trả nợ ${suffix}`,
    })
    .returning("*");
  const receiptId = typeof receipt.id === "object" ? receipt.id.id : receipt.id;

  try {
    // 4. Lần phân bổ 1: Phân bổ 600.000 ₫ vào Nợ 1
    const alloc1 = await invoiceService.allocateReceipt(receiptId, {
      allocation_type: "PERSONAL_DEBT",
      target_code: `PERSONAL_DEBT_${debt1.id}`,
      amount: 600000,
      note: `Trả bớt 600k cho ${debt1Name}`,
    });

    assert.equal(alloc1.unallocated_amount, 400000, "Số dư chưa phân bổ của biên lai phải còn đúng 400.000 ₫");
    assert.equal(alloc1.status, "PARTIALLY_ALLOCATED", "Trạng thái biên lai phải là PARTIALLY_ALLOCATED");

    // Kiểm tra getInvoices tab 'unlisted': Biên lai PARTIALLY_ALLOCATED còn dư 400k vẫn phải nằm ở tab unlisted
    const unlistedRes = await invoiceService.getInvoices({ tab: "unlisted", limit: 100 });
    const unlistedFound = unlistedRes.data.find((r) => Number(r.id) === Number(receiptId));
    assert.ok(unlistedFound, "Biên lai PARTIALLY_ALLOCATED còn dư 400k phải xuất hiện ở tab unlisted");
    assert.equal(unlistedFound.allocation_count, 1, "allocation_count phải bằng 1");
    assert.equal(unlistedFound.allocations.length, 1, "allocations length phải bằng 1");
    assert.equal(Number(unlistedFound.allocations[0].amount), 600000);

    // Kiểm tra Nợ 1 sau khi trả 600k: dư nợ phải giảm từ 800k xuống 200k
    const updatedDebt1 = await db(TABLES.PERSONAL_ASSETS).where({ id: debt1.id }).first();
    assert.equal(Number(updatedDebt1.amount), 200000, "Dư nợ khoản 1 phải giảm còn 200.000 ₫");

    // Kiểm tra DEBT_PAYMENT_LOGS có log cho khoản 1
    const log1 = await db(TABLES.DEBT_PAYMENT_LOGS)
      .where({ target_type: "PERSONAL_DEBT", target_id: debt1.id })
      .first();
    assert.ok(log1, "Phải có log trong debt_payment_logs cho Nợ 1");
    assert.equal(Number(log1.amount), 600000);

    // 5. Lần phân bổ 2: Phân bổ 400.000 ₫ còn lại vào Nợ 2
    const alloc2 = await invoiceService.allocateReceipt(receiptId, {
      allocation_type: "PERSONAL_DEBT",
      target_code: `PERSONAL_DEBT_${debt2.id}`,
      amount: 400000,
      note: `Trả 400k còn lại cho ${debt2Name}`,
    });

    assert.equal(alloc2.unallocated_amount, 0, "Số dư chưa phân bổ của biên lai phải về 0 ₫");
    assert.equal(alloc2.status, "FULLY_ALLOCATED", "Trạng thái biên lai phải là FULLY_ALLOCATED");

    // Kiểm tra getInvoices tab 'other': Biên lai đã FULLY_ALLOCATED xuất hiện ở tab other với đầy đủ allocations
    const otherRes = await invoiceService.getInvoices({ tab: "other", limit: 100 });
    const otherFound = otherRes.data.find((r) => Number(r.id) === Number(receiptId));
    assert.ok(otherFound, "Biên lai FULLY_ALLOCATED nợ cá nhân phải xuất hiện ở tab other");
    assert.equal(otherFound.allocation_count, 2, "Phải có đúng 2 mục phân bổ con");
    assert.equal(otherFound.total_allocated, 1000000, "Tổng tiền đã phân bổ phải đúng 1.000.000 ₫");

    // Kiểm tra Nợ 2 sau khi trả 400k: dư nợ giảm từ 500k xuống 100k
    const updatedDebt2 = await db(TABLES.PERSONAL_ASSETS).where({ id: debt2.id }).first();
    assert.equal(Number(updatedDebt2.amount), 100000, "Dư nợ khoản 2 phải giảm còn 100.000 ₫");

    // Kiểm tra DEBT_PAYMENT_LOGS có log cho khoản 2
    const log2 = await db(TABLES.DEBT_PAYMENT_LOGS)
      .where({ target_type: "PERSONAL_DEBT", target_id: debt2.id })
      .first();
    assert.ok(log2, "Phải có log trong debt_payment_logs cho Nợ 2");
    assert.equal(Number(log2.amount), 400000);

    // 6. Kiểm tra STORE_PROFIT_EXPENSES: Tuyệt đối không được có bản ghi nào (Chống double P&L)
    const duplicateExpense = await db(TABLES.STORE_PROFIT_EXPENSES)
      .where({ payment_receipt_id: receiptId })
      .first();
    assert.equal(duplicateExpense, undefined, "Tuyệt đối không được chèn vào store_profit_expenses khi trả nợ");

  } finally {
    // Dọn dẹp dữ liệu test
    await db(TABLES.DEBT_PAYMENT_LOGS).whereIn("target_id", [debt1.id, debt2.id]).del();
    await db(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).where({ receipt_id: receiptId }).del();
    await db(TABLES.PAYMENT_RECEIPT).where({ id: receiptId }).del();
    await financeHubService.deletePersonalAsset(debt1.id);
    await financeHubService.deletePersonalAsset(debt2.id);
  }
});

async function overdraftFixture(t, openingPrincipal = 25905700) {
  const suffix = require("node:crypto").randomUUID();
  const debt = await financeHubService.createPersonalAsset({
    name: `Overdraft fixture ${suffix}`,
    type: "DEBT_PAYABLE",
    amount: 25905700,
  });
  const credit = await creditLedgerService.createCreditAccount({
    personalAssetId: debt.id,
    productKind: "OVERDRAFT",
    displayName: debt.name,
    openingPrincipal,
    rule: {
      statementCloseDay: 26,
      dailyCutoffTime: "17:00",
      interestCollectionDay: 3,
      annualRatePercent: 30,
      dayCountBasis: 365,
      roundingPolicy: "HALF_UP",
      timezone: "Asia/Bangkok",
    },
    effectiveAt: "2026-11-01T12:00:00+07:00",
  });
  const [bank] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
    account_number: suffix,
    account_scope: "PERSONAL",
    account_type: "bank",
    balance: 7800000,
  }).returning("*");
  const [receipt] = await db(TABLES.PAYMENT_RECEIPT).insert({
    payment_date: "2026-11-03",
    amount: 2200000,
    unallocated_amount: 2200000,
    status: "UNALLOCATED",
    transfer_type: "out",
    financial_account_id: bank.id,
  }).returning("*");
  await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).insert({
    financial_account_id: bank.id,
    receipt_id: receipt.id,
    entry_type: "receipt_out",
    amount: -2200000,
    balance_after: 7800000,
  });

  t.after(async () => {
    await db(TABLES.DEBT_PAYMENT_LOGS).where({ target_type: "PERSONAL_DEBT", target_id: debt.id }).del();
    await db(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).where({ receipt_id: receipt.id }).del();
    await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where({ financial_account_id: bank.id }).del();
    await db(TABLES.PAYMENT_RECEIPT).where({ id: receipt.id }).del();
    await db(TABLES.FINANCIAL_ACCOUNTS).where({ id: bank.id }).del();
    const ledgerIds = await db(TABLES.CREDIT_ACCOUNT_LEDGER)
      .where({ account_id: credit.id }).pluck("id");
    if (ledgerIds.length) {
      await db(TABLES.CREDIT_PAYMENT_ALLOCATIONS)
        .whereIn("payment_ledger_id", ledgerIds)
        .orWhereIn("target_ledger_id", ledgerIds)
        .del();
    }
    await db(TABLES.CREDIT_ACCOUNT_LEDGER).where({ account_id: credit.id }).del();
    await db(TABLES.CREDIT_ACCOUNTS).where({ id: credit.id }).del();
    await db(TABLES.PROFIT_OBLIGATION_SNAPSHOTS).where({ target_type: "PERSONAL_DEBT", target_id: debt.id }).del();
    await db(TABLES.DOMAIN_EVENT_STORE).where({ aggregate_type: "CREDIT_ACCOUNT", aggregate_id: credit.id }).del();
    await db(TABLES.DOMAIN_EVENT_STORE).where({ aggregate_type: "PAYMENT_RECEIPT", aggregate_id: receipt.id }).del();
    await financeHubService.deletePersonalAsset(debt.id);
  });

  const financePayment = (amount, idempotencyKey) => financeHubService.payPersonalAsset(debt.id, {
    receiptId: receipt.id, amount, idempotencyKey,
  });
  const receiptPayment = (amount, idempotencyKey) => invoiceService.allocateReceipt(receipt.id, {
    allocation_type: "PERSONAL_DEBT", target_code: `PERSONAL_DEBT_${debt.id}`, amount, idempotencyKey,
  });
  const payments = () => db(TABLES.CREDIT_ACCOUNT_LEDGER)
    .where({ account_id: credit.id, event_type: "PAYMENT" });
  const allocations = () => db(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).where({ receipt_id: receipt.id });
  const logs = () => db(TABLES.DEBT_PAYMENT_LOGS).where({ target_type: "PERSONAL_DEBT", target_id: debt.id });
  const events = () => db(TABLES.DOMAIN_EVENT_STORE).where({
    aggregate_type: "CREDIT_ACCOUNT",
    aggregate_id: credit.id,
    event_name: "FINANCE_DEBT_LEDGER_MUTATED",
  });
  const receiptEvents = () => db(TABLES.DOMAIN_EVENT_STORE).where({
    aggregate_type: "PAYMENT_RECEIPT",
    aggregate_id: receipt.id,
    event_name: "PAYMENT_RECEIPT_MUTATED",
    action: "ALLOCATE",
  });
  async function verifyState(due, available, count) {
    assert.equal(Number((await db(TABLES.PERSONAL_ASSETS).where({ id: debt.id }).first()).amount), due);
    assert.equal(Number((await db(TABLES.PAYMENT_RECEIPT).where({ id: receipt.id }).first()).unallocated_amount), available);
    assert.equal((await payments()).length, count);
    assert.equal((await allocations()).length, count);
    assert.equal((await logs()).length, count);
    assert.equal((await events()).length, count + 1); // Includes the opening balance.
    assert.equal((await receiptEvents()).length, count);
    assert.equal(Number((await db(TABLES.FINANCIAL_ACCOUNTS).where({ id: bank.id }).first()).balance), 7800000);
    assert.equal((await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where({ financial_account_id: bank.id })).length, 1);
    assert.equal(await db(TABLES.STORE_PROFIT_EXPENSES).where({ payment_receipt_id: receipt.id }).first(), undefined);
  }
  return { suffix, financePayment, receiptPayment, payments, allocations, logs, verifyState };
}

for (const entry of ["financePayment", "receiptPayment"]) {
  test(`Overdraft receipt payment via ${entry} records debt and replays once`, async (t) => {
    const fixture = await overdraftFixture(t);
    const pay = fixture[entry];
    const paymentKey = `overdraft-${fixture.suffix}`;
    const responses = await Promise.all([pay(1746103, paymentKey), pay(1746103, paymentKey)]);
    await fixture.verifyState(24159597, 453897, 1);

    const [ledger] = await fixture.payments();
    assert.equal(Number(ledger[COLS.CREDIT_ACCOUNT_LEDGER.PRINCIPAL_DELTA]), -1746103);
    const [log] = await fixture.logs();
    const [allocation] = await fixture.allocations();
    assert.equal(Number(log[COLS.DEBT_PAYMENT_LOGS.RECEIPT_ALLOCATION_ID]), Number(allocation.id));
    if (entry === "receiptPayment") {
      for (const response of responses) {
        assert.equal(Number(response.allocation_id), Number(allocation.id));
        assert.equal(response.unallocated_amount, 453897);
        assert.equal(response.status, "PARTIALLY_ALLOCATED");
      }
    }

    await assert.rejects(pay(453898, `${paymentKey}-too-large`));
    await fixture.verifyState(24159597, 453897, 1);
    await pay(200000, `${paymentKey}-second`);
    await pay(200000, `${paymentKey}-third`);
    await fixture.verifyState(23759597, 53897, 3);
  });
}

test("Overdraft payment rolls back when the ledger cannot allocate the full amount", async (t) => {
  const fixture = await overdraftFixture(t, 1000000);
  await assert.rejects(fixture.receiptPayment(1746103, `overdraft-rollback-${fixture.suffix}`), /credit ledger balance/i);
  await fixture.verifyState(25905700, 2200000, 0);
});

test("Personal external debt accepts a zero balance, an optional API limit, and edits legacy settings safely", async () => {
  const payload = { name: `External debt fixture ${Date.now()}`, type: "DEBT_PAYABLE", debtKind: "PERSONAL_EXTERNAL" };
  const ids = [];
  try {
    const opened = await financeHubService.createPersonalAsset({ ...payload, amount: 0, debtInitialLimit: 900000 });
    ids.push(opened.id);
    assert.equal(opened.amount, 0);
    assert.equal(opened.debtInitialLimit, 900000);

    const legacy = await financeHubService.createPersonalAsset({ ...payload, amount: 100000 });
    ids.push(legacy.id);
    await db(TABLES.PERSONAL_ASSETS).where({ id: legacy.id }).update({
      debt_interest_enabled: true, debt_interest_frequency: "MONTHLY", debt_annual_interest_rate: 12,
      debt_due_day: 15, debt_end_date: "2027-02-28", debt_repayment_frequency: "DAILY",
    });
    const summary = await financeHubService.getFinanceSummary("2026-12");
    assert.equal(summary.personalAssets.find((asset) => asset.id === legacy.id).debtInitialLimit, null);

    await financeHubService.updatePersonalAsset(legacy.id, { amount: 600000, debtInitialLimit: 500000 });
    const updated = (await financeHubService.getFinanceSummary("2026-12")).personalAssets
      .find((asset) => asset.id === legacy.id);
    assert.equal(updated.amount, 600000);
    assert.equal(updated.debtInitialLimit, 500000);
    assert.equal(updated.debtKind, "PERSONAL_EXTERNAL");
    assert.equal(updated.debtInterestEnabled, true);
    assert.equal(updated.debtInterestFrequency, "MONTHLY");
    assert.equal(updated.debtAnnualInterestRate, 12);
    assert.equal(updated.debtDueDay, 15);
    assert.equal(new Date(updated.debtEndDate).toISOString().slice(0, 10), "2027-02-28");
    assert.equal(updated.debtRepaymentFrequency, "DAILY");

    await assert.rejects(financeHubService.createPersonalAsset({ ...payload, amount: 0, debtInitialLimit: 0 }));
    await assert.rejects(financeHubService.createPersonalAsset({ ...payload, amount: -1, debtInitialLimit: 1 }));
    await assert.rejects(financeHubService.updatePersonalAsset(legacy.id, { debtInitialLimit: -1 }));
    await assert.rejects(financeHubService.updatePersonalAsset(legacy.id, { amount: -1 }));
  } finally {
    await db(TABLES.PERSONAL_ASSETS).whereIn("id", ids).del();
  }
});

test.after(async () => {
  await db.destroy();
});
