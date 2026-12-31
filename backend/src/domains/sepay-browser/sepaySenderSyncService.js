const { TABLES, COLS, withTransaction } = require('@/db');
const sepayBrowserService = require('./sepayBrowserService');
const { autoAllocateReceiptsByIds } = require('@/domains/invoices/services/receiptAutoAllocationService');

const R = COLS.PAYMENT_RECEIPT;
const pendingIds = new Set();
let flushTimer = null;
let runningPromise = null;

async function runSerialized(task) {
  const previous = runningPromise || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  runningPromise = previous.then(() => current);
  await previous;
  try {
    return await task();
  } finally {
    release();
    if (runningPromise === current) runningPromise = null;
  }
}

async function applyMatchedSenders(rows = []) {
  const entries = [];
  for (const row of rows) {
    if (!row || row.id == null) continue;
    const id = String(row.id).trim();
    const senderNumber = row.from_account_number == null ? '' : String(row.from_account_number).trim();
    if (id && senderNumber) {
      entries.push([id, senderNumber]);
    }
  }
  if (entries.length === 0) return { updated: 0, updatedReceiptIds: [] };

  const updatedReceiptIds = [];
  await withTransaction(async (trx) => {
    for (const [txId, senderNumber] of entries) {
      const rowsUpdated = await trx(TABLES.PAYMENT_RECEIPT)
        .where(R.SEPAY_TRANSACTION_ID, txId)
        .whereRaw("NULLIF(TRIM(COALESCE(??, '')), '') IS NULL", [R.SENDER_NUMBER])
        .update({ [R.SENDER_NUMBER]: senderNumber })
        .returning(R.ID);
      for (const item of rowsUpdated || []) {
        const id = typeof item === 'object' ? item[R.ID] : item;
        if (id != null) updatedReceiptIds.push(Number(id));
      }
    }
  });
  return { updated: updatedReceiptIds.length, updatedReceiptIds };
}

async function syncSenderNumberByIds(transactionIds = [], { autoAllocate = false } = {}) {
  const normalizedIds = [...new Set(
    (Array.isArray(transactionIds) ? transactionIds : [])
      .map((id) => String(id ?? '').trim())
      .filter(Boolean),
  )];
  if (normalizedIds.length === 0) {
    return { status: 'ok', updated: 0, autoAllocated: 0, matchedIds: [], missingIds: [] };
  }

  return runSerialized(async () => {
    const capture = await sepayBrowserService.captureTransactions(normalizedIds);
    if (capture.status !== 'ok') {
      return {
        status: capture.status || 'capture_failed',
        message: capture.message,
        updated: 0,
        autoAllocated: 0,
        matchedIds: [],
        missingIds: normalizedIds,
      };
    }

    const rows = Array.isArray(capture.data) ? capture.data : [];
    const { updated, updatedReceiptIds } = await applyMatchedSenders(rows);
    let autoAllocated = 0;
    if (autoAllocate && updatedReceiptIds.length > 0) {
      const autoResults = await autoAllocateReceiptsByIds(updatedReceiptIds);
      autoAllocated = autoResults.filter((r) => r.allocated).length;
      if (autoAllocated > 0) {
        console.log(
          `[SepaySenderSync] Tự động phân bổ theo STK cho ${autoAllocated}/${updatedReceiptIds.length} biên lai mới.`
        );
      }
    }

    const foundSet = new Set(rows.map((r) => String(r?.id ?? '').trim()).filter(Boolean));
    const matchedIds = normalizedIds.filter((id) => foundSet.has(id));
    const missingIds = normalizedIds.filter((id) => !foundSet.has(id));

    return {
      status: 'ok',
      capturedAt: capture.capturedAt,
      updated,
      autoAllocated,
      matchedIds,
      missingIds,
      data: rows,
    };
  });
}

async function captureAndSyncLatest() {
  return runSerialized(async () => {
    const capture = await sepayBrowserService.captureTransactions([]);
    if (capture.status !== 'ok') return capture;
    const rows = Array.isArray(capture.data) ? capture.data : [];
    const { updated } = await applyMatchedSenders(rows);
    return {
      ...capture,
      updated,
    };
  });
}

function enqueueWebhookSenderSync(transactionId, { delayMs = 3000, retryRemaining = 1 } = {}) {
  const id = String(transactionId ?? '').trim();
  if (!id) return;
  pendingIds.add(id);

  if (flushTimer) return;
  flushTimer = setTimeout(async () => {
    flushTimer = null;
    const batch = [...pendingIds];
    pendingIds.clear();
    if (batch.length === 0) return;

    try {
      const result = await syncSenderNumberByIds(batch, { autoAllocate: true });
      if (result.status !== 'ok') {
        console.warn(`[SepaySenderSync] Dừng lấy STK (${result.status}): ${result.message || 'Cần kiểm tra cửa sổ noVNC SePay.'}`);
        return;
      }
      if (result.updated > 0) {
        console.log(`[SepaySenderSync] Đã cập nhật sender_number cho ${result.updated} phiếu thu (IDs: ${result.matchedIds.join(', ')}).`);
      }
      if (retryRemaining > 0 && result.missingIds.length > 0) {
        for (const missingId of result.missingIds) {
          enqueueWebhookSenderSync(missingId, { delayMs: 15000, retryRemaining: retryRemaining - 1 });
        }
      }
    } catch (err) {
      if (err?.status === 409) {
        console.warn(`[SepaySenderSync] Bỏ qua vì phiên noVNC SePay chưa mở (IDs: ${batch.join(', ')}).`);
      } else {
        console.error('[SepaySenderSync] Lỗi lấy sender_number:', err?.message || err);
      }
    }
  }, delayMs);
  flushTimer.unref();
}

module.exports = {
  syncSenderNumberByIds,
  captureAndSyncLatest,
  enqueueWebhookSenderSync,
};
