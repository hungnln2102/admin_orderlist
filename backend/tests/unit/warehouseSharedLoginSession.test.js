require("module-alias/register");
const test = require("node:test");
const assert = require("node:assert/strict");
const { TABLES, COLS } = require("../../src/db/tables");

function createFakeDb(state) {
  const fn = (tableRef) => {
    const tableName = typeof tableRef === "string"
      ? tableRef.split(/\s+as\s+/i)[0].trim()
      : Object.values(tableRef)[0];

    const ctx = {
      tableName,
      joins: [],
      wheres: [],
      whereIns: [],
      selected: null,
      order: null,
    };

    const resolveRows = () => {
      if (ctx.tableName === TABLES.ACCOUNT_SLOTS) {
        let rows = state.slots.map((s) => ({ ...s }));
        if (ctx.joins.length > 0) {
          rows = rows.map((s) => {
            const pn = state.productNames.find((p) => Number(p.id) === Number(s.name_id)) || {};
            return {
              ...s,
              name: pn.name,
              login_url: pn.login_url ?? null,
              authenticated: s.session_is_authenticated,
              auth_state: s.session_auth_state,
            };
          });
        }
        for (const [col, val] of ctx.wheres) {
          const key = col.includes(".") ? col.split(".").pop() : col;
          rows = rows.filter((r) => String(r[key]) === String(val));
        }
        for (const [col, vals] of ctx.whereIns) {
          const key = col.includes(".") ? col.split(".").pop() : col;
          const set = new Set(vals.map(String));
          rows = rows.filter((r) => set.has(String(r[key])));
        }
        if (ctx.order) {
          const key = ctx.order.includes(".") ? ctx.order.split(".").pop() : ctx.order;
          rows.sort((a, b) => Number(a[key]) - Number(b[key]));
        }
        return rows;
      }
      if (ctx.tableName === TABLES.PRODUCT_NAMES) {
        let rows = state.productNames.map((p) => ({ ...p }));
        for (const [col, val] of ctx.wheres) {
          const key = col.includes(".") ? col.split(".").pop() : col;
          rows = rows.filter((r) => String(r[key]) === String(val));
        }
        return rows;
      }
      if (ctx.tableName === TABLES.ACCOUNTS) {
        let rows = state.accounts.map((a) => ({ ...a }));
        for (const [col, val] of ctx.wheres) {
          const key = col.includes(".") ? col.split(".").pop() : col;
          rows = rows.filter((r) => String(r[key]) === String(val));
        }
        return rows;
      }
      return [];
    };

    const builder = {
      join(target) {
        ctx.joins.push(target);
        return builder;
      },
      where(colOrObj, val) {
        if (typeof colOrObj === "object" && colOrObj !== null) {
          for (const [k, v] of Object.entries(colOrObj)) ctx.wheres.push([k, v]);
        } else {
          ctx.wheres.push([colOrObj, val]);
        }
        return builder;
      },
      whereIn(col, vals) {
        ctx.whereIns.push([col, vals]);
        return builder;
      },
      select() {
        return builder;
      },
      orderBy(col) {
        ctx.order = col;
        return builder;
      },
      forUpdate() {
        return builder;
      },
      async first() {
        return resolveRows()[0] || undefined;
      },
      async update(patch) {
        if (ctx.tableName !== TABLES.ACCOUNT_SLOTS) return 0;
        const matched = new Set(resolveRows().map((r) => Number(r.id)));
        let count = 0;
        for (const slot of state.slots) {
          if (matched.has(Number(slot.id))) {
            Object.assign(slot, patch);
            count += 1;
          }
        }
        return count;
      },
      then(resolve, reject) {
        return Promise.resolve(resolveRows()).then(resolve, reject);
      },
    };
    return builder;
  };
  return fn;
}

