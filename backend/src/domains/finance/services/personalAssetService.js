const { createHash } = require("node:crypto");
const { db, TABLES, COLS, withTransaction } = require("@/db");
const { ALLOCATION_TYPE, TRANSFER_TYPE } = require("@/constants/receiptStatus");
const { debitFinancialAccount } = require("@/domains/wallets/services/walletService");
const { allocateReceiptInTrx } = require("@/domains/invoices/services/invoiceService");
const { EVENTS, publishEventInTrx } = require("@/events");
const creditLedgerService = require("../credit/creditLedgerService");
const { getVpbankCreditHistory } = require("./vpbankCreditProvider");
const { getVpbankOverdraftLogs } = require("./vpbankOverdraftProvider");
const { receiptMonth, snapshotObligation, syncFinancialObligationInTrx, deleteFinancialObligationInTrx, resolveObligationIdInTrx } = require("./profitObligationService");
const { scheduleMonthlyFinanceDeltaInTrx } = require("@/domains/notifications/telegram/dispatchers/financeNotifier");
const { getVietnamDateString } = require("@/utils/time");

const PERSONAL_ASSET_DELTA_TYPES = new Set(["SAVINGS", "CASH_BANK", "GOLD_INVESTMENT"]);
const VERIFIED_BANK_MOVEMENT = Symbol("verifiedBankMovement");

const toNumber = (val) => {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
};

const PROFIT_FREQUENCIES = new Set(["DAILY", "MONTHLY", "YEARLY"]);
const PROFIT_DESTINATIONS = new Set(["REINVEST", "CASH_BANK", "SHOP_BALANCE", "OTHER", "ESTIMATE_ONLY"]);
const DEBT_REPAYMENT_FREQUENCIES = new Set(["DAILY", "MONTHLY"]);

function isDebtProfile(asset) {
  return asset?.type === "DEBT_PAYABLE";
}

function withDebtType(row) {
  return row ? { ...row, type: "DEBT_PAYABLE" } : null;
}

function mapDebtRowToDto(row) {
  return {
    id: Number(row.id),
    name: row.name,
    type: "DEBT_PAYABLE",
    amount: toNumber(row.amount),
    note: row.note || "",
    cardLastDigits: row.card_last_digits || null,
    bankName: row.bank_name || null,
    profitEnabled: false,
    profitFrequency: null,
    annualInterestRate: 0,
    profitDestination: null,
    profitAccountId: null,
    profitCreditTime: null,
    debtInterestEnabled: Boolean(row.debt_interest_enabled),
    debtInterestFrequency: row.debt_interest_frequency || null,
    debtAnnualInterestRate: toNumber(row.debt_annual_interest_rate),
    debtDueDay: row.debt_due_day ? Number(row.debt_due_day) : null,
    debtEndDate: row.debt_end_date || null,
    debtRepaymentFrequency: row.debt_repayment_frequency || null,
    dailyRepaymentTarget:
      row.daily_repayment_target != null && toNumber(row.daily_repayment_target) > 0
        ? toNumber(row.daily_repayment_target)
        : null,
    debtKind: row.debt_kind || null,
    debtInitialLimit: toNumber(row.debt_initial_limit),
    debtAccountNumber: row.debt_account_number || null,
  };
}

async function publishDebtProfileMutationInTrx(trx, { action, beforeState = null, afterState = null, changedFields = {} }) {
  const profile = afterState || beforeState;
  if (!isDebtProfile(beforeState) && !isDebtProfile(afterState)) return;

  await publishEventInTrx(trx, {
    eventName: EVENTS.FINANCE_DEBT_PROFILE_MUTATED,
    aggregateType: "PERSONAL_DEBT_PROFILE",
    aggregateId: profile.id,
    action,
    beforeState,
    afterState,
    changedFields,
    source: "FINANCE_HUB",
    payload: {
      personalAssetId: Number(profile.id),
      debtKind: profile.debt_kind || null,
      action,
    },
  });
}

async function publishPersonalDebtLedgerMutationInTrx(trx, { action, asset, log, balanceAfter }) {
  await publishEventInTrx(trx, {
    eventName: EVENTS.FINANCE_DEBT_LEDGER_MUTATED,
    aggregateType: "PERSONAL_DEBT",
    aggregateId: asset.id,
    action,
    afterState: { amount: balanceAfter },
    source: "FINANCE_HUB",
    payload: {
      personalAssetId: Number(asset.id),
      debtPaymentLogId: Number(log.id),
      debtKind: asset.debt_kind || "PERSONAL_EXTERNAL",
      amount: toNumber(log.amount),
      balanceAfter: toNumber(balanceAfter),
      action,
    },
  });
}

function normalizeProfitConfig({ type, profitEnabled, profitFrequency, annualInterestRate, profitDestination, profitAccountId, profitCreditTime, profitDeductionRate = 0 }) {
  const deductionRate = Number(profitDeductionRate);
  if (!Number.isFinite(deductionRate) || deductionRate < 0 || deductionRate > 100) {
    throw new Error("Tỷ lệ khấu trừ phải từ 0 đến 100 phần trăm");
  }
  if (!profitEnabled) {
    return {
      profit_enabled: false,
      [COLS.PERSONAL_ASSETS.PROFIT_DEDUCTION_RATE]: deductionRate,
      profit_frequency: null,
      annual_interest_rate: null,
      profit_destination: null,
      profit_account_id: null,
      profit_credit_time: null,
    };
  }

  if (type !== "SAVINGS") {
    throw new Error("Chỉ quỹ tích lũy / tiết kiệm mới được cấu hình sinh lời");
  }

  const frequency = profitFrequency || "MONTHLY";
  if (!PROFIT_FREQUENCIES.has(frequency)) {
    throw new Error("Chu kỳ sinh lời không hợp lệ");
  }

  const rate = Number(annualInterestRate);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error("Lãi suất năm phải lớn hơn 0");
  }

  const destination = profitDestination || "REINVEST";
  if (!PROFIT_DESTINATIONS.has(destination)) {
    throw new Error("Nơi nhận tiền sinh lời không hợp lệ");
  }

  const accountId = ["CASH_BANK", "SHOP_BALANCE"].includes(destination)
    ? Number(profitAccountId)
    : null;
  if (["CASH_BANK", "SHOP_BALANCE"].includes(destination) && (!Number.isInteger(accountId) || accountId <= 0)) {
    throw new Error("Vui lòng chọn tài khoản nhận tiền sinh lời");
  }

  const creditTime = profitCreditTime || "07:00";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(creditTime)) {
    throw new Error("Giờ cộng lãi không hợp lệ");
  }

  return {
    profit_enabled: true,
    [COLS.PERSONAL_ASSETS.PROFIT_DEDUCTION_RATE]: deductionRate,
    profit_frequency: frequency,
    annual_interest_rate: rate,
    profit_destination: destination,
    profit_account_id: accountId,
    profit_credit_time: creditTime,
  };
}

