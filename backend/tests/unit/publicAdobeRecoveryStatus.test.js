require("module-alias/register");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

test("HTTP recovery returns current and replacement profiles without calling disabled provider", async (t) => {
  const activation = require("../../src/domains/products/services/activationKeyService");
  const source = require("../../src/domains/system/services/adobeOrderSourceService");
  const fixAdes = require("../../src/domains/system/providers/fixAdesStatusProvider");
  const providerConfig = require("../../src/domains/system/providers/providerConfig");
  t.mock.method(source, "resolveAdobeRecoveryOrder", async () => null);
  const status = t.mock.method(fixAdes, "fetchFixAdesStatus", async () => {
    throw new Error("Disabled provider must not execute");
  });
  const config = t.mock.method(providerConfig, "providerConfig", () => {
    throw new Error("Disabled provider configuration must not be accessed");
  });
  const allocation = t.mock.method(activation, "activateKeyWithTransaction", async ({ keyCode }) => ({
    account: "account@example.test", password: "fixture-password",
    profile_name: keyCode === "REPLACEMENT" ? "Profile Replacement" : "Profile Current",
    statusCheckEnabled: false, statusProviderKey: null, slotId: 1,
    packageBacked: true, otpKeyAccepted: true, replaced: keyCode === "REPLACEMENT",
  }));
  const routePath = require.resolve("../../src/domains/system/routes/publicOtpRoutes");
  const previous = require.cache[routePath];
  delete require.cache[routePath];
  t.after(() => {
    if (previous) require.cache[routePath] = previous;
    else delete require.cache[routePath];
  });
  const app = express();
  app.use(express.json());
  app.use("/api/public", require(routePath));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    if (server.listening) return resolve();
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  for (const [endpoint, code, profile] of [
    ["check", "CURRENT", "Profile Current"],
    ["claim", "REPLACEMENT", "Profile Replacement"],
  ]) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/public/otp/adobe/recovery/${endpoint}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.success, true);
    assert.equal(result.data.account, "account@example.test");
    assert.equal(result.data.password, "fixture-password");
    assert.equal(result.data.profile_name, profile);
    assert.equal(result.data.status_check_enabled, false);
    assert.equal(result.data.status_type, "unchecked");
    assert.equal(result.replaced, code === "REPLACEMENT");
  }
  assert.equal(allocation.mock.callCount(), 2);
  assert.equal(status.mock.callCount(), 0);
  assert.equal(config.mock.callCount(), 0);
});