test("updateWarehouseSlotSessionState syncs slots sharing normalized login_url only", async () => {
  const state = {
    accounts: [{ id: 10, account_username: "shared@gmail.com" }],
    productNames: [
      { id: 1, name: "Mail", login_url: "https://accounts.google.com/signin" },
      { id: 5, name: "GoogleOne", login_url: "HTTPS://ACCOUNTS.GOOGLE.COM/signin" },
      { id: 4, name: "Youtube", login_url: "https://accounts.google.com/signin" },
      { id: 3, name: "Netflix", login_url: "https://www.netflix.com/vn/login" },
      { id: 2, name: "Adobe", login_url: null },
    ],
    slots: [
      { id: 101, account_id: 10, name_id: 1, session_auth_state: "IDLE", session_is_authenticated: false },
      { id: 102, account_id: 10, name_id: 5, session_auth_state: "IDLE", session_is_authenticated: false },
      { id: 103, account_id: 10, name_id: 4, session_auth_state: "IDLE", session_is_authenticated: false },
      { id: 104, account_id: 10, name_id: 3, session_auth_state: "IDLE", session_is_authenticated: false },
      { id: 105, account_id: 10, name_id: 2, session_auth_state: "IDLE", session_is_authenticated: false },
      { id: 201, account_id: 20, name_id: 1, session_auth_state: "IDLE", session_is_authenticated: false },
    ],
  };

  const fakeTrx = createFakeDb(state);
  const dbPath = require.resolve("../../src/db");
  const eventsPath = require.resolve("../../src/events");
  const slotServicePath = require.resolve("../../src/domains/warehouse/services/warehouseSlotService");
  const prevDb = require.cache[dbPath];
  const prevEvents = require.cache[eventsPath];
  const prevSlotService = require.cache[slotServicePath];

  require.cache[dbPath] = {
    exports: {
      db: fakeTrx,
      TABLES,
      COLS,
      withTransaction: async (cb) => cb(fakeTrx),
    },
  };
  require.cache[eventsPath] = {
    exports: {
      EVENTS: { WAREHOUSE_STOCK_UPDATED: "WAREHOUSE_STOCK_UPDATED" },
      publishEventInTrx: async () => {},
    },
  };
  delete require.cache[slotServicePath];

  try {
    const { updateWarehouseSlotSessionState } = require("../../src/domains/warehouse/services/warehouseSlotService");

    // Toggle Mail (101) -> should sync Mail (101), GoogleOne (102), Youtube (103) only
    const res = await updateWarehouseSlotSessionState(101, "AUTHENTICATED");
    assert.deepEqual(res.synced_slot_ids, [101, 102, 103]);
    assert.equal(state.slots.find((s) => s.id === 101).session_is_authenticated, true);
    assert.equal(state.slots.find((s) => s.id === 102).session_is_authenticated, true);
    assert.equal(state.slots.find((s) => s.id === 103).session_is_authenticated, true);
    assert.equal(state.slots.find((s) => s.id === 104).session_is_authenticated, false);
    assert.equal(state.slots.find((s) => s.id === 105).session_is_authenticated, false);
    assert.equal(state.slots.find((s) => s.id === 201).session_is_authenticated, false);

    // Toggle Adobe (105, null login_url) -> only updates 105
    const adobeRes = await updateWarehouseSlotSessionState(105, "AUTHENTICATED");
    assert.deepEqual(adobeRes.synced_slot_ids, [105]);
    assert.equal(state.slots.find((s) => s.id === 104).session_is_authenticated, false);
  } finally {
    if (prevDb) require.cache[dbPath] = prevDb; else delete require.cache[dbPath];
    if (prevEvents) require.cache[eventsPath] = prevEvents; else delete require.cache[eventsPath];
    if (prevSlotService) require.cache[slotServicePath] = prevSlotService; else delete require.cache[slotServicePath];
  }
});

