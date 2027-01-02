/**
 * financeHubService.js
 * Quản lý tính toán tài chính toàn diện:
 * 1. Chi phí cố định (Fixed costs)
 * 2. Trả góp theo kỳ (Installments with auto-expiration)
 * 3. Điểm hòa vốn & Lợi nhuận ròng khởi đầu âm (Break-even Engine)
 * 4. Tài sản ròng & Nợ cá nhân + Nợ NCC (Net Worth Engine)
 */

const { db, TABLES, COLS } = require("@/db");
const { SUPPLIER_PAYMENT_STATUS } = require("@/constants/supplierStatus");
const { supplierOrderRemainingSql } = require("@/domains/suppliers/services/supplierOrderDebt");
const { getMonthlyObligations, calculateDebtDailyProgress } = require("./profitObligationService");
const fixedCostService = require("./fixedCostService");
const installmentService = require("./installmentService");
const personalAssetService = require("./personalAssetService");
const { getVpbankCreditHistory } = require("./vpbankCreditProvider");
const { getVpbankOverdraftProfiles } = require("./vpbankOverdraftProvider");
const { getLatestUsdtRateSnapshot } = require("@/scheduler/tasks/syncUsdtRateTask");
const { getOnlineUsdtRate } = require("./binanceProviderRateService");
const { getRawConfig: getBinanceConfig } = require("./binanceProviderConfigService");

const toNumber = require("./financeNumber");
const { getPersonalBalanceSnapshots, createPersonalBalanceSnapshot, updatePersonalBalanceSnapshot, deletePersonalBalanceSnapshot } = require("./personalBalanceSnapshotService");
const { getSavingGoalsOverview, createSavingGoal, updateSavingGoal, deleteSavingGoal, executeSavingGoal, depositSavingFund, withdrawSavingFund } = require("./savingGoalService");

function calculateInstallmentState(item, targetMonth) {
  const [startYear, startM] = item.start_period.split("-").map(Number);
  const [targetYear, targetM] = targetMonth.split("-").map(Number);
  const monthDiff = (targetYear - startYear) * 12 + (targetM - startM);
  const currentPeriod = monthDiff + 1; // 1-indexed

  const totalPeriods = Number(item.total_periods);
  const monthlyAmount = toNumber(item.monthly_amount);

  if (currentPeriod < 1) {
    // Chưa đến kỳ trả
    return {
      isEffective: false,
      status: "NOT_STARTED",
      currentPeriod: 0,
      totalPeriods,
      remainingPeriods: totalPeriods,
      monthlyAmount,
      remainingDebt: totalPeriods * monthlyAmount,
    };
  } else if (currentPeriod <= totalPeriods) {
    // Đang trong kỳ trả góp: Số kỳ còn phải trả bao gồm cả kỳ hiện tại chưa tất toán
    const remainingPeriods = totalPeriods - currentPeriod + 1;
    return {
      isEffective: item.is_active !== false,
      status: "ACTIVE",
      currentPeriod,
      totalPeriods,
      remainingPeriods,
      monthlyAmount,
      remainingDebt: remainingPeriods * monthlyAmount,
    };
  } else {
    // Đã hoàn thành tất toán hết số kỳ!
    return {
      isEffective: false,
      status: "COMPLETED",
      currentPeriod: totalPeriods,
      totalPeriods,
      remainingPeriods: 0,
      monthlyAmount,
      remainingDebt: 0,
    };
  }
}

/**
 * Tính tổng nghĩa vụ (định phí + trả góp + nợ cá nhân) theo đúng kỳ lọc:
 * - month: đúng 1 tháng hiện tại
 * - year: cộng tổng 12 tháng trong năm
 * - week / custom: tính theo tỷ lệ số ngày giao nhau trên từng tháng trong khoảng [startDateStr, endDateStr]
 */