async function validateProfitAccount(profitConfig) {
  if (!profitConfig.profit_account_id) return;

  const account = await db(TABLES.FINANCIAL_ACCOUNTS)
    .where({ id: profitConfig.profit_account_id, is_active: true, is_deleted: false })
    .first();

  if (!account || (profitConfig.profit_destination === "CASH_BANK" && account.account_type !== "bank")) {
    throw new Error("Tài khoản nhận tiền sinh lời không tồn tại hoặc không còn hoạt động");
  }
}

function normalizeDebtConfig({ type, debtKind, debtInitialLimit, debtAccountNumber, debtInterestEnabled, debtInterestFrequency, debtAnnualInterestRate, debtDueDay, debtEndDate, debtRepaymentFrequency, dailyRepaymentTarget, preserveExternalInterest = false }) {
  const isDebt = type === "DEBT_PAYABLE" || type === "DEBT_RECEIVABLE";
  if (!isDebt) {
    return {
      debt_kind: null,
      debt_initial_limit: null,
      debt_account_number: null,
      debt_interest_enabled: false,
      debt_interest_frequency: null,
      debt_annual_interest_rate: null,
      debt_due_day: null,
      debt_end_date: null,
      debt_repayment_frequency: null,
      daily_repayment_target: null,
    };
  }

  const kind = type === "DEBT_RECEIVABLE" ? null : String(debtKind || "PERSONAL_EXTERNAL");
  if (kind && !["PERSONAL_EXTERNAL", "CREDIT_CARD", "OVERDRAFT"].includes(kind)) {
    throw new Error("Loại sổ nợ không hợp lệ");
  }
  const hasRequiredLimit = kind === "CREDIT_CARD" || kind === "OVERDRAFT";
  const initialLimit = hasRequiredLimit || (type === "DEBT_PAYABLE" && debtInitialLimit != null)
    ? parseDebtAmount(debtInitialLimit)
    : null;
  if (initialLimit !== null && (!Number.isFinite(initialLimit) || initialLimit <= 0)) {
    throw new Error("Tổng hạn mức phải lớn hơn 0");
  }
  const accountNumber = debtAccountNumber === undefined || debtAccountNumber === null
    ? null
    : String(debtAccountNumber).replace(/\D/g, "") || null;
  const interestEnabled = Boolean(debtInterestEnabled) && (kind !== "PERSONAL_EXTERNAL" || preserveExternalInterest);
  const annualRate = interestEnabled ? Number(debtAnnualInterestRate) : null;
  const interestFrequency = interestEnabled ? (debtInterestFrequency || "DAILY") : null;
  if (interestEnabled) {
    if (!Number.isFinite(annualRate) || annualRate <= 0) throw new Error("Lãi suất nợ phải lớn hơn 0");
    if (!["DAILY", "MONTHLY"].includes(interestFrequency)) throw new Error("Chu kỳ tính lãi không hợp lệ");
  }

  const dueDay = (debtDueDay !== undefined && debtDueDay !== null && String(debtDueDay).trim() !== "") ? Number(debtDueDay) : null;
  if (dueDay !== null && (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31)) {
    throw new Error("Ngày đến hạn phải từ 1 đến 31");
  }
  const rawEndDate = debtEndDate instanceof Date ? debtEndDate.toISOString().slice(0, 10) : String(debtEndDate || "").slice(0, 10);
  const endDate = rawEndDate && /^\d{4}-\d{2}-\d{2}$/.test(rawEndDate) ? rawEndDate : null;
  const repaymentFrequency = debtRepaymentFrequency || "MONTHLY";
  if (!DEBT_REPAYMENT_FREQUENCIES.has(repaymentFrequency)) throw new Error("Chu kỳ quy đổi nợ không hợp lệ");

  let normalizedDailyTarget = null;
  if (!endDate && dailyRepaymentTarget !== undefined && dailyRepaymentTarget !== null && String(dailyRepaymentTarget).trim() !== "") {
    const parsedDaily = parseDebtAmount(dailyRepaymentTarget);
    if (!Number.isFinite(parsedDaily) || parsedDaily < 0) {
      throw new Error("Định mức trả mỗi ngày phải là số không âm");
    }
    normalizedDailyTarget = parsedDaily > 0 ? Math.round(parsedDaily) : null;
  }

  return {
    debt_kind: kind,
    debt_initial_limit: initialLimit,
    debt_account_number: accountNumber,
    debt_interest_enabled: interestEnabled,
    debt_interest_frequency: interestFrequency,
    debt_annual_interest_rate: annualRate,
    debt_due_day: dueDay,
    debt_end_date: endDate,
    debt_repayment_frequency: repaymentFrequency,
    daily_repayment_target: normalizedDailyTarget,
  };
}

function parseDebtAmount(value) {
  const isNumeric = typeof value === "number" || (typeof value === "string" && value.trim() !== "");
  return isNumeric ? Number(value) : NaN;
}

function normalizePersonalAssetAmount(type, value) {
  if (type !== "DEBT_PAYABLE") return toNumber(value);
  const amount = parseDebtAmount(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("Dư nợ còn lại phải là số không âm");
  }
  return amount;
}
/**
 * Tính toán trạng thái kỳ của một khoản trả góp tại một tháng mục tiêu YYYY-MM
 * @param {Object} item - Bản ghi installments
 * @param {string} targetMonth - 'YYYY-MM' (VD: '2026-10')
 */

