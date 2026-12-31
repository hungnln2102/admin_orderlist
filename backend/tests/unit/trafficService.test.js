const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const QUARTER = 15 * 60 * 1000;
const START = Date.parse("2026-12-17T00:00:00Z");
const WINDOWS = [30, 1, 7, 14, 90];

function fixture(t) {
  let now = START;
  const OriginalDate = Date;
  global.Date = class extends OriginalDate {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  };
  const originalEnv = process.env;
  t.after(() => {
    global.Date = OriginalDate;
    process.env = originalEnv;
  });
  const credentials = Buffer.from(JSON.stringify({
    client_email: "traffic@example.invalid",
    private_key: "test-only",
  })).toString("base64");
  process.env = {
    ...process.env,
    GOOGLE_ANALYTICS_CREDENTIALS_BASE64: credentials,
    GOOGLE_ANALYTICS_PROPERTY_ID: "123",
  };
  const store = new Map();
  const expires = new Map();
  const redis = {
    get: t.mock.fn(async key => store.get(key) ?? null),
    set: t.mock.fn(async (key, token, options) => {
      if (options.NX && store.has(key) && expires.get(key) > Date.now()) return null;
      expires.set(key, Date.now() + (options.PX ?? options.EX * 1000));
      store.set(key, token);
      return "OK";
    }),
    eval: t.mock.fn(async (_, { keys: [lock, key], arguments: [token, payload] }) => {
      if (store.get(lock) !== token) return 0;
      if (payload) store.set(key, payload);
      store.delete(lock);
      return 1;
    }),
  };
  const runReport = t.mock.fn(async () => [{ rows: [] }]);
  class BetaAnalyticsDataClient {
    runReport = runReport;
    async close() {}
  }
  function replaceModule(name, exports) {
    const id = require.resolve(name);
    const original = require.cache[id];
    if (exports) require.cache[id] = { loaded: true, exports };
    else delete require.cache[id];
    t.after(() => {
      if (original) require.cache[id] = original;
      else delete require.cache[id];
    });
    return id;
  }
  replaceModule("@google-analytics/data", { BetaAnalyticsDataClient });
  replaceModule("../../src/config/redisClient", { getRedisClient: async () => redis });
  const service = require(replaceModule("../../src/domains/traffic/services/trafficService"));
  const task = require(replaceModule("../../src/scheduler/tasks/refreshTrafficTask"));
  return { ...service, ...task, store, redis, runReport, tick(ms) { now += ms; } };
}

test("traffic reads never trigger collection on miss, corrupt payload or Redis outage", async t => {
  const { getTrafficStatsService, redis, runReport } = fixture(t);
  const empty = await getTrafficStatsService();
  assert.equal(empty.cacheStatus, "pending");
  assert.equal(empty.lastUpdated, null);
  assert.equal(empty.available, false);
  redis.get.mock.mockImplementation(async () => "{");
  assert.equal((await getTrafficStatsService()).available, false);
  redis.get.mock.mockImplementation(async () => { throw new Error("offline"); });
  assert.equal((await getTrafficStatsService()).cacheStatus, "unavailable");
  assert.equal(runReport.mock.callCount(), 0);
  assert.equal(redis.set.mock.callCount(), 0);
  assert.equal(redis.eval.mock.callCount(), 0);
});

test("startup fills five windows, skips fresh snapshots and retries only missing windows", async t => {
  const { refreshTrafficTask, getTrafficStatsService, runReport, tick } = fixture(t);
  runReport.mock.mockImplementationOnce(async () => { throw new Error("GA4 down"); });
  await refreshTrafficTask({ startup: true });
  const readAll = () => Promise.all(WINDOWS.map(days => getTrafficStatsService(days)));
  const initial = await readAll();
  assert.equal(initial.filter(data => data.available).length, 4);
  const count = runReport.mock.callCount();
  await refreshTrafficTask({ startup: true });
  assert.equal(runReport.mock.callCount(), count);
  tick(60_000);
  await refreshTrafficTask({ startup: true });
  assert.equal(runReport.mock.callCount(), count + 7);
  const ready = await readAll();
  assert.deepEqual(ready.map(data => data.days), WINDOWS);
  assert.deepEqual(ready.map(data => data.trafficData.length), [30, 24, 7, 14, 90]);
  assert.ok(ready.every(data => data.cacheStatus === "ready" && data.stale === false));
  await refreshTrafficTask({ startup: true });
  assert.equal(runReport.mock.callCount(), count + 7);
  tick(QUARTER);
  await refreshTrafficTask();
  assert.equal(runReport.mock.callCount(), count + 42);
  for (const call of runReport.mock.calls) {
    assert.ok(call.arguments[1].timeout > 0 && call.arguments[1].timeout <= 30_000);
  }
  await refreshTrafficTask();
  assert.equal(runReport.mock.callCount(), count + 42);
});

