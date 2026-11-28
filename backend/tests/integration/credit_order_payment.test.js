const test = require("node:test");
const assert = require("node:assert/strict");
require("module-alias/register");

const { db, TABLES, COLS } = require("@/db");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { payOrderWithCredit } = require("@/domains/orders/services/orderCreditService");

const { processPaymentWebhook } = require("@/domains/payments/services/webhookPaymentService");
const { TRANSFER_TYPE } = require("@/constants/receiptStatus");
const { randomBytes } = require("node:crypto");
const { getAvailableSuffix, applySuffixToPrice } = require("@/domains/payments/services/slotSuffixService");

const createdOrderIds = [];
const createdCreditIds = [];
const stamp = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

async function createOrder(price, fields = {}) {
  const [order] = await db(TABLES.ORDER_LIST)
    .insert({
      id_order: `MAV${randomBytes(5).toString("hex").toUpperCase()}`,
      customer: "QA Trust Flow",
      price,
      cost: 0,
      status: ORDER_STATUS.UNPAID,
      days: 30,
      expired_at: "2026-12-31",
      information_order: "Dữ liệu giả lập nghiệm thu Credit",
      ...fields,
    })
    .returning("*");
  createdOrderIds.push(order.id);
  return order;
}

async function createCredit(amount) {
  const [credit] = await db(TABLES.REFUND_CREDIT_NOTES)
    .insert({
      credit_code: `QA-CREDIT-${stamp()}`,
      customer_name: "QA Trust Flow",
      refund_amount: amount,
      available_amount: amount,
      status: "OPEN",
      source_kind: "QA_TEST",
    })
    .returning("*");
  createdCreditIds.push(credit.id);
  return credit;
}

test.after(async () => {
  await db(TABLES.REFUND_CREDIT_APPLICATIONS).whereIn("credit_note_id", createdCreditIds).del();
  await db(TABLES.REFUND_CREDIT_NOTES).whereIn("id", createdCreditIds).del();
  await db(TABLES.ORDER_LIST).whereIn("id", createdOrderIds).del();
  await db.destroy();
});

test("Credit đủ tiền chuyển đơn sang PAID và trừ đúng số dư", async () => {
  const order = await createOrder(100000);
  const credit = await createCredit(100000);
  const result = await payOrderWithCredit(order.id, credit.id);

  assert.equal(result.status, ORDER_STATUS.PAID);
  assert.equal(Number(result.credit_paid_amount), 100000);
  const storedCredit = await db(TABLES.REFUND_CREDIT_NOTES).where({ id: credit.id }).first();
  assert.equal(Number(storedCredit.available_amount), 0);
  assert.equal(storedCredit.status, "FULLY_APPLIED");
});

