const { createTermFixture, deleteProductTerms } = require("../helpers/catalogTermFixture");
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
require("module-alias/register");

const { TEST_DATABASE_URL, DATABASE_URL } = process.env;
if (!TEST_DATABASE_URL || DATABASE_URL !== TEST_DATABASE_URL ||
    !new URL(TEST_DATABASE_URL).pathname.toLowerCase().includes("test")) {
  throw new Error("Requires an isolated test database via tests/run-integration.js");
}

const { db, TABLES, COLS, withTransaction } = require("@/db");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { EVENTS } = require("@/events");
const notifier = require("@/domains/notifications/telegram/dispatchers/financeNotifier");
// Exercise the real outbox but never send Telegram messages from tests.
const notifications = test.mock.method(notifier, "scheduleMonthlyFinanceDeltaInTrx", () => {});
test.mock.method(require("@/domains/finance/services/binanceProviderConfigService"), "getRawConfig", async () => ({}));
test.mock.method(require("@/domains/finance/services/binanceProviderRateService"), "getOnlineUsdtRate", async () => ({ effectiveRate: 25000 }));
const { generateOrderUsdtQuote } = require("@/domains/orders/services/orderUsdtQuoteService");
const invoices = require("@/domains/invoices/services/invoiceService");
const { getOrderById, getOrders, attachVietQrToOrder, attachBatchSupplierAndQrInfo } = require("@/domains/orders/services/orderQueryService");
const { payOrderWithCredit } = require("@/domains/orders/services/orderCreditService");
const { updateOrder, deleteOrder } = require("@/domains/orders/services/orderService");
const { processInboundReceiptInTrx } = require("@/domains/payments/services/webhookInboundOrderService");

test.after(() => db.destroy());

function events(type, ids, connection = db) {
  const e = COLS.DOMAIN_EVENT_STORE;
  return connection(TABLES.DOMAIN_EVENT_STORE)
    .where(e.AGGREGATE_TYPE, type)
    .whereIn(e.AGGREGATE_ID, ids.map(String));
}

async function fixture(t, fields = {}) {
  const code = "MAVL" + randomBytes(5).toString("hex").toUpperCase();
  const [order] = await db(TABLES.ORDER_LIST).insert({
    id_order: code, customer: "QA receipt cycle", price: 900002, gross_selling_price: 900000,
    status: ORDER_STATUS.UNPAID, cost: 0, days: 365, expired_at: "2027-12-15", ...fields,
  }).returning("*");
  const receiptIds = [];
  const creditIds = [];
  const accountIds = [];
  const batchIds = [];
  const stored = () => db(TABLES.ORDER_LIST).where({ id: order.id });
  t.after(() => db.transaction(async (trx) => {
    await events("ORDER", [order.id], trx).del();
    await events("PAYMENT_RECEIPT", receiptIds, trx).del();
    await events("BATCH_PAYMENT_REQUEST", batchIds, trx).del();
    await trx(TABLES.BATCH_PAYMENT_REQUESTS).whereIn("id", batchIds).del();
    await trx(TABLES.REFUND_CREDIT_APPLICATIONS).whereIn("credit_note_id", creditIds).del();
    await trx(TABLES.REFUND_CREDIT_NOTES).whereIn("id", creditIds).del();
    await trx(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).whereIn("receipt_id", receiptIds).del();
    await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).whereIn("financial_account_id", accountIds).del();
    await trx(TABLES.PAYMENT_RECEIPT).whereIn("id", receiptIds).del();
    await trx(TABLES.FINANCIAL_ACCOUNTS).whereIn("id", accountIds).del();
    await trx(TABLES.ORDER_LIST).where({ id: order.id }).del();
  }));
  return {
    code, order, receiptIds, stored, batchIds,
    async account() {
      const label = code + "-" + accountIds.length;
      const [account] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
        account_type: "bank", label, account_number: label, account_holder: "QA",
        account_scope: "SHOP", bank_short_code: "MB", is_active: true, is_deleted: false,
        balance: 1000, is_default: false,
      }).returning("*");
      accountIds.push(account.id);
      return account;
    },
    detail: () => getOrderById(order.id),
    match: () => invoices.getMatchableOrders({ q: code, limit: 1 }),
    paidEvents: () => events("ORDER", [order.id]).where({ event_name: EVENTS.ORDER_PAID }),
    allocations: () => db(TABLES.PAYMENT_RECEIPT_ALLOCATIONS)
      .where({ target_code: code, allocation_type: "ORDER" }).orderBy("id"),
    allocate: (id, amount) => invoices.allocateReceipt(id, { allocation_type: "ORDER", target_code: code, amount }),
    async receipt(amount) {
      const [row] = await db(TABLES.PAYMENT_RECEIPT).insert({
        payment_date: "2026-12-16", transfer_type: "in", amount,
        unallocated_amount: amount, status: "UNALLOCATED",
      }).returning("id");
      receiptIds.push(row.id);
      return row.id;
    },
    async credit(amount) {
      const [row] = await db(TABLES.REFUND_CREDIT_NOTES).insert({
        credit_code: "QA-" + code, customer_name: order.customer, refund_amount: amount,
        available_amount: amount, status: "OPEN", source_kind: "QA_TEST",
      }).returning("id");
      creditIds.push(row.id);
      return row.id;
    },
  };
}

