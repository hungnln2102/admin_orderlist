const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const Module = require("node:module");

require("module-alias/register");

test("binanceProviderSecret encrypts, decrypts, and masks credentials safely", () => {
  const originalPrimary = process.env.BINANCE_PROVIDER_ENCRYPTION_KEY;
  process.env.BINANCE_PROVIDER_ENCRYPTION_KEY = crypto.randomBytes(32).toString("base64");

  try {
    const secretPath = require.resolve("@/domains/finance/services/binanceProviderSecret");
    delete require.cache[secretPath];
    const {
      encryptCredential,
      decryptCredential,
      maskCredential,
    } = require(secretPath);

    const sampleKey = "vmPUZE6mv9SD5VNHk4HlWFsOr6aKE2zvsw0MuIgwCIPy6utIco14y7Ju91duEh8A";
    const cipher = encryptCredential(sampleKey);
    assert.ok(cipher.startsWith("v1:"));
    assert.ok(!cipher.includes(sampleKey));
    assert.equal(decryptCredential(cipher), sampleKey);
    assert.equal(maskCredential(sampleKey), "vmPU••••••Eh8A");
  } finally {
    if (originalPrimary === undefined) delete process.env.BINANCE_PROVIDER_ENCRYPTION_KEY;
    else process.env.BINANCE_PROVIDER_ENCRYPTION_KEY = originalPrimary;
  }
});

test("binanceProviderClient signs query string with standard Binance HMAC-SHA256", () => {
  const { signQueryString, buildSignedQuery } = require("@/domains/finance/services/binanceProviderClient");
  const secret = "NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j";
  const query = "symbol=LTCBTC&side=BUY&type=LIMIT&timeInForce=GTC&quantity=1&price=0.1&recvWindow=5000&timestamp=1499827319559";
  const expected = "c8db56825ae71d6d79447849e617115f4a920fa2acdcab2b053c4b2838bd6b71";
  assert.equal(signQueryString(query, secret), expected);

  const fullQuery = buildSignedQuery({ coin: "USDT", limit: 10 }, secret, 0);
  assert.ok(fullQuery.includes("coin=USDT"));
  assert.ok(fullQuery.includes("signature="));
});

test("binanceProviderRateService computes Binance P2P median + spread and falls back cleanly", async () => {
  const originalFetch = global.fetch;
  const originalLoad = Module._load;
  const ratePath = require.resolve("@/domains/finance/services/binanceProviderRateService");

  Module._load = (request, parent, isMain) => {
    if (request === "@/domains/system/services/systemConfigService") {
      return { get: () => "25500" };
    }
    return originalLoad(request, parent, isMain);
  };

  try {
    delete require.cache[ratePath];
    const { getOnlineUsdtRate, clearRateCache } = require(ratePath);
    clearRateCache();

    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        data: [
          { adv: { price: "25600" } },
          { adv: { price: "25620" } },
          { adv: { price: "25640" } },
        ],
      }),
    });

    const p2pRate = await getOnlineUsdtRate({
      rateSource: "BINANCE_P2P",
      rateSpreadVnd: 100,
      forceRefresh: true,
    });
    assert.equal(p2pRate.baseRate, 25620);
    assert.equal(p2pRate.effectiveRate, 25720);
    assert.equal(p2pRate.source, "BINANCE_P2P");

    clearRateCache();
    global.fetch = async () => {
      throw new Error("Network down");
    };
    const fallbackRate = await getOnlineUsdtRate({
      rateSource: "BINANCE_P2P",
      rateSpreadVnd: 50,
      forceRefresh: true,
    });
    assert.equal(fallbackRate.baseRate, 25500);
    assert.equal(fallbackRate.effectiveRate, 25550);
    assert.equal(fallbackRate.source, "FIXED_FALLBACK");
  } finally {
    global.fetch = originalFetch;
    Module._load = originalLoad;
    delete require.cache[ratePath];
  }
});

test("selectUniqueUsdtAmount avoids collisions across pending orders", () => {
  const { selectUniqueUsdtAmount } = require("@/domains/orders/services/orderUsdtQuoteService");
  const used = new Set(["10.0000", "10.0100"]);
  const next = selectUniqueUsdtAmount(250000, 25000, used);
  assert.equal(next, 10.02);
});

