const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

require("module-alias/register");

test("monthly finance notification starts with profit reduced by all monthly obligations", async () => {
  const originalLoad = Module._load;
  const notifierPath = require.resolve("@/domains/notifications/telegram/dispatchers/financeNotifier");
  const messages = [];
  const deliveries = [];
  const savingGoals = { currentFund: 10000000, activeGoals: [] };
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
            shopGrossProfit: -225153,
            netProfit: -15000000,
            totalOperationalExpenses: 225153,
            activeFixedCostsTotal: 5000000,
            monthlyDebtBurden: 10000000,
            breakEvenTarget: 15000000,
            paidMonthlyObligationsTotal: 4000000,
          },
          netWorth: {
            breakdown: {
              personalCashBankTotal: 20000000,
              personalSavingsTotal: 25000000,
              personalInvestmentsTotal: 5000000,
            },
          },
          savingGoals,
        }),
      };
    }
    if (request === "@/domains/invoices/services/invoiceService") {
      return {
        getUnlistedReceiptsSummary: async () => ({ totalAmount: 190000, count: 1 }),
      };
    }
    return originalLoad(request, parent, isMain);
  };

  try {
    delete require.cache[notifierPath];
    const { notifyFinanceMonthlyDelta, notifyWebhookTransfer, scheduleMonthlyFinanceDeltaInTrx } = require(notifierPath);
    await notifyFinanceMonthlyDelta({
      monthKey: "2026-12",
      bankBalanceDelta: 300003,
      operationalExpensesDelta: 190000,
      unlistedAmountDelta: 190000,
      unlistedCountDelta: 1,
      context: "month opening",
    });

    assert.equal(messages.length, 1);
    const message = messages[0].text;
    assert.doesNotMatch(message, /Tiền thuế/);
    assert.match(message, /<b>📊 BIẾN ĐỘNG THÁNG 2026-12<\/b>/);
    assert.ok(message.includes("<blockquote><b>KINH DOANH &amp; NGHĨA VỤ</b>"));
    assert.ok(message.includes("<blockquote><b>TÀI SẢN &amp; QUỸ</b>"));
    assert.ok(message.includes("<blockquote><b>BIÊN LAI CHỜ GÁN</b>"));
    assert.ok(message.includes("-15.000.000"));
    assert.ok(message.includes("▸ Nghĩa vụ: <b>4.000.000 / 15.000.000</b> (26,7%)"));
    assert.ok(message.includes("<i>Cố định 5.000.000 + Nợ 10.000.000</i>"));
    assert.ok(message.includes("▸ Nhập: <b>0</b> · Hoàn: <b>0</b>"));
    assert.ok(message.includes("🔸 <b>Vận hành</b>: 35.153 → <b>225.153</b> (<code>+190.000</code>)"));
    assert.ok(message.includes("▸ Ngoài luồng: <b>0</b>"));
    assert.ok(message.includes("🔸 <b>Bank shop</b>: 6.951.555 → <b>7.251.558</b> (<code>+300.003</code>)"));
    assert.ok(message.includes("▸ Tài sản cá nhân: <b>50.000.000</b>"));
    assert.ok(message.includes("▸ Quỹ cá nhân: <b>10.000.000</b> (Chưa có mục tiêu)"));
    assert.ok(message.includes("🔸 <b>Chưa liệt kê</b>: 0 → <b>190.000</b> (<code>+190.000</code>)"));
    assert.ok(message.includes("🔸 <b>Số biên lai</b>: 0 → <b>1</b> (<code>+1</code>)"));
    assert.ok(message.includes("📌 <code>month opening</code>"));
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
    await notifyWebhookTransfer(transfer, "WEBHOOK_MONEY_IN");
    assert.equal(messages[1].message_thread_id, "7009");
    assert.match(messages[1].text, /BIẾN ĐỘNG THÁNG/);
    assert.match(messages[1].text, /Webhook tiền vào #42 \(MBBank · 0378304963\)/);
    assert.match(messages[1].text, /\+850\.000/);

    topic = "7010";
    await notifyWebhookTransfer(transfer, "WEBHOOK_MONEY_IN");
    assert.equal(messages[2].message_thread_id, "7010");
    assert.equal(deliveries[1].idempotencyKey, deliveries[2].idempotencyKey);

    const paid = {
      ...transfer,
      payment: { receiptId: 43, matched: true, id_order: "ORDER-1" },
      financeDelta: { monthKey: "2026-12", revenueDelta: 850000, bankBalanceDelta: 850000 },
    };
    await notifyWebhookTransfer(paid, "WEBHOOK_MONEY_IN");
    assert.match(messages[3].text, /Đơn ORDER-1/);

    const outgoing = { ...transfer, transferType: "out", transactionDate: "2026-12-07T03:28:51Z" };
    await notifyWebhookTransfer(outgoing, "WEBHOOK_MONEY_OUT");
    assert.match(messages[4].text, /Webhook tiền ra #42/);

    // Verify scheduleMonthlyFinanceDeltaInTrx accumulates deltas and fires once on afterCommit
    const callbacks = [];
    const mockTrx = { afterCommit: (fn) => callbacks.push(fn) };
    scheduleMonthlyFinanceDeltaInTrx(mockTrx, { monthKey: "2026-12", personalFundDelta: 500000, context: "Nạp quỹ #1" });
    scheduleMonthlyFinanceDeltaInTrx(mockTrx, { monthKey: "2026-12", personalAssetsDelta: -500000, context: "Trừ bank cá nhân #2" });
    assert.equal(callbacks.length, 1);
    await callbacks[0]();
    assert.equal(messages.length, 6);
    assert.ok(messages[5].text.includes("<code>+500.000</code>"));
    assert.ok(messages[5].text.includes("<code>-500.000</code>"));

    savingGoals.currentFund = 0;
    savingGoals.activeGoals = [{ name: "MT03", targetAmount: 80000000, isNextFocus: true }];
    await notifyFinanceMonthlyDelta({ monthKey: "2026-12" });
    assert.ok(messages.at(-1).text.includes("▸ Quỹ cá nhân: <b>0 / 80.000.000</b> (0%)"));

    savingGoals.currentFund = 500000;
    savingGoals.activeGoals = [
      { name: "Reached", targetAmount: 20000000, isReached: true },
      { name: "MT <03> & mục tiêu", targetAmount: 80000000, isNextFocus: true },
    ];
    await notifyFinanceMonthlyDelta({ monthKey: "2026-12", personalFundDelta: 500000 });
    assert.ok(messages.at(-1).text.includes("🔸 <b>Quỹ cá nhân</b>: 0 / 100.000.000 → <b>500.000 / 100.000.000</b> (<code>+500.000</code>) · 0,5%"));
    assert.ok(!messages.at(-1).text.includes("MT &lt;03&gt;"));
    await notifyFinanceMonthlyDelta({ monthKey: "2026-12", personalFundDelta: -250000 });
    assert.ok(messages.at(-1).text.includes("750.000 / 100.000.000 → <b>500.000 / 100.000.000</b> (<code>-250.000</code>) · 0,5%"));

    savingGoals.currentFund = 25000000;
    savingGoals.completedGoals = [{ name: "Completed", targetAmount: 900000000 }];
    await notifyFinanceMonthlyDelta({ monthKey: "2026-12" });
    assert.ok(messages.at(-1).text.includes("▸ Quỹ cá nhân: <b>25.000.000 / 100.000.000</b> (25%)"));
    savingGoals.currentFund = 1234567;
    await notifyFinanceMonthlyDelta({ monthKey: "2026-12" });
    assert.ok(messages.at(-1).text.includes("(1,23%)"));
    savingGoals.currentFund = 500000;

    savingGoals.activeGoals = [{ name: "Reached", targetAmount: 100000, isReached: true }];
    await notifyFinanceMonthlyDelta({ monthKey: "2026-12" });
    assert.ok(messages.at(-1).text.includes("▸ Quỹ cá nhân: <b>500.000 / 100.000</b> (500%)"));
    savingGoals.activeGoals = [];
    await notifyFinanceMonthlyDelta({ monthKey: "2026-12" });
    assert.ok(messages.at(-1).text.includes("▸ Quỹ cá nhân: <b>500.000</b> (Chưa có mục tiêu)"));
    savingGoals.activeGoals = [{ name: "Zero", targetAmount: 0 }];
    await notifyFinanceMonthlyDelta({ monthKey: "2026-12" });
    assert.ok(messages.at(-1).text.includes("▸ Quỹ cá nhân: <b>500.000</b> (Chưa có mục tiêu)"));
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
    sum: () => makeReceiptQuery(),
    first: async () => ({ ...dbReceiptRow, total_balance: 0 }),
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
    if (request === "@/domains/finance/services/financeHubService") {
      return {
        getFinanceSummary: async () => ({
          breakEven: {
            shopRevenue: 0,
            shopCogs: 0,
            shopRefunds: 0,
            shopGrossProfit: 0,
            netProfit: 0,
            totalOperationalExpenses: 0,
            activeFixedCostsTotal: 0,
            monthlyDebtBurden: 0,
            breakEvenTarget: 0,
            paidMonthlyObligationsTotal: 0,
          },
          netWorth: { breakdown: {} },
          savingGoals: { currentFund: 0 },
        }),
      };
    }
    if (request === "@/domains/invoices/services/invoiceService") {
      return {
        getUnlistedReceiptsSummary: async () => ({ totalAmount: 0, count: 0 }),
      };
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
    assert.match(messages[0].payload.text, /MBBank · 0378304963/);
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
    assert.match(messages[1].payload.text, /VPBank · 03\*\*\*\*63/);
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
    const account = { id: 1004, account_number: "0378304963", account_scope: "SHOP" };
    const notification = {
      direction: "OUTFLOW",
      amount: 35000,
      accountMask: "03****63",
      content: "NGO LE NGOC HUNG chuyen tien",
      bankReference: null,
      businessKey: "VPBANK_APP:abc123",
      occurredAt: new Date("2026-12-07T05:17:21.870Z"),
    };

    await assert.rejects(
      recordVpbankNotificationReceiptInTrx(makeTrx, { ...account, account_scope: "PERSONAL" }, notification),
      /requires a SHOP account/
    );
    assert.equal(publishedEvents.length, 0);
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
