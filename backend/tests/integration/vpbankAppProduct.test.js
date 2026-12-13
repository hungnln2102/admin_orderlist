const test = require("node:test");
const assert = require("node:assert/strict");

const testDatabaseUrl = String(process.env.TEST_DATABASE_URL || "");
const databaseName = testDatabaseUrl ? new URL(testDatabaseUrl).pathname : "";
if (!testDatabaseUrl || !/(^|[_-])test([_-]|$)/i.test(databaseName)) {
  test("VPBank app product integration requires an isolated PostgreSQL test database", { skip: true }, () => {});
} else {
  process.env.DATABASE_URL = testDatabaseUrl;
  require("module-alias/register");
  const { db, TABLES, withTransaction } = require("@/db");
  const {
    resolveVpbankProductMappingInTrx,
    resolveVpbankAppProductInTrx,
    recordVpbankCreditObservationInTrx,
  } = require("@/domains/finance/services/vpbankAppProductService");
  const { parseAccountMask } = require("@/domains/finance/services/vpbankAppNotificationService");
  const { getVpbankCreditHistory } = require("@/domains/finance/services/vpbankCreditProvider");
  const { getVpbankOverdraftLogs, getVpbankOverdraftProfiles } = require("@/domains/finance/services/vpbankOverdraftProvider");

  test.after(() => db.destroy());

  test("VPBank app observations expose the latest credit limit without posting debt", async () => {
    const rollbackFixture = new Error("Rollback VPBank app observation test fixture");
    await assert.rejects(withTransaction(async (trx) => {
      // Seeded test templates contain real VPBank aliases; isolate this fixture within its rollback.
      await trx(TABLES.BANK_INSTRUMENT_MAPPINGS).where("provider", "VPBANK").update({ status: "INACTIVE" });
      await trx(TABLES.PERSONAL_DEBTS).whereILike("bank_name", "VPBank").update({ bank_name: "Fixture isolated" });
      const [asset] = await trx(TABLES.PERSONAL_DEBTS).insert({
        name: "VPBank app test card",
        debt_kind: "CREDIT_CARD",
        amount: 1000000,
        debt_initial_limit: 20000000,
        bank_name: "VPBank",
        card_last_digits: "2340",
      }).returning("*");
      const [overdraftAsset] = await trx(TABLES.PERSONAL_DEBTS).insert({
        name: "VPBank app test overdraft",
        debt_kind: "OVERDRAFT",
        amount: 2000000,
        debt_initial_limit: 3000000,
        debt_account_number: "9180034998",
        bank_name: "VPBank",
      }).returning("*");
      const products = [
        { kind: "CREDIT_CARD", instrument: "CREDIT_CARD", number: "993321002340", suffix: "2340", assetId: asset.id },
        { kind: "OVERDRAFT", instrument: "BANK_ACCOUNT", number: "882251007654", suffix: "7654", assetId: overdraftAsset.id },
      ];
      for (const product of products) {
        const resolveAppProduct = () => resolveVpbankAppProductInTrx(trx, {
          instrumentKind: product.instrument === "BANK_ACCOUNT" ? "BANK_ACCOUNT" : "CARD",
          parsedMask: parseAccountMask(product.kind === "OVERDRAFT" ? "91****98" : "4786********2340"),
        });
        assert.equal((await resolveAppProduct()).status, "RESOLVED");
        const direct = await resolveAppProduct();
        assert.equal(direct.creditAccount, null);
        assert.equal(Number(direct.personalDebt.id), Number(product.assetId));
        const directObservation = await recordVpbankCreditObservationInTrx(trx, direct, {
          businessKey: `DIRECT-${product.assetId}`, direction: "INFLOW", amount: 100000,
          balance: -2000000, accountMask: product.kind === "OVERDRAFT" ? "91****98" : "4786********2340",
          occurredAt: new Date("2026-12-01T00:00:00Z"), content: "Direct target only",
        });
        assert.equal(directObservation.applied, true);
        const directRow = await trx(TABLES.CREDIT_RECONCILIATION_RECORDS).where("id", directObservation.creditObservationId).first();
        assert.equal(Number(directRow.personal_debt_id), Number(product.assetId));
        assert.equal(directRow.account_id, null);
        const [account] = await trx(TABLES.CREDIT_ACCOUNTS).insert({
          display_name: `VPBank ${product.kind} test`,
          personal_debt_id: product.assetId,
          product_kind: product.kind,
          timezone: "Asia/Bangkok",
        }).returning("id");
        assert.equal((await resolveAppProduct()).creditAccount.id, account.id);
        await trx(TABLES.BANK_INSTRUMENT_MAPPINGS).insert({
          provider: "VPBANK", status: "ACTIVE", instrument_kind: product.instrument,
          account_number: product.number, masked_suffix: product.suffix, linked_credit_account_id: account.id,
        });
        const resolved = await resolveVpbankProductMappingInTrx(trx, {
          parsedMask: { kind: "EXACT", digits: product.number },
        });
        assert.equal(resolved.target, product.kind);

        const observation = {
          businessKey: `VPBANK_APP:${product.suffix}`,
          direction: "OUTFLOW",
          amount: 250000,
          balance: 950000,
          accountMask: `****${product.suffix}`,
          content: "Thanh to\u00e1n l\u00e3i th\u1ea5u chi",
          occurredAt: new Date("2026-12-03T09:00:00+07:00"),
        };
        const first = await recordVpbankCreditObservationInTrx(trx, resolved, observation);
        assert.equal(first.duplicate, false);
        const duplicate = await recordVpbankCreditObservationInTrx(trx, resolved, observation);
        assert.equal(duplicate.duplicate, true);
        assert.equal(duplicate.creditObservationId, first.creditObservationId);
        const email = await recordVpbankCreditObservationInTrx(trx, resolved, {
          ...observation,
          businessKey: `VPBANK_APP:REF:EMAIL${product.suffix}`,
          bankReference: `EMAIL${product.suffix}`,
          fromEmail: true,
          occurredAt: new Date(observation.occurredAt.getTime() - 1000),
        });
        assert.equal(email.duplicate, true);
        assert.equal(email.creditObservationId, first.creditObservationId);
        const row = await trx(TABLES.CREDIT_RECONCILIATION_RECORDS).where("id", first.creditObservationId).first();
        assert.equal(Number(row.observed_amount), observation.amount);
        assert.equal(row.evidence.observationKind, product.kind === "OVERDRAFT" ? "OVERDRAFT_INTEREST_DEBIT" : "BALANCE_NOTIFICATION");
        assert.equal(await trx(TABLES.CREDIT_ACCOUNT_LEDGER).where("account_id", account.id).first(), undefined);

        await recordVpbankCreditObservationInTrx(trx, resolved, {
          ...observation,
          businessKey: `${observation.businessKey}:older`,
          balance: 675000,
          content: "Test balance movement",
          occurredAt: new Date("2026-12-03T08:00:00+07:00"),
        });
      }

      const profile = (await getVpbankCreditHistory([asset], 50, trx)).profiles.get(Number(asset.id));
      assert.equal(profile.availableLimit, 950000);
      assert.equal(profile.availableLimitObservedAt, "2026-12-03T02:00:00.000Z");
      assert.deepEqual(profile.appBalanceObservation, { amount: 950000, observedAt: "2026-12-03T02:00:00.000Z" });
      const overdraftProfile = (await getVpbankOverdraftProfiles([overdraftAsset], trx)).get(Number(overdraftAsset.id));
      assert.deepEqual(overdraftProfile.appBalanceObservation, { amount: 950000, observedAt: "2026-12-03T02:00:00.000Z" });
      const overdraftLogs = (await getVpbankOverdraftLogs(50, trx)).filter((row) => row.targetId === Number(overdraftAsset.id));
      assert.equal(overdraftLogs.length, 1);
      assert.equal(overdraftLogs[0].amount, 250000);
      assert.match(overdraftLogs[0].note, /VPBank Android/);
      const reloadedAsset = await trx(TABLES.PERSONAL_DEBTS).where("id", asset.id).first();
      assert.equal(Number(reloadedAsset.amount), 1000000);
      throw rollbackFixture;
    }), (error) => error === rollbackFixture);
  });
}
