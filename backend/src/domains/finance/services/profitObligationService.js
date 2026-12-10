const { db, TABLES, COLS } = require("@/db");
const { getVietnamDateString } = require("@/utils/time");
const toNumber = (value) => Number(value) || 0;

function calculatePersonalDebtMonthlyPayment(item) {
  if (item.type && item.type !== "DEBT_PAYABLE") return 0;
  const amount = toNumber(item.amount);
  if (amount <= 0) return 0;
  const annualRate = Boolean(item.debt_interest_enabled) ? toNumber(item.debt_annual_interest_rate) : 0;

  if (!item.debt_end_date) {
    // Với nợ không thời hạn / thẻ tín dụng:
    // Mức thanh toán hàng tháng ước lượng: 5% nợ gốc tối thiểu + tiền lãi phát sinh mỗi tháng
    const monthlyInterest = (amount * annualRate) / 100 / 12;
    return Math.max(Math.ceil(amount * 0.05 + monthlyInterest), Math.ceil(amount / 24));
  }

  const endDate = new Date(`${String(item.debt_end_date).slice(0, 10)}T23:59:59`);
  const remainingDays = Math.max(1, Math.ceil((endDate.getTime() - Date.now()) / 86400000));
  const remainingMonths = Math.max(1, Math.floor(remainingDays / 30.4375) || 1);
  const estimatedTotal = amount + (amount * annualRate / 100 * remainingDays / 365);
  const dailyPayment = Math.ceil(estimatedTotal / remainingDays);
  // Nguyên tắc an toàn: Thà dôi dư chứ không để thiếu hụt nợ khi tới hạn
  return Math.max(Math.ceil(dailyPayment * 30.44), Math.ceil(estimatedTotal / remainingMonths));
}


function obligationAmount(type, row, periodMonth) {
  if (type === "FIXED_COST") return row.is_active ? Number(row.amount) : 0;
  if (type === "INSTALLMENT") {
    const start = String(row.start_period || "").slice(0, 7);
    const [startYear, startMonth] = start.split("-").map(Number);
    const [targetYear, targetMonth] = String(periodMonth).split("-").map(Number);
    const offset = (targetYear - startYear) * 12 + targetMonth - startMonth;
    return row.is_active && row.status !== "COMPLETED" && offset >= 0 && offset < Number(row.total_periods)
      ? Number(row.monthly_amount ?? row.amount) : 0;
  }
  if (type === "PERSONAL_DEBT") {
    return calculatePersonalDebtMonthlyPayment({
      ...row,
      debt_interest_enabled: row.debt_interest_enabled,
      debt_annual_interest_rate: row.debt_annual_interest_rate,
      debt_end_date: row.debt_end_date ?? row.end_date,
    });
  }
  throw new Error("Invalid profit obligation type");
}

function buildFinancialObligationRecord(type, row) {
  const O = COLS.FINANCIAL_OBLIGATIONS;
  const base = {
    [O.OBLIGATION_TYPE]: type,
    [O.LEGACY_TARGET_ID]: Number(row.id),
    [O.NAME]: row.name,
    [O.NOTE]: row.note || null,
  };
  if (type === "FIXED_COST") {
    return {
      ...base,
      [O.AMOUNT]: toNumber(row.amount),
      [O.CATEGORY]: row.category || "LIVING",
      [O.IS_ACTIVE]: row.is_active !== false,
      [O.STATUS]: "ACTIVE",
    };
  }
  if (type === "INSTALLMENT") {
    return {
      ...base,
      [O.AMOUNT]: toNumber(row.monthly_amount ?? row.amount),
      [O.TOTAL_PERIODS]: Number(row.total_periods || 1),
      [O.START_PERIOD]: row.start_period || null,
      [O.DUE_DAY]: row.due_day ? Number(row.due_day) : 15,
      [O.STATUS]: row.status || "ACTIVE",
      [O.IS_ACTIVE]: row.is_active !== false,
    };
  }
  if (type === "PERSONAL_DEBT") {
    return {
      ...base,
      [O.AMOUNT]: toNumber(row.amount),
      [O.DUE_DAY]: row.debt_due_day ? Number(row.debt_due_day) : null,
      [O.END_DATE]: row.debt_end_date ?? row.end_date ?? null,
      [O.REPAYMENT_FREQUENCY]: row.debt_repayment_frequency ?? row.repayment_frequency ?? null,
      [O.DEBT_INTEREST_ENABLED]: Boolean(row.debt_interest_enabled),
      [O.DEBT_ANNUAL_INTEREST_RATE]: row.debt_annual_interest_rate ?? null,
      [O.STATUS]: "ACTIVE",
      [O.IS_ACTIVE]: true,
    };
  }
  throw new Error("Invalid profit obligation type");
}