async function getObligationsForRange(period, currentMonthStr, startDateStr, endDateStr, getMonthlyObligationsFn = getMonthlyObligations) {
  if (period === "month") {
    return getMonthlyObligationsFn(currentMonthStr);
  }
  if (period === "year") {
    const year = String(currentMonthStr || startDateStr).slice(0, 4);
    const months = Array.from({ length: 12 }, (_, idx) => `${year}-${String(idx + 1).padStart(2, "0")}`);
    const snapshots = await Promise.all(months.map((m) => getMonthlyObligationsFn(m)));
    return snapshots.reduce(
      (acc, item) => ({
        fixedCosts: acc.fixedCosts + toNumber(item?.fixedCosts),
        installments: acc.installments + toNumber(item?.installments),
        personalDebt: acc.personalDebt + toNumber(item?.personalDebt),
      }),
      { fixedCosts: 0, installments: 0, personalDebt: 0 }
    );
  }

  // week / custom: liệt kê các tháng có giao với [startDateStr, endDateStr]
  const [startY, startM] = startDateStr.slice(0, 7).split("-").map(Number);
  const [endY, endM] = endDateStr.slice(0, 7).split("-").map(Number);
  const overlapped = [];
  let y = startY;
  let m = startM;
  while (y < endY || (y === endY && m <= endM)) {
    const monthKey = `${y}-${String(m).padStart(2, "0")}`;
    const lastDay = new Date(y, m, 0).getDate();
    const monthStart = `${monthKey}-01`;
    const monthEnd = `${monthKey}-${String(lastDay).padStart(2, "0")}`;
    const rangeStart = startDateStr > monthStart ? startDateStr : monthStart;
    const rangeEnd = endDateStr < monthEnd ? endDateStr : monthEnd;
    const overlapDays = Math.max(
      0,
      Math.round((Date.parse(`${rangeEnd}T00:00:00Z`) - Date.parse(`${rangeStart}T00:00:00Z`)) / 86400000) + 1
    );
    if (overlapDays > 0) {
      overlapped.push({ monthKey, overlapDays, daysInMonth: lastDay });
    }
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  const snapshots = await Promise.all(overlapped.map((item) => getMonthlyObligationsFn(item.monthKey)));
  return overlapped.reduce(
    (acc, item, idx) => {
      const snap = snapshots[idx] || {};
      const ratio = item.overlapDays / item.daysInMonth;
      return {
        fixedCosts: acc.fixedCosts + Math.round(toNumber(snap.fixedCosts) * ratio),
        installments: acc.installments + Math.round(toNumber(snap.installments) * ratio),
        personalDebt: acc.personalDebt + Math.round(toNumber(snap.personalDebt) * ratio),
      };
    },
    { fixedCosts: 0, installments: 0, personalDebt: 0 }
  );
}

/**
 * Tổng hợp toàn bộ bức tranh tài chính tháng (Break-even + Net worth + Cashflow)
 */
async function getFinanceSummary(targetMonth, startDate, endDate, period = "month") {
  const now = new Date();

  let startDateStr, endDateStr, currentMonthStr;

  if (period === "week") {
    const endD = new Date();
    const startD = new Date();
    startD.setDate(endD.getDate() - 6);
    startDateStr = startD.toISOString().slice(0, 10);
    endDateStr = endD.toISOString().slice(0, 10);
    currentMonthStr = endDateStr.slice(0, 7);
  } else if (period === "year") {
    const year = targetMonth ? targetMonth.slice(0, 4) : String(now.getFullYear());
    startDateStr = `${year}-01-01`;
    endDateStr = `${year}-12-31`;
    currentMonthStr = `${year}-12`;
  } else if (period === "custom" && startDate && endDate) {
    startDateStr = startDate;
    endDateStr = endDate;
    currentMonthStr = endDate.slice(0, 7);
  } else {
    currentMonthStr = targetMonth || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const [y, m] = currentMonthStr.split("-").map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    startDateStr = `${currentMonthStr}-01`;
    endDateStr = `${currentMonthStr}-${String(lastDay).padStart(2, "0")}`;
  }

  const startIso = `${startDateStr} 00:00:00+07`;
  const endIso = `${endDateStr} 23:59:59+07`;

  const startDObj = new Date(startDateStr);
  const endDObj = new Date(endDateStr);
  const diffTime = Math.abs(endDObj.getTime() - startDObj.getTime());
  const daysInMonth = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1);

  // 1. Chi phí cố định (Fixed costs) & Trạng thái thanh toán trong tháng
  const fixedCostRows = await db(TABLES.FIXED_COSTS)
    .select("*")
    .orderBy("id", "asc");

  const log = COLS.DEBT_PAYMENT_LOGS;
  const allocation = COLS.PAYMENT_RECEIPT_ALLOCATIONS;
  const receipt = COLS.PAYMENT_RECEIPT;
  const account = COLS.FINANCIAL_ACCOUNTS;
  const fixedCostPaymentLogs = await db({ payment: TABLES.DEBT_PAYMENT_LOGS })
    .leftJoin({ allocation: TABLES.PAYMENT_RECEIPT_ALLOCATIONS }, `allocation.${allocation.ID}`, `payment.${log.RECEIPT_ALLOCATION_ID}`)
    .leftJoin({ receipt: TABLES.PAYMENT_RECEIPT }, `receipt.${receipt.ID}`, `allocation.${allocation.RECEIPT_ID}`)
    .leftJoin({ account: TABLES.FINANCIAL_ACCOUNTS }, `account.${account.ID}`, `payment.${log.FINANCIAL_ACCOUNT_ID}`)
    .where(`payment.${log.TARGET_TYPE}`, "FIXED_COST")
    .where(`payment.${log.PERIOD_MONTH}`, currentMonthStr)
    .select("payment.*", {
      receiptId: `receipt.${receipt.ID}`,
      receiptReference: `receipt.${receipt.REFERENCE_CODE}`,
      receiptTransactionId: `receipt.${receipt.SEPAY_TRANSACTION_ID}`,
      accountLabel: `account.${account.LABEL}`,
    })
    .orderBy(`payment.${log.PAYMENT_DATE}`, "desc")
    .orderBy(`payment.${log.ID}`, "desc");

  const paymentLogMap = new Map();
  for (const row of fixedCostPaymentLogs) {
    const id = Number(row[log.TARGET_ID]);
    if (!paymentLogMap.has(id)) paymentLogMap.set(id, row);
  }
  const fixedCostNames = new Map(fixedCostRows.map((row) => [Number(row.id), row.name]));
  const fixedCostPayments = fixedCostPaymentLogs.map((row) => ({
    id: Number(row[log.ID]),
    targetName: fixedCostNames.get(Number(row[log.TARGET_ID])) || null,
    targetId: Number(row[log.TARGET_ID]),
    periodMonth: row[log.PERIOD_MONTH],
    paymentDate: row[log.PAYMENT_DATE] ? new Date(row[log.PAYMENT_DATE]).toISOString().slice(0, 10) : null,
    amount: toNumber(row[log.AMOUNT]),
    note: row[log.NOTE] || "",
    hasReceiptAllocation: Boolean(row[log.RECEIPT_ALLOCATION_ID]),
    hasFinancialAccount: Boolean(row[log.FINANCIAL_ACCOUNT_ID]),
    receiptCode: row.receiptReference || row.receiptTransactionId || row.receiptId || null,
    accountLabel: row.accountLabel || null,
  }));

  const fixedCosts = fixedCostRows.map((r) => {
    const paidLog = paymentLogMap.get(Number(r.id));
    return {
      id: Number(r.id),
      name: r.name,
      amount: toNumber(r.amount),
      category: r.category || "LIVING",
      isActive: Boolean(r.is_active),
      note: r.note || "",
      createdAt: r.created_at,
      isPaidThisMonth: Boolean(paidLog),
      paidDate: paidLog?.payment_date ? new Date(paidLog.payment_date).toISOString().slice(0, 10) : null,
      paidAmount: paidLog ? toNumber(paidLog.amount) : 0,
      paidLogId: paidLog ? Number(paidLog.id) : null,
    };
  });

  const monthlyObligationsSnapshot = await getObligationsForRange(period, currentMonthStr, startDateStr, endDateStr);
  const activeFixedCostsTotal = monthlyObligationsSnapshot.fixedCosts;

  const unpaidFixedCostsTotal = fixedCosts
    .filter((f) => f.isActive && !f.isPaidThisMonth)
    .reduce((sum, f) => sum + f.amount, 0);

  const paidFixedCostsTotal = fixedCosts
    .filter((f) => f.isActive && f.isPaidThisMonth)
    .reduce((sum, f) => sum + f.amount, 0);

  // 2. Các khoản trả góp (Installments)
  const installmentRows = await db(TABLES.INSTALLMENTS)
    .select("*")
    .orderBy("id", "asc");

  let installmentsInMonthTotal = 0;
  let totalInstallmentsRemainingDebt = 0;

  const paymentColumns = COLS.DEBT_PAYMENT_LOGS;
  const paidInstallmentIds = new Set((await db(TABLES.DEBT_PAYMENT_LOGS)
    .where(paymentColumns.TARGET_TYPE, "INSTALLMENT")
    .where(paymentColumns.PERIOD_MONTH, currentMonthStr)
    .pluck(paymentColumns.TARGET_ID)).map(Number));

  const installments = installmentRows.map((r) => {
    const rawItem = {
      ...r,
      total_periods: Number(r.total_periods),
      monthly_amount: toNumber(r.monthly_amount),
    };
    const state = calculateInstallmentState(rawItem, currentMonthStr);

    if (state.isEffective) {
      installmentsInMonthTotal += state.monthlyAmount;
    }
    totalInstallmentsRemainingDebt += state.remainingDebt;

    return {
      id: Number(r.id),
      name: r.name,
      monthlyAmount: state.monthlyAmount,
      totalPeriods: state.totalPeriods,
      startPeriod: r.start_period,
      dueDay: Number(r.due_day || 15),
      currentPeriod: state.currentPeriod,
      isPaidThisMonth: paidInstallmentIds.has(Number(r.id)),
      remainingPeriods: state.remainingPeriods,
      remainingDebt: state.remainingDebt,
      isEffective: state.isEffective,
      status: state.status,
      isActive: Boolean(r.is_active),
      note: r.note || "",
      createdAt: r.created_at,
    };
  });

  const personalDebtMonthlyTotal = monthlyObligationsSnapshot.personalDebt;
  const scheduledInstallmentsMonthlyTotal = monthlyObligationsSnapshot.installments;
  const monthlyDebtBurden = scheduledInstallmentsMonthlyTotal + personalDebtMonthlyTotal;

  // 3. Doanh thu & Lợi nhuận gộp từ đơn hàng Shop trong khoảng thời gian
  const summaryStats = await db(TABLES.DAILY_REVENUE_SUMMARY)
    .whereRaw("summary_date >= ? AND summary_date <= ?", [startDateStr, endDateStr])
    .select(
      db.raw("COALESCE(SUM(dashboard_orders_count), 0)::int as count"),
      db.raw("COALESCE(SUM(dashboard_canceled_count), 0)::int as canceled_count"),
      db.raw("COALESCE(SUM(earned_revenue), 0)::numeric as total_revenue"),
      db.raw("COALESCE(SUM(total_shop_cost), 0)::numeric as total_cost"),
      db.raw("COALESCE(SUM(slot_vacant_cost), 0)::numeric as total_slot_vacant_cost"),
      db.raw("COALESCE(SUM(revenue_reversed), 0)::numeric as total_refund")
    )
    .first();

  // Chi phí nhập ngoài luồng (chỉ tính tài khoản Shop) & chi phí phát sinh tháng trong khoảng thời gian
  const expenseStats = await db(TABLES.STORE_PROFIT_EXPENSES)
    .leftJoin(TABLES.FINANCIAL_ACCOUNTS, `${TABLES.STORE_PROFIT_EXPENSES}.shop_bank_account_id`, `${TABLES.FINANCIAL_ACCOUNTS}.id`)
    .whereRaw(`${TABLES.STORE_PROFIT_EXPENSES}.expense_date >= ? AND ${TABLES.STORE_PROFIT_EXPENSES}.expense_date <= ?`, [startDateStr, endDateStr])
    .where(`${TABLES.STORE_PROFIT_EXPENSES}.status`, "completed")
    .select(
      db.raw(`COALESCE(SUM(CASE WHEN ${TABLES.STORE_PROFIT_EXPENSES}.expense_type IN ('external_import', 'mavn_import') AND ${TABLES.FINANCIAL_ACCOUNTS}.account_scope = 'SHOP' THEN ${TABLES.STORE_PROFIT_EXPENSES}.amount ELSE 0 END), 0)::numeric as total_external_import`),
      db.raw(`COALESCE(SUM(CASE WHEN ${TABLES.STORE_PROFIT_EXPENSES}.expense_type = 'monthly_expense' AND (${TABLES.FINANCIAL_ACCOUNTS}.account_scope = 'SHOP' OR ${TABLES.STORE_PROFIT_EXPENSES}.shop_bank_account_id IS NULL) THEN ${TABLES.STORE_PROFIT_EXPENSES}.amount ELSE 0 END), 0)::numeric as total_monthly_expense`),
      db.raw(`COALESCE(SUM(CASE WHEN ${TABLES.STORE_PROFIT_EXPENSES}.expense_type <> 'withdraw_profit' AND (${TABLES.FINANCIAL_ACCOUNTS}.account_scope = 'SHOP' OR (${TABLES.STORE_PROFIT_EXPENSES}.shop_bank_account_id IS NULL AND ${TABLES.STORE_PROFIT_EXPENSES}.expense_type NOT IN ('external_import', 'mavn_import'))) THEN ${TABLES.STORE_PROFIT_EXPENSES}.amount ELSE 0 END), 0)::numeric as total_all_expenses`)
    )
    .first();

  const totalExternalImport = toNumber(expenseStats?.total_external_import || 0);
  const totalMonthlyExpense = toNumber(expenseStats?.total_monthly_expense || 0);
  const totalPostedOperationalExpenses = toNumber(expenseStats?.total_all_expenses || 0);

  const shopOrdersCount = Number(summaryStats?.count || 0);
  const shopCanceledOrdersCount = Number(summaryStats?.canceled_count || 0);
  const shopRevenue = toNumber(summaryStats?.total_revenue || 0);
  const shopCogs = toNumber(summaryStats?.total_cost || 0);
  const totalSlotVacantCost = toNumber(summaryStats?.total_slot_vacant_cost || 0);
  const shopRefunds = toNumber(summaryStats?.total_refund || 0);
  const totalOperationalExpenses = totalPostedOperationalExpenses;
  // Operating profit includes COGS (which already covers 100% of MAVN import cost), refunds, and posted operating expenses.
  // slot_vacant_cost is kept as a separate warehouse efficiency KPI so it is not double-counted against MAVN purchase_cost.
  const shopGrossProfit = shopRevenue - shopCogs - shopRefunds - totalOperationalExpenses;

  // 4. Động cơ Điểm Hòa Vốn (Break-even Engine)
  const breakEvenTarget = activeFixedCostsTotal + monthlyDebtBurden;
  const initialDeficit = -breakEvenTarget; // Lợi nhuận khởi điểm âm đầu tháng
  const netProfit = shopGrossProfit - breakEvenTarget; // Lợi nhuận ròng thực tế

  const breakEvenPercent = breakEvenTarget > 0
    ? Math.min(100, Math.round((shopGrossProfit / breakEvenTarget) * 100))
    : 100;
  const remainingToBreakEven = Math.max(0, breakEvenTarget - shopGrossProfit);

  // 5. Động cơ Nợ Gối Đầu Theo Ngày & Đường Cong Hòa Vốn (Daily Rolling Deficit & Break-Even Curve)
  const dailyBurden = daysInMonth > 0 ? Math.round(breakEvenTarget / daysInMonth) : 0;

  const [dailyRows, dailyExpenseRows] = await Promise.all([
    db(TABLES.DAILY_REVENUE_SUMMARY)
      .whereRaw("summary_date >= ? AND summary_date <= ?", [startDateStr, endDateStr])
      .select(
        db.raw("TO_CHAR(summary_date, 'YYYY-MM-DD') as day_str"),
        db.raw("COALESCE(dashboard_orders_count, 0)::int as count"),
        db.raw("COALESCE(dashboard_canceled_count, 0)::int as canceled_count"),
        db.raw("COALESCE(earned_revenue, 0)::numeric as daily_revenue"),
        db.raw("COALESCE(total_shop_cost, 0)::numeric as daily_cost"),
        db.raw("COALESCE(slot_vacant_cost, 0)::numeric as daily_slot_vacant_cost"),
        db.raw("COALESCE(revenue_reversed, 0)::numeric as daily_refund")
      ),
    db(TABLES.STORE_PROFIT_EXPENSES)
      .leftJoin(TABLES.FINANCIAL_ACCOUNTS, `${TABLES.STORE_PROFIT_EXPENSES}.shop_bank_account_id`, `${TABLES.FINANCIAL_ACCOUNTS}.id`)
      .whereRaw(`${TABLES.STORE_PROFIT_EXPENSES}.expense_date >= ? AND ${TABLES.STORE_PROFIT_EXPENSES}.expense_date <= ?`, [startDateStr, endDateStr])
      .where(`${TABLES.STORE_PROFIT_EXPENSES}.status`, "completed")
      .select(
        db.raw(`TO_CHAR(${TABLES.STORE_PROFIT_EXPENSES}.expense_date, 'YYYY-MM-DD') as day_str`),
        db.raw(`COALESCE(SUM(CASE WHEN ${TABLES.STORE_PROFIT_EXPENSES}.expense_type IN ('external_import', 'mavn_import') AND ${TABLES.FINANCIAL_ACCOUNTS}.account_scope = 'SHOP' THEN ${TABLES.STORE_PROFIT_EXPENSES}.amount ELSE 0 END), 0)::numeric as daily_external_import`),
        db.raw(`COALESCE(SUM(CASE WHEN ${TABLES.STORE_PROFIT_EXPENSES}.expense_type = 'monthly_expense' AND (${TABLES.FINANCIAL_ACCOUNTS}.account_scope = 'SHOP' OR ${TABLES.STORE_PROFIT_EXPENSES}.shop_bank_account_id IS NULL) THEN ${TABLES.STORE_PROFIT_EXPENSES}.amount ELSE 0 END), 0)::numeric as daily_monthly_expense`),
        db.raw(`COALESCE(SUM(CASE WHEN ${TABLES.STORE_PROFIT_EXPENSES}.expense_type <> 'withdraw_profit' AND (${TABLES.FINANCIAL_ACCOUNTS}.account_scope = 'SHOP' OR (${TABLES.STORE_PROFIT_EXPENSES}.shop_bank_account_id IS NULL AND ${TABLES.STORE_PROFIT_EXPENSES}.expense_type NOT IN ('external_import', 'mavn_import'))) THEN ${TABLES.STORE_PROFIT_EXPENSES}.amount ELSE 0 END), 0)::numeric as daily_total_expense`)
      )
      .groupByRaw(`${TABLES.STORE_PROFIT_EXPENSES}.expense_date`),
  ]);

  const dailyExpenseMap = new Map();
  dailyExpenseRows.forEach((r) => {
    dailyExpenseMap.set(r.day_str, {
      externalImport: toNumber(r.daily_external_import),
      monthlyExpense: toNumber(r.daily_monthly_expense),
      totalExpense: toNumber(r.daily_total_expense),
    });
  });

  const dailyMap = new Map();
  dailyRows.forEach((r) => {
    const rev = toNumber(r.daily_revenue);
    const cost = toNumber(r.daily_cost);
    const slotVacantCost = toNumber(r.daily_slot_vacant_cost);
    const refund = toNumber(r.daily_refund);
    const exp = dailyExpenseMap.get(r.day_str) || { externalImport: 0, monthlyExpense: 0, totalExpense: 0 };
    dailyMap.set(r.day_str, {
      count: Number(r.count || 0),
      canceledCount: Number(r.canceled_count || 0),
      revenue: rev,
      refund,
      cost: cost + exp.totalExpense,
      slotVacantCost,
      externalImport: exp.externalImport,
      monthlyExpense: exp.monthlyExpense,
      profit: rev - cost - refund - exp.totalExpense,
    });
  });

  const todayVNStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  // Lấy toàn bộ tài sản cá nhân & nợ cá nhân để tính baseNetWorth và netWorth
  const [nonDebtAssetRows, debtRows] = await Promise.all([
    db(TABLES.PERSONAL_ASSETS)
      .whereNot("type", "DEBT_PAYABLE")
      .select("*")
      .orderBy("id", "asc"),
    db(TABLES.PERSONAL_DEBTS)
      .select("*")
      .orderBy("id", "asc"),
  ]);
  const personalAssetRows = [
    ...nonDebtAssetRows,
    ...debtRows.map((row) => ({ ...row, type: "DEBT_PAYABLE" })),
  ];
  const [vpbankCreditHistory, vpbankOverdraftProfiles, personalDebtPaidRows] = await Promise.all([
    getVpbankCreditHistory(personalAssetRows),
    getVpbankOverdraftProfiles(personalAssetRows),
    db(TABLES.DEBT_PAYMENT_LOGS)
      .where(log.TARGET_TYPE, "PERSONAL_DEBT")
      .whereRaw("COALESCE(??, TO_CHAR(??, 'YYYY-MM')) = ?", [log.PERIOD_MONTH, log.PAYMENT_DATE, currentMonthStr])
      .groupBy(log.TARGET_ID)
      .select(log.TARGET_ID, db.raw(`COALESCE(SUM(${log.AMOUNT}), 0)::numeric as total_paid`)),
  ]);
  const personalDebtPaidMap = new Map(
    personalDebtPaidRows.map((row) => [Number(row[log.TARGET_ID]), toNumber(row.total_paid)])
  );

  const mappedPersonalAssets = personalAssetRows.map((r) => ({
    id: Number(r.id),
    name: r.name,
    type: r.type,
    amount: toNumber(r.amount),
    note: r.note || "",
    cardLastDigits: r.card_last_digits || null,
    bankName: r.bank_name || null,
    profitEnabled: Boolean(r.profit_enabled),
    profitDeductionRate: toNumber(r[COLS.PERSONAL_ASSETS.PROFIT_DEDUCTION_RATE]),
    profitFrequency: r.profit_frequency || null,
    annualInterestRate: toNumber(r.annual_interest_rate),
    profitDestination: r.profit_destination || null,
    profitAccountId: r.profit_account_id ? Number(r.profit_account_id) : null,
    profitCreditTime: r.profit_credit_time || null,
    debtKind: r[COLS.PERSONAL_ASSETS.DEBT_KIND] ?? null,
    debtInitialLimit: r[COLS.PERSONAL_ASSETS.DEBT_INITIAL_LIMIT] == null
      ? null
      : toNumber(r[COLS.PERSONAL_ASSETS.DEBT_INITIAL_LIMIT]),
    debtAccountNumber: r[COLS.PERSONAL_ASSETS.DEBT_ACCOUNT_NUMBER] ?? null,
    vpbankCredit: vpbankCreditHistory.profiles.get(Number(r.id)),
    vpbankOverdraft: vpbankOverdraftProfiles.get(Number(r.id)),
    debtInterestEnabled: Boolean(r.debt_interest_enabled),
    debtInterestFrequency: r[COLS.PERSONAL_ASSETS.DEBT_INTEREST_FREQUENCY] ?? null,
    debtAnnualInterestRate: toNumber(r.debt_annual_interest_rate),
    debtDueDay: r.debt_due_day ? Number(r.debt_due_day) : null,
    debtEndDate: r.debt_end_date || null,
    debtRepaymentFrequency: r.debt_repayment_frequency || null,
    dailyRepaymentTarget:
      r.daily_repayment_target != null && toNumber(r.daily_repayment_target) > 0
        ? toNumber(r.daily_repayment_target)
        : null,
    dailyProgress:
      r.type === "DEBT_PAYABLE"
        ? calculateDebtDailyProgress({
            amount: toNumber(r.amount),
            debtEndDate: r.debt_end_date,
            dailyRepaymentTarget: r.daily_repayment_target,
            createdAt: r.created_at,
            paidThisMonth: personalDebtPaidMap.get(Number(r.id)) || 0,
            periodMonth: currentMonthStr,
            todayStr: todayVNStr,
          })
        : null,
    updatedAt: r.updated_at,
    accountScope: r.account_scope || "PERSONAL",
  }));

  const personalBankRows = await db(TABLES.SHOP_BANK_ACCOUNTS)
    .whereIn("account_type", ["bank", "cash"])
    .where("account_scope", "PERSONAL")
    .where("is_deleted", false)
    .where("is_active", true)
    .orderBy("id", "asc");

  const personalBankAssets = personalBankRows.map((r) => {
    const isCash = r.account_type === "cash";
    const hasCustomLabel = r.label && r.label.trim() && r.label.trim() !== "Tài khoản cá nhân";
    const labelSuffix = hasCustomLabel ? ` - ${r.label.trim()}` : "";
    const rawBank = r.bank_display_name || r.bank_short_code || (isCash ? "Tiền Mặt" : "Ngân hàng");
    const cleanBank = rawBank.replace(/\s*\([A-Za-z0-9]{2,6}\)/g, "").trim();
    return {
      id: 1000000 + Number(r.id),
      name: isCash ? (hasCustomLabel ? r.label.trim() : cleanBank || "Tiền Mặt") : `${cleanBank} (${r.account_number})${labelSuffix}`,
      type: "CASH_BANK",
      accountType: r.account_type || "bank",
      amount: toNumber(r.balance),
      note: r.account_holder ? `Chủ TK: ${r.account_holder}` : "",
      accountNumber: isCash ? "" : (r.account_number || ""),
      accountHolder: r.account_holder || "",
      bankDisplayName: isCash ? (hasCustomLabel ? r.label.trim() : "Tiền Mặt") : cleanBank,
      bankShortCode: isCash ? "CASH" : (r.bank_short_code || ""),
      bankBin: isCash ? "CASH" : (r.bank_bin || ""),
      qrNotePrefix: r.qr_note_prefix || "",
      label: r.label || "",
      profitEnabled: false,
      profitFrequency: null,
      annualInterestRate: 0,
      profitDestination: null,
      profitAccountId: null,
      profitCreditTime: null,
      debtInterestEnabled: false,
      debtAnnualInterestRate: 0,
      debtDueDay: null,
      debtEndDate: null,
      debtRepaymentFrequency: null,
      updatedAt: r.updated_at,
      accountScope: "PERSONAL",
      bankAccountId: Number(r.id),
    };
  });

  const personalAssets = [...mappedPersonalAssets, ...personalBankAssets];

  const shopBankRows = await db(TABLES.SHOP_BANK_ACCOUNTS)
    .where("account_type", "bank")
    .where("account_scope", "SHOP")
    .where("is_deleted", false)
    .orderBy("id", "asc");

  const shopBankAccounts = shopBankRows.map((r) => ({
    id: Number(r.id),
    label: r.label || r.bank_display_name || "Ngân hàng Shop",
    accountNumber: r.account_number,
    accountHolder: r.account_holder,
    bankDisplayName: r.bank_display_name,
    bankShortCode: r.bank_short_code,
    balance: toNumber(r.balance),
    isActive: Boolean(r.is_active),
    isDefault: Boolean(r.is_default),
  }));

  const usdtWalletRows = await db(TABLES.USDT_WALLETS)
    .where("account_type", "usdt")
    .where("is_deleted", false)
    .orderBy("id", "asc");

  const usdtWallets = usdtWalletRows.map((r) => {
    const rawList = Array.isArray(r.network_addresses) ? r.network_addresses : [];
    const networkAddresses = rawList
      .map((item) => ({
        network: String(item?.network || "").trim().toUpperCase(),
        address: String(item?.address || "").trim(),
      }))
      .filter((item) => item.network && item.address);
    if (networkAddresses.length === 0 && r.account_number) {
      networkAddresses.push({
        network: String(r.bank_short_code || "TRC20").trim().toUpperCase(),
        address: String(r.account_number).trim(),
      });
    }
    return {
      id: Number(r.id),
      label: r.label || "Ví USDT",
      walletAddress: networkAddresses[0]?.address || r.account_number,
      network: networkAddresses[0]?.network || r.bank_short_code,
      networkAddresses,
      balance: toNumber(r.balance),
      isActive: Boolean(r.is_active),
      isDefault: Boolean(r.is_default),
    };
  });

  let personalSavingsTotal = 0;
  let personalCashBankTotal = 0;
  let personalInvestmentsTotal = 0;
  let personalDebtReceivableTotal = 0; // Người khác nợ mình
  let personalDebtPayableTotal = 0; // Mình nợ người khác

  personalAssets.forEach((a) => {
    if (a.type === "SAVINGS") personalSavingsTotal += a.amount;
    else if (a.type === "CASH_BANK") personalCashBankTotal += a.amount;
    else if (a.type === "GOLD_INVESTMENT") personalInvestmentsTotal += a.amount;
    else if (a.type === "DEBT_RECEIVABLE") personalDebtReceivableTotal += a.amount;
    else if (a.type === "DEBT_PAYABLE") personalDebtPayableTotal += a.amount;
  });

  let usdtRate = getLatestUsdtRateSnapshot();
  if (!usdtRate) {
    try {
      const binanceCfg = await getBinanceConfig();
      usdtRate = await getOnlineUsdtRate({
        rateSource: binanceCfg?.rateSource || "BINANCE_P2P",
        rateSpreadVnd: binanceCfg?.rateSpreadVnd || 0,
      });
    } catch {
      usdtRate = {
        baseRate: 25400,
        spreadVnd: 0,
        effectiveRate: 25400,
        source: "FIXED_FALLBACK",
        symbol: "USDT/VND",
        fetchedAt: new Date().toISOString(),
      };
    }
  }
  const effectiveUsdtRate = toNumber(usdtRate?.effectiveRate || 25400);

  const shopWallets = await db(TABLES.FINANCIAL_ACCOUNTS)
    .where("is_deleted", false)
    .where("is_active", true)
    .whereNot("account_scope", "PERSONAL")
    .select("account_type", "balance");
  const shopBalanceTotal = shopWallets.reduce((sum, row) => {
    const bal = toNumber(row.balance);
    if (row.account_type === "usdt") {
      return sum + Math.round(bal * effectiveUsdtRate);
    }
    return sum + bal;
  }, 0);

  const supplierDebtLog = await db(`${TABLES.SUPPLIER_ORDER_COST_LOG} as l`)
    .where(COLS.SUPPLIER_ORDER_COST_LOG.NCC_PAYMENT_STATUS, SUPPLIER_PAYMENT_STATUS.UNPAID)
    .select(db.raw(`COALESCE(SUM(${supplierOrderRemainingSql("l")}), 0)::numeric as total_debt`))
    .first();
  const supplierDebtTotal = toNumber(supplierDebtLog?.total_debt || 0);

  const totalShopAssets = shopBalanceTotal;
  const grandTotalAssets = shopBalanceTotal + personalSavingsTotal + personalCashBankTotal + personalInvestmentsTotal + personalDebtReceivableTotal;

  // Tổng nghĩa vụ nợ: Loại bỏ công nợ NCC theo chỉ thị Master (NCC đã ghi nhận trong chi phí đơn hàng/COGS)
  // Shop gánh toàn bộ nghĩa vụ: Trả góp còn lại + Nợ phải trả (Thấu chi, Thẻ tín dụng...) + Chi Phí Cố Định CHƯA THANH TOÁN
  const totalDebtAndInstallments = totalInstallmentsRemainingDebt + personalDebtPayableTotal;
  const totalLiabilities = totalDebtAndInstallments + unpaidFixedCostsTotal;

  // Tài sản ròng chuẩn mực: Tổng tài sản Shop thực có (SHOP + USDT) - Toàn bộ nghĩa vụ nợ Shop phải gánh
  // Không cộng thêm lợi nhuận tích lũy vì tiền lãi đơn hàng đã nằm trong số dư ngân hàng Shop (chống double-counting)
  const netWorth = totalShopAssets - totalLiabilities;
  const monthlyObligations = monthlyDebtBurden + unpaidFixedCostsTotal;

  let cumulativeProfit = 0;
  let rollingBalance = 0; // Số dư nợ gối đầu: âm nghĩa là nợ đọng, dương nghĩa là thặng dư
  let breakEvenDay = null; // Ngày đầu tiên vượt qua mốc hòa vốn tổng của tháng
  let firstDebtFreeDay = null; // Ngày đầu tiên rollingBalance >= 0

  const chartData = [];

  // Danh sách ngày thực tế chuẩn xác theo lịch từ startDateStr đến endDateStr (hỗ trợ week, month, year, custom)
  const dateList = [];
  const curDate = new Date(`${startDateStr}T00:00:00`);
  const endLimitDate = new Date(`${endDateStr}T00:00:00`);

  while (curDate <= endLimitDate) {
    const y = curDate.getFullYear();
    const m = String(curDate.getMonth() + 1).padStart(2, "0");
    const d = String(curDate.getDate()).padStart(2, "0");
    dateList.push(`${y}-${m}-${d}`);
    curDate.setDate(curDate.getDate() + 1);
  }

  for (let i = 0; i < dateList.length; i++) {
    const dayStr = dateList[i];
    const d = i + 1;
    const exp = dailyExpenseMap.get(dayStr) || { externalImport: 0, monthlyExpense: 0, totalExpense: 0 };
    const dayData = dailyMap.get(dayStr) || { count: 0, revenue: 0, cost: exp.totalExpense, externalImport: exp.externalImport, monthlyExpense: exp.monthlyExpense, profit: -exp.totalExpense };
    const todayProfit = dayData.profit;
    const isFuture = dayStr > todayVNStr;

    // Nợ gối đầu từ hôm trước mang sang: nếu rollingBalance hôm trước < 0 thì đó là nợ tồn đọng
    const previousDebt = rollingBalance < 0 ? Math.abs(rollingBalance) : 0;
    // Số tiền hôm nay cần kiếm để xóa sạch nợ gối đầu và bù đủ định mức ngày hôm nay:
    const todayRequired = Math.max(0, dailyBurden + (rollingBalance < 0 ? Math.abs(rollingBalance) : -rollingBalance));

    cumulativeProfit += todayProfit;
    // Cập nhật rolling balance: nhận lãi hôm nay trừ đi định mức ngày hôm nay
    rollingBalance += (todayProfit - dailyBurden);

    const dayNetWorth = netWorth;

    if (!breakEvenDay && cumulativeProfit >= breakEvenTarget && breakEvenTarget > 0) {
      breakEvenDay = d;
    }

    if (!firstDebtFreeDay && rollingBalance >= 0 && (todayProfit > 0 || breakEvenTarget === 0)) {
      firstDebtFreeDay = d;
    }

    chartData.push({
      day: d,
      dateStr: dayStr,
      ordersCount: dayData.count,
      canceledCount: dayData.canceledCount || 0,
      dailyRevenue: dayData.revenue,
      dailyRefund: dayData.refund || 0,
      dailyCost: dayData.cost,
      todayProfit,
      dailyQuota: dailyBurden,
      previousDebt,
      todayRequired,
      rollingBalance,
      isDebtFreeToday: rollingBalance >= 0,
      cumulativeProfit,
      dayNetWorth,
      cumulativeDeficit: Math.min(0, cumulativeProfit - breakEvenTarget),
      isMasterBreakEvenPassed: cumulativeProfit >= breakEvenTarget,
      isFuture,
    });
  }

  // Neo đường sparkline dayNetWorth theo mốc Tài sản ròng hiện tại (tránh cộng trùng cumulativeProfit vào số dư hiện có)
  let observedCumulativeProfit = 0;
  for (let i = chartData.length - 1; i >= 0; i--) {
    if (!chartData[i].isFuture) {
      observedCumulativeProfit = chartData[i].cumulativeProfit;
      break;
    }
  }
  const periodStartNetWorth = netWorth - observedCumulativeProfit;
  for (let i = 0; i < chartData.length; i++) {
    chartData[i].dayNetWorth = periodStartNetWorth + chartData[i].cumulativeProfit;
  }

  const todayPoint = chartData.find((d) => d.dateStr === todayVNStr);
  const isDateInRange = Boolean(todayPoint);
  const currentRollingBalance = isDateInRange
    ? (todayPoint?.rollingBalance ?? 0)
    : (chartData[chartData.length - 1]?.rollingBalance ?? 0);

  const dailyBreakEven = {
    dailyBurden,
    daysInMonth: dateList.length,
    startDate: startDateStr,
    endDate: endDateStr,
    breakEvenDay,
    firstDebtFreeDay,
    currentDay: todayPoint ? todayPoint.day : null,
    todayDateStr: todayPoint?.dateStr || todayVNStr,
    currentRollingBalance,
    carriedDebtIntoToday: todayPoint?.previousDebt ?? 0,
    requiredForToday: todayPoint?.todayRequired ?? dailyBurden,
    todayProfit: todayPoint?.todayProfit ?? 0,
    chartData,
  };

  // 6. Nhật ký nghĩa vụ đã thanh toán trong kỳ

  const logCols = COLS.DEBT_PAYMENT_LOGS;
  const paidObligationsRow = await db(TABLES.DEBT_PAYMENT_LOGS)
    .whereIn(logCols.TARGET_TYPE, ["FIXED_COST", "INSTALLMENT", "PERSONAL_DEBT"])
    .whereRaw("COALESCE(??, TO_CHAR(??, 'YYYY-MM')) = ?", [logCols.PERIOD_MONTH, logCols.PAYMENT_DATE, currentMonthStr])
    .select(db.raw(`COALESCE(SUM(${logCols.AMOUNT}), 0)::numeric as total_paid`))
    .first();
  const paidMonthlyObligationsTotal = toNumber(paidObligationsRow?.total_paid || 0);

  return {
    month: currentMonthStr,
    breakEven: {
      initialDeficit,
      breakEvenTarget,
      paidMonthlyObligationsTotal,
      shopGrossProfit,
      shopRevenue,
      shopCogs,
      totalSlotVacantCost,
      shopRefunds,
      shopOrdersCount,
      shopCanceledOrdersCount,
      netProfit,
      breakEvenPercent,
      remainingToBreakEven,
      isBreakEvenPassed: shopGrossProfit >= breakEvenTarget,
      totalExternalImport,
      totalMonthlyExpense,
      totalOperationalExpenses,
      activeFixedCostsTotal,
      unpaidFixedCostsTotal,
      paidFixedCostsTotal,
      installmentsInMonthTotal,
      scheduledInstallmentsMonthlyTotal,
      personalDebtMonthlyTotal,
      monthlyDebtBurden,
    },
    dailyBreakEven,
    netWorth: {
      netWorth,
      totalAssets: totalShopAssets,
      totalLiabilities,
      breakdown: {
        shopBalanceTotal,
        personalSavingsTotal,
        personalCashBankTotal,
        personalInvestmentsTotal,
        personalDebtReceivableTotal,
        supplierDebtTotal,
        personalDebtPayableTotal,
        totalInstallmentsRemainingDebt,
        activeFixedCostsTotal,
        unpaidFixedCostsTotal,
        paidFixedCostsTotal,
        totalDebtAndInstallments,
      },
    },
    fixedCosts,
    fixedCostPayments,
    installments,
    personalAssets,
    shopBankAccounts,
    usdtWallets,
    usdtRate,
    savingGoals: await getSavingGoalsOverview(),
    debtPaymentLogs: await getDebtPaymentLogs({ limit: 50, vpbankLogs: vpbankCreditHistory.logs }),
  };
}

