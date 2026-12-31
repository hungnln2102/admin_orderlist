const test = require("node:test");
const assert = require("node:assert/strict");
require("module-alias/register");

const { assertSupplierCostLogsUnallocated } = require("@/domains/suppliers/services/supplierOrderDebt");
const { TABLES } = require("@/db");

function fakeTrx(logs, allocations) {
  return (table) => {
    const state = { rows: table === TABLES.SUPPLIER_ORDER_COST_LOG ? logs : allocations };
    const query = {
      where() { return query; },
      forUpdate() { return query; },
      select() { return Promise.resolve(state.rows); },
      pluck() { return Promise.resolve(state.rows.map((row) => row.id)); },
      first() { return Promise.resolve(state.rows[0]); },
      then(resolve, reject) { return Promise.resolve(state.rows).then(resolve, reject); },
    };
    return query;
  };
}

test("allows changing supplier when old cost log is paid and fully allocated", async () => {
  await assert.doesNotReject(() => assertSupplierCostLogsUnallocated(
    fakeTrx([{ id: 10, import_cost: 145000, ncc_payment_status: "PAID" }], [{ amount: 145000 }]),
    { order_list_id: 99 },
  ));
});

test("keeps blocking an unpaid supplier cost log even when an allocation exists", async () => {
  await assert.rejects(
    () => assertSupplierCostLogsUnallocated(
      fakeTrx([{ id: 10, import_cost: 145000, ncc_payment_status: "UNPAID" }], [{ amount: 145000 }]),
      { order_list_id: 99 },
    ),
    /Khoản công nợ NCC đã có biên lai tiền ra được gán/,
  );
});

test("allows modifying or canceling an unpaid supplier cost log with zero allocations", async () => {
  await assert.doesNotReject(() => assertSupplierCostLogsUnallocated(
    fakeTrx([{ id: 11, import_cost: 145000, ncc_payment_status: "UNPAID" }], []),
    { purchase_order_id: 55 },
  ));
});