async function createPersonalAsset(payload) {
  const type = payload.type || "SAVINGS";
  const profitConfig = normalizeProfitConfig({
    type,
    profitEnabled: Boolean(payload.profitEnabled),
    profitFrequency: payload.profitFrequency,
    annualInterestRate: payload.annualInterestRate,
    profitDestination: payload.profitDestination,
    profitAccountId: payload.profitAccountId,
    profitCreditTime: payload.profitCreditTime,
    profitDeductionRate: payload.profitDeductionRate,
  });
  await validateProfitAccount(profitConfig);
  const debtConfig = normalizeDebtConfig({
    type,
    debtKind: payload.debtKind,
    debtInitialLimit: payload.debtInitialLimit,
    debtAccountNumber: payload.debtAccountNumber,
    debtInterestEnabled: Boolean(payload.debtInterestEnabled),
    debtInterestFrequency: payload.debtInterestFrequency,
    debtAnnualInterestRate: payload.debtAnnualInterestRate,
    debtDueDay: payload.debtDueDay,
    debtEndDate: payload.debtEndDate,
    debtRepaymentFrequency: payload.debtRepaymentFrequency,
    dailyRepaymentTarget: payload.dailyRepaymentTarget,
  });

  const cardLastDigits = payload.cardLastDigits !== undefined ? (payload.cardLastDigits ? String(payload.cardLastDigits).trim() : null) : null;
  const bankName = payload.bankName !== undefined ? (payload.bankName ? String(payload.bankName).trim() : null) : null;

  const created = await withTransaction(async (trx) => {
    if (type === "DEBT_PAYABLE") {
      const [row] = await trx(TABLES.PERSONAL_DEBTS)
        .insert({
          name: payload.name,
          amount: normalizePersonalAssetAmount(type, payload.amount),
          note: payload.note || "",
          card_last_digits: cardLastDigits,
          bank_name: bankName,
          ...debtConfig,
        })
        .returning("*");
      await syncFinancialObligationInTrx(trx, "PERSONAL_DEBT", row);
      await publishDebtProfileMutationInTrx(trx, { action: "CREATE", afterState: withDebtType(row) });
      return row;
    }

    const [row] = await trx(TABLES.PERSONAL_ASSETS)
    .insert({
      name: payload.name,
      type,
      amount: normalizePersonalAssetAmount(type, payload.amount),
      note: payload.note || "",
      card_last_digits: cardLastDigits,
      bank_name: bankName,
      ...profitConfig,
      ...debtConfig,
    })
    .returning("*");
    await publishDebtProfileMutationInTrx(trx, { action: "CREATE", afterState: row });
    if (PERSONAL_ASSET_DELTA_TYPES.has(type) && toNumber(row.amount) !== 0) {
      scheduleMonthlyFinanceDeltaInTrx(trx, {
        personalAssetsDelta: toNumber(row.amount),
        context: `Tạo tài sản cá nhân #${row.id}: ${row.name}`,
      });
    }
    return row;
  });

  if (type === "DEBT_PAYABLE") {
    return mapDebtRowToDto(created);
  }

  return {
    id: Number(created.id),
    name: created.name,
    type: created.type,
    amount: toNumber(created.amount),
    note: created.note || "",
    cardLastDigits: created.card_last_digits || null,
    bankName: created.bank_name || null,
    profitEnabled: Boolean(created.profit_enabled),
    profitDeductionRate: toNumber(created[COLS.PERSONAL_ASSETS.PROFIT_DEDUCTION_RATE]),
    profitFrequency: created.profit_frequency || null,
    annualInterestRate: toNumber(created.annual_interest_rate),
    profitDestination: created.profit_destination || null,
    profitAccountId: created.profit_account_id ? Number(created.profit_account_id) : null,
    profitCreditTime: created.profit_credit_time || null,
    debtInterestEnabled: Boolean(created.debt_interest_enabled),
    debtInterestFrequency: created.debt_interest_frequency || null,
    debtAnnualInterestRate: toNumber(created.debt_annual_interest_rate),
    debtDueDay: created.debt_due_day ? Number(created.debt_due_day) : null,
    debtEndDate: created.debt_end_date || null,
    debtRepaymentFrequency: created.debt_repayment_frequency || null,
    debtKind: created.debt_kind || null,
    debtInitialLimit: toNumber(created.debt_initial_limit),
    debtAccountNumber: created.debt_account_number || null,
  };
}