test("Credit thiếu tiền trừ phần có và trả QR phần còn thiếu", async () => {
  const order = await createOrder(100000);
  const credit = await createCredit(60000);
  const result = await payOrderWithCredit(order.id, credit.id);

  assert.equal(result.partial, true);
  assert.equal(result.status, ORDER_STATUS.UNPAID);
  assert.equal(Number(result.appliedAmount), 60000);
  assert.equal(Number(result.remainingAmount), 40000);
  assert.match(result.vietqr_url, /amount=40000/);

  const storedCredit = await db(TABLES.REFUND_CREDIT_NOTES).where({ id: credit.id }).first();
  assert.equal(Number(storedCredit.available_amount), 0);
  assert.equal(storedCredit.status, "FULLY_APPLIED");
});
async function checkCreditRemainder(scenario) {
  const transactionId = `QA-CREDIT-IN-${stamp()}`;
  let accountId, supplierId, orderId, receiptId;

  try {
    const [account] = await db(TABLES.SHOP_BANK_ACCOUNTS).insert({
      account_type: "bank",
      label: transactionId,
      account_number: transactionId,
      account_holder: "QA CREDIT",
      account_scope: "SHOP",
      bank_short_code: "MB",
      is_active: true,
      is_default: false,
      is_deleted: false,
      balance: 0,
    }).returning("*");
    accountId = account.id;
    const [supplier] = await db(TABLES.SUPPLIER).insert({
      supplier_name: transactionId,
      active_supply: true,
    }).returning("*");
    supplierId = supplier.id;

    const suffix = await getAvailableSuffix(db);
    assert(suffix > 0);
    const orderPrice = applySuffixToPrice(100_000, suffix);
    const order = await createOrder(orderPrice, { gross_selling_price: 100_000, cost: 70_000, supply_id: supplierId });
    orderId = order.id;
    const credit = await createCredit(60_000);
    const creditResult = await payOrderWithCredit(order.id, credit.id);
    const remaining = 40_000 + suffix;
    assert.equal(creditResult.remainingAmount, remaining);
    assert.equal(Number(new URL(creditResult.vietqr_url).searchParams.get("amount")), remaining);
    if (scenario === "collision") await createOrder(remaining);
    const transferAmount = scenario === "wrong amount" ? remaining - 1 : remaining;

    const payload = {
      transaction_id: transactionId,
      transferAmount,
      transferType: TRANSFER_TYPE.IN,
      content: "QA BANK TRANSFER",
      gateway: "MBBANK",
      accountNumber: account.account_number,
      transactionDate: new Date().toISOString(),
    };
    const result = await processPaymentWebhook(payload);
    receiptId = result.receiptId;
    assert.equal(result.success, true);
    assert(receiptId);

    const replay = await processPaymentWebhook(payload);
    assert.equal(replay.duplicate, true);
    const storedAccount = await db(TABLES.SHOP_BANK_ACCOUNTS).where({ id: accountId }).first();
    const storedCredit = await db(TABLES.REFUND_CREDIT_NOTES).where({ id: credit.id }).first();
    const storedOrder = await db(TABLES.ORDER_LIST).where({ id: order.id }).first();
    const receipt = await db(TABLES.PAYMENT_RECEIPT).where({ id: receiptId }).first();
    const allocations = await db(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).where({ receipt_id: receiptId });
    const costLogs = await db(TABLES.SUPPLIER_ORDER_COST_LOG).where({ order_list_id: order.id });
    assert.equal(Number(storedAccount.balance), transferAmount);
    assert.equal(Number(storedCredit.available_amount), 0);
    assert.equal(Number(storedOrder.credit_paid_amount), 60_000);
    if (scenario !== "match") {
      assert.equal(result.matched, false);
      assert.equal(receipt.status, "UNALLOCATED");
      assert.equal(storedOrder.status, ORDER_STATUS.UNPAID);
      assert.equal(allocations.length, 0);
      assert.equal(costLogs.length, 0);
      if (scenario === "collision") assert.equal(result.reason, "AMBIGUOUS_ORDER_AMOUNT");
      return;
    }

    assert.equal(result.matched, true);
    assert.equal(receipt.status, "FULLY_ALLOCATED");
    assert.equal(storedOrder.status, ORDER_STATUS.PAID);
    assert.equal(allocations.length, 1);
    assert.equal(allocations[0].target_code, order.id_order);
    assert.equal(Number(allocations[0].amount), remaining);
    assert.equal(costLogs.length, 1);
    assert.equal(Number(costLogs[0].import_cost), 70_000);
    const events = COLS.DOMAIN_EVENT_STORE;
    const paidEvents = await db(TABLES.DOMAIN_EVENT_STORE).where({
      [events.AGGREGATE_TYPE]: "ORDER",
      [events.AGGREGATE_ID]: String(order.id),
      [events.EVENT_NAME]: "ORDER_PAID",
    });
    assert.equal(paidEvents.length, 1);
    assert.equal(Number(paidEvents[0][events.PAYLOAD].amount), remaining);
    assert.equal(Number(paidEvents[0][events.PAYLOAD].revenueAmount), orderPrice);
  } finally {
    await db.transaction(async (trx) => {
      const events = COLS.DOMAIN_EVENT_STORE;
      const removeEvents = (type, id) => trx(TABLES.DOMAIN_EVENT_STORE)
        .where({ [events.AGGREGATE_TYPE]: type, [events.AGGREGATE_ID]: String(id) }).del();
      await trx(TABLES.DOMAIN_EVENT_STORE).where(events.IDEMPOTENCY_KEY, `webhook:${transactionId}`).del();
      if (receiptId) {
        await removeEvents("PAYMENT_RECEIPT", receiptId);
        await trx(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).where({ receipt_id: receiptId }).del();
      }
      if (accountId) {
        await removeEvents("FINANCIAL_ACCOUNT", accountId);
        await trx(TABLES.SHOP_BANK_ACCOUNT_LEDGER).where({ financial_account_id: accountId }).del();
      }
      if (receiptId) await trx(TABLES.PAYMENT_RECEIPT).where({ id: receiptId }).del();
      if (orderId) {
        await removeEvents("ORDER", orderId);
        await removeEvents("SUPPLIER", orderId);
        await trx(TABLES.SUPPLIER_ORDER_COST_LOG).where({ order_list_id: orderId }).del();
        await trx(TABLES.ORDER_LIST).where({ id: orderId }).update({ supply_id: null });
      }
      if (supplierId) await trx(TABLES.SUPPLIER).where({ id: supplierId }).del();
      if (accountId) await trx(TABLES.SHOP_BANK_ACCOUNTS).where({ id: accountId }).del();
    });
  }
}
test("Suffix-bearing credit remainder completes the order exactly once", () => checkCreditRemainder("match"));
test("Wrong credit remainder leaves the receipt unallocated", () => checkCreditRemainder("wrong amount"));
test("Credit remainder collision leaves the receipt unallocated", () => checkCreditRemainder("collision"));