test("450.000 + 450.002: partial stays matchable, settlement and retries only post once", async (t) => {
  const f = await fixture(t);
  const first = await f.receipt(450000);
  const second = await f.receipt(500000);
  await assert.rejects(f.allocate(first, 450001), /số dư/);
  await f.allocate(first, 450000);
  assert.equal((await f.stored().first()).status, ORDER_STATUS.UNPAID);
  assert.equal((await f.paidEvents()).length, 0);
  const [match] = await f.match();
  const list = await getOrders({ tab: "active", search: f.code, includeStats: false });
  for (const row of [match, await f.detail(), list.data[0]]) {
    assert.equal(row.paid_amount, 450000);
    assert.equal(row.remaining_amount, 450002);
    assert.equal(row.base_remaining_amount, 450000);
    assert.equal(row.has_partial_payment, true);
  }
  assert.equal((await f.allocate(first, 450000)).alreadyProcessed, true);
  await assert.rejects(f.allocate(first, 400000), /dữ liệu khác/);
  await assert.rejects(f.allocate(second, 450003), /còn thiếu/);
  assert.equal((await f.allocations()).length, 1);
  const result = await f.allocate(second, 450002);
  assert.equal(result.unallocated_amount, 49998);
  assert.equal(result.status, "PARTIALLY_ALLOCATED");
  assert.equal((await f.allocate(second, 450002)).alreadyProcessed, true);
  assert.equal((await f.allocate(first, 450000)).remaining_amount, 0);
  assert.equal((await f.stored().first()).status, ORDER_STATUS.PAID);
  assert.deepEqual(await f.match(), []);
  assert.deepEqual((await f.allocations()).map((row) => Number(row.amount)), [450000, 450002]);
  const paid = await f.paidEvents();
  assert.equal(paid.length, 1);
  assert.equal(Number(paid[0].payload.amount), 900002);
  assert.equal(Number(paid[0].payload.unlistedAmountDelta), -450002);
  assert.equal((await events("PAYMENT_RECEIPT", f.receiptIds)
    .where({ event_name: EVENTS.PAYMENT_RECEIPT_MUTATED })).length, 2);
});

test("a legacy paid order without a cycle keeps its payment display and remains searchable after expiry", async (t) => {
  const f = await fixture(t, { status: ORDER_STATUS.PAID, was_paid: true });
  const legacy = await f.detail();
  assert.equal(legacy.remaining_amount ?? 0, 0);
  assert.equal(legacy.webhook_amount, 900002);
  assert.equal(legacy.paid_amount, undefined);
  assert.deepEqual(await f.match(), []);
  await f.stored().update({ status: ORDER_STATUS.EXPIRED });
  const expired = await getOrders({ tab: "expired", search: f.code, includeStats: false });
  assert.equal(expired.data[0].id_order, f.code);
  assert.equal(expired.data[0].order_kind, "sales");
});

test("450.000 twice waives only the actual slot suffix and records no fictitious cash", async (t) => {
  const f = await fixture(t);
  await f.allocate(await f.receipt(450000), 450000);
  await f.allocate(await f.receipt(450000), 450000);
  const detail = await f.detail();
  assert.equal(detail.status, ORDER_STATUS.PAID);
  assert.equal(detail.paid_amount, 900000);
  assert.equal(detail.remaining_amount, 0);
  assert.equal(detail.suffix_waived_amount, 2);
  assert.equal((await f.allocations()).reduce((sum, row) => sum + Number(row.amount), 0), 900000);
  assert.equal(Number((await f.paidEvents())[0].payload.amount), 900000);
});

