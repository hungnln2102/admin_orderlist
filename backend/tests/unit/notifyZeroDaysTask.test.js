const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const knex = require("knex");

require("module-alias/register");

test("zero-day notification selects sales and purchases without rereading legacy MAVN rows", async () => {
  const originalLoad = Module._load;
  const taskPath = require.resolve("@/scheduler/tasks/notifyZeroDaysTask");
  const db = knex({ client: "pg" });
  const { TABLES, COLS } = require("@/db/tables");
  const queries = [];
  const notifiedBatches = [];
  const ORDER_STATUS = { RENEW_REQUIRED: "RENEW_REQUIRED", EXPIRED: "EXPIRED" };

  db.client.runner = (builder) => ({
    run: async () => {
      const query = builder.toSQL();
      queries.push(query);
      return !query.sql.includes('"order_list"')
        ? [{ id: "2", order_code: "MAVN-0", status: ORDER_STATUS.RENEW_REQUIRED }]
        : [{ id: "1", id_order: "RENEW-0", status: ORDER_STATUS.RENEW_REQUIRED }];
    },
  });

  Module._load = (request, parent, isMain) => {
    if (request === "@/db") return { TABLES, COLS, db };
    if (request === "@/constants/orderStatus") return { ORDER_STATUS };
    if (request === "@/domains/system/services/systemConfigService") return { get: () => true };
    if (request === "../withAdvisoryLock") return { withAdvisoryLock: async (_name, handler) => handler() };
    if (request === "@/domains/notifications/telegram/dispatchers/orderNotifier") {
      return { notifyZeroDaysRemaining: async (orders) => notifiedBatches.push(orders) };
    }
    return originalLoad(request, parent, isMain);
  };

  try {
    delete require.cache[taskPath];
    const { notifyZeroDaysTask } = require(taskPath);
    const result = await notifyZeroDaysTask("test");

    assert.equal(result.count, 2);
    assert.equal(queries.length, 2);
    assert.match(queries[0].sql, /"order_list"/);
    assert.match(queries[0].sql, /not exists.*"purchase_orders".*"order_code" = .*"order_list"\."id_order"/i);
    assert.deepEqual(queries[0].bindings, [0, ORDER_STATUS.RENEW_REQUIRED]);
    assert.match(queries[1].sql, /"purchase_orders"/);
    assert.deepEqual(queries[1].bindings, [0, ORDER_STATUS.RENEW_REQUIRED]);
    assert.equal(notifiedBatches.length, 1);
    assert.deepEqual(notifiedBatches[0].map(({ id_order, days_left }) => [id_order, days_left]), [["MAVN-0", 0], ["RENEW-0", 0]]);
  } finally {
    Module._load = originalLoad;
    delete require.cache[taskPath];
    await db.destroy();
  }
});