async function updatePersonalAsset(id, payload) {
  return await withTransaction(async (trx) => {
    const existingDebt = await trx(TABLES.PERSONAL_DEBTS).where("id", id).forUpdate().first();
    if (existingDebt) {
      const debtConfig = normalizeDebtConfig({
        type: "DEBT_PAYABLE",
        debtKind: payload.debtKind !== undefined ? payload.debtKind : existingDebt.debt_kind,
        debtInitialLimit: payload.debtInitialLimit !== undefined ? payload.debtInitialLimit : existingDebt.debt_initial_limit,
        debtAccountNumber: payload.debtAccountNumber !== undefined ? payload.debtAccountNumber : existingDebt.debt_account_number,
        debtInterestEnabled: payload.debtInterestEnabled !== undefined ? Boolean(payload.debtInterestEnabled) : Boolean(existingDebt.debt_interest_enabled),
        debtInterestFrequency: payload.debtInterestFrequency !== undefined ? payload.debtInterestFrequency : existingDebt.debt_interest_frequency,
        debtAnnualInterestRate: payload.debtAnnualInterestRate !== undefined ? payload.debtAnnualInterestRate : existingDebt.debt_annual_interest_rate,
        debtDueDay: payload.debtDueDay !== undefined ? payload.debtDueDay : existingDebt.debt_due_day,
        debtEndDate: payload.debtEndDate !== undefined ? payload.debtEndDate : existingDebt.debt_end_date,
        debtRepaymentFrequency: payload.debtRepaymentFrequency !== undefined ? payload.debtRepaymentFrequency : existingDebt.debt_repayment_frequency,
        dailyRepaymentTarget: payload.dailyRepaymentTarget !== undefined ? payload.dailyRepaymentTarget : existingDebt.daily_repayment_target,
        preserveExternalInterest: existingDebt.debt_kind === "PERSONAL_EXTERNAL" && Boolean(existingDebt.debt_interest_enabled),
      });
      const updateData = { updated_at: trx.fn.now(), ...debtConfig };
      if (payload.name !== undefined) updateData.name = payload.name;
      if (payload.amount !== undefined) updateData.amount = normalizePersonalAssetAmount("DEBT_PAYABLE", payload.amount);
      if (payload.note !== undefined) updateData.note = payload.note;
      if (payload.cardLastDigits !== undefined) updateData.card_last_digits = payload.cardLastDigits ? String(payload.cardLastDigits).trim() : null;
      if (payload.bankName !== undefined) updateData.bank_name = payload.bankName ? String(payload.bankName).trim() : null;

      const [updated] = await trx(TABLES.PERSONAL_DEBTS).where("id", id).update(updateData).returning("*");
      if (!updated) return null;
      await syncFinancialObligationInTrx(trx, "PERSONAL_DEBT", updated);
      await publishDebtProfileMutationInTrx(trx, {
        action: "UPDATE",
        beforeState: withDebtType(existingDebt),
        afterState: withDebtType(updated),
        changedFields: updateData,
      });
      return mapDebtRowToDto(updated);
    }

    const existing = await trx(TABLES.PERSONAL_ASSETS).where("id", id).forUpdate().first();
    if (!existing) return null;

  const type = payload.type !== undefined ? payload.type : existing.type;
  const profitEnabled = payload.profitEnabled !== undefined
    ? Boolean(payload.profitEnabled)
    : Boolean(existing.profit_enabled);
  const profitConfig = normalizeProfitConfig({
    type,
    profitEnabled,
    profitFrequency: payload.profitFrequency !== undefined ? payload.profitFrequency : existing.profit_frequency,
    annualInterestRate: payload.annualInterestRate !== undefined ? payload.annualInterestRate : existing.annual_interest_rate,
    profitDestination: payload.profitDestination !== undefined ? payload.profitDestination : existing.profit_destination,
    profitAccountId: payload.profitAccountId !== undefined ? payload.profitAccountId : existing.profit_account_id,
    profitCreditTime: payload.profitCreditTime !== undefined ? payload.profitCreditTime : existing.profit_credit_time,
    profitDeductionRate: payload.profitDeductionRate !== undefined ? payload.profitDeductionRate : existing[COLS.PERSONAL_ASSETS.PROFIT_DEDUCTION_RATE],
  });
  await validateProfitAccount(profitConfig);
  const debtConfig = normalizeDebtConfig({
    type,
    debtKind: payload.debtKind !== undefined ? payload.debtKind : existing.debt_kind,
    debtInitialLimit: payload.debtInitialLimit !== undefined ? payload.debtInitialLimit : existing.debt_initial_limit,
    debtAccountNumber: payload.debtAccountNumber !== undefined ? payload.debtAccountNumber : existing.debt_account_number,
    debtInterestEnabled: payload.debtInterestEnabled !== undefined ? Boolean(payload.debtInterestEnabled) : Boolean(existing.debt_interest_enabled),
    debtInterestFrequency: payload.debtInterestFrequency !== undefined ? payload.debtInterestFrequency : existing.debt_interest_frequency,
    debtAnnualInterestRate: payload.debtAnnualInterestRate !== undefined ? payload.debtAnnualInterestRate : existing.debt_annual_interest_rate,
    debtDueDay: payload.debtDueDay !== undefined ? payload.debtDueDay : existing.debt_due_day,
    debtEndDate: payload.debtEndDate !== undefined ? payload.debtEndDate : existing.debt_end_date,
    debtRepaymentFrequency: payload.debtRepaymentFrequency !== undefined ? payload.debtRepaymentFrequency : existing.debt_repayment_frequency,
    dailyRepaymentTarget: payload.dailyRepaymentTarget !== undefined ? payload.dailyRepaymentTarget : existing.daily_repayment_target,
    preserveExternalInterest: existing.type === "DEBT_PAYABLE"
      && existing.debt_kind === "PERSONAL_EXTERNAL" && Boolean(existing.debt_interest_enabled),
  });

    const updateData = { updated_at: trx.fn.now() };
  if (payload.name !== undefined) updateData.name = payload.name;
  if (payload.type !== undefined) updateData.type = type;
  if (payload.amount !== undefined) updateData.amount = normalizePersonalAssetAmount(type, payload.amount);
  if (payload.note !== undefined) updateData.note = payload.note;
  if (payload.cardLastDigits !== undefined) updateData.card_last_digits = payload.cardLastDigits ? String(payload.cardLastDigits).trim() : null;
  if (payload.bankName !== undefined) updateData.bank_name = payload.bankName ? String(payload.bankName).trim() : null;
  Object.assign(updateData, profitConfig);
  Object.assign(updateData, debtConfig);

    const [updated] = await trx(TABLES.PERSONAL_ASSETS)
    .where("id", id)
    .update(updateData)
    .returning("*");

    if (!updated) return null;
    await publishDebtProfileMutationInTrx(trx, {
      action: "UPDATE",
      beforeState: existing,
      afterState: updated,
      changedFields: updateData,
    });
    const beforeAmt = PERSONAL_ASSET_DELTA_TYPES.has(existing.type) ? toNumber(existing.amount) : 0;
    const afterAmt = PERSONAL_ASSET_DELTA_TYPES.has(updated.type) ? toNumber(updated.amount) : 0;
    const assetDelta = afterAmt - beforeAmt;
    if (assetDelta !== 0) {
      scheduleMonthlyFinanceDeltaInTrx(trx, {
        personalAssetsDelta: assetDelta,
        context: `Cập nhật tài sản cá nhân #${updated.id}: ${updated.name}`,
      });
    }
    return {
    id: Number(updated.id),
    name: updated.name,
    type: updated.type,
    amount: toNumber(updated.amount),
    note: updated.note || "",
    cardLastDigits: updated.card_last_digits || null,
    bankName: updated.bank_name || null,
    profitEnabled: Boolean(updated.profit_enabled),
    profitDeductionRate: toNumber(updated[COLS.PERSONAL_ASSETS.PROFIT_DEDUCTION_RATE]),
    profitFrequency: updated.profit_frequency || null,
    annualInterestRate: toNumber(updated.annual_interest_rate),
    profitDestination: updated.profit_destination || null,
    profitAccountId: updated.profit_account_id ? Number(updated.profit_account_id) : null,
    profitCreditTime: updated.profit_credit_time || null,
    debtInterestEnabled: Boolean(updated.debt_interest_enabled),
    debtInterestFrequency: updated.debt_interest_frequency || null,
    debtAnnualInterestRate: toNumber(updated.debt_annual_interest_rate),
    debtDueDay: updated.debt_due_day ? Number(updated.debt_due_day) : null,
    debtEndDate: updated.debt_end_date || null,
    debtRepaymentFrequency: updated.debt_repayment_frequency || null,
    debtKind: updated.debt_kind || null,
    debtInitialLimit: toNumber(updated.debt_initial_limit),
    debtAccountNumber: updated.debt_account_number || null,
  };
  });
}

