require("module-alias/register");

const assert = require("node:assert/strict");
const test = require("node:test");
const { TABLES, COLS } = require("../../src/db/tables");

const dbPath = require.resolve("../../src/db");
const { ACCOUNT_SLOTS: SLOT, PRODUCT_NAMES: CATALOG } = COLS;
const catalogs = new Map([
  [1, "example.com/login"],
  [2, "https://example.org/login"],
  [3, "file:///tmp/test"],
  [4, ""],
]);
require.cache[dbPath] = {
  exports: {
    db: (table) => ({
      where(column, id) {
        return {
          async first(field) {
            if (table === TABLES.ACCOUNT_SLOTS) {
              assert.equal(field, SLOT.NAME_ID);
              if (column[SLOT.ACCOUNT_ID] === 10 && column[SLOT.ID] >= 20 && column[SLOT.ID] < 25) {
                return { [field]: column[SLOT.ID] - 19 };
              }
            } else {
              assert.equal(table, TABLES.PRODUCT_NAMES);
              assert.equal(column, CATALOG.ID);
              assert.equal(field, CATALOG.LOGIN_URL);
              if (catalogs.has(id)) return { [field]: catalogs.get(id) };
            }
          },
        };
      },
    }),
  },
};

const { issueLaunchTicket, redeemLaunchTicket } = require("../../src/domains/warehouse/services/localBrowserLaunchService");

test("launch requires matching account and slot with a valid configured URL", async () => {
  await assert.rejects(issueLaunchTicket("1.5", 20), { status: 400 });
  await assert.rejects(issueLaunchTicket(10, 0), { status: 400 });
  await assert.rejects(issueLaunchTicket(11, 20), { status: 404 });
  await assert.rejects(issueLaunchTicket(10, 24), { status: 404 });
  await assert.rejects(issueLaunchTicket(10, 22), { status: 422 });
  await assert.rejects(issueLaunchTicket(10, 23), { status: 422 });
});

test("ticket reveals only the verified account and normalized URL, once", async () => {
  const { ticket } = await issueLaunchTicket("10", "20");
  assert.match(ticket, /^[A-Za-z0-9_-]{43}$/);
  assert.throws(() => redeemLaunchTicket({ ticket }), { status: 400 });
  assert.throws(() => redeemLaunchTicket("x".repeat(43)), { status: 404 });
  assert.deepEqual(redeemLaunchTicket(ticket), { accountId: 10, url: "https://example.com/login" });
  assert.throws(() => redeemLaunchTicket(ticket), { status: 404 });
});

test("an unredeemed ticket expires after sixty seconds", async (t) => {
  t.mock.method(Date, "now", () => 0);
  const { ticket } = await issueLaunchTicket(10, 21);
  Date.now.mock.mockImplementation(() => 60_000);
  assert.throws(() => redeemLaunchTicket(ticket), { status: 404 });
});
