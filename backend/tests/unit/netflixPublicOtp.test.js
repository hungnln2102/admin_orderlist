require("module-alias/register");

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { db } = require("../../src/db");
const accessService = require("../../src/domains/system/services/netflixPortalAccessService");
const otpProviderService = require("../../src/domains/system/services/otpProviderService");

const proof = { account: "shared@example.test", orderCode: "fixture-order" };
const providerBySlot = {
  netflix_household: "vivarocky_household",
  netflix_six_digit: "vivarocky_six_digit",
  netflix_login_otp: "vivarocky_signin",
};
const otpRoutes = {
  "/otp/netflix/household": "netflix_household",
  "/otp/netflix/six-digit": "netflix_six_digit",
  "/otp/netflix/login-otp": "netflix_login_otp",
};

test("Netflix access queries only PAID, unexpired orders and checks the package match rule", async (t) => {
  const queries = [];
  let orders = [{ id_product: 7, information_order: proof.account, slot: "Profile 2:0123" }];
  let packages = [{ account_username: proof.account, password: "fixture-password", match_rule: "information", provider_by_slot: providerBySlot }];
  const connection = {
    query({ text, values }, callback) {
      queries.push({ text, values });
      callback(null, { command: "SELECT", rows: queries.length === 1 ? orders : packages });
    },
  };
  t.mock.method(db.client, "acquireConnection", async () => connection);
  t.mock.method(db.client, "releaseConnection", async () => {});
  const resolve = async (options) => {
    queries.length = 0;
    return accessService.resolveNetflixPortalAccess({ ...proof, ...options });
  };

  assert.deepEqual(await resolve(), {
    username: proof.account,
    password: "fixture-password",
    slot: "Profile 2:0123",
    providerBySlot,
  });
  assert.match(queries[0].text, /"status" = \$(\d+)/);
  const statusIndex = Number(queries[0].text.match(/"status" = \$(\d+)/)[1]) - 1;
  assert.equal(queries[0].values[statusIndex], "PAID");
  assert.match(queries[0].text, /"expired_at"::date >= \(NOW\(\) AT TIME ZONE 'Asia\/Ho_Chi_Minh'\)::date/i);
  assert.match(queries[1].text, /"a"\."account_username"/);
  assert.ok(queries[1].values.some((value) => Array.isArray(value) && value.includes(proof.account)));
  assert.ok(queries[1].values.includes("netflix"));

  await resolve({ includePassword: false });
  assert.doesNotMatch(queries[1].text, /"password"/);

  packages[0].match_rule = "information_order";
  assert.equal((await resolve()).username, proof.account);
  packages[0].match_rule = "slot";
  assert.equal(await resolve(), null);
  packages[0].match_rule = "both";
  assert.equal((await resolve()).slot, "Profile 2:0123");
  packages.push({ ...packages[0] });
  assert.equal(await resolve(), null);
  packages.pop();

  const otherAccount = "other@example.test";
  orders[0].information_order = `${proof.account} | ${otherAccount}`;
  packages.push({ ...packages[0], account_username: otherAccount });
  assert.equal(await resolve(), null);
  assert.ok(queries[1].values.some((value) => Array.isArray(value) && value.includes(otherAccount)));
  packages.pop();

  orders[0].information_order = `prefix-${proof.account}`;
  assert.equal(await resolve(), null);
  orders = [];
  assert.equal(await resolve(), null);
  assert.equal(queries.length, 1);
});

test("public Netflix routes require order proof and dispatch only the configured form provider", async (t) => {
  let access = {
    username: proof.account,
    password: "fixture-password",
    slot: "Profile 2:0123",
    providerBySlot: { ...providerBySlot },
  };
  t.mock.method(accessService, "resolveNetflixPortalAccess", async ({ account, orderCode }) => (
    account === proof.account && orderCode === proof.orderCode ? access : null
  ));
  const provider = t.mock.method(otpProviderService, "probeOtpForEmail", async () => ({
    found: true,
    otp: "123456",
    netflix_link: "https://netflix.example.test/verify",
  }));

  const app = express();
  app.set("trust proxy", "loopback");
  app.use(express.json());
  app.use(require("../../src/domains/system/routes/publicOtpRoutes"));
  const server = await new Promise((resolve, reject) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    instance.on("error", reject);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  let client = "192.0.2.10";
  async function request(path, body) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": client },
      body: JSON.stringify(body),
    });
    assert.match(response.headers.get("content-type") || "", /application\/json/, path);
    assert.equal(response.headers.get("cache-control"), "no-store");
    return response.json();
  }

  const accountPath = "/otp/netflix/account";
  for (const path of [accountPath, ...Object.keys(otpRoutes)]) {
    assert.equal((await request(path, { account: proof.account })).success, false, path);
    assert.equal((await request(path, { ...proof, account: "other@example.test" })).success, false, path);
  }
  assert.equal((await request("/otp/probe-slot", {
    slot_key: "netflix_login_otp",
    input: proof.account,
  })).success, false);
  assert.equal(provider.mock.callCount(), 0);
  await request(accountPath, { account: proof.account });
  assert.match((await request(accountPath, proof)).error, /too many sensitive operations/i);
  assert.equal(provider.mock.callCount(), 0);

  client = "192.0.2.20";
  assert.deepEqual(await request(accountPath, proof), {
    success: true,
    account: { username: proof.account, password: "fixture-password", slot: "Profile 2:0123" },
  });
  access = { ...access, password: "rotated-password" };
  assert.equal((await request(accountPath, proof)).account.password, "rotated-password");
  assert.equal(provider.mock.callCount(), 0);

  for (const [path, slotKey] of Object.entries(otpRoutes)) {
    const result = await request(path, proof);
    assert.equal(result.success, true, path);
    if (slotKey === "netflix_household") {
      assert.equal(result.link, "https://netflix.example.test/verify");
    } else {
      assert.equal(result.otp, "123456");
    }
    assert.doesNotMatch(JSON.stringify(result), /rotated-password|0123/);
    const { email, serviceKey } = provider.mock.calls.at(-1).arguments[0];
    assert.equal(email, proof.account);
    assert.equal(serviceKey, providerBySlot[slotKey]);
  }
  assert.equal(provider.mock.callCount(), 3);

  assert.equal((await request("/otp/probe-slot", {
    slot_key: "netflix_login_otp",
    input: proof.account,
    orderCode: proof.orderCode,
  })).success, true);
  assert.equal(provider.mock.calls.at(-1).arguments[0].serviceKey, providerBySlot.netflix_login_otp);

  delete access.providerBySlot.netflix_login_otp;
  assert.equal((await request("/otp/netflix/login-otp", proof)).success, false);
  access.providerBySlot.netflix_login_otp = "vivarocky_household";
  assert.equal((await request("/otp/netflix/login-otp", proof)).success, false);
  assert.equal(provider.mock.callCount(), 4);
});
