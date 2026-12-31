const { TABLES, COLS, withTransaction } = require("@/db");
const {
  RECEIPT_STATUS,
  ALLOCATION_TYPE,
  ALLOCATION_CREATOR,
} = require("@/constants/receiptStatus");
const { allocateReceiptCommand } = require("./receiptAllocationService");

const R = COLS.PAYMENT_RECEIPT;
const A = COLS.PAYMENT_RECEIPT_ALLOCATIONS;

// Chỉ cho phép tự động phân bổ các nhóm chi phí, thu nhập và trả nợ/trả góp.
// Tuyệt đối không tự gán ORDER, SUPPLIER_ORDER hoặc REFUND_CREDIT theo STK.
const AUTO_ALLOCATABLE_TYPES = Object.freeze([
  ALLOCATION_TYPE.OPERATIONAL_EXPENSE,
  ALLOCATION_TYPE.FIXED_COST,
  ALLOCATION_TYPE.EXTERNAL_IMPORT,
  ALLOCATION_TYPE.OTHER_INCOME,
  ALLOCATION_TYPE.PERSONAL_DEBT,
  ALLOCATION_TYPE.INSTALLMENT,
  ALLOCATION_TYPE.EXPENSE,
  ALLOCATION_TYPE.MONTHLY_EXPENSE,
  ALLOCATION_TYPE.OTHER,
]);

function normalizeSenderNumber(value) {
  return String(value ?? "").trim().toLowerCase();
}

async function findLatestAllocationBySenderNumber(
  trx,
  { senderNumber, transferType, excludeReceiptId }
) {
  const normalized = normalizeSenderNumber(senderNumber);
  if (!normalized || !transferType) return null;

  return trx(`${TABLES.PAYMENT_RECEIPT_ALLOCATIONS} as a`)
    .join(`${TABLES.PAYMENT_RECEIPT} as r`, `a.${A.RECEIPT_ID}`, `r.${R.ID}`)
    .whereRaw(`LOWER(TRIM(COALESCE(r.??, ''))) = ?`, [R.SENDER_NUMBER, normalized])
    .where(`r.${R.TRANSFER_TYPE}`, transferType)
    .whereNot(`r.${R.ID}`, Number(excludeReceiptId))
    .whereIn(`a.${A.ALLOCATION_TYPE}`, AUTO_ALLOCATABLE_TYPES)
    .orderBy(`a.${A.CREATED_AT}`, "desc")
    .orderBy(`a.${A.ID}`, "desc")
    .first(
      `a.${A.ID} as allocation_id`,
      `a.${A.RECEIPT_ID} as source_receipt_id`,
      `a.${A.ALLOCATION_TYPE} as allocation_type`,
      `a.${A.TARGET_CODE} as target_code`,
      `a.${A.NOTE} as note`
    );
}

async function autoAllocateReceiptBySenderNumber(receiptId) {
  const id = Number(receiptId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return { receiptId: id, allocated: false, reason: "INVALID_RECEIPT_ID" };
  }

  try {
    return await withTransaction(async (trx) => {
      const receipt = await trx(TABLES.PAYMENT_RECEIPT)
        .where(R.ID, id)
        .forUpdate()
        .first();

      if (!receipt) {
        return { receiptId: id, allocated: false, reason: "NOT_FOUND" };
      }

      if (receipt[R.STATUS] !== RECEIPT_STATUS.UNALLOCATED) {
        return { receiptId: id, allocated: false, reason: "ALREADY_ALLOCATED" };
      }

      const amount = Number(receipt[R.AMOUNT] || 0);
      const unallocated = Number(receipt[R.UNALLOCATED_AMOUNT] ?? amount);
      if (!Number.isFinite(unallocated) || unallocated <= 0 || unallocated !== amount) {
        return { receiptId: id, allocated: false, reason: "INVALID_BALANCE" };
      }

      const existingAlloc = await trx(TABLES.PAYMENT_RECEIPT_ALLOCATIONS)
        .where(A.RECEIPT_ID, id)
        .first(A.ID);
      if (existingAlloc) {
        return { receiptId: id, allocated: false, reason: "HAS_ALLOCATIONS" };
      }

      const senderNumber = String(receipt[R.SENDER_NUMBER] ?? "").trim();
      if (!senderNumber) {
        return { receiptId: id, allocated: false, reason: "MISSING_SENDER_NUMBER" };
      }

      const matched = await findLatestAllocationBySenderNumber(trx, {
        senderNumber,
        transferType: receipt[R.TRANSFER_TYPE],
        excludeReceiptId: id,
      });

      if (!matched) {
        return { receiptId: id, allocated: false, reason: "NO_HISTORY_MATCH" };
      }

      const result = await allocateReceiptCommand(trx, id, {
        allocation_type: matched.allocation_type,
        target_code: matched.target_code,
        amount: unallocated,
        note: matched.note || receipt[R.NOTE] || null,
        created_by: ALLOCATION_CREATOR.AUTO_STK,
      });

      return {
        receiptId: id,
        allocated: true,
        senderNumber,
        allocationType: matched.allocation_type,
        targetCode: matched.target_code || null,
        note: matched.note || null,
        sourceReceiptId: matched.source_receipt_id,
        result,
      };
    });
  } catch (err) {
    console.warn(
      `[AutoAllocateSTK] Bỏ qua tự động phân bổ cho biên lai #${id}: ${err?.message || err}`
    );
    return {
      receiptId: id,
      allocated: false,
      reason: "ALLOCATION_ERROR",
      error: err?.message || String(err),
    };
  }
}

async function autoAllocateReceiptsByIds(receiptIds = []) {
  const uniqueIds = [
    ...new Set(
      (Array.isArray(receiptIds) ? receiptIds : [])
        .map((id) => Number(id))
        .filter((id) => Number.isSafeInteger(id) && id > 0)
    ),
  ];

  const results = [];
  for (const id of uniqueIds) {
    const res = await autoAllocateReceiptBySenderNumber(id);
    results.push(res);
  }
  return results;
}

module.exports = {
  AUTO_ALLOCATABLE_TYPES,
  findLatestAllocationBySenderNumber,
  autoAllocateReceiptBySenderNumber,
  autoAllocateReceiptsByIds,
};