async function deletePersonalAsset(id) {
  return await withTransaction(async (trx) => {
    const existingDebt = await trx(TABLES.PERSONAL_DEBTS).where("id", id).forUpdate().first();
    if (existingDebt) {
      const deleted = await trx(TABLES.PERSONAL_DEBTS).where("id", id).del();
      await deleteFinancialObligationInTrx(trx, "PERSONAL_DEBT", id);
      await publishDebtProfileMutationInTrx(trx, { action: "DELETE", beforeState: withDebtType(existingDebt) });
      return deleted;
    }
    const existing = await trx(TABLES.PERSONAL_ASSETS).where("id", id).forUpdate().first();
    if (!existing) return 0;
    const deleted = await trx(TABLES.PERSONAL_ASSETS).where("id", id).del();
    await publishDebtProfileMutationInTrx(trx, { action: "DELETE", beforeState: existing });
    if (PERSONAL_ASSET_DELTA_TYPES.has(existing.type) && toNumber(existing.amount) !== 0) {
      scheduleMonthlyFinanceDeltaInTrx(trx, {
        personalAssetsDelta: -toNumber(existing.amount),
        context: `Xóa tài sản cá nhân #${id}: ${existing.name}`,
      });
    }
    return deleted;
  });
}

async function payPersonalAsset(id, payload) {
  return withTransaction(async (trx) => {
    const { receiptAllocation, ...result } = await payPersonalAssetInTrx(trx, id, payload);
    return result;
  });
}

async function payPersonalAssetInTrx(trx, id, payload, allocationOptions = {}) {
  const { financialAccountId, receiptId, amount, note, referenceCode, idempotencyKey } = payload;
  const numAmount = toNumber(amount);
  if (numAmount <= 0) throw new Error("Số tiền trả nợ phải lớn hơn 0");
  if (!financialAccountId && !receiptId) throw new Error("Vui lòng chọn tài khoản thanh khoản hoặc biên lai ngân hàng để trả nợ");

  const paymentReceipt = allocationOptions.lockedReceipt || (receiptId
    ? await trx(TABLES.PAYMENT_RECEIPT).where(COLS.PAYMENT_RECEIPT.ID, Number(receiptId)).forUpdate().first()
    : null);
  if (receiptId && !paymentReceipt) throw new Error("Không tìm thấy biên lai thanh toán");
  if (paymentReceipt && paymentReceipt.transfer_type !== TRANSFER_TYPE.OUT) throw new Error("Debt payment requires an outgoing receipt");
  if (allocationOptions.type && paymentReceipt?.sepay_transaction_id) {
    const receiptAccount = paymentReceipt.financial_account_id
      ? await trx(TABLES.FINANCIAL_ACCOUNTS).where(COLS.FINANCIAL_ACCOUNTS.ID, paymentReceipt.financial_account_id).first()
      : null;
    if (!receiptAccount) throw new Error("Webhook receipt account must be resolved before allocation");
  }
  const debtRow = await trx(TABLES.PERSONAL_DEBTS).where("id", id).forUpdate().first();
  if (!debtRow) {
    const legacyAsset = await trx(TABLES.PERSONAL_ASSETS).where("id", id).first();
    if (legacyAsset && legacyAsset.type !== "DEBT_PAYABLE") throw new Error("Invalid debt target");
    throw new Error("Không tìm thấy mục nợ");
  }
  const asset = withDebtType(debtRow);

  const creditAccount = await creditLedgerService.getAccountForPersonalAssetInTrx(trx, id, true);
  const paymentKey = String(idempotencyKey || referenceCode || "").trim();
  if (creditAccount && !paymentKey) throw new Error("Credit account payment cần idempotencyKey hoặc referenceCode");
  const logs = COLS.DEBT_PAYMENT_LOGS;
  const dedupeReference = paymentKey
    ? `manual-pay:${createHash("sha256").update(`${id}:${paymentKey}`).digest("hex")}`
    : null;
  if (dedupeReference) {
    const existingLog = await trx(TABLES.DEBT_PAYMENT_LOGS).where(logs.REFERENCE_CODE, dedupeReference).first();
    if (existingLog) {
      const allocation = COLS.PAYMENT_RECEIPT_ALLOCATIONS;
      const existingAllocation = existingLog[logs.RECEIPT_ALLOCATION_ID]
        ? await trx(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).where(allocation.ID, existingLog[logs.RECEIPT_ALLOCATION_ID]).first()
        : null;
      const sameSource = paymentReceipt
        ? Number(existingAllocation?.[allocation.RECEIPT_ID]) === Number(receiptId)
        : !existingAllocation && Number(existingLog[logs.FINANCIAL_ACCOUNT_ID]) === Number(financialAccountId);
      if (!sameSource || Number(existingLog[logs.AMOUNT]) !== numAmount) {
        throw new Error("Khóa chống ghi trùng đã dùng cho giao dịch trả nợ khác");
      }
      return {
        success: true,
        alreadyProcessed: true,
        newAmount: toNumber(asset.amount),
        logId: Number(existingLog[logs.ID]),
        receiptAllocation: paymentReceipt ? {
          allocationId: existingAllocation[allocation.ID],
          unallocatedAmount: toNumber(paymentReceipt.unallocated_amount),
          status: paymentReceipt.status,
        } : null,
      };
    }
  }
  if (creditAccount) {
    const existingLedger = await trx(TABLES.CREDIT_ACCOUNT_LEDGER)
      .where(COLS.CREDIT_ACCOUNT_LEDGER.ACCOUNT_ID, creditAccount.id)
      .where(COLS.CREDIT_ACCOUNT_LEDGER.IDEMPOTENCY_KEY, paymentKey)
      .first();
    if (existingLedger) {
      if (allocationOptions.type) throw new Error("Khóa chống ghi trùng đã được sử dụng");
      return { success: true, alreadyProcessed: true, newAmount: toNumber(asset.amount) };
    }
  }
  let receiptAllocation = null;
  const currentAmount = toNumber(asset.amount);
  if (numAmount > currentAmount) throw new Error("Debt payment exceeds outstanding balance");
  let newAmount = Math.max(0, currentAmount - numAmount);

  if (receiptId) {
    receiptAllocation = await allocateReceiptInTrx(
      trx, receiptId, numAmount,
      allocationOptions.type || "OPERATIONAL_EXPENSE",
      allocationOptions.targetCode || `PERSONAL_DEBT_PAY_${id}`,
      note || `Trả bớt nợ "${asset.name}"`,
      { type: ALLOCATION_TYPE.PERSONAL_DEBT, target: asset },
      allocationOptions.createdBy,
    );
  } else {
    await snapshotObligation(trx, ALLOCATION_TYPE.PERSONAL_DEBT, asset, receiptMonth({ payment_date: allocationOptions[VERIFIED_BANK_MOVEMENT]?.occurredAt || new Date() }));
    if (!allocationOptions[VERIFIED_BANK_MOVEMENT]) await debitFinancialAccount(trx, {
      accountId: Number(financialAccountId),
      amount: numAmount,
      sourceKind: "personal_debt_repayment",
      sourceId: dedupeReference || `${id}_${Date.now()}`,
      note: note || `Trả bớt nợ "${asset.name}"`,
    });
  }

  if (creditAccount) {
    const creditResult = await creditLedgerService.recordPaymentInTrx(trx, creditAccount.id, {
      amount: numAmount,
      effectiveAt: payload.effectiveAt || new Date(),
      idempotencyKey: paymentKey,
      sourceReference: referenceCode || (receiptId ? `receipt:${receiptId}` : null),
      note,
    });
    if (creditResult.unallocatedAmount > 0) throw new Error("Debt payment exceeds outstanding credit ledger balance");
    newAmount = Math.max(0, creditResult.balances.total);
  } else {
    await trx(TABLES.PERSONAL_DEBTS)
      .where("id", id)
      .update({ amount: newAmount, updated_at: trx.fn.now() });
  }

  await syncFinancialObligationInTrx(trx, "PERSONAL_DEBT", { ...asset, amount: newAmount });
  const obligationId = await resolveObligationIdInTrx(trx, "PERSONAL_DEBT", id);
  const [createdLog] = await trx(TABLES.DEBT_PAYMENT_LOGS)
    .insert({
      [logs.OBLIGATION_ID]: obligationId,
      target_type: "PERSONAL_DEBT",
      [logs.RECEIPT_ALLOCATION_ID]: receiptAllocation?.allocationId || null,
      [logs.REFERENCE_CODE]: dedupeReference,
      target_id: id,
      financial_account_id: receiptAllocation?.financialAccountId || (financialAccountId ? Number(financialAccountId) : null),
      amount: numAmount,
      payment_date: allocationOptions[VERIFIED_BANK_MOVEMENT]
        ? getVietnamDateString(allocationOptions[VERIFIED_BANK_MOVEMENT].occurredAt)
        : new Date((allocationOptions.type && paymentReceipt?.payment_date) || Date.now()).toISOString().slice(0, 10),
      note: note ? String(note).trim() : (allocationOptions.type ? `Trả bớt nợ "${asset.name}" từ Biên lai #${receiptId}` : null),
    })
    .returning("*");

  if (!creditAccount) {
    await publishPersonalDebtLedgerMutationInTrx(trx, {
      action: "PAYMENT",
      asset,
      log: createdLog,
      balanceAfter: newAmount,
    });
  }

  return { success: true, newAmount, logId: Number(createdLog.id), receiptAllocation };
}

