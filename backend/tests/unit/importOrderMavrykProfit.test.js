const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const Module = require("node:module");

require("module-alias/register");

const EVENTS = {
  ORDER_PAID: "ORDER_PAID",
  BATCH_PAYMENT_COMPLETED: "BATCH_PAYMENT_COMPLETED",
  ORDER_RENEWED: "ORDER_RENEWED",
  ORDER_UPDATED: "ORDER_UPDATED",
  SUPPLIER_DEBT_PAID: "SUPPLIER_DEBT_PAID",
  SUPPLIER_COST_ADDED: "SUPPLIER_COST_ADDED",
  ORDER_CANCELED_REFUNDED: "ORDER_CANCELED_REFUNDED",
  ORDER_IMPORT_CREATED: "ORDER_IMPORT_CREATED",
  ORDER_IMPORT_CANCELED: "ORDER_IMPORT_CANCELED",
  ORDER_PENDING_REFUND: "ORDER_PENDING_REFUND",
  WAREHOUSE_STOCK_UPDATED: "WAREHOUSE_STOCK_UPDATED",
};

test("dailySummaryService deducts import cost from profit for Mavryk purchase orders while keeping sales orders at 0 cost", async (t) => {
  // Node 22 can misread UTF-8 stdout as a test-runner message (nodejs/node#65934).
  t.mock.method(console, "log", () => {});
  const originalLoad = Module._load;
  const servicePath = require.resolve("@/domains/dashboard/services/dailySummaryService");
  const eventBus = new EventEmitter();
  const dbOps = [];
  const notifications = [];

  const mockDb = (table) => ({
    where() { return this; },
    async first() { return null; },
    async insert(row) { dbOps.push({ op: "insert", table, row }); },
    async update(row) { dbOps.push({ op: "update", table, row }); },
  });
  mockDb.raw = (sql, params) => ({ sql, params });

  Module._load = (request, parent, isMain) => {
    if (request === "@/db") {
      return { db: mockDb, TABLES: { DAILY_REVENUE_SUMMARY: "finance.daily_revenue_summary" } };
    }
    if (request === "@/events") return { eventBus, EVENTS };
    if (request === "@/domains/notifications/telegram") {
      return { financeNotifier: { notifyFinanceMonthlyDelta: async (payload) => notifications.push(payload) } };
    }
    if (request === "@/utils/time") {
      return { getVietnamDateString: () => "2026-12-07", getVietnamMonthString: () => "2026-12" };
    }
    if (request === "@/domains/suppliers/utils/supplierCheck") {
      return { isMavrykSupplier: async () => true };
    }
    return originalLoad(request, parent, isMain);
  };

  try {
    delete require.cache[servicePath];
    const { registerDailySummaryListeners } = require(servicePath);
    registerDailySummaryListeners();

    eventBus.emit(EVENTS.ORDER_PAID, {
      orderKind: "purchase",
      action: "RENEW_IMPORT",
      orderId: 101,
      id_order: "MAVN_TEST_1",
      amount: 0,
      cost: 440000,
      isSupplierMavryk: true,
      supply_id: 1,
      isRenewal: true,
    });
    await new Promise((r) => setImmediate(r));

    eventBus.emit(EVENTS.ORDER_IMPORT_CREATED, {
      orderKind: "purchase",
      orderId: 102,
      id_order: "MAVN_TEST_2",
      cost: 300000,
      isSupplierMavryk: true,
      supply_id: 1,
    });
    await new Promise((r) => setImmediate(r));

    eventBus.emit(EVENTS.ORDER_IMPORT_CANCELED, {
      orderKind: "purchase",
      orderId: 102,
      id_order: "MAVN_TEST_2",
      remainingAmount: 150000,
      isSupplierMavryk: true,
      supply_id: 1,
    });
    await new Promise((r) => setImmediate(r));

    eventBus.emit(EVENTS.ORDER_PAID, {
      orderKind: "sales",
      orderId: 201,
      id_order: "MAVC_TEST_1",
      amount: 250000,
      cost: 150000,
      isSupplierMavryk: true,
      supply_id: 1,
    });
    await new Promise((r) => setImmediate(r));

    assert.equal(dbOps.length, 4);
    assert.equal(dbOps[0].row.total_shop_cost, 440000);
    assert.equal(dbOps[1].row.total_shop_cost, 300000);
    assert.equal(dbOps[2].row.total_shop_cost, -150000);
    assert.equal(dbOps[3].row.earned_revenue, 250000);
    assert.equal(dbOps[3].row.total_shop_cost, 0);

    assert.equal(notifications[0].importDelta, 440000);
    assert.equal(notifications[0].profitDelta, -440000);
    assert.equal(notifications[1].importDelta, 300000);
    assert.equal(notifications[1].profitDelta, -300000);
    assert.equal(notifications[2].importDelta, -150000);
    assert.equal(notifications[2].profitDelta, 150000);
    assert.equal(notifications[3].importDelta, 0);
    assert.equal(notifications[3].profitDelta, 250000);
  } finally {
    Module._load = originalLoad;
    delete require.cache[servicePath];
  }
});

