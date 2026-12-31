const knex = require("knex");
const pg = require("pg");
const { DATABASE_URL } = require("@/config/env");

// Chuẩn hóa kiểu DATE (PostgreSQL OID 1082) -> Giữ nguyên chuỗi "YYYY-MM-DD", triệt tiêu lỗi lệch ngày của JS Date
pg.types.setTypeParser(1082, (val) => val);

const parseTimeoutMs = (rawValue, fallbackMs) => {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
    return fallbackMs;
  }
  const parsed = Number(rawValue);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallbackMs;
};

const STATEMENT_TIMEOUT_MS = parseTimeoutMs(process.env.DB_STATEMENT_TIMEOUT_MS, 30000);
const IDLE_IN_TRX_TIMEOUT_MS = parseTimeoutMs(process.env.DB_IDLE_IN_TRX_TIMEOUT_MS, 60000);

const searchPath = [
  "public",
  "admin",
  "business",
  "receipt",
  "billing",
  "orders",
  "identity",
  "partner",
  "product",
  "promotion",
  "finance",
  "system_automation",
  "warehouse",
  "supplier",
  "supplier_cost",
  "wallet",
  "form_desc",
  "inputs",
  "renew_adobe",
];

const db = knex({
  client: "pg",
  connection: DATABASE_URL,
  searchPath,
  pool: {
    min: 2,
    max: 20,
    acquireTimeoutMillis: 30000,
    idleTimeoutMillis: 30000,
    afterCreate: (conn, done) => {
      // Cố định múi giờ UTC+7 (Asia/Ho_Chi_Minh) và ngưỡng timeout bảo vệ kết nối PostgreSQL
      const initSql = [
        "SET timezone = 'Asia/Ho_Chi_Minh'",
        `SET statement_timeout = ${STATEMENT_TIMEOUT_MS}`,
        `SET idle_in_transaction_session_timeout = ${IDLE_IN_TRX_TIMEOUT_MS}`,
      ].join("; ") + ";";
      conn.query(initSql, (err) => {
        done(err, conn);
      });
    },
  },
});

const withTransaction = async (handler) => {
  const trx = await db.transaction();
  const afterCommitCallbacks = [];
  let committed = false;
  trx.afterCommit = (callback) => afterCommitCallbacks.push(callback);
  try {
    const result = await handler(trx);
    await trx.commit();
    committed = true;
    for (const callback of afterCommitCallbacks) {
      try {
        await callback();
      } catch (callbackError) {
        console.error("[DB] afterCommit callback failed:", callbackError);
      }
    }
    return result;
  } catch (err) {
    if (!committed) await trx.rollback();
    throw err;
  }
};

const { TABLES, SCHEMAS, COLS } = require("./tables");

module.exports = {
  db,
  withTransaction,
  TABLES,
  SCHEMAS,
  COLS,
};

