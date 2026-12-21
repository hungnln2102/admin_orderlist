const { db, TABLES, COLS, withTransaction } = require("@/db");
const { EVENTS, publishEventInTrx } = require("@/events");

const A = COLS.FINANCIAL_ACCOUNTS;
const L = COLS.FINANCIAL_ACCOUNT_LEDGER;
const C = COLS.VPBANK_RECOVERY_CASES;
const P = COLS.VPBANK_RECOVERY_ALLOCATIONS;
const CATEGORY = COLS.PERSONAL_SPENDING_CATEGORIES;
const ADJUSTMENT_ENTRY_TYPE = "vpbank_recovery_adj";
const RECOVERY_REFERENCE_TYPE = "vpbank_balance_recovery";

function recoveryError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

function requireId(value, label) {
  const id = Number(String(value ?? ""));
  if (!Number.isSafeInteger(id) || id < 1) throw recoveryError(400, "INVALID_ID", `${label} không hợp lệ.`);
  return id;
}

function requireText(value, length, label) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > length) throw recoveryError(400, "INVALID_TEXT", `${label} không hợp lệ.`);
  return text;
}

function serializeAllocation(row) {
  return {
    id: Number(row[P.ID]), amount: Number(row[P.AMOUNT]), description: row[P.DESCRIPTION], direction: row[P.DIRECTION],
    categoryId: row[P.CATEGORY_ID] == null ? null : Number(row[P.CATEGORY_ID]), actorId: row[P.ACTOR_ID],
    createdAt: row[P.CREATED_AT], reversedAt: row[P.REVERSED_AT], reversedBy: row[P.REVERSED_BY],
    reversalReason: row[P.REVERSAL_REASON],
  };
}

function serializeCase(row, allocations) {
  const adjustmentAmount = Number(row[C.ADJUSTMENT]);
  const direction = adjustmentAmount < 0 ? "OUTFLOW" : "INFLOW";
  const active = allocations.filter((allocation) => !allocation[P.REVERSED_AT]);
  const allocatedAmount = active.reduce((sum, allocation) => sum + Number(allocation[P.AMOUNT]), 0);
  const review = row[C.ORDER_UNVERIFIED] || allocatedAmount > Math.abs(adjustmentAmount)
    || active.some((allocation) => allocation[P.DIRECTION] !== direction);
  const remainingAmount = review ? 0 : Math.abs(adjustmentAmount) - allocatedAmount;
  return {
    id: Number(row[C.ID]), accountId: Number(row[C.ACCOUNT_ID]), ledgerId: Number(row[C.LEDGER_ID]),
    observedAt: row[C.OBSERVED_AT], observedBalance: Number(row[C.OBSERVED_BALANCE]),
    systemBalanceAtCheckpoint: Number(row[C.SYSTEM_BALANCE]), adjustmentAmount, direction,
    allocatedAmount, remainingAmount, status: review ? "REVIEW_REQUIRED" : remainingAmount ? "OPEN" : "RESOLVED",
    allocations: allocations.map(serializeAllocation),
  };
}

async function listRecoveryCases({ accountId, limit = 50, offset = 0 } = {}) {
  const query = db(TABLES.VPBANK_RECOVERY_CASES).where(C.HAD_ADJUSTMENT, true);
  if (accountId != null) query.where(C.ACCOUNT_ID, requireId(accountId, "accountId"));
  const pageOffset = Number(offset);
  if (!Number.isSafeInteger(pageOffset) || pageOffset < 0) throw recoveryError(400, "INVALID_OFFSET", "offset không hợp lệ.");
  const rows = await query.orderBy(C.OBSERVED_AT, "desc").orderBy(C.ID, "desc")
    .offset(pageOffset).limit(Math.min(requireId(limit, "limit"), 200));
  if (!rows.length) return { cases: [] };
  const allocations = await db(TABLES.VPBANK_RECOVERY_ALLOCATIONS).whereIn(P.CASE_ID, rows.map((row) => row[C.ID])).orderBy(P.ID);
  const grouped = new Map();
  for (const allocation of allocations) {
    const caseId = String(allocation[P.CASE_ID]);
    if (!grouped.has(caseId)) grouped.set(caseId, []);
    grouped.get(caseId).push(allocation);
  }
  return { cases: rows.map((row) => serializeCase(row, grouped.get(String(row[C.ID])) || [])) };
}

