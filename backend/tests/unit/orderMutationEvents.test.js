const path = require("node:path");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const backendDir = path.resolve(__dirname, "../..");
const moduleAliasRegister = require.resolve("module-alias/register", { paths: [backendDir] });
require(moduleAliasRegister);

const eventsPath = require.resolve("@/events");
const allocationPath = require.resolve("@/domains/warehouse/services/warehouseAllocationService");
const targetPath = require.resolve("@/domains/orders/services/orderMutationEvents");

function loadWithMocks() {
  const saved = {
    events: require.cache[eventsPath],
    allocation: require.cache[allocationPath],
    target: require.cache[targetPath],
  };

  const calls = {
    syncOrderInTrx: [],
    releaseOrderInTrx: [],
    publishEventInTrx: [],
  };

  const mockEvents = {
    EVENTS: {
      ORDER_CREATED: "ORDER_CREATED",
      ORDER_UPDATED: "ORDER_UPDATED",
      ORDER_DELETED: "ORDER_DELETED",
      ORDER_CANCELED_REFUNDED: "ORDER_CANCELED_REFUNDED",
    },
    publishEventInTrx: async (trx, event) => {
      calls.publishEventInTrx.push({ trx, event });
      return { ok: true };
    },
  };

  const mockAllocation = {
    syncOrderInTrx: async (...args) => {
      calls.syncOrderInTrx.push(args);
      throw new Error("syncOrderInTrx must not be called");
    },
    releaseOrderInTrx: async (trx, orderCode) => {
      calls.releaseOrderInTrx.push({ trx, orderCode });
    },
  };

  require.cache[eventsPath] = { id: eventsPath, filename: eventsPath, loaded: true, exports: mockEvents };
  require.cache[allocationPath] = { id: allocationPath, filename: allocationPath, loaded: true, exports: mockAllocation };
  delete require.cache[targetPath];

  const mod = require(targetPath);

  const restore = () => {
    for (const [key, entry] of Object.entries(saved)) {
      const id = key === "events" ? eventsPath : key === "allocation" ? allocationPath : targetPath;
      if (entry) require.cache[id] = entry;
      else delete require.cache[id];
    }
  };

  return { mod, EVENTS: mockEvents.EVENTS, calls, restore };
}

test("ORDER_CREATED and ORDER_UPDATED do not call syncOrderInTrx or releaseOrderInTrx", async () => {
  const { mod, EVENTS, calls, restore } = loadWithMocks();
  try {
    const trx = { marker: "trx" };

    await mod.emitOrderEvent(trx, EVENTS.ORDER_CREATED, {
      id_order: "MAVTX7HSV",
      orderId: 1500,
      customer: "Jason",
    });

    await mod.emitOrderEvent(trx, EVENTS.ORDER_UPDATED, {
      id_order: "MAVTX7HSV",
      orderId: 1500,
      customer: "Jason",
      old_values: { slot: "donald.jack1707@gmail.com" },
    });

    assert.equal(calls.syncOrderInTrx.length, 0);
    assert.equal(calls.releaseOrderInTrx.length, 0);
    assert.equal(calls.publishEventInTrx.length, 2);
    assert.equal(calls.publishEventInTrx[0].event.eventName, EVENTS.ORDER_CREATED);
    assert.equal(calls.publishEventInTrx[1].event.eventName, EVENTS.ORDER_UPDATED);
  } finally {
    restore();
  }
});

test("ORDER_DELETED and ORDER_CANCELED_REFUNDED release warehouse allocation for sales orders", async () => {
  const { mod, EVENTS, calls, restore } = loadWithMocks();
  try {
    const trx = { marker: "trx" };

    await mod.emitOrderEvent(trx, EVENTS.ORDER_DELETED, {
      id_order: "MAVTX7HSV",
      orderId: 1500,
    });

    await mod.emitOrderEvent(trx, EVENTS.ORDER_CANCELED_REFUNDED, {
      id_order: "MAVTX7HSV",
      orderId: 1500,
    });

    assert.equal(calls.syncOrderInTrx.length, 0);
    assert.deepEqual(calls.releaseOrderInTrx, [
      { trx, orderCode: "MAVTX7HSV" },
      { trx, orderCode: "MAVTX7HSV" },
    ]);
    assert.equal(calls.publishEventInTrx.length, 2);
  } finally {
    restore();
  }
});

test("purchase orders never call releaseOrderInTrx", async () => {
  const { mod, EVENTS, calls, restore } = loadWithMocks();
  try {
    const trx = { marker: "trx" };

    await mod.emitOrderEvent(trx, EVENTS.ORDER_DELETED, {
      id_order: "PO-100",
      orderKind: "purchase",
    });

    await mod.emitOrderEvent(trx, EVENTS.ORDER_CANCELED_REFUNDED, {
      id_order: "PO-101",
      order_kind: "purchase",
    });

    assert.equal(calls.syncOrderInTrx.length, 0);
    assert.equal(calls.releaseOrderInTrx.length, 0);
    assert.equal(calls.publishEventInTrx.length, 2);
  } finally {
    restore();
  }
});