test("GoogleOne auth check rejects Netflix-only auth and accepts Mail auth sharing login_url", async () => {
  const state = {
    accounts: [{ id: 10, account_username: "shared@gmail.com" }],
    productNames: [
      { id: 1, name: "Mail", login_url: "https://accounts.google.com/signin" },
      { id: 5, name: "GoogleOne", login_url: "https://accounts.google.com/signin" },
      { id: 3, name: "Netflix", login_url: "https://www.netflix.com/vn/login" },
    ],
    slots: [
      { id: 101, account_id: 10, name_id: 1, session_auth_state: "IDLE", session_is_authenticated: false },
      { id: 102, account_id: 10, name_id: 5, session_auth_state: "IDLE", session_is_authenticated: false },
      { id: 104, account_id: 10, name_id: 3, session_auth_state: "AUTHENTICATED", session_is_authenticated: true },
    ],
  };

  const fakeDb = createFakeDb(state);
  const dbPath = require.resolve("../../src/db");
  const browserSvcPath = require.resolve("../../src/domains/warehouse/services/warehouseBrowserService");
  const clientPath = require.resolve("../../src/domains/warehouse/services/warehouseBrowserClient");
  const g1Path = require.resolve("../../src/domains/warehouse/services/googleOneStorageService");
  const prevDb = require.cache[dbPath];
  const prevBrowser = require.cache[browserSvcPath];
  const prevClient = require.cache[clientPath];
  const prevG1 = require.cache[g1Path];

  require.cache[dbPath] = { exports: { db: fakeDb, TABLES, COLS } };
  require.cache[clientPath] = {
    exports: {
      request: async () => {
        throw Object.assign(new Error("stub_stop"), { code: "check_failed" });
      },
    },
  };
  delete require.cache[browserSvcPath];
  delete require.cache[g1Path];

  try {
    const { checkAccountStorage } = require("../../src/domains/warehouse/services/googleOneStorageService");

    // Only Netflix is authenticated -> must reject GoogleOne check
    await assert.rejects(
      () => checkAccountStorage(10, { requireAuthenticated: true }),
      (err) => err.status === 400
    );

    // Mark Mail authenticated -> passes assertGoogleOneAuthenticated (proceeds to client.request)
    state.slots[0].session_auth_state = "AUTHENTICATED";
    state.slots[0].session_is_authenticated = true;

    let passedAuth = false;
    require.cache[clientPath].exports.request = async () => {
      passedAuth = true;
      throw Object.assign(new Error("stop_after_auth"), { code: "profile_busy" });
    };
    fakeDb.raw = (sql) => sql;
    const origFakeDb = fakeDb;
    const wrappedDb = (tableRef) => {
      if (tableRef === TABLES.GOOGLE_ONE_STORAGE_SNAPSHOTS) {
        return {
          insert: () => ({ onConflict: () => ({ merge: async () => {} }) }),
          where: () => ({ first: async () => ({ account_id: 10, status: "profile_busy" }) }),
        };
      }
      return origFakeDb(tableRef);
    };
    wrappedDb.raw = (sql) => sql;
    require.cache[dbPath] = { exports: { db: wrappedDb, TABLES, COLS } };
    delete require.cache[browserSvcPath];
    delete require.cache[g1Path];

    const { checkAccountStorage: checkAfterMailAuth } = require("../../src/domains/warehouse/services/googleOneStorageService");
    const res = await checkAfterMailAuth(10, { requireAuthenticated: true });
    assert.equal(passedAuth, true);
    assert.equal(res.status, "profile_busy");
  } finally {
    if (prevDb) require.cache[dbPath] = prevDb; else delete require.cache[dbPath];
    if (prevBrowser) require.cache[browserSvcPath] = prevBrowser; else delete require.cache[browserSvcPath];
    if (prevClient) require.cache[clientPath] = prevClient; else delete require.cache[clientPath];
    if (prevG1) require.cache[g1Path] = prevG1; else delete require.cache[g1Path];
  }
});
