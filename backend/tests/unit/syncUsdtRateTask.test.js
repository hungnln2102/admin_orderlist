const test = require("node:test");
const assert = require("node:assert/strict");
require("module-alias/register");

const {
  syncUsdtRateTask,
  getLatestUsdtRateSnapshot,
  setLatestUsdtRateSnapshot,
} = require("@/scheduler/tasks/syncUsdtRateTask");

test("syncUsdtRateTask Suite", async (t) => {
  t.beforeEach(() => {
    setLatestUsdtRateSnapshot(null);
  });

  await t.test("cập nhật snapshot và lưu USDT_EXCHANGE_RATE khi tỷ giá thay đổi", async () => {
    const saved = [];
    const mockConfigService = {
      get: () => 25400,
      set: async (key, value, updatedBy) => {
        saved.push({ key, value, updatedBy });
      },
    };

    const result = await syncUsdtRateTask({
      startup: false,
      getConfigFn: async () => ({ rateSource: "BINANCE_P2P", rateSpreadVnd: 50 }),
      getRateFn: async ({ rateSource, rateSpreadVnd, forceRefresh }) => {
        assert.equal(rateSource, "BINANCE_P2P");
        assert.equal(rateSpreadVnd, 50);
        assert.equal(forceRefresh, true);
        return {
          baseRate: 25480,
          spreadVnd: 50,
          effectiveRate: 25530,
          source: "BINANCE_P2P",
          symbol: "USDT/VND",
          fetchedAt: "2026-12-28T02:55:00.000Z",
        };
      },
      configService: mockConfigService,
    });

    assert.equal(result.success, true);
    assert.equal(result.persisted, true);
    assert.equal(result.effectiveRate, 25530);
    assert.equal(getLatestUsdtRateSnapshot()?.effectiveRate, 25530);
    assert.deepEqual(saved, [
      { key: "USDT_EXCHANGE_RATE", value: "25530", updatedBy: "SYSTEM_CRON" },
    ]);
  });

  await t.test("không ghi DB khi tỷ giá không đổi", async () => {
    let setCalls = 0;
    const mockConfigService = {
      get: () => 25500,
      set: async () => {
        setCalls += 1;
      },
    };

    const result = await syncUsdtRateTask({
      getConfigFn: async () => ({ rateSource: "BINANCE_P2P", rateSpreadVnd: 0 }),
      getRateFn: async () => ({
        baseRate: 25500,
        spreadVnd: 0,
        effectiveRate: 25500,
        source: "BINANCE_P2P",
        symbol: "USDT/VND",
        fetchedAt: "2026-12-28T02:55:00.000Z",
      }),
      configService: mockConfigService,
    });

    assert.equal(result.persisted, false);
    assert.equal(setCalls, 0);
  });

  await t.test("không ghi đè USDT_EXCHANGE_RATE khi rateSource là FIXED", async () => {
    let setCalls = 0;
    const mockConfigService = {
      get: () => 25000,
      set: async () => {
        setCalls += 1;
      },
    };

    const result = await syncUsdtRateTask({
      getConfigFn: async () => ({ rateSource: "FIXED", rateSpreadVnd: 0 }),
      getRateFn: async () => ({
        baseRate: 25000,
        spreadVnd: 0,
        effectiveRate: 25000,
        source: "FIXED",
        symbol: "USDT/VND",
        fetchedAt: "2026-12-28T02:55:00.000Z",
      }),
      configService: mockConfigService,
    });

    assert.equal(result.persisted, false);
    assert.equal(setCalls, 0);
    assert.equal(getLatestUsdtRateSnapshot()?.effectiveRate, 25000);
  });
});
