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

const PERSONAL_ASSET_DELTA_TYPES = new Set(["SAVINGS", "CASH_BANK", "GOLD_INVESTMENT"]);

const toNumber = (val) => {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
};

const PROFIT_FREQUENCIES = new Set(["DAILY", "MONTHLY", "YEARLY"]);
const PROFIT_DESTINATIONS = new Set(["REINVEST", "CASH_BANK", "SHOP_BALANCE", "OTHER"]);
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

function normalizeProfitConfig({ type, profitEnabled, profitFrequency, annualInterestRate, profitDestination, profitAccountId, profitCreditTime }) {
  if (!profitEnabled) {
    return {
      profit_enabled: false,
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

function normalizeDebtConfig({ type, debtKind, debtInitialLimit, debtAccountNumber, debtInterestEnabled, debtInterestFrequency, debtAnnualInterestRate, debtDueDay, debtEndDate, debtRepaymentFrequency, preserveExternalInterest = false }) {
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
    await snapshotObligation(trx, ALLOCATION_TYPE.PERSONAL_DEBT, asset, receiptMonth({ payment_date: new Date() }));
    await debitFinancialAccount(trx, {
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
      payment_date: new Date((allocationOptions.type && paymentReceipt?.payment_date) || Date.now()).toISOString().slice(0, 10),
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

module.exports = { createPersonalAsset, updatePersonalAsset, deletePersonalAsset, payPersonalAsset, payPersonalAssetInTrx, borrowPersonalAsset, borrowPersonalAssetInTrx, autoMatchCardTransaction, getDebtPaymentLogs, getUnallocatedReceipts };