async function publishRecovery(trx, row, action, payload) {
  await publishEventInTrx(trx, {
    eventName: EVENTS.FINANCIAL_ACCOUNT_MUTATED, aggregateType: "FINANCIAL_ACCOUNT", aggregateId: row[C.ACCOUNT_ID],
    action, source: "FINANCE", payload: { accountId: Number(row[C.ACCOUNT_ID]), recoveryCaseId: Number(row[C.ID]), ...payload },
  });
}

async function syncRecoveryInTrx(trx, accountId, checkpoints) {
  if (!checkpoints.length) return;
  const account = await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, accountId).forUpdate().first(A.BALANCE);
  let balance = Number(account[A.BALANCE]);
  for (const { row, ledgerId, observation, systemBalance, orderUnverified } of checkpoints) {
    const adjustment = orderUnverified ? 0 : observation.observed - systemBalance;
    const difference = adjustment - Number(row?.[C.ADJUSTMENT] ?? 0);
    const observedAt = new Date(observation.occurredAt);
    if (row && !difference && row[C.ORDER_UNVERIFIED] === orderUnverified
        && Number(row[C.SYSTEM_BALANCE]) === systemBalance && new Date(row[C.OBSERVED_AT]).getTime() === observedAt.getTime()) continue;
    const updates = {
      [C.OBSERVED_AT]: observedAt, [C.OBSERVED_BALANCE]: observation.observed, [C.SYSTEM_BALANCE]: systemBalance,
      [C.ADJUSTMENT]: adjustment, [C.ORDER_UNVERIFIED]: orderUnverified, [C.HAD_ADJUSTMENT]: Boolean(row?.[C.HAD_ADJUSTMENT] || adjustment),
    };
    const [updated] = row
      ? await trx(TABLES.VPBANK_RECOVERY_CASES).where(C.ID, row[C.ID]).update(updates).returning("*")
      : await trx(TABLES.VPBANK_RECOVERY_CASES).insert({ ...updates, [C.ACCOUNT_ID]: accountId, [C.LEDGER_ID]: ledgerId }).returning("*");
    if (difference) {
      balance += difference;
      if (!Number.isSafeInteger(balance)) throw new Error("INVALID_VPBANK_RECOVERY_BALANCE");
      await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).insert({
        [L.FINANCIAL_ACCOUNT_ID]: accountId, [L.AMOUNT]: Math.abs(difference), [L.BALANCE_AFTER]: balance,
        [L.ENTRY_TYPE]: ADJUSTMENT_ENTRY_TYPE, [L.REFERENCE_TYPE]: RECOVERY_REFERENCE_TYPE, [L.REFERENCE_ID]: String(updated[C.ID]),
        [L.DESCRIPTION]: "Đối soát số dư VPBank",
        [L.METADATA]: { signedAmount: difference, adjustmentAmount: adjustment, observedAt: observedAt.toISOString(), movementLedgerId: Number(ledgerId) },
      });
    }
    if (updated[C.HAD_ADJUSTMENT]) {
      await publishRecovery(trx, updated, "VPBANK_RECOVERY_RECONCILED", { adjustmentAmount: adjustment, signedAmount: difference, orderUnverified });
    }
  }
  if (balance !== Number(account[A.BALANCE])) {
    await trx(TABLES.FINANCIAL_ACCOUNTS).where(A.ID, accountId).update({ [A.BALANCE]: balance, [A.UPDATED_AT]: trx.fn.now() });
  }
}

async function withRecoveryCase(caseId, callback) {
  const id = requireId(caseId, "caseId");
  return withTransaction(async (trx) => {
    const row = await trx(TABLES.VPBANK_RECOVERY_CASES).where(C.ID, id).where(C.HAD_ADJUSTMENT, true).forUpdate().first();
    if (!row) throw recoveryError(404, "RECOVERY_CASE_NOT_FOUND", "Không tìm thấy phiên đối soát.");
    const allocations = await trx(TABLES.VPBANK_RECOVERY_ALLOCATIONS).where(P.CASE_ID, id).orderBy(P.ID);
    return callback(trx, row, allocations);
  });
}