/** Reuses a persisted bank debit; only this internal entry point can suppress cash withdrawal. */
async function payPersonalDebtFromVerifiedVpbankMovementInTrx(trx, debtId, options) {
  const T = COLS.PERSONAL_DEBIT_TRANSACTION_LOGS;
  const A = COLS.FINANCIAL_ACCOUNTS;
  const E = COLS.EMAIL_INGESTION_RECEIPTS;
  const D = COLS.PERSONAL_DEBTS;
  const debt = await trx(TABLES.PERSONAL_DEBTS).where(D.ID, debtId).forUpdate().first();
  // Email ingestion locks receipt -> account -> debit log. Keep that order here,
  // after the shared debt lock used by all repayment writers.
  // Ingestion can hold this receipt before resolving a debt. Fail for durable
  // retry rather than waiting while holding the debt lock in the opposite order.
  const receipt = await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where(E.ID, options.emailReceiptId).forUpdate().noWait().first();
  const candidate = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where(T.ID, options.transactionId).first();
  const account = candidate ? await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, candidate[T.FINANCIAL_ACCOUNT_ID]).forUpdate().first() : null;
  const log = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where(T.ID, options.transactionId).forUpdate().first();
  const amount = Number(options.amount);
  if (!debt || String(debt[D.BANK_NAME]).trim().toUpperCase() !== "VPBANK"
    || debt[D.DEBT_KIND] !== "OVERDRAFT" || !log || log[T.DIRECTION] !== "OUTFLOW"
    || !["VPBANK_APP_NOTIFICATION", "VPBANK_EMAIL_SYNC"].includes(log[T.SOURCE])
    || !Number.isSafeInteger(amount) || amount <= 0 || Number(log[T.AMOUNT]) !== amount) throw new Error("VPBank repayment debit evidence mismatch");
  const L = COLS.FINANCIAL_ACCOUNT_LEDGER;
  const bankLedger = log[T.FINANCIAL_ACCOUNT_LEDGER_ID]
    ? await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).where(L.ID, log[T.FINANCIAL_ACCOUNT_LEDGER_ID]).first()
    : null;
  const transfer = receipt?.[E.METADATA]?.vpbankTransfer;
  const reference = String(options.bankReference || "").trim().toUpperCase();
  const digit = (value) => String(value || "").replace(/\D/g, "");
  const linkedTransfer = log[T.METADATA]?.vpbankTransfer;
  if (!account || account[A.ACCOUNT_TYPE] !== "bank" || account[A.ACCOUNT_SCOPE] !== "PERSONAL"
    || Number(log[T.FINANCIAL_ACCOUNT_ID]) !== Number(account[A.ID])
    || !bankLedger || Number(bankLedger[L.FINANCIAL_ACCOUNT_ID]) !== Number(account[A.ID])
    || Number(bankLedger[L.AMOUNT]) !== amount || bankLedger[L.ENTRY_TYPE] !== "personal_debit_out"
    || bankLedger[L.REFERENCE_TYPE] !== "personal_debit_transaction" || String(bankLedger[L.REFERENCE_ID]) !== String(log[T.ID])
    || !receipt || receipt[E.PROVIDER] !== "VPBANK_GMAIL" || receipt[E.STATUS] !== "APPLIED"
    || !reference || !String(transfer?.referenceCode || "").toUpperCase().split(/\s*\/\s*/).includes(reference)
    || !digit(transfer?.destinationAccountNumber) || Number(transfer.debitAmount) !== amount || Number(transfer.creditAmount) !== amount
    || digit(transfer.sourceAccountNumber) !== digit(account[A.ACCOUNT_NUMBER])
    || Number(linkedTransfer?.emailReceiptId) !== Number(receipt[E.ID])
    || String(linkedTransfer?.referenceCode || "").toUpperCase() !== String(transfer.referenceCode).toUpperCase()
    || !Number.isFinite(new Date(transfer.occurredAt).getTime()) || !Number.isFinite(new Date(log[T.OCCURRED_AT]).getTime())
    || Math.abs(new Date(log[T.OCCURRED_AT]).getTime() - new Date(transfer.occurredAt).getTime()) > 10000
    || (transfer.currency && transfer.currency !== "VND")) throw new Error("VPBank repayment transfer evidence mismatch");
  const configuredAccountNumber = digit(debt[D.DEBT_ACCOUNT_NUMBER]);
  const destinationAccountNumber = digit(transfer.destinationAccountNumber);
  const identityMismatch = configuredAccountNumber !== destinationAccountNumber;
  const override = options.identityOverride;
  if (identityMismatch && !(override?.approved === true && String(override.reason || "").trim()
    && digit(override.expectedConfiguredAccountNumber) === configuredAccountNumber
    && digit(override.expectedDestinationAccountNumber) === destinationAccountNumber)) throw new Error("VPBank repayment destination identity mismatch");
  const prior = log[T.METADATA]?.vpbankDebtPayment;
  if (prior && (Number(prior.debtId) !== Number(debtId) || prior.bankReference !== reference)) throw new Error("VPBank debit already assigned to another debt payment");
  if (receipt[E.PERSONAL_DEBT_PAYMENT_LOG_ID] && Number(receipt[E.PERSONAL_DEBT_PAYMENT_LOG_ID]) !== Number(prior?.debtPaymentLogId)) throw new Error("VPBank receipt already assigned to another debt payment");
  const result = await payPersonalAssetInTrx(trx, debtId, {
    financialAccountId: Number(account[A.ID]), amount, referenceCode: reference,
    idempotencyKey: `vpbank-debt:${debtId}:${reference}`, effectiveAt: transfer.occurredAt,
    note: options.note || `VPBank ${reference}`,
  }, { [VERIFIED_BANK_MOVEMENT]: { occurredAt: transfer.occurredAt } });
  if (!result.logId) throw new Error("VPBank repayment requires a durable payment log");
  const evidence = { debtId: Number(debtId), debtPaymentLogId: result.logId, bankReference: reference,
    emailReceiptId: Number(receipt[E.ID]), configuredAccountNumber, destinationAccountNumber,
    identityMismatch, identityOverride: identityMismatch ? { reason: override.reason, approved: true } : null };
  await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where(T.ID, log[T.ID]).update({ [T.METADATA]: { ...log[T.METADATA], vpbankDebtPayment: evidence } });
  await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where(E.ID, receipt[E.ID]).update({
    [E.PERSONAL_DEBT_PAYMENT_LOG_ID]: result.logId, [E.METADATA]: { ...receipt[E.METADATA], vpbankDebtPayment: evidence },
  });
  return result;
}