async function syncFinancialObligationInTrx(trx, type, row) {
  if (!row || !row.id) return null;
  const O = COLS.FINANCIAL_OBLIGATIONS;
  const record = buildFinancialObligationRecord(type, row);
  const [synced] = await trx(TABLES.FINANCIAL_OBLIGATIONS)
    .insert(record)
    .onConflict([O.OBLIGATION_TYPE, O.LEGACY_TARGET_ID])
    .merge({ ...record, [O.UPDATED_AT]: trx.fn.now() })
    .returning("*");
  return synced || null;
}

async function deleteFinancialObligationInTrx(trx, type, legacyTargetId) {
  const O = COLS.FINANCIAL_OBLIGATIONS;
  return trx(TABLES.FINANCIAL_OBLIGATIONS)
    .where({ [O.OBLIGATION_TYPE]: type, [O.LEGACY_TARGET_ID]: Number(legacyTargetId) })
    .del();
}

async function resolveObligationIdInTrx(trx, type, legacyTargetId) {
  const O = COLS.FINANCIAL_OBLIGATIONS;
  const row = await trx(TABLES.FINANCIAL_OBLIGATIONS)
    .where({ [O.OBLIGATION_TYPE]: type, [O.LEGACY_TARGET_ID]: Number(legacyTargetId) })
    .first(O.ID);
  return row ? Number(row[O.ID]) : null;
}

async function snapshotObligation(trx, type, row, periodMonth) {
  const columns = COLS.PROFIT_OBLIGATION_SNAPSHOTS;
  const synced = await syncFinancialObligationInTrx(trx, type, row);
  const identity = { [columns.TARGET_TYPE]: type, [columns.TARGET_ID]: row.id, [columns.PERIOD_MONTH]: periodMonth };
  await trx(TABLES.PROFIT_OBLIGATION_SNAPSHOTS).insert({
    ...identity,
    [columns.OBLIGATION_ID]: synced ? Number(synced.id) : null,
    [columns.AMOUNT]: obligationAmount(type, row, periodMonth),
  })
    .onConflict([columns.TARGET_TYPE, columns.TARGET_ID, columns.PERIOD_MONTH]).ignore();
  return trx(TABLES.PROFIT_OBLIGATION_SNAPSHOTS).where(identity).forUpdate().first();
}

function mergeObligationAmounts(type, rows, snapshots, periodMonth) {
  const amounts = new Map(rows.map((row) => [String(row.legacy_target_id ?? row.id), obligationAmount(type, row, periodMonth)]));
  for (const snapshot of snapshots) {
    if (snapshot.target_type === type) amounts.set(String(snapshot.target_id), Number(snapshot.amount));
  }
  return [...amounts.values()].reduce((total, amount) => total + amount, 0);
}

async function getMonthlyObligations(periodMonth, query = db) {
  const O = COLS.FINANCIAL_OBLIGATIONS;
  const [obligations, snapshots] = await Promise.all([
    query(TABLES.FINANCIAL_OBLIGATIONS).select("*"),
    query(TABLES.PROFIT_OBLIGATION_SNAPSHOTS).where(COLS.PROFIT_OBLIGATION_SNAPSHOTS.PERIOD_MONTH, periodMonth).select("*"),
  ]);
  const byType = (type) => obligations.filter((row) => row[O.OBLIGATION_TYPE] === type);
  return {
    fixedCosts: mergeObligationAmounts("FIXED_COST", byType("FIXED_COST"), snapshots, periodMonth),
    installments: mergeObligationAmounts("INSTALLMENT", byType("INSTALLMENT"), snapshots, periodMonth),
    personalDebt: mergeObligationAmounts("PERSONAL_DEBT", byType("PERSONAL_DEBT"), snapshots, periodMonth),
  };
}

function receiptMonth(receipt) {
  return getVietnamDateString(receipt.payment_date).slice(0, 7);
}

module.exports = {
  calculatePersonalDebtMonthlyPayment,
  snapshotObligation,
  getMonthlyObligations,
  mergeObligationAmounts,
  receiptMonth,
  syncFinancialObligationInTrx,
  deleteFinancialObligationInTrx,
  resolveObligationIdInTrx,
};