test("renewOrder for Mavryk purchase order emits full cost and never triggers calculateDailySlotCosts", async () => {
  const originalLoad = Module._load;
  const servicePath = require.resolve("@/domains/orders/services/orderRenewalService");
  const emittedEvents = [];
  const costLogInserts = [];
  let slotCostCalled = false;

  const existingRow = {
    id: 55,
    order_code: "MAVN55555",
    product_id: 246,
    order_info: "acc@test.com",
    supplier_id: 1,
    purchase_cost: 440000,
    price: 0,
    status: "EXPIRED",
    order_date: "2026-09-06",
    expired_at: "2026-12-05",
    days: 90,
    customer: "Mavryk",
  };
  const updatedRow = {
    ...existingRow,
    status: "PAID",
    order_date: "2026-12-06",
    expired_at: "2027-03-05",
    was_paid: true,
  };

  const mockTrx = (table) => ({
    where() { return this; },
    forUpdate() { return this; },
    async first() { return existingRow; },
    update() {
      return {
        returning: async () => [updatedRow],
      };
    },
    async insert(data) {
      costLogInserts.push({ table, data });
    },
  });
  mockTrx.fn = { now: () => new Date("2026-12-07T15:00:00Z") };
  mockTrx.afterCommit = async (cb) => { await cb(); };

  Module._load = (request, parent, isMain) => {
    if (request === "@/db") {
      return {
        TABLES: { SUPPLIER_ORDER_COST_LOG: "partner.supplier_order_cost_log" },
        COLS: {
          ORDER_LIST: { ID_ORDER: "id_order", ID_PRODUCT: "id_product", INFORMATION_ORDER: "information_order", SUPPLY_ID: "supply_id", COST: "cost" },
          PURCHASE_ORDERS: { ORDER_CODE: "order_code", PRODUCT_ID: "product_id", ORDER_INFO: "order_info", SUPPLIER_ID: "supplier_id", PURCHASE_COST: "purchase_cost" },
          SUPPLIER_ORDER_COST_LOG: { NCC_PAYMENT_STATUS: "ncc_payment_status" },
        },
        withTransaction: async (fn) => fn(mockTrx),
      };
    }
    if (request === "@/events") return { EVENTS };
    if (request === "@/domains/payments/services/slotSuffixService") {
      return { getAvailableSuffix: async () => 1, applySuffixToPrice: (p) => p };
    }
    if (request === "@/constants/orderStatus") {
      return { ORDER_STATUS: { PAID: "PAID", RENEW_REQUIRED: "RENEW_REQUIRED" }, getOrderStatusLabel: (s) => s };
    }
    if (request === "@/constants/supplierStatus") {
      return { SUPPLIER_PAYMENT_STATUS: { UNPAID: "UNPAID" } };
    }
    if (request === "./orderPaymentService") {
      return {
        calculateNewExpiry: async () => ({
          newOrderDate: "2026-12-06",
          newExpiredAt: "2027-03-05",
          days: 90,
          monthsAdded: 3,
        }),
      };
    }
    if (request === "@/domains/suppliers/utils/supplierCheck") {
      return { isMavrykSupplier: async () => true };
    }
    if (request === "@/domains/products/services/catalogPricingService") {
      return { resolveOrderCatalogPricing: async () => ({}) };
    }
    if (request === "./orderMutationEvents") {
      return {
        emitOrderEvent: async (_trx, eventName, payload) => {
          emittedEvents.push({ eventName, payload });
        },
      };
    }
    if (request === "./orderWarehouseSyncService") {
      return { syncExistingImportOrderToWarehouseInTrx: async () => null };
    }
    if (request === "./orderStorage") {
      return {
        orderTable: () => mockTrx(),
        orderRecord: (row, purchase) => (row && purchase ? { ...row, id_order: row.order_code, cost: row.purchase_cost, supply_id: row.supplier_id, order_kind: "purchase" } : row),
        orderWriteFields: (fields) => fields,
        supplierLogOrderColumn: () => "purchase_order_id",
      };
    }
    if (request === "@/domains/warehouse/services/slotCostService") {
      return {
        calculateDailySlotCosts: async () => {
          slotCostCalled = true;
        },
      };
    }
    return originalLoad(request, parent, isMain);
  };

  try {
    delete require.cache[servicePath];
    const { renewOrder } = require(servicePath);
    await renewOrder(55, {}, true);

    assert.equal(costLogInserts.length, 0, "Mavryk purchase renewal must not create supplier debt log");
    assert.equal(slotCostCalled, false, "renewOrder must not trigger calculateDailySlotCosts");

    const paidEvent = emittedEvents.find((e) => e.eventName === EVENTS.ORDER_PAID);
    assert.ok(paidEvent, "ORDER_PAID event must be emitted");
    assert.equal(paidEvent.payload.orderKind, "purchase");
    assert.equal(paidEvent.payload.action, "RENEW_IMPORT");
    assert.equal(paidEvent.payload.isSupplierMavryk, true);
    assert.equal(paidEvent.payload.cost, 440000);
  } finally {
    Module._load = originalLoad;
    delete require.cache[servicePath];
  }
});