test("a two-dong shortfall without a slot suffix is still due", async (t) => {
  const f = await fixture(t, { gross_selling_price: 900002 });
  await f.allocate(await f.receipt(900000), 900000);
  assert.equal((await f.detail()).remaining_amount, 2);
  assert.equal((await f.paidEvents()).length, 0);
  await f.allocate(await f.receipt(2), 2);
  assert.equal((await f.paidEvents()).length, 1);
});

test("renewal excludes the previous cycle and extends the subscription once", async (t) => {
  const f = await fixture(t);
  const old = await f.receipt(900002);
  await f.allocate(old, 900002);
  await f.stored().update({ status: ORDER_STATUS.RENEW_REQUIRED });
  assert.equal((await f.match())[0].paid_amount, 0);
  assert.equal((await f.allocate(old, 900002)).alreadyProcessed, true);
  await f.allocate(await f.receipt(200000), 200000);
  assert.equal((await f.detail()).remaining_amount, 700002);
  assert.equal((await f.stored().first()).expired_at, f.order.expired_at);
  await f.allocate(await f.receipt(700002), 700002);
  const renewed = await f.stored().first();
  assert.equal(renewed.expired_at, "2028-12-15");
  assert.equal(Number(renewed.price), 900002);
  assert.equal((await f.paidEvents()).length, 2);
  assert.equal((await events("ORDER", [f.order.id]).where({ event_name: EVENTS.ORDER_RENEWED })).length, 1);
});

test("credit is applied once, and a batch cannot overwrite a partial settlement", async (t) => {
  const f = await fixture(t);
  const creditId = await f.credit(100000);
  await payOrderWithCredit(f.order.id, creditId);
  await f.allocate(await f.receipt(400000), 400000);
  assert.equal((await f.match())[0].remaining_amount, 400002);
  await assert.rejects(invoices.completeBatchPayment({ orderCodes: [f.code] }), /một phần/);
  assert.equal((await f.paidEvents()).length, 0);
  await f.allocate(await f.receipt(400002), 400002);
  assert.equal((await f.detail()).paid_amount, 900002);
  assert.equal((await db(TABLES.REFUND_CREDIT_APPLICATIONS).where({ credit_note_id: creditId })).length, 1);
  const paid = await f.paidEvents();
  assert.equal(paid.length, 1);
  assert.equal(Number(paid[0].payload.amount), 800002);
  assert.equal(Number(paid[0].payload.revenueAmount), 900002);
  await f.stored().update({ status: ORDER_STATUS.RENEW_REQUIRED });
  assert.equal((await f.match())[0].paid_amount, 0);
  await f.allocate(await f.receipt(450000), 450000);
  assert.equal((await f.detail()).remaining_amount, 450002);
  await f.allocate(await f.receipt(450002), 450002);
  assert.equal((await f.paidEvents()).length, 2);
  assert.equal(Number((await f.stored().first()).credit_paid_amount), 0);
});

async function incoming(f, account, amount, noteContent) {
  const receiptId = await f.receipt(amount);
  const [receipt] = await db(TABLES.PAYMENT_RECEIPT).where({ id: receiptId })
    .update({ financial_account_id: account.id }).returning("*");
  return withTransaction((trx) => processInboundReceiptInTrx({
    trx, receipt, receiptId, transferAmount: amount, gateway: "MBBANK", noteContent,
    payload: { accountNumber: account.account_number }, bankTransactionId: "QA-" + f.code + "-" + receiptId,
  }));
}

