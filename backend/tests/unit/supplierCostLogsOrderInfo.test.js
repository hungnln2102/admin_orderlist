require("module-alias/register");
const test = require("node:test");
const assert = require("node:assert/strict");

test("getSupplierCostLogs joins order_list and maps information_order and slot safely", async (t) => {
  const dbPath = require.resolve("../../src/db");
  const originalDbModule = require.cache[dbPath];
  const calls = [];
  const raw = async (sql, params) => {
    calls.push({ sql, params });
    if (sql.includes("COUNT(*) AS total")) {
      return { rows: [{ total: "2" }] };
    }
    return {
      rows: [
        {
          id: 101,
          order_list_id: 501,
          supply_id: 7,
          id_order: "MAVK4HX3Z",
          import_cost: "190000",
          remaining_debt: "190000",
          receipt_allocations: null,
          ncc_payment_status: "UNPAID",
          logged_at: "2026-11-25T10:00:00.000Z",
          supplier_name: "@rocky_VIVA",
          information_order: "  Isabelle67.Bernard@outlook.com  ",
          slot: "  Slot 2  ",
        },
        {
          id: 102,
          order_list_id: null,
          supply_id: 7,
          id_order: "MAVKOLD01",
          import_cost: "150000",
          remaining_debt: "0",
          receipt_allocations: [{ receipt_id: 12, amount: 150000 }],
          ncc_payment_status: "PAID",
          logged_at: "2026-11-20T10:00:00.000Z",
          supplier_name: "@rocky_VIVA",
          information_order: "   ",
          slot: "   ",
        },
      ],
    };
  };

  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: { ...require("../../src/db/tables"), db: { raw } },
  };
  t.after(() => {
    if (originalDbModule) require.cache[dbPath] = originalDbModule;
    else delete require.cache[dbPath];
  });

  const { getSupplierCostLogs } = require("../../src/domains/suppliers/services/supplierService");
  const result = await getSupplierCostLogs({ supplierId: 7, page: 1, limit: 10 });
  assert.equal(calls.length, 2);
  assert.match(calls[1].sql, /LEFT JOIN\s+\S*order_list\s+o\s+ON\s+o\.id\s*=\s*l\.order_list_id/i);
  assert.match(calls[1].sql, /THEN p\.order_info ELSE o\.information_order END\s+AS\s+information_order/i);
  assert.match(calls[1].sql, /THEN p\.slot ELSE o\.slot END\s+AS\s+slot/i);

  assert.equal(result.data.length, 2);
  assert.equal(result.data[0].ncc_payment_status, "UNPAID");
  assert.equal(result.data[1].ncc_payment_status, "PAID");
  assert.equal(result.data[0].information_order, "Isabelle67.Bernard@outlook.com");
  assert.equal(result.data[0].slot, "Slot 2");
  assert.equal(result.data[1].information_order, null);
  assert.equal(result.data[1].slot, null);
});
