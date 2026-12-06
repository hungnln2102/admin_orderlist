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
