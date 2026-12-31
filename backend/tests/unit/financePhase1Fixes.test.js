const test = require("node:test");
const assert = require("node:assert/strict");
require("module-alias/register");

const dbModule = require("@/db");
const { TABLES, COLS } = dbModule;

test("recordBankWithdrawal & recordUsdtWithdrawal insert valid financial_account_ledger columns with row lock", async () => {
  const walletPath = require.resolve("@/domains/wallets/services/walletService");
  const vpbankBalancePath = require.resolve("@/domains/finance/services/vpbankBalanceSource");
  const origWithTransaction = dbModule.withTransaction;
  const origVpbankModule = require.cache[vpbankBalancePath];
  const origWalletModule = require.cache[walletPath];

  const ledgerInserts = [];
  let usdtLocked = false;

  const makeTrx = (accountRow) => {
    const trx = (table) => {
      const builder = {
        where() { return builder; },
        forUpdate() {
          if (accountRow.account_type === "usdt") usdtLocked = true;
          return builder;
        },
        first() { return Promise.resolve(accountRow); },
        update() { return Promise.resolve(1); },
        insert(payload) {
          if (table === TABLES.FINANCIAL_ACCOUNT_LEDGER) {
            ledgerInserts.push(payload);
          }
          return {
            returning() { return Promise.resolve([{ id: 1 }]); },
            then(resolve, reject) { return Promise.resolve([1]).then(resolve, reject); },
          };
        },
      };
      return builder;
    };
    trx.fn = { now: () => new Date() };
    trx.afterCommit = () => {};
    return trx;
  };

  let runTrx = null;

  try {
    dbModule.withTransaction = async (fn) => runTrx(fn);
    require.cache[vpbankBalancePath] = {
      id: vpbankBalancePath,
      filename: vpbankBalancePath,
      loaded: true,
      exports: { usesVpbankNotificationBalance: async () => false },
    };
    delete require.cache[walletPath];
    const walletService = require("@/domains/wallets/services/walletService");

    const bankAccount = {
      id: 7,
      account_type: "bank",
      account_scope: "SHOP",
      balance: 1000000,
      total_withdrawn: 0,
      is_active: true,
      is_deleted: false,
    };
    runTrx = (fn) => fn(makeTrx(bankAccount));
    const bankRes = await walletService.recordBankWithdrawal(7, 250000, "Rút test");
    assert.equal(bankRes.balanceRemaining, 750000);

    const usdtWallet = {
      id: 8,
      account_type: "usdt",
      account_scope: "SHOP",
      balance: 100,
      total_withdrawn: 10,
      is_active: true,
      is_deleted: false,
    };
    runTrx = (fn) => fn(makeTrx(usdtWallet));
    const usdtRes = await walletService.recordUsdtWithdrawal(8, 25, "Rút USDT test");
    assert.equal(usdtRes.balanceRemaining, 75);
    assert.equal(usdtLocked, true);

    assert.equal(ledgerInserts.length, 2);
    for (const entry of ledgerInserts) {
      assert.equal("signed_amount" in entry, false);
      assert.equal("source_kind" in entry, false);
      assert.equal("note" in entry, false);
      assert.equal(entry[COLS.FINANCIAL_ACCOUNT_LEDGER.REFERENCE_TYPE], "manual_withdraw");
      assert.ok(entry[COLS.FINANCIAL_ACCOUNT_LEDGER.DESCRIPTION]);
      assert.ok(entry[COLS.FINANCIAL_ACCOUNT_LEDGER.METADATA]);
    }
  } finally {
    dbModule.withTransaction = origWithTransaction;
    if (origVpbankModule) require.cache[vpbankBalancePath] = origVpbankModule;
    else delete require.cache[vpbankBalancePath];
    if (origWalletModule) require.cache[walletPath] = origWalletModule;
    else delete require.cache[walletPath];
  }
});

test("dashboardService does not double-count slot_vacant_cost in totalCost or totalProfit", async () => {
  const fs = require("node:fs");
  const dashboardSrc = fs.readFileSync(
    require.resolve("@/domains/dashboard/services/dashboardService"),
    "utf8",
  );
  const financeHubSrc = fs.readFileSync(
    require.resolve("@/domains/finance/services/financeHubService"),
    "utf8",
  );

  assert.equal(dashboardSrc.includes("total_shop_cost + slot_vacant_cost"), false);
  assert.equal(dashboardSrc.includes("- slot_vacant_cost -"), false);
  assert.equal(financeHubSrc.includes("totalPostedOperationalExpenses + totalSlotVacantCost"), false);
  assert.equal(financeHubSrc.includes("- refund - slotVacantCost -"), false);
});

