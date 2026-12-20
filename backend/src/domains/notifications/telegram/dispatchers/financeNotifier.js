const { db, TABLES, COLS } = require("@/db");
const telegramClient = require("@/domains/notifications/telegram/core/telegramClient");
const systemConfigService = require("@/domains/system/services/systemConfigService");
const constants = require("@/domains/notifications/telegram/core/constants");
const { escapeHtml, toInlineCode } = require("@/domains/notifications/telegram/builders/formatters");
const { getVietnamDateTimeString, formatDateDisplay } = require("@/utils/time");

function isFinanceNotificationEnabled() {
  const enabled = systemConfigService.get("SEND_FINANCE_DELTA_NOTIFICATION");
  if (enabled !== null && String(enabled).toLowerCase() === "false") {
    return false;
  }
  return true;
}

/**
 * Gửi thông báo biến động số dư nội bộ
 */
function notifyFinanceDelta(messageHtml, options) {
  if (!isFinanceNotificationEnabled()) return;

  telegramClient.enqueueMessage({
    chat_id: constants.TELEGRAM_CHAT_ID,
    message_thread_id: constants.TELEGRAM_FINANCE_TOPIC_ID,
    text: messageHtml,
    parse_mode: "HTML",
  }, options);
}

const REDACTED_MARKER = "[REDACTED]";

function normalizeVisibleAccountNumber(value, gateway) {
  const text = String(value || "").trim();
  if (!text || text === REDACTED_MARKER) return "";
  if (gateway && text.toUpperCase() === String(gateway).trim().toUpperCase()) return "";
  return text;
}

/**
 * Tra cứu lại số tài khoản từ biên lai hoặc tài khoản liên kết khi payload event đã bị redact.
 */
async function resolveReceiptAccountNumber(receiptId, gateway) {
  if (!receiptId || !TABLES?.PAYMENT_RECEIPT) return "";
  try {
    const R = COLS?.PAYMENT_RECEIPT || {};
    const A = COLS?.FINANCIAL_ACCOUNTS || {};
    const rId = R.ID || "id";
    const rFinancialAccountId = R.FINANCIAL_ACCOUNT_ID || "financial_account_id";
    const rSender = R.SENDER || "sender";
    const rReceiver = R.RECEIVER || "receiver";
    const rTransferType = R.TRANSFER_TYPE || "transfer_type";
    const aId = A.ID || "id";
    const aAccountNumber = A.ACCOUNT_NUMBER || "account_number";

    const query = db({ r: TABLES.PAYMENT_RECEIPT });
    if (TABLES.FINANCIAL_ACCOUNTS) {
      query.leftJoin({ a: TABLES.FINANCIAL_ACCOUNTS }, `a.${aId}`, `r.${rFinancialAccountId}`);
    }
    const row = await query
      .where(`r.${rId}`, receiptId)
      .first(
        ...(TABLES.FINANCIAL_ACCOUNTS ? [`a.${aAccountNumber} as account_number`] : []),
        `r.${rSender} as sender`,
        `r.${rReceiver} as receiver`,
        `r.${rTransferType} as transfer_type`
      );
    if (!row) return "";

    const primary = row.transfer_type === "in"
      ? (row.receiver || row.sender)
      : (row.sender || row.receiver);
    return (
      normalizeVisibleAccountNumber(row.account_number, gateway) ||
      normalizeVisibleAccountNumber(primary, gateway) ||
      normalizeVisibleAccountNumber(row.sender, gateway) ||
      normalizeVisibleAccountNumber(row.receiver, gateway) ||
      ""
    );
  } catch (err) {
    console.error("[FinanceNotifier] Không thể tra cứu STK biên lai:", err.message);
    return "";
  }
}

function buildWebhookContext(data, resolvedAccountNumber) {
  const { payment, transferType, gateway, accountMask } = data || {};
  const identity = payment?.receiptId || data?.transaction_id || data?.id;
  const directionLabel = transferType === "out" ? "tiền ra" : "tiền vào";
  const displayAccount = resolvedAccountNumber || normalizeVisibleAccountNumber(accountMask, gateway);
  const channel = [gateway, displayAccount].filter(Boolean).join(" · ");
  const targetRef = payment?.id_order
    ? ` · Đơn ${payment.id_order}`
    : payment?.batchCode
      ? ` · Đợt ${payment.batchCode}`
      : "";
  const idPart = identity ? ` #${identity}` : "";
  const channelPart = channel ? ` (${channel})` : "";
  return `Webhook ${directionLabel}${idPart}${channelPart}${targetRef}`;
}

