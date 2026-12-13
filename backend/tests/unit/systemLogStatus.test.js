const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
require("module-alias/register");
const { TABLES, COLS } = require("../../src/db/tables");

test("audit list, filters, detail and statistics agree on legacy and outbox statuses", async () => {
  const rows = ["PROCESSED", "PUBLISHED", "PENDING", "PENDING", "ERROR", "FAILED", "OTHER"].map((status, i) => ({
    id: i + 1, status, error_message: i === 3 ? "Temporary failure" : null,
    created_at: new Date(), event_name: "FINANCE_PERSONAL_DEBIT_TRANSACTION_SYNCED", aggregate_type: "FINANCE_PERSONAL_DEBIT",
  }));
  const calls = [];
  function query(filters = []) {
    let countAlias;
    let take = Infinity;
    let skip = 0;
    const q = {
      where(key, value, third) { filters.push(row => third === undefined ? row[key] === value : row[key] >= third); return q; },
      whereIn(key, values) { filters.push(row => values.includes(row[key])); return q; },
      whereRaw(sql) { filters.push(row => sql.includes("NOT NULL") ? Boolean(String(row.error_message || "").trim()) : !String(row.error_message || "").trim()); return q; },
      clone() { return query([...filters]); },
      count(expression) { countAlias = expression.split(" as ")[1]; return q; },
      orderBy() { return q; }, limit(n) { take = n; return q; }, offset(n) { skip = n; return q; },
      first() { return Promise.resolve(rows.filter(row => filters.every(fn => fn(row)))[0]); },
      then(resolve, reject) {
        const matches = rows.filter(row => filters.every(fn => fn(row)));
        return Promise.resolve(countAlias ? [{ [countAlias]: String(matches.length) }] : matches.slice(skip, skip + take)).then(resolve, reject);
      },
    };
    return q;
  }
  const original = Module._load;
  const path = require.resolve("../../src/domains/system/services/systemLogService");
  delete require.cache[path];
  Module._load = function (name, ...args) {
    if (name === "@/db") return { TABLES, COLS, db: table => { calls.push(table); return query(); } };
    return original.call(this, name, ...args);
  };
  let service;
  try { service = require(path); } finally { Module._load = original; delete require.cache[path]; }
  const all = await service.getAuditLogs({});
  assert.deepEqual(all.data.map(row => row.status_category), ["SUCCESS", "SUCCESS", "PENDING", "RETRY", "ERROR", "ERROR", "UNKNOWN"]);
  assert.equal(all.data[1].status, "PUBLISHED");
  assert.equal(all.data[1].event_name_vi, "Đồng bộ giao dịch cá nhân");
  assert.equal(all.data[1].aggregate_type_vi, "Giao dịch cá nhân");
  for (const [status, ids] of [["SUCCESS", [1, 2]], ["PROCESSED", [1, 2]], ["ERROR", [5, 6]], ["PENDING", [3]], ["RETRY", [4]]]) {
    const result = await service.getAuditLogs({ status });
    assert.deepEqual(result.data.map(row => row.id), ids);
    assert.equal(result.pagination.total, ids.length);
  }
  const detail = await service.getAuditLogById(2);
  assert.equal(detail.status_category, "SUCCESS");
  const stats = await service.getAuditLogStats();
  assert.equal(stats.total, 7);
  assert.equal(stats.success, 2);
  assert.equal(stats.errors, 2);
  assert.equal(stats.successRate, 28.6);
  assert.ok(calls.every(table => table === TABLES.DOMAIN_EVENT_STORE));
});
