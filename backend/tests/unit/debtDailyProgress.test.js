const test = require("node:test");
const assert = require("node:assert/strict");
require("module-alias/register");

const { calculateDebtDailyProgress } = require("@/domains/finance/services/profitObligationService");

test("calculateDebtDailyProgress — quy tắc nợ có thời hạn và không thời hạn", async (t) => {
  await t.test("Nợ có thời hạn tự chia định mức ngày, cộng dồn từ đầu tháng và trừ biến động trả nợ", () => {
    const day13 = calculateDebtDailyProgress({
      amount: 1000000,
      debtEndDate: "2026-12-22",
      debtInterestEnabled: false,
      debtAnnualInterestRate: 0,
      createdAt: "2026-11-01T00:00:00Z",
      paidThisMonth: 0,
      periodMonth: "2026-12",
      todayStr: "2026-12-13",
    });

    assert.equal(day13.mode, "AUTO_DATED");
    assert.equal(day13.remainingDays, 10);
    assert.equal(day13.dailyTarget, 100000);
    assert.equal(day13.elapsedDays, 13);
    assert.equal(day13.expectedToDate, 1300000);
    assert.equal(day13.dueToday, 1300000);
    assert.equal(day13.aheadAmount, 0);

    // Khi có biến động trả nợ 450.000đ trong tháng -> trừ thẳng vào lũy kế
    const afterRepay = calculateDebtDailyProgress({
      amount: 1000000,
      debtEndDate: "2026-12-22",
      debtInterestEnabled: false,
      debtAnnualInterestRate: 0,
      createdAt: "2026-11-01T00:00:00Z",
      paidThisMonth: 450000,
      periodMonth: "2026-12",
      todayStr: "2026-12-13",
    });

    assert.equal(afterRepay.dueToday, 850000);
    assert.equal(afterRepay.aheadAmount, 0);
  });

  await t.test("Nợ có thời hạn trả vượt lũy kế -> dueToday = 0 và báo aheadAmount", () => {
    const ahead = calculateDebtDailyProgress({
      amount: 1000000,
      debtEndDate: "2026-12-22",
      createdAt: "2026-12-01T00:00:00+07:00",
      paidThisMonth: 1500000,
      periodMonth: "2026-12",
      todayStr: "2026-12-13",
    });

    assert.equal(ahead.dueToday, 0);
    assert.equal(ahead.aheadAmount, 200000);
  });

  await t.test("Nợ tạo giữa tháng chỉ cộng dồn từ ngày tạo theo giờ Việt Nam", () => {
    const midMonth = calculateDebtDailyProgress({
      amount: 1000000,
      debtEndDate: "2026-12-22",
      createdAt: "2026-12-10T18:00:00Z", // 01:00 ngày 11/12/2026 giờ VN
      paidThisMonth: 0,
      periodMonth: "2026-12",
      todayStr: "2026-12-13",
    });

    assert.equal(midMonth.elapsedDays, 3); // 11, 12, 13
    assert.equal(midMonth.dueToday, 300000);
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
