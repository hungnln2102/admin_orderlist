const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

require("module-alias/register");

test("monthly finance notification starts with profit reduced by all monthly obligations", async () => {
  const originalLoad = Module._load;
  const notifierPath = require.resolve("@/domains/notifications/telegram/dispatchers/financeNotifier");
  const messages = [];
  const deliveries = [];
  let topic = "7009";
  const filters = [];
  const query = {
    where: (column, value) => {
      filters.push([column, value]);
      return query;
    },
    sum: () => query,
    first: async () => ({ total_balance: 7251558 }),
  };

  Module._load = (request, parent, isMain) => {
    if (request === "@/db") return { db: () => query, TABLES: { SHOP_BANK_ACCOUNTS: "finance.financial_accounts" } };
    if (request === "@/domains/notifications/telegram/core/telegramClient") {
      return { enqueueMessage: (payload, options) => {
        messages.push(payload);
        deliveries.push(options);
      } };
    }
    if (request === "@/domains/system/services/systemConfigService") return { get: () => null };
    if (request === "@/domains/notifications/telegram/core/constants") {
      return { get TELEGRAM_FINANCE_TOPIC_ID() { return topic; }, TELEGRAM_CHAT_ID: "chat" };
    }
    if (request === "@/domains/finance/services/financeHubService") {
      return {
        getFinanceSummary: async () => ({
          breakEven: {
            shopRevenue: 0,
            shopCogs: 0,
            shopRefunds: 0,
            shopGrossProfit: 0,
            netProfit: -15000000,
            totalOperationalExpenses: 0,
            activeFixedCostsTotal: 5000000,
            monthlyDebtBurden: 10000000,
            breakEvenTarget: 15000000,
          },
        }),
      };
    }
    return originalLoad(request, parent, isMain);
  };

  try {
    delete require.cache[notifierPath];
    const { notifyFinanceMonthlyDelta, notifyWebhookTransfer } = require(notifierPath);
    await notifyFinanceMonthlyDelta({
      monthKey: "2026-12",
      bankBalanceDelta: 300003,
      context: "month opening",
    });

    assert.equal(messages.length, 1);
    const message = messages[0].text;
    assert.ok(message.includes("-15.000.000"));
    assert.ok(message.includes("5.000.000"));
    assert.ok(message.includes("10.000.000"));
    assert.ok(message.includes("15.000.000"));
    assert.ok(message.includes("6.951.555 --> 7.251.558 (+300.003)"));
    assert.deepEqual(filters, [
      ["account_type", "bank"],
      ["account_scope", "SHOP"],
      ["is_deleted", false],
    ]);

    const transfer = {
      id: "tx-1",
      amount: 850000,
      transferType: "in",
      gateway: "MBBank",
      accountNumber: "0378304963",
      content: "A < B & C",
      referenceCode: "MB-1",
      transactionDate: "2026-12-07 10:28:51",
      payment: { receiptId: 42, matched: false },
    };
    notifyWebhookTransfer(transfer, "WEBHOOK_MONEY_IN");
    assert.equal(messages[1].message_thread_id, "7009");
    assert.match(messages[1].text, /TIỀN VÀO CHƯA PHÂN BỔ/);
    assert.match(messages[1].text, /850\.000 đồng/);
    assert.match(messages[1].text, /0378304963/);
    assert.match(messages[1].text, /A &lt; B &amp; C/);
    assert.match(messages[1].text, /07\/12\/2026 · 10:28:51/);

    topic = "7010";
    notifyWebhookTransfer(transfer, "WEBHOOK_MONEY_IN");
    assert.equal(messages[2].message_thread_id, "7010");
    assert.equal(deliveries[1].idempotencyKey, deliveries[2].idempotencyKey);

    const paid = { ...transfer, payment: { receiptId: 43, matched: true, id_order: "ORDER-1" } };
    notifyWebhookTransfer(paid, "WEBHOOK_MONEY_IN");
    assert.match(messages[3].text, /Đơn hàng <code>ORDER-1<\/code>/);
    assert.doesNotMatch(messages[3].text, /Chưa tìm thấy/);

    const outgoing = { ...transfer, transferType: "out", transactionDate: "2026-12-07T03:28:51Z" };
    notifyWebhookTransfer(outgoing, "WEBHOOK_MONEY_OUT");
    assert.match(messages[4].text, /BIẾN ĐỘNG TIỀN RA/);
    assert.match(messages[4].text, /Biên lai chờ gán/);
    assert.match(messages[4].text, /07\/12\/2026 · 10:28:51/);
    notifyWebhookTransfer({ ...outgoing, payment: paid.payment }, "WEBHOOK_MONEY_OUT");
    assert.doesNotMatch(messages[5].text, /Biên lai chờ gán|Đơn hàng/);
  } finally {
    Module._load = originalLoad;
    delete require.cache[notifierPath];
  }
});