async function allocateRecovery(caseId, payload = {}) {
  const amount = requireId(payload.amount, "Số tiền");
  const description = requireText(payload.description, 500, "Nội dung");
  const categoryId = payload.categoryId == null ? null : requireId(payload.categoryId, "categoryId");
  const key = requireText(payload.idempotencyKey, 128, "Khóa yêu cầu");
  const actor = requireText(String(payload.actorId ?? ""), 128, "Người thực hiện");
  return withRecoveryCase(caseId, async (trx, row, allocations) => {
    const state = serializeCase(row, allocations);
    const prior = allocations.find((allocation) => allocation[P.IDEMPOTENCY_KEY] === key);
    if (prior) {
      if (Number(prior[P.AMOUNT]) !== amount || prior[P.DESCRIPTION] !== description || prior[P.ACTOR_ID] !== actor
          || String(prior[P.CATEGORY_ID] ?? "") !== String(categoryId ?? "")) {
        throw recoveryError(409, "IDEMPOTENCY_CONFLICT", "Khóa yêu cầu đã gắn với một nội dung khác.");
      }
      return state;
    }
    if (allocations.some((allocation) => allocation[P.REVERSAL_KEY] === key)) {
      throw recoveryError(409, "IDEMPOTENCY_CONFLICT", "Khóa yêu cầu đã dùng cho thao tác đảo phân bổ.");
    }
    if (amount > state.remainingAmount) {
      throw recoveryError(409, "ALLOCATION_EXCEEDS_REMAINING", "Số tiền vượt phần chênh lệch có thể phân bổ.");
    }
    if (categoryId != null && !await trx(TABLES.PERSONAL_SPENDING_CATEGORIES).where(CATEGORY.ID, categoryId).where(CATEGORY.IS_ACTIVE, true).first(CATEGORY.ID)) {
      throw recoveryError(400, "INVALID_CATEGORY", "Danh mục chi tiêu chưa hoạt động hoặc không tồn tại.");
    }
    const [created] = await trx(TABLES.VPBANK_RECOVERY_ALLOCATIONS).insert({
      [P.CASE_ID]: row[C.ID], [P.AMOUNT]: amount, [P.DESCRIPTION]: description, [P.CATEGORY_ID]: categoryId,
      [P.IDEMPOTENCY_KEY]: key, [P.ACTOR_ID]: actor, [P.DIRECTION]: state.direction,
    }).returning("*");
    await publishRecovery(trx, row, "VPBANK_RECOVERY_ALLOCATED", { allocationId: Number(created[P.ID]), amount, actorId: actor });
    return serializeCase(row, [...allocations, created]);
  });
}

async function reverseRecoveryAllocation(caseId, allocationId, payload = {}) {
  const id = requireId(allocationId, "allocationId");
  const key = requireText(payload.idempotencyKey, 128, "Khóa yêu cầu");
  const actor = requireText(String(payload.actorId ?? ""), 128, "Người thực hiện");
  const reason = requireText(payload.reason, 500, "Lý do đảo phân bổ");
  return withRecoveryCase(caseId, async (trx, row, allocations) => {
    const prior = allocations.find((allocation) => allocation[P.REVERSAL_KEY] === key);
    if (prior) {
      if (Number(prior[P.ID]) !== id || prior[P.REVERSED_BY] !== actor || prior[P.REVERSAL_REASON] !== reason) {
        throw recoveryError(409, "IDEMPOTENCY_CONFLICT", "Khóa yêu cầu đã gắn với một nội dung khác.");
      }
      return serializeCase(row, allocations);
    }
    if (allocations.some((allocation) => allocation[P.IDEMPOTENCY_KEY] === key)) {
      throw recoveryError(409, "IDEMPOTENCY_CONFLICT", "Khóa yêu cầu đã dùng cho thao tác phân bổ.");
    }
    const target = allocations.find((allocation) => Number(allocation[P.ID]) === id);
    if (!target) throw recoveryError(404, "ALLOCATION_NOT_FOUND", "Không tìm thấy phân bổ.");
    if (target[P.REVERSED_AT]) throw recoveryError(409, "ALLOCATION_ALREADY_REVERSED", "Phân bổ đã được đảo.");
    const [updated] = await trx(TABLES.VPBANK_RECOVERY_ALLOCATIONS).where(P.ID, id).update({
      [P.REVERSED_AT]: trx.fn.now(), [P.REVERSED_BY]: actor, [P.REVERSAL_REASON]: reason, [P.REVERSAL_KEY]: key,
    }).returning("*");
    await publishRecovery(trx, row, "VPBANK_RECOVERY_ALLOCATION_REVERSED", { allocationId: id, actorId: actor, reason });
    return serializeCase(row, allocations.map((allocation) => allocation === target ? updated : allocation));
  });
}

module.exports = { syncRecoveryInTrx, listRecoveryCases, allocateRecovery, reverseRecoveryAllocation };
