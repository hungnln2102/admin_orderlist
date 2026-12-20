require("module-alias/register");
const assert = require("node:assert/strict");
const { db, TABLES, COLS, withTransaction } = require("../src/db");
const { EVENTS, publishEventInTrx } = require("../src/events");
const { lockAssignmentProductsInTrx } = require("../src/domains/warehouse/services/warehouseAssignmentSyncService");
const { getPackageProducts } = require("../src/domains/products/services/packageProductService");
const P = COLS.PACKAGE_PRODUCT;
const S = COLS.ACCOUNT_SLOTS;
const N = COLS.PRODUCT_NAMES;

async function repairPackageServiceLinks({ apply = false } = {}) {
  return withTransaction(async (trx) => {
    if (!apply) await trx.raw("SET TRANSACTION READ ONLY");
    else {
      await trx.raw("SET LOCAL lock_timeout = '10s'");
      await trx.raw("SET LOCAL statement_timeout = '60s'");
      const products = await trx(TABLES.PRODUCT_NAMES).pluck(N.ID);
      await lockAssignmentProductsInTrx(trx, products);
    }
    const packages = await trx(TABLES.PACKAGE_PRODUCT).orderBy(P.ID)
      .modify((q) => { if (apply) q.forUpdate(); }).select("*");
    const slots = await trx(TABLES.ACCOUNT_SLOTS).orderBy(S.ID)
      .modify((q) => { if (apply) q.forUpdate(); }).select("*");
    const products = await trx(TABLES.PRODUCT_NAMES).select("*");
    const plan = packages.filter((p) => p[P.ACCOUNT_SLOT_ID] == null).map((p) => {
      const product = products.find((n) => String(n[N.ID]) === String(p[P.PRODUCT_NAME_ID]));
      assert(product, `Missing product for package ${p[P.ID]}`);
      const accountId = product[N.REQUIRES_STORAGE] ? p[P.STORAGE_ACCOUNT_ID] : p[P.ACCOUNT_ID];
      const candidates = slots.filter((s) => String(s[S.ACCOUNT_ID]) === String(accountId)
        && String(s[S.NAME_ID]) === String(p[P.PRODUCT_NAME_ID]));
      assert.equal(candidates.length, 1, `Ambiguous service for package ${p[P.ID]}`);
      return { packageId: p[P.ID], beforeSlotId: null, slotId: candidates[0][S.ID], serviceAccountId: accountId };
    });
    if (apply) {
      for (const item of plan) {
        const changed = await trx(TABLES.PACKAGE_PRODUCT).where(P.ID, item.packageId)
          .whereNull(P.ACCOUNT_SLOT_ID).update({ [P.ACCOUNT_SLOT_ID]: item.slotId });
        assert.equal(changed, 1);
        await publishEventInTrx(trx, {
          eventName: EVENTS.PACKAGE_PRODUCT_UPDATED, aggregateType: "PRODUCT", aggregateId: item.packageId,
          source: "PACKAGE_SERVICE_LINK_REPAIR", action: "REPAIR",
          beforeState: { accountSlotId: null }, afterState: { accountSlotId: item.slotId },
          payload: { id: item.packageId, accountSlotId: item.slotId },
        });
      }
      const after = await trx(TABLES.PACKAGE_PRODUCT).orderBy(P.ID).select("*");
      assert.deepEqual(after, packages.map((p) => {
        const item = plan.find((entry) => String(entry.packageId) === String(p[P.ID]));
        return item ? { ...p, [P.ACCOUNT_SLOT_ID]: item.slotId } : p;
      }), "Only missing service links may change");
      const usage = await getPackageProducts({ connection: trx, includeUnlinked: true });
      assert.equal(usage.length, packages.length);
      assert(!usage.some((p) => p.status === "unlinked"));
      const claims = new Set();
      for (const p of usage) for (const assignment of p.slotAssignments || []) {
        const claim = `${p.warehouseSlotId}:${assignment.orderCode}`;
        assert(!claims.has(claim), `Duplicate order usage: ${claim}`);
        claims.add(claim);
      }
    }
    return { applied: apply, total: packages.length, repaired: plan.length, plan };
  });
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--apply")) throw new Error("Usage: node scripts/repairPackageServiceLinks.js [--apply]");
  repairPackageServiceLinks({ apply: args.includes("--apply") })
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((error) => { console.error(error); process.exitCode = 1; })
    .finally(() => db.destroy());
}

module.exports = { repairPackageServiceLinks };