test("an incoming bank payment for a partial order stays unallocated until matched, without a second deposit", async (t) => {
  const f = await fixture(t);
  await f.allocate(await f.receipt(450000), 450000);
  const account = await f.account();
  const result = await incoming(f, account, 450002, f.code);
  const { receiptId } = result;
  assert.equal(result.matched, false);
  assert.equal(result.reason, "PARTIAL_ORDER_PAYMENT");
  assert.equal((await db(TABLES.PAYMENT_RECEIPT).where({ id: receiptId }).first()).status, "UNALLOCATED");
  const bank = () => db(TABLES.FINANCIAL_ACCOUNTS).where({ id: account.id }).first();
  const ledger = () => db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where({ financial_account_id: account.id });
  const before = await ledger();
  assert.equal(before.length, 1);
  assert.equal(Number((await bank()).balance), 451002);
  await f.allocate(receiptId, 450002);
  assert.equal((await f.stored().first()).status, ORDER_STATUS.PAID);
  assert.equal(Number((await bank()).balance), 451002);
  assert.deepEqual(await ledger(), before);
});

test("partial QR uses the outstanding amount, order code and shop bank on list, detail and edit", async (t) => {
  const f = await fixture(t);
  await f.account();
  await f.allocate(await f.receipt(450000), 450000);
  const listed = await getOrders({ tab: "active", search: f.code, includeStats: false });
  const detail = await f.detail();
  const edited = await updateOrder(f.order.id, { note: "QA partial receipt" });
  const bank = await db(TABLES.FINANCIAL_ACCOUNTS).where({
    account_number: detail.bank_info.account_number, account_type: "bank",
    account_scope: "SHOP", is_active: true, is_deleted: false,
  }).first();
  assert.ok(bank);
  for (const row of [listed.data[0], detail, edited]) {
    const qr = new URL(row.vietqr_url);
    assert.equal(qr.searchParams.get("amount"), "450002");
    assert.equal(qr.searchParams.get("addInfo"), f.code);
    assert.equal(row.bank_info.type, "shop");
    assert.equal(row.bank_info.account_number, bank.account_number);
    assert.ok(qr.pathname.includes("/" + (bank.bank_bin || bank.bank_short_code) + "-" + bank.account_number + "-"));
  }

  // The default account has been cached. A disabled shop bank must not be reused.
  const trx = await db.transaction();
  try {
    await trx(TABLES.FINANCIAL_ACCOUNTS).where({ account_scope: "SHOP", account_type: "bank" })
      .update({ is_active: false });
    const order = await f.stored().transacting(trx).first();
    const [batch] = await attachBatchSupplierAndQrInfo([order], trx);
    for (const row of [batch, await attachVietQrToOrder(order, trx)]) {
      assert.equal(row.vietqr_url, null);
      assert.equal(row.bank_info, null);
    }
  } finally {
    await trx.rollback();
  }
  await f.allocate(await f.receipt(450002), 450002);
  assert.equal((await f.detail()).vietqr_url, null);
  assert.equal((await attachVietQrToOrder(await f.stored().first())).vietqr_url, null);
});

test("a partial order code protects transfers even when another order has that exact price", async (t) => {
  const f = await fixture(t);
  const other = await fixture(t, { price: 200000, gross_selling_price: 200000 });
  await f.allocate(await f.receipt(450000), 450000);
  const payment = await incoming(f, await f.account(), 200000, "Thanh toan " + f.code.toLowerCase());
  assert.equal(payment.matched, false);
  assert.equal(payment.reason, "AMBIGUOUS_ORDER_AMOUNT");
  assert.equal((await other.stored().first()).status, ORDER_STATUS.UNPAID);
  assert.equal((await f.detail()).remaining_amount, 450002);
});