test("binanceDepositIngestionService handles inbound matching, outbound withdraw, and txId idempotency", async () => {
  const originalLoad = Module._load;
  const servicePath = require.resolve("@/domains/payments/services/binanceDepositIngestionService");

  const receipts = new Map();
  const allocations = [];
  const publishedEvents = [];
  const completedOrders = [];
  const walletCredits = [];
  const walletDebits = [];

  const mockOrder = {
    id: 77,
    id_order: "MAVL99881",
    status: "UNPAID",
    price: 380000,
    usdt_amount_usd: 14.93,
    usdt_exchange_rate: 25500,
  };
  const mockWallet = {
    id: 9,
    account_type: "usdt",
    account_number: "TWalletAddress123",
    bank_short_code: "TRX",
    is_active: true,
    is_default: true,
    is_deleted: false,
  };

  let nextReceiptId = 500;
  const makeQuery = (table) => {
    const state = { filters: {}, notFilters: {}, isNullCheck: false, limitCount: null };
    const builder = {
      where(k, v) {
        if (typeof k === "object") Object.assign(state.filters, k);
        else state.filters[k] = v;
        return builder;
      },
      whereIn() { return builder; },
      whereNotNull() { return builder; },
      whereRaw() { return builder; },
      modify() { return builder; },
      orderBy() { return builder; },
      forUpdate() { return builder; },
      async first() {
        if (table === "billing.payment_receipt") {
          const txKey = state.filters.sepay_transaction_id;
          if (txKey) return receipts.get(txKey) || undefined;
          return receipts.get(state.filters.id) || undefined;
        }
        return undefined;
      },
      async insert(row) {
        if (table === "billing.payment_receipt") {
          const id = ++nextReceiptId;
          const record = { id, ...row };
          receipts.set(row.sepay_transaction_id, record);
          receipts.set(id, record);
          return {
            returning: async () => [record],
          };
        }
        if (table === "billing.payment_receipt_allocations") {
          allocations.push(row);
        }
        return [];
      },
      update(patch) {
        if (table === "billing.payment_receipt") {
          const existing = receipts.get(state.filters.id);
          if (existing) Object.assign(existing, patch);
        }
        return Promise.resolve(1);
      },
      then(resolve) {
        if (table === "finance.financial_accounts") return resolve([mockWallet]);
        if (table === "business.order_list") return resolve([mockOrder]);
        return resolve([]);
      },
    };
    // Make insert().returning() work cleanly for payment_receipt
    const rawInsert = builder.insert;
    builder.insert = (row) => {
      if (table === "billing.payment_receipt") {
        const id = ++nextReceiptId;
        const record = { id, ...row };
        receipts.set(row.sepay_transaction_id, record);
        receipts.set(id, record);
        return { returning: async () => [record] };
      }
      return rawInsert(row);
    };
    return builder;
  };

  const mockTrx = (table) => makeQuery(table);

  Module._load = (request, parent, isMain) => {
    if (request === "@/db") {
      return {
        db: mockTrx,
        withTransaction: async (fn) => fn(mockTrx),
        TABLES: {
          PAYMENT_RECEIPT: "billing.payment_receipt",
          PAYMENT_RECEIPT_ALLOCATIONS: "billing.payment_receipt_allocations",
          ORDER_LIST: "business.order_list",
          FINANCIAL_ACCOUNTS: "finance.financial_accounts",
        },
        COLS: {
          PAYMENT_RECEIPT: {
            ID: "id",
            FINANCIAL_ACCOUNT_ID: "financial_account_id",
            PAYMENT_DATE: "payment_date",
            AMOUNT: "amount",
            UNALLOCATED_AMOUNT: "unallocated_amount",
            STATUS: "status",
            SENDER: "sender",
            RECEIVER: "receiver",
            GATEWAY: "gateway",
            REFERENCE_CODE: "reference_code",
            SEPAY_TRANSACTION_ID: "sepay_transaction_id",
            TRANSFER_TYPE: "transfer_type",
            NOTE: "note",
          },
          ORDER_LIST: {
            ID: "id",
            ID_ORDER: "id_order",
            STATUS: "status",
            PRICE: "price",
            PAYMENT_METHOD: "payment_method",
            USDT_AMOUNT_USD: "usdt_amount_usd",
            USDT_EXCHANGE_RATE: "usdt_exchange_rate",
          },
          FINANCIAL_ACCOUNTS: {
            ID: "id",
            ACCOUNT_TYPE: "account_type",
            ACCOUNT_NUMBER: "account_number",
            BANK_SHORT_CODE: "bank_short_code",
            BANK_DISPLAY_NAME: "bank_display_name",
            LABEL: "label",
            IS_ACTIVE: "is_active",
            IS_DEFAULT: "is_default",
            IS_DELETED: "is_deleted",
          },
        },
      };
    }
    if (request === "@/events") {
      return {
        EVENTS: {
          PAYMENT_RECEIPT_MUTATED: "PAYMENT_RECEIPT_MUTATED",
          WEBHOOK_MONEY_IN: "WEBHOOK_MONEY_IN",
          WEBHOOK_MONEY_OUT: "WEBHOOK_MONEY_OUT",
        },
        publishEventInTrx: async (_trx, ev) => publishedEvents.push(ev),
      };
    }
    if (request === "@/domains/orders/services/orderService") {
      return {
        processCompleteOrder: async (_trx, order, amount, opts) => {
          completedOrders.push({ order, amount, opts });
          return { updatedOrder: { ...order, status: "PAID" }, isRenewal: false };
        },
      };
    }
    if (request === "@/domains/wallets/services/walletService") {
      return {
        creditFinancialAccount: async (_trx, args) => {
          walletCredits.push(args);
          return { success: true };
        },
        debitFinancialAccount: async (_trx, args) => {
          walletDebits.push(args);
          return { success: true };
        },
      };
    }
    if (request === "@/utils/time") {
      return { getVietnamDateString: () => "2026-12-07" };
    }
    return originalLoad(request, parent, isMain);
  };

  try {
    delete require.cache[servicePath];
    const {
      recordBinanceDepositInTrx,
      recordBinanceWithdrawInTrx,
    } = require(servicePath);

    // 1. Inbound deposit matches order + credits wallet + emits WEBHOOK_MONEY_IN
    const dep = {
      id: "dep_1",
      txId: "0xabc123",
      amount: "14.93",
      coin: "USDT",
      network: "TRX",
      address: "TWalletAddress123",
      insertTime: Date.now(),
      status: 1,
    };
    const depRes = await recordBinanceDepositInTrx(mockTrx, dep, { effectiveRate: 25500 });
    assert.equal(depRes.skipped, false);
    assert.equal(depRes.matched, true);
    assert.equal(walletCredits.length, 1);
    assert.equal(walletCredits[0].amount, 14.93);
    assert.equal(allocations.length, 1);
    assert.equal(completedOrders.length, 1);
    assert.equal(completedOrders[0].order.id_order, "MAVL99881");
    assert.ok(publishedEvents.some((e) => e.eventName === "WEBHOOK_MONEY_IN" && e.payload.gateway === "binance_Provider"));

    // 2. Duplicate deposit txId is skipped idempotently
    const depDup = await recordBinanceDepositInTrx(mockTrx, dep, { effectiveRate: 25500 });
    assert.equal(depDup.skipped, true);
    assert.equal(depDup.reason, "duplicate");
    assert.equal(walletCredits.length, 1);

    // 3. Outbound withdraw debits amount + fee and emits WEBHOOK_MONEY_OUT
    const wd = {
      id: "wd_99",
      txId: "0xwd99",
      amount: "50",
      transactionFee: "1",
      coin: "USDT",
      network: "TRX",
      address: "TDestinationWallet",
      applyTime: "2026-12-07 23:00:00",
      status: 6,
    };
    const wdRes = await recordBinanceWithdrawInTrx(mockTrx, wd, { effectiveRate: 25500 });
    assert.equal(wdRes.skipped, false);
    assert.equal(wdRes.amountUsdt, 51);
    assert.equal(walletDebits.length, 1);
    assert.equal(walletDebits[0].amount, 51);
    assert.ok(publishedEvents.some((e) => e.eventName === "WEBHOOK_MONEY_OUT" && e.payload.gateway === "binance_Provider"));

    // 4. Duplicate withdraw is skipped
    const wdDup = await recordBinanceWithdrawInTrx(mockTrx, wd, { effectiveRate: 25500 });
    assert.equal(wdDup.skipped, true);
    assert.equal(wdDup.reason, "duplicate");
  } finally {
    Module._load = originalLoad;
    delete require.cache[servicePath];
  }
});