test("payOrderWithCredit sets was_paid=true, excludes pending batches, and emits ORDER_PAID for 100% credit payment", async () => {
  const orderCreditPath = require.resolve("@/domains/orders/services/orderCreditService");
  const batchPath = require.resolve("@/domains/invoices/services/batchPaymentService");
  const eventsPath = require.resolve("@/events");
  const supplierCostPath = require.resolve("@/domains/orders/services/supplierCostLogService");
  const supplierCheckPath = require.resolve("@/domains/suppliers/utils/supplierCheck");

  const origWithTransaction = dbModule.withTransaction;
  const origOrderCredit = require.cache[orderCreditPath];
  const origBatch = require.cache[batchPath];
  const origEvents = require.cache[eventsPath];
  const origSupplierCost = require.cache[supplierCostPath];
  const origSupplierCheck = require.cache[supplierCheckPath];

  const publishedEvents = [];
  const excludedOrderIds = [];
  let updatedOrderPayload = null;

  try {
    require.cache[batchPath] = {
      id: batchPath,
      filename: batchPath,
      loaded: true,
      exports: {
        excludeOrderFromPendingBatches: async (_trx, orderId) => {
          excludedOrderIds.push(orderId);
        },
      },
    };
    require.cache[eventsPath] = {
      id: eventsPath,
      filename: eventsPath,
      loaded: true,
      exports: {
        EVENTS: origEvents ? origEvents.exports.EVENTS : require("@/events/eventTypes"),
        publishEventInTrx: async (_trx, evt) => {
          publishedEvents.push(evt);
        },
      },
    };
    require.cache[supplierCostPath] = {
      id: supplierCostPath,
      filename: supplierCostPath,
      loaded: true,
      exports: {
        ensureSupplierCostLog: async () => ({ inserted: false, importCost: 120000, supplierId: 5 }),
      },
    };
    require.cache[supplierCheckPath] = {
      id: supplierCheckPath,
      filename: supplierCheckPath,
      loaded: true,
      exports: {
        isMavrykSupplier: async () => false,
      },
    };

    const mockOrder = {
      id: 501,
      id_order: "MAVC501",
      customer: "Khach A",
      status: "UNPAID",
      price: 200000,
      gross_selling_price: 200000,
      cost: 120000,
      supply_id: 5,
      credit_paid_amount: 0,
      payment_cycle: null,
      order_date: "2026-12-31",
    };
    const mockNote = {
      id: 91,
      credit_code: "RFC-OLD-1",
      available_amount: 250000,
      status: "OPEN",
    };

    const fakeTrx = (table) => {
      const builder = {
        where() { return builder; },
        whereIn() { return builder; },
        whereNotExists() { return builder; },
        orderBy() { return builder; },
        forUpdate() { return builder; },
        first() {
          if (table === TABLES.ORDER_LIST) return Promise.resolve(mockOrder);
          return Promise.resolve(null);
        },
        insert() { return Promise.resolve([1]); },
        update(data) {
          if (table === TABLES.ORDER_LIST) {
            updatedOrderPayload = data;
            return {
              returning: () => Promise.resolve([{ ...mockOrder, ...data }]),
            };
          }
          return Promise.resolve(1);
        },
        then(resolve, reject) {
          if (table === TABLES.REFUND_CREDIT_NOTES) {
            return Promise.resolve([mockNote]).then(resolve, reject);
          }
          return Promise.resolve([]).then(resolve, reject);
        },
      };
      return builder;
    };
    fakeTrx.raw = (sql) => sql;
    fakeTrx.fn = { now: () => new Date() };

    dbModule.withTransaction = async (fn) => fn(fakeTrx);
    delete require.cache[orderCreditPath];
    const { payOrderWithCredit } = require("@/domains/orders/services/orderCreditService");

    const result = await payOrderWithCredit(501, [91]);
    assert.equal(result.status, "PAID");
    assert.equal(updatedOrderPayload.was_paid, true);
    assert.deepEqual(excludedOrderIds, [501]);

    const paidEvent = publishedEvents.find((e) => e.eventName === "ORDER_PAID");
    assert.ok(paidEvent, "Expected ORDER_PAID event to be emitted");
    assert.equal(paidEvent.payload.revenueAmount, 200000);
    assert.equal(paidEvent.payload.cost, 120000);
    assert.equal(paidEvent.payload.creditPaidAmount, 200000);
    assert.ok(paidEvent.payload.transactionDate instanceof Date);
  } finally {
    dbModule.withTransaction = origWithTransaction;
    if (origOrderCredit) require.cache[orderCreditPath] = origOrderCredit;
    else delete require.cache[orderCreditPath];
    if (origBatch) require.cache[batchPath] = origBatch;
    else delete require.cache[batchPath];
    if (origEvents) require.cache[eventsPath] = origEvents;
    else delete require.cache[eventsPath];
    if (origSupplierCost) require.cache[supplierCostPath] = origSupplierCost;
    else delete require.cache[supplierCostPath];
    if (origSupplierCheck) require.cache[supplierCheckPath] = origSupplierCheck;
    else delete require.cache[supplierCheckPath];
  }
});
