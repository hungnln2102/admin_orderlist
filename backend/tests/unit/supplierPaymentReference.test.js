require("module-alias/register");
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { TABLES, COLS } = require("../../src/db/tables");

function loadService(name, mocks) {
  const path = require.resolve(name);
  const original = Module._load;
  Module._load = function (request, ...args) {
    if (Object.hasOwn(mocks, request)) return mocks[request];
    return original.call(this, request, ...args);
  };
  try {
    delete require.cache[path];
    return require(path);
  } finally {
    Module._load = original;
    delete require.cache[path];
  }
}

const supplierServices = "@/domains/suppliers/services/";
const supplier = { id: 11, supplier_name: "Supplier Eleven", number_bank: "123456" };
const debt = 120000;

test("QR, manual receipt, allocation and outbox use the full outstanding balance", async () => {
  let receipt;
  let allocation;
  const events = [];
  function trx(table) {
    return {
      where() { return this; },
      forUpdate() { return this; },
      first() {
        if (table === TABLES.SUPPLIER) return supplier;
        if (table === TABLES.PAYMENT_RECEIPT) return receipt;
        if (table === TABLES.PAYMENT_RECEIPT_ALLOCATIONS) return allocation;
        assert.fail(table);
      },
      select() {
        if (table === TABLES.SHOP_BANK_ACCOUNTS) return [];
        assert.equal(table, TABLES.SUPPLIER_ORDER_COST_LOG + " as l");
        return [{ remaining_debt: 80000 }, { remaining_debt: 40000 }];
      },
      insert(row) {
        if (table === TABLES.PAYMENT_RECEIPT) {
          receipt = { id: 20, ...row };
          assert.equal(row.unallocated_amount, debt);
          return { returning: () => [{ id: 20 }] };
        }
        assert.equal(table, TABLES.PAYMENT_RECEIPT_ALLOCATIONS);
        allocation = row;
      },
      update(row) {
        if (table === TABLES.PAYMENT_RECEIPT) Object.assign(receipt, row);
        else assert.equal(table, TABLES.SUPPLIER_ORDER_COST_LOG);
      },
    };
  }
  trx.raw = (sql) => ({ rows: sql.includes("AS total_orders") ? [{ remaining_debt: debt }] : [] });
  const mocks = {
    "@/db": { TABLES, COLS, db: trx, withTransaction: (fn) => fn(trx) },
    "@/events": { EVENTS: {}, publishEventInTrx: (_, event) => events.push(event) },
    "@/domains/orders/services/orderService": {},
  };
  const settlement = loadService(supplierServices + "supplierSettlementService", mocks);
  const service = loadService(supplierServices + "supplierService", { ...mocks, "./supplierSettlementService": settlement });
  const detail = await service.getSupplierDetailById(supplier.id);
  const qr = new URL(detail.unpaid_cycle.vietqr_url);
  assert.equal(qr.searchParams.get("amount"), String(debt));
  assert.equal(qr.searchParams.get("addInfo"), "N11C");
  const paid = await service.paySupplierDebt(supplier.id);
  assert.equal(paid.settled, true);
  assert.equal(receipt.amount, debt);
  assert.equal(receipt.unallocated_amount, 0);
  assert.match(receipt.note, /N11C/);
  assert.doesNotMatch(receipt.note, /suffix/i);
  assert.equal(allocation.amount, debt);
  assert.equal(events[0].payload.amount, debt);
  const args = { trx, supplierId: supplier.id, receiptId: receipt.id, bankPaidAmount: debt };
  assert.equal((await settlement.settleSupplierDebtTransaction(args)).duplicate, true);
  assert.equal(events.length, 1);
  allocation = null;
  await assert.rejects(settlement.settleSupplierDebtTransaction({ ...args, bankPaidAmount: debt - supplier.id }), /khớp/);
});

test("outbound receipt requires one bounded supplier marker and exact debt", async (t) => {
  for (const [note, amount, expectedId] of [
    ["payment (n11c)", debt, 11], ["N1C", debt, 1], ["N11C", debt - 11, null],
    ["N2C", debt, null], ["payment", debt, null], ["N1C N11C", debt, null],
    ["AN11C", debt, null], ["N11CX", debt, null], ["N11C N11C", debt, null],
    ["n6c", debt, 6], ["NCC6", debt, null], ["N06C", debt, null],
    ["XN6C", debt, null], ["N6CX", debt, null],
  ]) {
    await t.test(note + " / " + amount, async () => {
      let settled;
      let unmatched = 0;
      function trx(table) {
        if (table === TABLES.PAYMENT_RECEIPT) return { where: () => ({ update() {} }) };
        assert.equal(table, TABLES.SUPPLIER_ORDER_COST_LOG + " as l");
        let id;
        let required;
        return {
          where(col, value) {
            if (col === "l." + COLS.SUPPLIER_ORDER_COST_LOG.SUPPLY_ID) id = value;
            return this;
          },
          groupBy() { return this; },
          havingRaw(sql, [value]) {
            assert.match(sql, /^SUM\([\s\S]+\) = \?$/);
            required = value;
            return this;
          },
          first() { return [1, 6, 11].includes(id) && required === debt ? { supply_id: id } : null; },
        };
      }
      const service = loadService("@/domains/payments/services/webhookOutboundReceiptService", {
        "@/db": { TABLES, COLS },
        "@/domains/wallets/services/walletService": { debitFinancialAccount: () => ({}) },
        "@/domains/finance/services/receiptProfitService": {
          resolveWebhookAccount: () => ({ id: 10, account_scope: "SHOP" }), startReceiptProfit: () => { unmatched++; },
        },
        [supplierServices + "supplierSettlementService"]: {
          settleSupplierDebtTransaction: (args) => { settled = args; return { settled: true }; },
        },
      });
      const result = await service.processOutboundReceiptInTrx({
        trx, payload: {}, receipt: {}, receiptId: 20, transferAmount: amount, noteContent: note,
      });
      assert.equal(result.matched, expectedId !== null);
      assert.equal(settled?.supplierId ?? null, expectedId);
      if (settled) assert.equal(settled.bankPaidAmount, amount);
      assert.equal(unmatched, expectedId === null ? 1 : 0);
    });
  }
});

test("supplier payment rejects a personal account before any debit", async () => {
  const service = loadService("@/domains/payments/services/webhookOutboundReceiptService", {
    "@/db": { TABLES, COLS },
    "@/domains/wallets/services/walletService": { debitFinancialAccount: () => assert.fail("unexpected debit") },
    "@/domains/finance/services/receiptProfitService": { resolveWebhookAccount: () => ({ id: 10, account_scope: "PERSONAL" }) },
  });
  const result = await service.processOutboundReceiptInTrx({ payload: {}, receipt: {}, receiptId: 20, transferAmount: 100 });
  assert.equal(result.reason, "ACCOUNT_NOT_RESOLVED");
});
