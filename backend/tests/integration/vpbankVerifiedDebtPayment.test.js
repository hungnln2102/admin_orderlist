const test = require("node:test");
const assert = require("node:assert/strict");
const url = String(process.env.TEST_DATABASE_URL || "");
if (!url || !/(^|[_-])test([_-]|$)/i.test(new URL(url).pathname)) {
  test("verified VPBank repayment requires an isolated test database", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = url;
  require("module-alias/register");
  const { db, TABLES, withTransaction } = require("@/db");
  const { activateVpbankBaselineInTrx } = require("@/domains/finance/services/vpbankBalanceSource");
  const { applyVpbankBankMovementInTrx } = require("@/domains/finance/services/vpbankAppNotificationService");
  const { processEmailMessageInTrx } = require("@/domains/finance/services/vpbankEmailIngestionService");
  const { payPersonalDebtFromVerifiedVpbankMovementInTrx } = require("@/domains/finance/services/personalAssetService");
  test.after(() => db.destroy());
  test("actual debit ledger supports atomic repayment, rollback and replay without another cash movement", async () => {
    const rollback = new Error("rollback verified repayment fixture");
    await assert.rejects(withTransaction(async trx => {
      const source = "0398765432";
      const destination = "9198765432";
      const reference = `FTTEST${Date.now()}`;
      const occurredAt = "2026-12-13T07:48:13.000Z";
      const [account] = await trx(TABLES.FINANCIAL_ACCOUNTS).insert({ label: "Verified repayment test", account_type: "bank", account_scope: "PERSONAL", account_number: source, bank_short_code: "VPB", bank_bin: "970432", balance: 300000, is_active: true, is_deleted: false }).returning("*");
      await trx(TABLES.BANK_INSTRUMENT_MAPPINGS).insert({ provider: "VPBANK", instrument_kind: "BANK_ACCOUNT", account_number: source, linked_financial_account_id: account.id, status: "ACTIVE" });
      const [debt] = await trx(TABLES.PERSONAL_DEBTS).insert({ name: "Verified debt test", debt_kind: "OVERDRAFT", bank_name: "VPBank", debt_account_number: destination, amount: 200000 }).returning("*");
      await activateVpbankBaselineInTrx(trx, account.id, {
        balance: 300000, observedAt: "2026-12-12T00:00:00Z", evidenceId: reference, verifiedBy: "integration",
      });
      const result = await applyVpbankBankMovementInTrx(trx, account.id, {
        direction: "OUTFLOW", amount: 100000, content: "VPBank repayment", occurredAt, balance: 200000,
        businessKey: reference, bankReference: reference, source: "VPBANK_APP_NOTIFICATION", accountMask: source,
      });
      await processEmailMessageInTrx(trx, {
        uid: 1, subject: "Transfer successful", from: "vpbankonline@vpb.com.vn", authenticationResults: "mx.google.com; dkim=pass header.d=vpb.com.vn;",
        text: [`Ma giao dich: ${reference}`, "Ngay, gio giao dich: 13/12/2026 14:48:13", `Tai khoan trich no: ${source}`, "So tien trich no: 100,000 VND", `Tai khoan ghi co: ${destination}`, "So tien ghi co: 100,000 VND", "Ten nguoi huong: TEST"].join("\n"),
      }, { mailboxAlias: `repayment-${reference}@example.test`, folderName: "INBOX", uidValidity: 1 });
      const log = await trx(TABLES.PERSONAL_DEBIT_TRANSACTION_LOGS).where("id", result.transactionId).first();
      const receipt = await trx(TABLES.EMAIL_INGESTION_RECEIPTS).where("id", log.metadata.vpbankTransfer.emailReceiptId).first();
      assert.equal(receipt.status, "APPLIED", JSON.stringify({ status: receipt.status, failureCode: receipt.failure_code, transfer: receipt.metadata.vpbankTransfer, logTransfer: log.metadata.vpbankTransfer }));
      const options = { transactionId: log.id, emailReceiptId: log.metadata.vpbankTransfer.emailReceiptId, bankReference: reference, amount: 100000 };
      const ledgerBefore = await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", account.id);
      await assert.rejects(trx.transaction(async savepoint => {
        savepoint.afterCommit = trx.afterCommit;
        await payPersonalDebtFromVerifiedVpbankMovementInTrx(savepoint, debt.id, options);
        throw new Error("injected after payment");
      }), /injected after payment/);
      assert.equal(Number((await trx(TABLES.PERSONAL_DEBTS).where("id", debt.id).first()).amount), 200000);
      const paid = await payPersonalDebtFromVerifiedVpbankMovementInTrx(trx, debt.id, options);
      assert.equal(paid.newAmount, 100000);
      assert.equal(Number((await trx(TABLES.FINANCIAL_OBLIGATIONS).where("obligation_type", "PERSONAL_DEBT").where("legacy_target_id", debt.id).first()).amount), 100000);
      assert.equal((await payPersonalDebtFromVerifiedVpbankMovementInTrx(trx, debt.id, options)).alreadyProcessed, true);
      assert.equal((await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).where("financial_account_id", account.id)).length, ledgerBefore.length);
      assert.equal(Number((await trx(TABLES.FINANCIAL_ACCOUNTS).where("id", account.id).first()).balance), 200000);
      assert.equal((await trx(TABLES.DEBT_PAYMENT_LOGS).where("target_id", debt.id).where("target_type", "PERSONAL_DEBT")).length, 1);
      throw rollback;
    }), error => error === rollback);
  });
}