test("failed refresh preserves stale snapshot and its original timestamp and TTL", async t => {
  const { getTrafficStatsService, refreshTrafficSnapshot, redis, runReport, tick } = fixture(t);
  await refreshTrafficSnapshot(7);
  const [script, write] = redis.eval.mock.calls[0].arguments;
  assert.match(script, /get.*KEYS\[1\].*ARGV\[1\]/is);
  assert.match(script, /set.*KEYS\[2\].*EX.*ARGV\[3\]/is);
  assert.equal(write.arguments[2], "86400");
  tick(QUARTER - 1);
  const fresh = await getTrafficStatsService(7);
  assert.equal(fresh.cacheStatus, "ready");
  tick(1);
  runReport.mock.mockImplementationOnce(async () => { throw new Error("quota"); });
  assert.equal((await refreshTrafficSnapshot(7, { startup: true })).status, "failed");
  const stale = await getTrafficStatsService(7);
  assert.equal(stale.cacheStatus, "stale");
  assert.equal(stale.stale, true);
  assert.equal(stale.available, true);
  assert.equal(stale.lastUpdated, new Date(START).toISOString());
  assert.deepEqual(stale.kpi, fresh.kpi);
  const [release, options] = redis.eval.mock.calls.at(-1).arguments;
  assert.match(release, /get.*KEYS\[1\].*ARGV\[1\].*del/is);
  assert.equal(options.arguments.length, 1);
  tick(24 * 60 * 60 * 1000 - QUARTER);
  assert.equal((await getTrafficStatsService(7)).cacheStatus, "pending");
});

test("competing workers collect once and an expired owner cannot publish or release a newer lock", async t => {
  const { refreshTrafficSnapshot, redis, store, runReport } = fixture(t);
  const serviceId = require.resolve("../../src/domains/traffic/services/trafficService");
  delete require.cache[serviceId];
  const second = require(serviceId);
  const results = await Promise.all([refreshTrafficSnapshot(1), second.refreshTrafficSnapshot(1)]);
  assert.deepEqual(results.map(result => result.status).sort(), ["skipped", "updated"]);
  assert.equal(runReport.mock.callCount(), 7);
  const [, token, options] = redis.set.mock.calls[0].arguments;
  assert.equal(options.NX, true);
  assert.ok(options.EX > 0 || options.PX > 0);
  runReport.mock.mockImplementationOnce(async () => {
    const [key] = redis.set.mock.calls.at(-2).arguments;
    store.set(key, "another-worker");
    return [{ rows: [] }];
  });
  assert.equal((await refreshTrafficSnapshot(90)).status, "skipped");
  const [lock, secondToken] = redis.set.mock.calls.at(-2).arguments;
  assert.notEqual(token, secondToken);
  assert.equal(store.get(lock), "another-worker");
  assert.equal(store.has(lock.replace(/:lock$/, "")), false);
});

test("scheduler primes once and registers one quarter-hour job without overlap", async t => {
  const schedule = t.mock.fn(() => ({}));
  const refreshTrafficTask = t.mock.fn(async () => []);
  const syncUsdtRateTask = t.mock.fn(async () => ({}));
  const checkGoogleOneStorageTask = t.mock.fn(async () => []);
  const scheduler = { exports: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve("../../src/scheduler"), "utf8"), {
    module: scheduler,
    process: {env:{}},
    setInterval: () => ({}),
    require(name) {
      if (name === "node-cron") return { schedule };
      if (name === "./tasks/refreshTrafficTask") return { refreshTrafficTask };
      if (name === "./tasks/syncUsdtRateTask") return { syncUsdtRateTask };
      if (name === "./tasks/checkGoogleOneStorageTask") return { checkGoogleOneStorageTask };
      if (name === "@/domains/system/services/cronJobService") return { listJobs: async () => [] };
      return {};
    },
  });
  await scheduler.exports.initScheduler();
  await scheduler.exports.initScheduler();
  const trafficCalls = schedule.mock.calls.filter(call => call.arguments[2]?.name === "refresh_traffic");
  assert.equal(trafficCalls.length, 1);
  const [expression, run, options] = trafficCalls[0].arguments;
  assert.equal(expression, "*/15 * * * *");
  assert.equal(options.noOverlap, true);
  await run();
  assert.deepEqual(refreshTrafficTask.mock.calls.map(call => call.arguments[0].startup), [true, false]);
});