async function borrowPersonalAssetInTrx(trx, id, payload) {
  const { financialAccountId, receiptId, amount, note, merchantName, referenceCode, directExpense } = payload;
  const numAmount = toNumber(amount);
  if (numAmount <= 0) throw new Error("So tien vay them phai lon hon 0");
  const debtRow = await trx(TABLES.PERSONAL_DEBTS).where("id", id).forUpdate().first();
  if (!debtRow) throw new Error("Khong tim thay muc no");
  const asset = withDebtType(debtRow);
  const durableReference = String(referenceCode || payload.idempotencyKey || "").trim() || null;
  if (durableReference) {
    const existingLog = await trx(TABLES.DEBT_PAYMENT_LOGS).where("reference_code", durableReference).first();
    if (existingLog) return { success: true, alreadyProcessed: true, newAmount: toNumber(asset.amount), logId: Number(existingLog.id) };
  }
  const creditAccount = await creditLedgerService.getAccountForPersonalAssetInTrx(trx, id, true);
  const isDirect = Boolean(directExpense) || (!financialAccountId && !receiptId);
  if (receiptId) {
    await allocateReceiptInTrx(trx, receiptId, numAmount, "OTHER_INCOME", "PERSONAL_DEBT_BORROW_" + id, note || "Phat sinh no " + asset.name);
  } else if (financialAccountId && !isDirect) {
    await creditFinancialAccount(trx, { accountId: Number(financialAccountId), amount: numAmount, sourceKind: "personal_debt_borrow", sourceId: String(id) + "_" + Date.now(), note: note || "Vay them " + asset.name });
  }
  let newAmount = toNumber(asset.amount) + numAmount;
  if (creditAccount) {
    const creditResult = await creditLedgerService.recordPrincipalInTrx(trx, creditAccount.id, {
      amount: numAmount,
      eventType: creditAccount.product_kind === "OVERDRAFT" ? "OVERDRAFT_DRAW" : "CARD_SPEND",
      effectiveAt: payload.effectiveAt || new Date(),
      idempotencyKey: payload.idempotencyKey || durableReference || ["personal-asset-draw", id, financialAccountId || receiptId || "direct", numAmount, new Date(payload.effectiveAt || Date.now()).toISOString()].join(":"),
      sourceReference: durableReference || (receiptId ? "receipt:" + receiptId : null),
      metadata: { merchantName: merchantName || null, note: note || null },
    });
    newAmount = Math.max(0, creditResult.balances.total);
  }
  await trx(TABLES.PERSONAL_DEBTS).where("id", id).update({ amount: newAmount, updated_at: trx.fn.now() });
  const obligationId = await resolveObligationIdInTrx(trx, "PERSONAL_DEBT", id);
  const [createdLog] = await trx(TABLES.DEBT_PAYMENT_LOGS).insert({
    [COLS.DEBT_PAYMENT_LOGS.OBLIGATION_ID]: obligationId,
    target_type: "PERSONAL_DEBT_BORROW",
    target_id: id,
    financial_account_id: (financialAccountId && !isDirect) ? Number(financialAccountId) : null,
    amount: numAmount,
    payment_date: new Date(payload.effectiveAt || Date.now()).toISOString().slice(0, 10),
    reference_code: durableReference,
    merchant_name: merchantName ? String(merchantName).trim() : null,
    note: note ? String(note).trim() : null,
  }).returning("*");
  if (!creditAccount) {
    await publishPersonalDebtLedgerMutationInTrx(trx, {
      action: "BORROW",
      asset,
      log: createdLog,
      balanceAfter: newAmount,
    });
  }
  return { success: true, newAmount, logId: createdLog ? Number(createdLog.id) : undefined };
}

async function borrowPersonalAsset(id, payload) {
  return withTransaction((trx) => borrowPersonalAssetInTrx(trx, id, payload));
}