// --- CRUD FIXED COSTS ---
const { createFixedCost, updateFixedCost, deleteFixedCost, payFixedCost, cancelFixedCostPayment, getFixedCosts } = fixedCostService;

// --- CRUD INSTALLMENTS ---
const { createInstallment, updateInstallment, deleteInstallment, payInstallment } = installmentService;

// --- CRUD PERSONAL ASSETS ---
const { createPersonalAsset, updatePersonalAsset, deletePersonalAsset, payPersonalAsset, borrowPersonalAsset, borrowPersonalAssetInTrx, autoMatchCardTransaction, getDebtPaymentLogs, getUnallocatedReceipts } = personalAssetService;

// --- PERSONAL BALANCE SNAPSHOTS & CIRCULAR STAT ---
module.exports = {
  calculateInstallmentState,
  getObligationsForRange,
  getFinanceSummary,
  createFixedCost,
  updateFixedCost,
  deleteFixedCost,
  payFixedCost,
  cancelFixedCostPayment,
  getFixedCosts,
  createInstallment,
  updateInstallment,
  deleteInstallment,
  payInstallment,
  createPersonalAsset,
  updatePersonalAsset,
  deletePersonalAsset,
  payPersonalAsset,
  borrowPersonalAsset,
  borrowPersonalAssetInTrx,
  autoMatchCardTransaction,
  getDebtPaymentLogs,
  getUnallocatedReceipts,
  getPersonalBalanceSnapshots,
  createPersonalBalanceSnapshot,
  updatePersonalBalanceSnapshot,
  deletePersonalBalanceSnapshot,
  getSavingGoalsOverview,
  createSavingGoal,
  updateSavingGoal,
  deleteSavingGoal,
  executeSavingGoal,
  depositSavingFund,
  withdrawSavingFund,
};
