const crypto = require("crypto");
const test = require("node:test");
const assert = require("node:assert/strict");

const testDatabaseUrl = String(process.env.TEST_DATABASE_URL || "");
const databaseName = testDatabaseUrl ? new URL(testDatabaseUrl).pathname : "";
if (!testDatabaseUrl || !/(^|[_-])test([_-]|$)/i.test(databaseName)) {
  test("VPBank app notification integration requires TEST_DATABASE_URL with a test database name", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = testDatabaseUrl;
  require("module-alias/register");
  const { db, TABLES, COLS } = require("@/db");
  const { processVpbankAppNotification } = require("@/domains/finance/services/vpbankAppNotificationService");

  test.after(() => db.destroy());

  test("VPBank app notifications update financial_accounts by mask, respect observed balance, prevent duplicates and guard late arrivals", async () => {
    const suffix = String(Date.now()).slice(-4);
    const personalAccNum = `039900${suffix}`;
    const shopAccNum = `889900${suffix}`;
    const duplicatePrefixAccNum = `039911${suffix}`;
    const personalMask = `03****${suffix.slice(-2)}`;
    const shopMask = `88****${suffix.slice(-2)}`;
    const createdAccountIds = [];

    try {
      const [personalAcc] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
        label: `VPB Personal App Test ${suffix}`,
        account_type: "bank",
        account_scope: "PERSONAL",
        account_number: personalAccNum,
        bank_bin: "970432",
        bank_short_code: "VPB",
        bank_display_name: "VPBank (VPB)",
        balance: 1250000,
        total_received: 0,
        total_withdrawn: 0,
        is_active: true,
        is_deleted: false,
      }).returning("id");
      const personalId = Number(personalAcc.id || personalAcc);
      createdAccountIds.push(personalId);

      const [shopAcc] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
        label: `VPB Shop App Test ${suffix}`,
        account_type: "bank",
        account_scope: "SHOP",
        account_number: shopAccNum,
        bank_bin: "970432",
        bank_short_code: "VPB",
        bank_display_name: "VPBank (VPB)",
        balance: 500000,
        total_received: 0,
        total_withdrawn: 0,
        is_active: true,
        is_deleted: false,
      }).returning("id");
      const shopId = Number(shopAcc.id || shopAcc);
      createdAccountIds.push(shopId);

      // 1. Biến động trừ tiền trên tài khoản cá nhân: dùng số dư từ thông báo làm nguồn sự thật
      const fp1 = crypto.randomBytes(16).toString("hex");
      const t1 = new Date("2026-12-03T08:44:08+07:00").getTime();
      const firstResult = await processVpbankAppNotification({
        accountMask: personalMask,
        direction: "out",
        amount: 50000,
        balance: 1180000,
        content: "GrabFood an trua test",
        receivedAt: t1,
        fingerprint: fp1,
      });

      assert.equal(firstResult.applied, true);
      assert.equal(firstResult.duplicate, false);
      assert.equal(firstResult.financialAccountId, personalId);
      assert.equal(firstResult.balanceAfter, 1180000);

      const personalAfter1 = await db(TABLES.FINANCIAL_ACCOUNTS).where(COLS.FINANCIAL_ACCOUNTS.ID, personalId).first();
      assert.equal(Number(personalAfter1.balance), 1180000);
      assert.equal(Number(personalAfter1.total_withdrawn), 50000);

      const log1 = await db(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS)
        .where(COLS.PERSONAL_DEBIT_TRANSACTION_LOGS.ID, firstResult.transactionId)
        .first();
      assert.equal(log1.merchant_normalized, "GrabFood an trua test");
      assert.equal(Number(log1.observed_balance_after), 1180000);
      assert.equal(log1.source, "VPBANK_APP_NOTIFICATION");

      // 2. Gửi lại cùng fingerprint -> idempotent
      const dupResult = await processVpbankAppNotification({
        accountMask: personalMask,
        direction: "out",
        amount: 50000,
        balance: 1180000,
        content: "GrabFood an trua test",
        receivedAt: t1,
        fingerprint: fp1,
      });
      assert.equal(dupResult.applied, true);
      assert.equal(dupResult.duplicate, true);
      const personalAfterDup = await db(TABLES.FINANCIAL_ACCOUNTS).where(COLS.FINANCIAL_ACCOUNTS.ID, personalId).first();
      assert.equal(Number(personalAfterDup.total_withdrawn), 50000);

      // 3. Thông báo cũ hơn đến muộn -> ghi log lịch sử LATE_ALREADY_COVERED nhưng không ghi đè số dư mới hơn
      const fpLate = crypto.randomBytes(16).toString("hex");
      const lateResult = await processVpbankAppNotification({
        accountMask: personalMask,
        direction: "in",
        amount: 100000,
        balance: 1230000,
        content: "Tin cu den muon",
        receivedAt: t1 - 60000,
        fingerprint: fpLate,
      });
      assert.equal(lateResult.applied, true);
      assert.equal(lateResult.lateAlreadyCovered, true);
      assert.equal(lateResult.balanceAfter, 1180000);
      const personalAfterLate = await db(TABLES.FINANCIAL_ACCOUNTS).where(COLS.FINANCIAL_ACCOUNTS.ID, personalId).first();
      assert.equal(Number(personalAfterLate.balance), 1180000);

      // 4. Biến động cộng tiền trên tài khoản SHOP -> tách biệt hoàn toàn với tài khoản cá nhân
      const fpShop = crypto.randomBytes(16).toString("hex");
      const shopResult = await processVpbankAppNotification({
        accountMask: shopMask,
        direction: "in",
        amount: 200000,
        balance: 700000,
        content: "CASHIN SHOP ORDER 01",
        receivedAt: t1,
        fingerprint: fpShop,
      });
      assert.equal(shopResult.applied, true);
      assert.equal(shopResult.financialAccountId, shopId);
      assert.equal(shopResult.balanceAfter, 700000);

      // 5. Không khớp tài khoản -> ACCOUNT_NOT_FOUND
      const unmapped = await processVpbankAppNotification({
        accountMask: "99****00",
        direction: "in",
        amount: 10000,
        balance: 10000,
        content: "Khong khop",
        receivedAt: t1,
      });
      assert.equal(unmapped.applied, false);
      assert.equal(unmapped.reason, "ACCOUNT_NOT_FOUND");

      // 6. Trùng mask giữa 2 tài khoản -> AMBIGUOUS_ACCOUNT, không cập nhật nhầm
      const [dupAcc] = await db(TABLES.FINANCIAL_ACCOUNTS).insert({
        label: `VPB Duplicate Mask ${suffix}`,
        account_type: "bank",
        account_scope: "PERSONAL",
        account_number: duplicatePrefixAccNum,
        bank_bin: "970432",
        bank_short_code: "VPB",
        balance: 900000,
        is_active: true,
        is_deleted: false,
      }).returning("id");
      createdAccountIds.push(Number(dupAcc.id || dupAcc));

      const ambiguous = await processVpbankAppNotification({
        accountMask: personalMask,
        direction: "out",
        amount: 20000,
        balance: 1160000,
        content: "Trung mask",
        receivedAt: t1 + 60000,
      });
      assert.equal(ambiguous.applied, false);
      assert.equal(ambiguous.reason, "AMBIGUOUS_ACCOUNT");
    } finally {
      if (createdAccountIds.length > 0) {
        await db(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).whereIn("financial_account_id", createdAccountIds).del();
        await db(TABLES.FINANCIAL_ACCOUNT_LEDGER).whereIn("financial_account_id", createdAccountIds).del();
        await db(TABLES.DOMAIN_EVENT_STORE)
          .where("aggregate_type", "FINANCIAL_ACCOUNT")
          .whereIn("aggregate_id", createdAccountIds.map(String))
          .del();
        await db(TABLES.DOMAIN_EVENT_STORE)
          .where("aggregate_type", "FINANCE_PERSONAL_DEBIT")
          .whereRaw("payload->>'financialAccountId' = ANY(?)", [createdAccountIds.map(String)])
          .del();
        await db(TABLES.FINANCIAL_ACCOUNTS).whereIn("id", createdAccountIds).del();
      }
    }
  });
}
