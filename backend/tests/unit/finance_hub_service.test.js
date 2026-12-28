const test = require("node:test");
const assert = require("node:assert/strict");
require("module-alias/register");

test("Finance Hub Service & Sub-Services Integrity Suite", async (t) => {
  await t.test("financeHubService exports đầy đủ các hàm nghiệp vụ, không bị ReferenceError", () => {
    const financeHubService = require("@/domains/finance/services/financeHubService");

    const expectedMethods = [
      "calculateInstallmentState",
      "getFinanceSummary",
      // Fixed Costs
      "createFixedCost",
      "updateFixedCost",
      "deleteFixedCost",
      "payFixedCost",
      "cancelFixedCostPayment",
      "getFixedCosts",
      // Installments
      "createInstallment",
      "updateInstallment",
      "deleteInstallment",
      "payInstallment",
      // Personal Assets & Debt
      "createPersonalAsset",
      "updatePersonalAsset",
      "deletePersonalAsset",
      "payPersonalAsset",
      "borrowPersonalAsset",
      "borrowPersonalAssetInTrx",
      "autoMatchCardTransaction",
      "getDebtPaymentLogs",
      "getUnallocatedReceipts",
      // Snapshots & Saving Goals
      "getPersonalBalanceSnapshots",
      "createPersonalBalanceSnapshot",
      "updatePersonalBalanceSnapshot",
      "deletePersonalBalanceSnapshot",
      "getSavingGoalsOverview",
      "createSavingGoal",
      "updateSavingGoal",
      "deleteSavingGoal",
      "executeSavingGoal",
      "depositSavingFund",
      "withdrawSavingFund",
    ];

    for (const method of expectedMethods) {
      assert.equal(
        typeof financeHubService[method],
        "function",
        `financeHubService.${method} phải là một function`
      );
    }
  });

  await t.test("personalAssetService export đầy đủ 9 hàm nghiệp vụ quản lý tài sản cá nhân", () => {
    const personalAssetService = require("@/domains/finance/services/personalAssetService");

    const expectedMethods = [
      "createPersonalAsset",
      "updatePersonalAsset",
      "deletePersonalAsset",
      "payPersonalAsset",
      "borrowPersonalAsset",
      "borrowPersonalAssetInTrx",
      "autoMatchCardTransaction",
      "getDebtPaymentLogs",
      "getUnallocatedReceipts",
    ];

    for (const method of expectedMethods) {
      assert.equal(
        typeof personalAssetService[method],
        "function",
        `personalAssetService.${method} phải là một function`
      );
    }
  });

  await t.test("financeHubController và vpbankMailboxController nạp thành công không lỗi runtime", () => {
    const hubController = require("@/domains/finance/controllers/financeHubController");
    const vpbankController = require("@/domains/finance/controllers/vpbankMailboxController");

    assert.equal(typeof hubController.getSummary, "function");
    assert.equal(typeof hubController.createPersonalAsset, "function");
    assert.equal(typeof hubController.payPersonalAsset, "function");
    assert.equal(typeof vpbankController.getMailboxConfigHandler, "function");
  });

  await t.test("getObligationsForRange scale đúng theo week, month, year và custom", async () => {
    const { getObligationsForRange } = require("@/domains/finance/services/financeHubService");
    const mockFetch = async () => ({ fixedCosts: 3000000, installments: 1000000, personalDebt: 2000000 });

    const monthRes = await getObligationsForRange("month", "2026-12", "2026-12-01", "2026-12-31", mockFetch);
    assert.deepEqual(monthRes, { fixedCosts: 3000000, installments: 1000000, personalDebt: 2000000 });

    const yearRes = await getObligationsForRange("year", "2026-12", "2026-01-01", "2026-12-31", mockFetch);
    assert.deepEqual(yearRes, { fixedCosts: 36000000, installments: 12000000, personalDebt: 24000000 });

    // 7 ngày trong tháng 11 (30 ngày)
    const weekRes = await getObligationsForRange("week", "2026-11", "2026-11-01", "2026-11-07", mockFetch);
    assert.equal(weekRes.fixedCosts, Math.round(3000000 * 7 / 30));
    assert.equal(weekRes.installments, Math.round(1000000 * 7 / 30));
    assert.equal(weekRes.personalDebt, Math.round(2000000 * 7 / 30));

    // Khoảng giao 2 tháng: 28/11 -> 03/12 (3 ngày tháng 11/30 + 3 ngày tháng 12/31)
    const crossRes = await getObligationsForRange("custom", "2026-12", "2026-11-28", "2026-12-03", mockFetch);
    assert.equal(crossRes.fixedCosts, Math.round(3000000 * 3 / 30) + Math.round(3000000 * 3 / 31));
  });
});
