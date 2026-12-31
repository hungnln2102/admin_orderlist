const { db } = require("@/db");

/**
 * Khóa phân tán mức transaction (dành cho tác vụ thuần SQL sử dụng trực tiếp `trx`).
 */
const withTransactionalAdvisoryLock = async (lockName, handler) =>
  db.transaction(async (trx) => {
    const result = await trx.raw(
      "SELECT pg_try_advisory_xact_lock(hashtext(?)) AS acquired",
      [lockName]
    );
    const acquired = result.rows?.[0]?.acquired === true;

    if (!acquired) {
      console.warn(`[Scheduler] Bỏ qua ${lockName}: một tiến trình khác đang chạy.`);
      return { skipped: true };
    }

    return handler(trx);
  });

/**
 * Khóa phân tán mức session (không mở BEGIN transaction) để tránh giữ `idle in transaction`
 * trong các tác vụ I/O dài (pg_dump, Google Drive, browser check) hoặc tác vụ tự mở transaction con.
 */
const withAdvisoryLock = async (lockName, handler) => {
  const conn = await db.client.acquireConnection();
  let acquired = false;
  let shouldDestroy = false;

  try {
    const result = await conn.query(
      "SELECT pg_try_advisory_lock(hashtext($1)) AS acquired",
      [lockName]
    );
    acquired = result.rows?.[0]?.acquired === true;

    if (!acquired) {
      console.warn(`[Scheduler] Bỏ qua ${lockName}: một tiến trình khác đang chạy.`);
      return { skipped: true };
    }

    return await handler();
  } finally {
    if (acquired) {
      try {
        await conn.query("SELECT pg_advisory_unlock(hashtext($1))", [lockName]);
      } catch (unlockErr) {
        shouldDestroy = true;
        console.error(`[Scheduler] Lỗi giải phóng advisory lock ${lockName}:`, unlockErr.message);
      }
    }

    if (shouldDestroy && db.client?.pool && typeof db.client.pool.destroy === "function") {
      db.client.pool.destroy(conn);
    } else {
      await db.client.releaseConnection(conn);
    }
  }
};

module.exports = { withAdvisoryLock, withTransactionalAdvisoryLock };
