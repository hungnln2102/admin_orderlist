const test = require("node:test");
const assert = require("node:assert/strict");
require("module-alias/register");

const { calculateDebtDailyProgress } = require("@/domains/finance/services/profitObligationService");

test("calculateDebtDailyProgress — quy tắc nợ có thời hạn và không thời hạn", async (t) => {
  await t.test("recalculates after each payment and excludes future interest", () => {
    const input = {
      debtEndDate: "2027-07-25", todayStr: "2026-12-13",
      periodMonth: "2026-12", debtInterestEnabled: true,
      debtAnnualInterestRate: 30, createdAt: "2026-11-01T00:00:00Z",
    };
    const before = calculateDebtDailyProgress({ ...input, amount: 24335652, paidThisMonth: 0 });
    const morning = calculateDebtDailyProgress({ ...input, amount: 23835652, paidThisMonth: 500000 });
    const afternoon = calculateDebtDailyProgress({ ...input, amount: 23335652, paidThisMonth: 1000000 });
    assert.equal(before.mode, "AUTO_DATED");
    assert.equal(before.remainingDays, 225);
    assert.equal(before.dailyTarget, 108159);
    assert.equal(morning.dailyTarget, 105937);
    assert.equal(afternoon.dailyTarget, 103715);
    assert.equal(afternoon.paidThisMonth, 1000000);
    assert.equal(afternoon.expectedToDate, 1348295);
    assert.equal(afternoon.dueToday, 348295);
    assert.equal(afternoon.aheadAmount, 0);
    const ahead = calculateDebtDailyProgress({ ...input, amount: 23335652, paidThisMonth: 1856103 });
    assert.equal(ahead.expectedToDate, 1348295);
    assert.equal(ahead.dueToday, 0);
    assert.equal(ahead.aheadAmount, 507808);
    const tomorrow = calculateDebtDailyProgress({ ...input, amount: 23335652, todayStr: "2026-12-14" });
    assert.equal(tomorrow.remainingDays, 224);
    assert.equal(tomorrow.dailyTarget, 104178);
  });

  await t.test("handles maturity, overdue debt and full repayment", () => {
    for (const todayStr of ["2026-12-22", "2026-12-23"]) {
      const input = { debtEndDate: "2026-12-22", todayStr, periodMonth: "2026-12" };
      const outstanding = calculateDebtDailyProgress({ ...input, amount: 500000 });
      assert.equal(outstanding.remainingDays, 1);
      assert.equal(outstanding.dailyTarget, 500000);
      const settled = calculateDebtDailyProgress({ ...input, amount: 0, paidThisMonth: 500000 });
      assert.equal(settled.dailyTarget, 0);
      assert.equal(settled.dueToday, 0);
      assert.equal(settled.aheadAmount, 500000);
    }
  });

  await t.test("Nợ không thời hạn để trống định mức -> chế độ FLEXIBLE, không cộng dồn", () => {
    const flexible = calculateDebtDailyProgress({
      amount: 9131217,
      debtEndDate: null,
      dailyRepaymentTarget: null,
      createdAt: "2026-10-01T00:00:00Z",
      paidThisMonth: 300000,
      periodMonth: "2026-12",
      todayStr: "2026-12-13",
    });

    assert.equal(flexible.mode, "FLEXIBLE");
    assert.equal(flexible.dailyTarget, null);
    assert.equal(flexible.dueToday, 0);
    assert.equal(flexible.paidThisMonth, 300000);
  });

  await t.test("Nợ không thời hạn có nhập định mức ngày -> chế độ CUSTOM_DAILY, cộng dồn và trừ trả nợ", () => {
    const custom = calculateDebtDailyProgress({
      amount: 9131217,
      debtEndDate: null,
      dailyRepaymentTarget: 150000,
      createdAt: "2026-10-01T00:00:00Z",
      paidThisMonth: 450000,
      periodMonth: "2026-12",
      todayStr: "2026-12-13",
    });

    assert.equal(custom.mode, "CUSTOM_DAILY");
    assert.equal(custom.dailyTarget, 150000);
    assert.equal(custom.expectedToDate, 1950000);
    assert.equal(custom.dueToday, 1500000);
  });
});