test("a batch matching the balance needs an explicit MBP reference without a conflicting partial code", async (t) => {
  const f = await fixture(t);
  const other = await fixture(t, { price: 450002, gross_selling_price: 450000 });
  await f.allocate(await f.receipt(449998), 449998);
  const account = await f.account();
  const batchCode = "MBP-" + randomBytes(6).toString("hex").toUpperCase();
  const [batch] = await db(TABLES.BATCH_PAYMENT_REQUESTS).insert({
    batch_code: batchCode, order_codes: JSON.stringify([other.code]), order_ids: JSON.stringify([other.order.id]),
    order_allocations: JSON.stringify([{ orderCode: other.code, basePrice: 450000 }]),
    base_amount: 450000, slot_suffix: 2, total_amount: 450002, financial_account_id: account.id,
    expires_at: db.raw("CURRENT_TIMESTAMP + interval '1 hour'"),
  }).returning("id");
  f.batchIds.push(batch.id);
  // First the amount matches the balance excluding the suffix, then the exact remaining amount.
  const baseCollision = await incoming(f, account, 450002, "Chuyen tien");
  assert.equal(baseCollision.matched, false);
  assert.equal(baseCollision.reason, "PARTIAL_ORDER_PAYMENT");
  await f.allocate(await f.receipt(2), 2);
  const collision = await incoming(f, account, 450002, "Chuyen tien");
  assert.equal(collision.matched, false);
  assert.equal(collision.reason, "PARTIAL_ORDER_PAYMENT");
  // The batch amount no longer matches the balance, but the note still identifies the partial order.
  await f.allocate(await f.receipt(150000), 150000);
  for (const note of [f.code, batchCode + " " + f.code]) {
    const payment = await incoming(f, account, 450002, note);
    assert.equal(payment.matched, false);
    assert.equal(payment.reason, "PARTIAL_ORDER_PAYMENT");
    assert.equal((await db(TABLES.BATCH_PAYMENT_REQUESTS).where({ id: batch.id }).first()).status, "PENDING");
    assert.equal((await db(TABLES.PAYMENT_RECEIPT).where({ id: payment.receiptId }).first()).status, "UNALLOCATED");
  }
  const sameBalance = await fixture(t);
  await sameBalance.allocate(await sameBalance.receipt(450000), 450000);
  const explicit = await incoming(f, account, 450002, batchCode);
  assert.equal(explicit.matched, true);
  assert.equal(explicit.batchCode, batchCode);
  assert.equal((await other.stored().first()).status, ORDER_STATUS.PAID);
  assert.equal((await f.detail()).remaining_amount, 300002);
  assert.equal((await sameBalance.detail()).remaining_amount, 450002);
});

test("editing the price, deleting, credit and USDT cannot discard a partial receipt", async (t) => {
  const f = await fixture(t);
  await f.allocate(await f.receipt(450000), 450000);
  const creditId = await f.credit(450002);
  await assert.rejects(updateOrder(f.order.id, { price: 800002 }), /một phần/);
  await assert.rejects(deleteOrder(f.order.id), /một phần/);
  await assert.rejects(payOrderWithCredit(f.order.id, creditId), /một phần/);
  await assert.rejects(generateOrderUsdtQuote(f.order.id), /một phần/);
  assert.equal(Number((await db(TABLES.REFUND_CREDIT_NOTES).where({ id: creditId }).first()).available_amount), 450002);
  assert.equal((await f.detail()).remaining_amount, 450002);
});

test("the first receipt freezes the renewal price even if catalog pricing changes", async (t) => {
  const f = await fixture(t, { status: ORDER_STATUS.RENEW_REQUIRED });
  const [product] = await db(TABLES.PRODUCT).insert({ package_name: f.code }).returning("id");
  t.after(() => db.transaction(async (trx) => {
    await deleteProductTerms(trx, [product.id]);
    await trx(TABLES.PRODUCT).where({ id: product.id }).del();
  }));
  const variant = await createTermFixture(db, {
    product_id: product.id, variant_name: f.code, base_price: 950000,
  });
  await f.stored().update({ id_product: variant.id });
  await f.allocate(await f.receipt(450000), 450000);
  await db(TABLES.PACKAGE_TERM).where({ id: variant.id }).update({ base_price: 980000 });
  assert.equal((await f.match())[0].remaining_amount, 500002);
  assert.equal((await f.detail()).payment_price, 950002);
  await db(TABLES.PACKAGE_TERM).where({ id: variant.id }).update({ is_active: false });
  assert.equal((await f.detail()).vietqr_url, null);
  assert.equal((await attachVietQrToOrder(await f.stored().first())).vietqr_url, null);
  await db(TABLES.PACKAGE_TERM).where({ id: variant.id }).update({ is_active: true });
  await f.allocate(await f.receipt(500002), 500002);
  assert.equal(Number((await f.stored().first()).price), 950002);
});