async function autoMatchCardTransaction(payload) {
  const { cardLastDigits, bankName, amount, merchantName, referenceCode, note } = payload;
  if (!cardLastDigits) {
    throw new Error("Vui lòng cung cấp 4 số cuối thẻ ngân hàng để đối chiếu");
  }
  const numAmount = toNumber(amount);
  if (numAmount <= 0) {
    throw new Error("Số tiền giao dịch phải lớn hơn 0");
  }

  const cleanLastDigits = String(cardLastDigits).trim();
  let query = db(TABLES.PERSONAL_DEBTS)
    .where("card_last_digits", cleanLastDigits);

  if (bankName && bankName.trim()) {
    query = query.whereILike("bank_name", `%${bankName.trim()}%`);
  }

  const matches = await query;
  if (!matches || matches.length === 0) {
    throw new Error(`Không tìm thấy thẻ ngân hàng có 4 số cuối "${cleanLastDigits}"${bankName ? ` tại ${bankName}` : ""}`);
  }
  if (matches.length > 1) {
    throw new Error(`Phát hiện ${matches.length} thẻ ngân hàng có cùng 4 số cuối "${cleanLastDigits}". Vui lòng chỉ định rõ tên ngân hàng hoặc chọn thẻ cụ thể để tránh đối soát nhầm.`);
  }

  const matched = matches[0];

  const borrowResult = await borrowPersonalAsset(matched.id, {
    amount: numAmount,
    merchantName: merchantName || null,
    referenceCode: referenceCode || null,
    directExpense: true,
    note: note || `Quẹt thẻ tự động tại ${merchantName || 'cửa hàng'}`,
  });

  return {
    success: true,
    matchedAsset: {
      id: Number(matched.id),
      name: matched.name,
      cardLastDigits: matched.card_last_digits,
      bankName: matched.bank_name,
    },
    ...borrowResult,
  };
}

async function getDebtPaymentLogs(options = {}) {
  const { limit = 50, targetType } = options;

  let query = db(TABLES.DEBT_PAYMENT_LOGS)
    .leftJoin(TABLES.PERSONAL_DEBTS, function() {
      this.on(`${TABLES.DEBT_PAYMENT_LOGS}.target_id`, '=', `${TABLES.PERSONAL_DEBTS}.id`)
        .andOnIn(`${TABLES.DEBT_PAYMENT_LOGS}.target_type`, ['PERSONAL_DEBT', 'PERSONAL_DEBT_BORROW']);
    })
    .leftJoin(TABLES.INSTALLMENTS, function() {
      this.on(`${TABLES.DEBT_PAYMENT_LOGS}.target_id`, '=', `${TABLES.INSTALLMENTS}.id`)
        .andOn(`${TABLES.DEBT_PAYMENT_LOGS}.target_type`, '=', db.raw('?', ['INSTALLMENT']));
    })
    .leftJoin(TABLES.FINANCIAL_ACCOUNTS, `${TABLES.DEBT_PAYMENT_LOGS}.financial_account_id`, `${TABLES.FINANCIAL_ACCOUNTS}.id`)
    .select(
      `${TABLES.DEBT_PAYMENT_LOGS}.*`,
      `${TABLES.PERSONAL_DEBTS}.name as asset_name`,
      `${TABLES.PERSONAL_DEBTS}.card_last_digits as asset_card_last_digits`,
      `${TABLES.PERSONAL_DEBTS}.bank_name as asset_bank_name`,
      `${TABLES.INSTALLMENTS}.name as installment_name`,
      `${TABLES.FINANCIAL_ACCOUNTS}.label as financial_account_label`,
      `${TABLES.FINANCIAL_ACCOUNTS}.bank_display_name as financial_bank_name`,
      `${TABLES.FINANCIAL_ACCOUNTS}.account_number as financial_account_number`
    )
    .whereIn(`${TABLES.DEBT_PAYMENT_LOGS}.target_type`, ['PERSONAL_DEBT', 'PERSONAL_DEBT_BORROW', 'INSTALLMENT'])
    .orderBy(`${TABLES.DEBT_PAYMENT_LOGS}.created_at`, 'desc')
    .limit(limit);

  if (targetType) {
    query = query.where(`${TABLES.DEBT_PAYMENT_LOGS}.target_type`, targetType);
  }

  const rows = await query;
  const logs = rows.map((r) => {
    let targetName = "";
    if (r.target_type === "INSTALLMENT") {
      targetName = r.installment_name || `Hợp đồng #${r.target_id}`;
    } else {
      targetName = r.asset_name || `Khoản nợ #${r.target_id}`;
    }

    let financialAccountName = null;
    if (r.financial_account_label) {
      financialAccountName = r.financial_account_label;
    } else if (r.financial_bank_name || r.financial_account_number) {
      financialAccountName = `${r.financial_bank_name || "Ngân hàng"} (${r.financial_account_number || ""})`.trim();
    }

    return {
      id: Number(r.id),
      targetType: r.target_type,
      targetId: Number(r.target_id),
      targetName,
      periodMonth: r.period_month || null,
      amount: toNumber(r.amount),
      paymentDate: r.payment_date ? (typeof r.payment_date === 'string' ? r.payment_date.slice(0, 10) : new Date(r.payment_date).toISOString().slice(0, 10)) : null,
      note: r.note || "",
      referenceCode: r.reference_code?.startsWith("manual-pay:") ? null : r.reference_code || null,
      merchantName: r.merchant_name || null,
      cardLastDigits: r.asset_card_last_digits || null,
      bankName: r.asset_bank_name || null,
      financialAccountName,
      createdAt: r.created_at,
    };
  });
  const vpbankLogs = options.vpbankLogs ?? (await getVpbankCreditHistory(
    (await db(TABLES.PERSONAL_DEBTS).where(COLS.PERSONAL_DEBTS.DEBT_KIND, "CREDIT_CARD")).map(withDebtType),
    limit
  )).logs;
  const overdraftLogs = !targetType || targetType === "VPBANK_OVERDRAFT_INTEREST_COLLECTION"
    ? await getVpbankOverdraftLogs(limit)
    : [];
  return [...logs, ...overdraftLogs, ...vpbankLogs.filter((log) => !targetType || log.targetType === targetType)]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, limit);
}

async function getUnallocatedReceipts() {
  return await db(TABLES.PAYMENT_RECEIPT)
    .where("status", "!=", "FULLY_ALLOCATED")
    .whereRaw("COALESCE(unallocated_amount, amount) > 0")
    .orderBy("id", "desc")
    .limit(50);
}

module.exports = { createPersonalAsset, updatePersonalAsset, deletePersonalAsset, payPersonalAsset, payPersonalAssetInTrx, payPersonalDebtFromVerifiedVpbankMovementInTrx, borrowPersonalAsset, borrowPersonalAssetInTrx, autoMatchCardTransaction, getDebtPaymentLogs, getUnallocatedReceipts };
