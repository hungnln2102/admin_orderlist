require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { lockAssignmentProductsInTrx } = require("../../src/domains/warehouse/services/warehouseAssignmentSyncService");

test("assignment product locks deduplicate and sort in the activation namespace", async () => {
  const calls = [];
  await lockAssignmentProductsInTrx({ raw: async (sql, params) => { calls.push({ sql, params }); } }, [12, 2, "12", null, 3]);
  assert.deepEqual(calls.map((call) => call.params), [
    ["activation_key_package_allocation", "2"],
    ["activation_key_package_allocation", "3"],
    ["activation_key_package_allocation", "12"],
  ]);
});

test("already-locked purchase path refuses busy allocation lock instead of waiting", async () => {
  let sql;
  await assert.rejects(lockAssignmentProductsInTrx({ raw: async (statement) => {
    sql = statement;
    return { rows: [{ acquired: false }] };
  } }, [2], { nonBlocking: true }), /busy/);
  assert.match(sql, /pg_try_advisory_xact_lock/);
});