function resolveWebhookFinanceDelta(data) {
  if (data?.financeDelta && typeof data.financeDelta === "object") {
    return data.financeDelta;
  }
  const amount = Number(data?.amount || 0);
  const isOutbound = data?.transferType === "out";
  const matched = Boolean(data?.payment?.matched);
  return {
    bankBalanceDelta: isOutbound ? -amount : amount,
    unlistedAmountDelta: matched ? 0 : amount,
    unlistedCountDelta: matched ? 0 : 1,
  };
}

async function notifyWebhookTransfer(data, eventType) {
  if (!isFinanceNotificationEnabled()) return;

  const { payment, gateway, accountNumber } = data || {};
  const identity = payment?.receiptId || data?.transaction_id || data?.id;
  const topic = constants.TELEGRAM_FINANCE_TOPIC_ID;
  if (!identity || !Number.isSafeInteger(Number(topic)) || Number(topic) <= 0) return;

  const directAccountNumber = normalizeVisibleAccountNumber(accountNumber, gateway);
  const resolvedAccount = directAccountNumber || (!payment?.receiptId || !TABLES?.PAYMENT_RECEIPT
    ? ""
    : await resolveReceiptAccountNumber(payment.receiptId, gateway));

  const delta = resolveWebhookFinanceDelta(data);
  const context = buildWebhookContext(data, resolvedAccount);
  return notifyFinanceMonthlyDelta({
    ...delta,
    context: delta.context || context,
    eventType,
    idempotencyKey: `webhook-transfer:${eventType}:${identity}`,
  });
}

const formatVnd = (n) => Math.round(n).toLocaleString("vi-VN");
const formatSigned = (n) => {
  const rounded = Math.round(n);
  if (rounded === 0) return "0";
  return `${rounded > 0 ? "+" : ""}${rounded.toLocaleString("vi-VN")}`;
};

const buildFlowMetric = (label, afterVal, deltaVal, { allowNegative = false, targetAmount = null } = {}) => {
  const delta = Math.round(Number(deltaVal || 0));
  let after = Math.round(Number(afterVal || 0));
  let before = after - delta;

  if (!allowNegative && before < 0 && delta > 0 && after === 0) {
    before = 0;
    after = delta;
  }

  const formatValue = (value) => `${formatVnd(value)}${targetAmount === null ? "" : ` / ${formatVnd(targetAmount)}`}`;
  const safeLabel = escapeHtml(label);
  if (delta === 0) {
    return {
      hasDelta: false,
      label: safeLabel,
      formattedAfter: formatValue(after),
      line: `▸ ${safeLabel}: <b>${formatValue(after)}</b>`,
    };
  }
  return {
    hasDelta: true,
    label: safeLabel,
    formattedAfter: formatValue(after),
    line: `🔸 <b>${safeLabel}</b>: ${formatValue(before)} → <b>${formatValue(after)}</b> (<code>${formatSigned(delta)}</code>)`,
  };
};

const formatPairOrSplit = (left, right) => (
  !left.hasDelta && !right.hasDelta
    ? [`▸ ${left.label}: <b>${left.formattedAfter}</b> · ${right.label}: <b>${right.formattedAfter}</b>`]
    : [left.line, right.line]
);

/**
 * Gửi thông báo Biến Động Tháng (Telegram) theo mẫu 3 khối blockquote & highlight tại chỗ.
 */
