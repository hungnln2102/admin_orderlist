require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { db, TABLES } = require("../../src/db");
const routing = require("../../src/domains/system/services/portalSlotRoutingService");
const dispatcher = require("../../src/domains/system/services/otpPortalDispatcher");

test("package status false defeats explicit provider override while legacy null preserves it", async (t) => {
  let enabled = false;
  const connection = {
    query(arg, callback) {
      const sql = (typeof arg === "string" ? arg : arg.text).replace(/"/g, "");
      let rows = [];
      if (sql.includes(TABLES.PACKAGE_PRODUCT)) rows = [{
        provider_by_slot: { adobe_check: "fix_ades_status" },
        status_check_enabled: enabled, account_username: "account@example.test",
      }];
      else if (sql.includes(TABLES.ACTIVATION_KEYS)) rows = [{ account_slot_id: 1, package_product_id: 2, id_order: "TEST-ORDER" }];
      else if (sql.includes(TABLES.ORDER_LIST)) rows = [{ id_order: "TEST-ORDER", id_product: 1, supply_id: 1, status: "PAID" }];
      callback(null, { command: "SELECT", rows });
    },
  };
  t.mock.method(db.client, "acquireConnection", async () => connection);
  t.mock.method(db.client, "releaseConnection", async () => {});
  t.mock.method(dispatcher, "getActiveSlots", () => [{ slot_key: "adobe_check", enabled: true, assigned_services: ["fix_ades_status"] }]);
  assert.deepEqual(await routing.findRoutingProviderForInput({ slotKey: "adobe_check", input: "MAVKEYTEST00" }), { disabled: true });
  enabled = null;
  const legacy = await routing.findRoutingProviderForInput({ slotKey: "adobe_check", input: "MAVKEYTEST00" });
  assert.equal(legacy.provider_key, "fix_ades_status");
  assert.equal(legacy.match_type, "EXACT_PACKAGE_SLOT");
});


test("dispatcher stops disabled status requests before provider execution", async (t) => {
  const config = require("../../src/domains/system/services/systemConfigService");
  const api = require("../../src/domains/system/services/productApiService");
  const providers = require("../../src/domains/system/services/otpProviderService");
  t.mock.method(config, "get", () => JSON.stringify([{
    slot_key: "adobe_check", enabled: true, assigned_services: ["fix_ades_status"],
  }]));
  t.mock.method(api, "findRoutingProviderForInput", async () => ({ disabled: true }));
  const probe = t.mock.method(providers, "probeOtpForEmail", async () => {
    throw new Error("Provider must never execute");
  });
  await assert.rejects(dispatcher.dispatchSlotRequest({ slotKey: "adobe_check", input: "MAVKEYTEST00" }),
    /Ch\u1ee9c n\u0103ng \u0111ang t\u1eaft/);
  assert.equal(probe.mock.callCount(), 0);
});