test("creating a receipt with an order code also supports partial payment and reference replay", async (t) => {
  const f = await fixture(t);
  const account = await f.account();
  const other = await f.account();
  const payload = {
    order_code: f.code, reference_code: ("REF-" + f.code).padEnd(255, "x"), amount: 350000,
    financial_account_id: account.id, payment_date: "2026-12-16",
  };
  const results = await Promise.all([invoices.createInvoice(payload), invoices.createInvoice(payload)]);
  f.receiptIds.push(...new Set(results.map((r) => r.receipt.id)));
  const created = results.find((r) => !r.alreadyProcessed);
  const replay = results.find((r) => r.alreadyProcessed);
  assert.ok(created && replay);
  assert.equal(created.receipt.status, "FULLY_ALLOCATED");
  assert.equal(created.remaining_amount, 550002);
  assert.equal((await f.stored().first()).status, ORDER_STATUS.UNPAID);
  assert.equal(replay.receipt.id, created.receipt.id);
  for (const change of [{ amount: 100000 }, { financial_account_id: other.id }, { payment_date: "2026-12-17" }]) {
    await assert.rejects(invoices.createInvoice({ ...payload, ...change }), /tham chiếu|yêu cầu/i);
  }
  const accounts = await db(TABLES.FINANCIAL_ACCOUNTS).whereIn("id", [account.id, other.id]).orderBy("id");
  assert.deepEqual(accounts.map((a) => Number(a.balance)), [351000, 1000]);
  assert.equal((await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).whereIn("financial_account_id", [account.id, other.id])).length, 1);
  assert.equal((await f.allocations()).length, 1);
  await f.allocate(await f.receipt(550002), 550002);
  assert.equal((await invoices.createInvoice(payload)).remaining_amount, 0);
  assert.equal((await f.paidEvents()).length, 1);
});

test("order-linked manual payments need a stable identifier before any money is recorded", async (t) => {
  const f = await fixture(t);
  const account = await f.account();
  const payload = { order_code: f.code, financial_account_id: account.id, amount: 150000 };
  await assert.rejects(invoices.createInvoice(payload), /tham chiếu|yêu cầu|idempotency/i);
  assert.equal((await f.allocations()).length, 0);
  assert.equal((await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).where({ financial_account_id: account.id })).length, 0);
  const keyed = { ...payload, idempotencyKey: "QA-" + f.code };
  const first = await invoices.createInvoice(keyed);
  f.receiptIds.push(first.receipt.id);
  const replay = await invoices.createInvoice(keyed);
  assert.equal(replay.receipt.id, first.receipt.id);
  assert.equal((await f.detail()).paid_amount, 150000);
  assert.equal(Number((await db(TABLES.FINANCIAL_ACCOUNTS).where({ id: account.id }).first()).balance), 151000);
});

test("concurrent copies of the same request consume one allocation", async (t) => {
  const f = await fixture(t);
  const id = await f.receipt(900002);
  const results = await Promise.all([f.allocate(id, 450000), f.allocate(id, 450000)]);
  assert.equal(results.filter((r) => r.alreadyProcessed).length, 1);
  assert.equal((await f.allocations()).length, 1);
  assert.equal((await f.match())[0].remaining_amount, 450002);
  assert.equal(Number((await db(TABLES.PAYMENT_RECEIPT).where({ id }).first()).unallocated_amount), 450002);
});

test("two simultaneous final receipts consume only the winner's balance", async (t) => {
  const f = await fixture(t);
  await f.allocate(await f.receipt(450000), 450000);
  const ids = [await f.receipt(450002), await f.receipt(450002)];
  const results = await Promise.allSettled(ids.map((id) => f.allocate(id, 450002)));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const balances = await db(TABLES.PAYMENT_RECEIPT).whereIn("id", ids).pluck("unallocated_amount");
  assert.deepEqual(balances.map(Number).sort((a, b) => a - b), [0, 450002]);
  assert.equal((await f.allocations()).length, 2);
  assert.equal((await f.paidEvents()).length, 1);
});

test("a failure while scheduling the partial receipt rolls back order, balance and allocation", async (t) => {
  const f = await fixture(t);
  const id = await f.receipt(450000);
  notifications.mock.mockImplementationOnce(() => { throw new Error("QA failure after allocation"); });
  await assert.rejects(f.allocate(id, 450000), /QA failure after allocation/);
  assert.equal((await f.allocations()).length, 0);
  assert.equal(Number((await db(TABLES.PAYMENT_RECEIPT).where({ id }).first()).unallocated_amount), 450000);
  assert.equal((await f.detail()).remaining_amount, 900002);
  assert.equal((await events("PAYMENT_RECEIPT", [id])).length, 0);
});