async function notifyFinanceMonthlyDelta({
  monthKey,
  revenueDelta = 0,
  profitDelta = null,
  importDelta = 0,
  refundDelta = 0,
  operationalExpensesDelta = 0,
  offFlowDelta = 0,
  bankBalanceDelta = 0,
  personalAssetsDelta = 0,
  personalFundDelta = 0,
  unlistedAmountDelta = 0,
  unlistedCountDelta = 0,
  context = "",
  eventType = null,
  idempotencyKey = null,
}) {
  if (!isFinanceNotificationEnabled()) return;

  try {
    const finalMonthKey = monthKey || new Date().toISOString().slice(0, 7);

    const { getFinanceSummary } = require("@/domains/finance/services/financeHubService");
    let getUnlistedReceiptsSummary = null;
    try {
      ({ getUnlistedReceiptsSummary } = require("@/domains/invoices/services/invoiceService"));
    } catch {
      getUnlistedReceiptsSummary = null;
    }

    const [financeSummary, unlistedSummary] = await Promise.all([
      getFinanceSummary(finalMonthKey),
      typeof getUnlistedReceiptsSummary === "function"
        ? getUnlistedReceiptsSummary().catch(() => ({ totalAmount: 0, count: 0 }))
        : Promise.resolve({ totalAmount: 0, count: 0 }),
    ]);

    const breakEven = financeSummary?.breakEven || {};
    const totalRevenue = Number(breakEven.shopRevenue || 0);
    const totalImport = Number(breakEven.shopCogs || 0);
    const totalRefund = Number(breakEven.shopRefunds || 0);
    const totalGrossProfit = Number(breakEven.shopGrossProfit || 0);
    const totalProfit = Number(breakEven.netProfit || 0);
    const totalOperationalExpenses = Number(breakEven.totalOperationalExpenses || 0);
    const totalOffFlow = Number(breakEven.totalOffFlow || 0);
    const totalFixedCosts = Number(breakEven.activeFixedCostsTotal || 0);
    const monthlyDebtBurden = Number(breakEven.monthlyDebtBurden || 0);
    const monthlyObligations = Number(breakEven.breakEvenTarget || 0);
    const paidObligations = Number(breakEven.paidMonthlyObligationsTotal || 0);

    const breakdown = financeSummary?.netWorth?.breakdown || {};
    const personalAssetsTotal = Number(breakdown.personalCashBankTotal || 0)
      + Number(breakdown.personalSavingsTotal || 0)
      + Number(breakdown.personalInvestmentsTotal || 0);
    const personalFundTotal = Number(financeSummary?.savingGoals?.currentFund || 0);
    const activeGoals = financeSummary?.savingGoals?.activeGoals || [];
    const fundTargetTotal = activeGoals.reduce((total, goal) => total + Number(goal.targetAmount || 0), 0);

    const unlistedTotalAmount = Number(unlistedSummary?.totalAmount || 0);
    const unlistedCount = Number(unlistedSummary?.count || 0);

    const effectiveProfitDelta = profitDelta !== null && profitDelta !== undefined
      ? Number(profitDelta)
      : (Number(revenueDelta || 0) - Number(importDelta || 0) - Number(refundDelta || 0) - Number(operationalExpensesDelta || 0));

    const bankRows = await db(TABLES.SHOP_BANK_ACCOUNTS)
      .where("account_type", "bank")
      .where("account_scope", "SHOP")
      .where("is_deleted", false)
      .sum("balance as total_balance")
      .first();
    const currentBankBalance = Number(bankRows?.total_balance || 0);

    const revMetric = buildFlowMetric("Doanh thu", totalRevenue, revenueDelta);
    const netProfitMetric = buildFlowMetric("LN ròng", totalProfit, effectiveProfitDelta, { allowNegative: true });
    const grossProfitMetric = buildFlowMetric("LN hoạt động", totalGrossProfit, effectiveProfitDelta, { allowNegative: true });
    const importMetric = buildFlowMetric("Nhập", totalImport, importDelta);
    const refundMetric = buildFlowMetric("Hoàn", totalRefund, refundDelta);
    const opExpMetric = buildFlowMetric("Vận hành", totalOperationalExpenses, operationalExpensesDelta);
    const offFlowMetric = buildFlowMetric("Ngoài luồng", totalOffFlow, offFlowDelta);
    const obligationPercent = monthlyObligations > 0
      ? ` (${(paidObligations / monthlyObligations * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%)`
      : "";

    const bankMetric = buildFlowMetric("Bank shop", currentBankBalance, bankBalanceDelta, { allowNegative: true });
    const personalAssetsMetric = buildFlowMetric("Tài sản cá nhân", personalAssetsTotal, personalAssetsDelta);
    const personalFundMetric = buildFlowMetric("Quỹ cá nhân", personalFundTotal, personalFundDelta, {
      targetAmount: fundTargetTotal > 0 ? fundTargetTotal : null,
    });
    const fundProgressText = fundTargetTotal > 0
      ? `${(personalFundTotal / fundTargetTotal * 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`
      : "Chưa có mục tiêu";
    personalFundMetric.line += personalFundMetric.hasDelta ? ` · ${fundProgressText}` : ` (${fundProgressText})`;

    const unlistedAmountMetric = buildFlowMetric("Chưa liệt kê", unlistedTotalAmount, unlistedAmountDelta);
    const unlistedCountMetric = buildFlowMetric("Số biên lai", unlistedCount, unlistedCountDelta);

    const wrapBlockquote = (title, lines) => `<blockquote><b>${escapeHtml(title)}</b>\n${lines.join("\n")}</blockquote>`;
    const sourceCode = toInlineCode(context);
    const message = [
      `<b>📊 BIẾN ĐỘNG THÁNG ${escapeHtml(finalMonthKey)}</b>`,
      wrapBlockquote("KINH DOANH & NGHĨA VỤ", [
        revMetric.line,
        netProfitMetric.line,
        grossProfitMetric.line,
        ...formatPairOrSplit(importMetric, refundMetric),
        ...formatPairOrSplit(opExpMetric, offFlowMetric),
        `▸ Nghĩa vụ: <b>${formatVnd(paidObligations)} / ${formatVnd(monthlyObligations)}</b>${obligationPercent}`,
        `<i>Cố định ${formatVnd(totalFixedCosts)} + Nợ ${formatVnd(monthlyDebtBurden)}</i>`,
      ]),
      wrapBlockquote("TÀI SẢN & QUỸ", [
        bankMetric.line,
        personalAssetsMetric.line,
        personalFundMetric.line,
      ]),
      wrapBlockquote("BIÊN LAI CHỜ GÁN", [
        unlistedAmountMetric.line,
        unlistedCountMetric.line,
      ]),
      sourceCode ? `📌 ${sourceCode}` : "",
    ].filter(Boolean).join("\n\n");

    const options = idempotencyKey ? { eventType: eventType || "FINANCE_MONTHLY_DELTA", idempotencyKey } : undefined;
    notifyFinanceDelta(message, options);
  } catch (err) {
    console.error("[FinanceNotifier] Lỗi gửi thông báo Biến Động Tháng:", err.message);
  }
}