test("notifyWebhookTransfer resolves unredacted account number from receipt when payload is [REDACTED] and falls back to accountMask", async () => {
  const originalLoad = Module._load;
  const notifierPath = require.resolve("@/domains/notifications/telegram/dispatchers/financeNotifier");
  const messages = [];
  let dbReceiptRow = {
    account_number: null,
    sender: "0378304963",
    receiver: null,
    transfer_type: "in",
  };

  const makeReceiptQuery = () => ({
    leftJoin: () => makeReceiptQuery(),
    where: () => makeReceiptQuery(),
    first: async () => dbReceiptRow,
  });

  Module._load = (request, parent, isMain) => {
    if (request === "@/db") {
      return {
        db: () => makeReceiptQuery(),
        TABLES: {
          SHOP_BANK_ACCOUNTS: "finance.financial_accounts",
          PAYMENT_RECEIPT: "billing.payment_receipt",
          FINANCIAL_ACCOUNTS: "finance.financial_accounts",
        },
        COLS: {
          PAYMENT_RECEIPT: {
            ID: "id",
            FINANCIAL_ACCOUNT_ID: "financial_account_id",
            SENDER: "sender",
            RECEIVER: "receiver",
            TRANSFER_TYPE: "transfer_type",
          },
          FINANCIAL_ACCOUNTS: {
            ID: "id",
            ACCOUNT_NUMBER: "account_number",
          },
        },
      };
    }
    if (request === "@/domains/notifications/telegram/core/telegramClient") {
      return {
        enqueueMessage: (payload, options) => {
          messages.push({ payload, options });
          return true;
        },
      };
    }
    if (request === "@/domains/system/services/systemConfigService") return { get: () => null };
    if (request === "@/domains/notifications/telegram/core/constants") {
      return { get TELEGRAM_FINANCE_TOPIC_ID() { return "33"; }, TELEGRAM_CHAT_ID: "chat" };
    }
    return originalLoad(request, parent, isMain);
  };

  try {
    delete require.cache[notifierPath];
    const { notifyWebhookTransfer } = require(notifierPath);

    await notifyWebhookTransfer({
      id: "105515785",
      amount: 900003,
      transferType: "in",
      gateway: "MBBank",
      accountNumber: "[REDACTED]",
      content: "NGUYEN NGOC QUAN CHUYEN KHOAN",
      referenceCode: "FT26341139257908",
      transactionDate: "2026-12-07 08:39:13",
      payment: { receiptId: 226, matched: true, id_order: "MAVL1HLJD" },
    }, "WEBHOOK_MONEY_IN");

    assert.equal(messages.length, 1);
    assert.equal(messages[0].payload.message_thread_id, "33");
    assert.match(messages[0].payload.text, /MBBank · <code>0378304963<\/code>/);
    assert.doesNotMatch(messages[0].payload.text, /\[REDACTED\]/);

    dbReceiptRow = {
      account_number: null,
      sender: "VPBank",
      receiver: null,
      transfer_type: "out",
    };
    await notifyWebhookTransfer({
      id: "vp-1",
      amount: 35000,
      transferType: "out",
      gateway: "VPBank",
      accountNumber: "[REDACTED]",
      accountMask: "03****63",
      content: "NGO LE NGOC HUNG chuyen tien",
      referenceCode: "VPB-1",
      transactionDate: "2026-12-07T05:17:21.870Z",
      payment: { receiptId: 227, matched: false },
    }, "WEBHOOK_MONEY_OUT");

    assert.equal(messages.length, 2);
    assert.match(messages[1].payload.text, /VPBank · <code>03\*\*\*\*63<\/code>/);
    assert.doesNotMatch(messages[1].payload.text, /\[REDACTED\]/);
  } finally {
    Module._load = originalLoad;
    delete require.cache[notifierPath];
  }
});

test("recordVpbankNotificationReceiptInTrx emits WEBHOOK_MONEY_IN/OUT once for new receipts and skips duplicates", async () => {
  const originalLoad = Module._load;
  const servicePath = require.resolve("@/domains/payments/services/vpbankNotificationReceiptService");
  const publishedEvents = [];
  let existingRow = null;
  let nextReceiptId = 301;

  const makeTrx = () => {
    const chain = {
      where: () => chain,
      limit: async () => (existingRow ? [existingRow] : []),
      insert: (row) => ({
        returning: async () => [{ id: nextReceiptId++, ...row }],
      }),
    };
    return chain;
  };

  Module._load = (request, parent, isMain) => {
    if (request === "@/db") {
      return require("@/db/tables");
    }
    if (request === "@/events") {
      return {
        EVENTS: {
          PAYMENT_RECEIPT_MUTATED: "PAYMENT_RECEIPT_MUTATED",
          WEBHOOK_MONEY_IN: "WEBHOOK_MONEY_IN",
          WEBHOOK_MONEY_OUT: "WEBHOOK_MONEY_OUT",
        },
        publishEventInTrx: async (_trx, event) => {
          publishedEvents.push(event);
        },
      };
    }
    return originalLoad(request, parent, isMain);
  };

  try {
    delete require.cache[servicePath];
    const { recordVpbankNotificationReceiptInTrx } = require(servicePath);
    const account = { id: 1004, account_number: "0378304963" };
    const notification = {
      direction: "OUTFLOW",
      amount: 35000,
      accountMask: "03****63",
      content: "NGO LE NGOC HUNG chuyen tien",
      bankReference: null,
      businessKey: "VPBANK_APP:abc123",
      occurredAt: new Date("2026-12-07T05:17:21.870Z"),
    };

    const receiptId = await recordVpbankNotificationReceiptInTrx(makeTrx, account, notification);
    assert.equal(receiptId, 301);
    assert.equal(publishedEvents.length, 2);
    assert.equal(publishedEvents[1].eventName, "WEBHOOK_MONEY_OUT");
    assert.equal(publishedEvents[1].payload.gateway, "VPBank");
    assert.equal(publishedEvents[1].payload.accountMask, "03****63");
    assert.equal(publishedEvents[1].payload.payment.receiptId, 301);
    assert.equal(publishedEvents[1].payload.payment.matched, false);

    existingRow = { id: 301 };
    const dupId = await recordVpbankNotificationReceiptInTrx(makeTrx, account, notification);
    assert.equal(dupId, 301);
    assert.equal(publishedEvents.length, 2);
  } finally {
    Module._load = originalLoad;
    delete require.cache[servicePath];
  }
});
