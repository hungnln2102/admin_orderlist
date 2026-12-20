require('module-alias/register');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { db, TABLES: T, SCHEMAS } = require('../src/db');
const { snapshots, verifyConversion } = require('../src/db/catalogConversion');
const digest = (rows) => createHash('sha256').update(JSON.stringify(rows.map((row) => JSON.stringify(
  Object.fromEntries(Object.entries(row).sort(([a], [b]) => a.localeCompare(b)))
)).sort())).digest('hex');

async function main() {
  const [mode, file] = process.argv.slice(2);
  if (!['before', 'after'].includes(mode) || !file) throw new Error('Usage: deployDataCheck.js before|after manifest.json');
  const result = await db.transaction(async (trx) => {
    await trx.raw('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    const converted = Boolean((await trx.raw('SELECT to_regclass(?) AS t', [T.PACKAGE_TERM])).rows[0].t);
    const actual = await snapshots(trx, converted);
    if (mode === 'before') {
      const financial = {};
      for (const table of [...new Set(Object.values(T))].filter((table) =>
        table.startsWith(`${SCHEMAS.FINANCE}.`) || table.startsWith(`${SCHEMAS.RECEIPT}.`)
        || [T.SUPPLIER_ORDER_COST_LOG, T.PACKAGE_SLOT_DAILY_LOGS].includes(table))) {
        if (!(await trx.raw('SELECT to_regclass(?) AS t', [table])).rows[0].t) continue;
        const [schema, name] = table.split('.');
        const columns = Object.keys(await trx.withSchema(schema).table(name).columnInfo());
        const rows = await trx(table).select(columns);
        financial[table] = { columns, count: rows.length, digest: digest(rows) };
      }
      return { converted, snapshots: actual, financial };
    }
    const before = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const [table, expected] of Object.entries(before.financial || {})) {
      const rows = await trx(table).select(expected.columns);
      assert.equal(rows.length, expected.count, `Financial row count changed: ${table}`);
      assert.equal(digest(rows), expected.digest, `Financial history changed: ${table}`);
    }
    for (const [table, expected] of Object.entries(before.snapshots)) {
      if (!before.converted && table === T.VARIANT) {
        assert.equal(actual[table]?.count, expected.count, 'Term IDs/count must be preserved');
        continue; // The approved #267 alias correction is verified by conversion's own snapshots.
      }
      assert.deepEqual(actual[table], expected, `Unexpected data change: ${table}`);
    }
    if (converted && !before.converted) {
      const verified = await verifyConversion(trx);
      assert.deepEqual(verified.errors, [], 'Catalog conversion verification failed');
    }
    return { verified: true, counts: Object.fromEntries(Object.entries(actual).map(([table, value]) => [table, value.count])) };
  });
  if (mode === 'before') fs.writeFileSync(file, JSON.stringify(result), { mode: 0o600 });
  else console.log(JSON.stringify(result));
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => db.destroy());