const DELTA_KEYS = [
  "revenueDelta",
  "profitDelta",
  "importDelta",
  "refundDelta",
  "operationalExpensesDelta",
  "offFlowDelta",
  "bankBalanceDelta",
  "personalAssetsDelta",
  "personalFundDelta",
  "unlistedAmountDelta",
  "unlistedCountDelta",
];

function scheduleMonthlyFinanceDeltaInTrx(trx, deltaInput = {}) {
  if (!trx || typeof trx.afterCommit !== "function") return;

  if (!trx._monthlyFinanceDeltaState) {
    trx._monthlyFinanceDeltaState = {
      monthKey: deltaInput.monthKey || null,
      revenueDelta: 0,
      profitDelta: null,
      importDelta: 0,
      refundDelta: 0,
      operationalExpensesDelta: 0,
      offFlowDelta: 0,
      bankBalanceDelta: 0,
      personalAssetsDelta: 0,
      personalFundDelta: 0,
      unlistedAmountDelta: 0,
      unlistedCountDelta: 0,
      forceNotify: false,
      contexts: [],
      registered: false,
    };
  }

  const state = trx._monthlyFinanceDeltaState;
  if (deltaInput.monthKey && !state.monthKey) state.monthKey = deltaInput.monthKey;
  if (deltaInput.forceNotify) state.forceNotify = true;
  if (deltaInput.context) state.contexts.push(String(deltaInput.context).trim());

  for (const key of DELTA_KEYS) {
    if (key === "profitDelta") {
      if (deltaInput.profitDelta !== null && deltaInput.profitDelta !== undefined) {
        state.profitDelta = Number(state.profitDelta || 0) + Number(deltaInput.profitDelta || 0);
      }
    } else if (deltaInput[key] !== undefined && deltaInput[key] !== null) {
      state[key] = Number(state[key] || 0) + Number(deltaInput[key] || 0);
    }
  }

  if (state.registered) return;
  state.registered = true;

  trx.afterCommit(async () => {
    try {
      const hasNonZeroDelta = DELTA_KEYS.some((key) => {
        if (key === "profitDelta") return state.profitDelta !== null && Number(state.profitDelta) !== 0;
        return Number(state[key] || 0) !== 0;
      });
      if (!hasNonZeroDelta && !state.forceNotify) return;

      const uniqueContexts = [...new Set(state.contexts.filter(Boolean))];
      await notifyFinanceMonthlyDelta({
        monthKey: state.monthKey || undefined,
        revenueDelta: state.revenueDelta,
        profitDelta: state.profitDelta,
        importDelta: state.importDelta,
        refundDelta: state.refundDelta,
        operationalExpensesDelta: state.operationalExpensesDelta,
        offFlowDelta: state.offFlowDelta,
        bankBalanceDelta: state.bankBalanceDelta,
        personalAssetsDelta: state.personalAssetsDelta,
        personalFundDelta: state.personalFundDelta,
        unlistedAmountDelta: state.unlistedAmountDelta,
        unlistedCountDelta: state.unlistedCountDelta,
        context: uniqueContexts[uniqueContexts.length - 1] || "",
      });
    } catch (err) {
      console.error("[FinanceNotifier] Lỗi afterCommit Biến Động Tháng:", err.message);
    }
  });
}

module.exports = {
  notifyFinanceDelta,
  notifyFinanceMonthlyDelta,
  notifyWebhookTransfer,
  scheduleMonthlyFinanceDeltaInTrx,
};
