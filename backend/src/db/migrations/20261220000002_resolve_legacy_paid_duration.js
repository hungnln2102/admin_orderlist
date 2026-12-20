const { TABLES: T, COLS: C } = require('../tables');

// Explicit business decision: legacy Adobe / Paid (#267) is a six-month package.
// This is a one-time correction, never a runtime inference from product names.
exports.up = async (trx) => {
  const parts = T.VARIANT.split('.');
  if (!await trx.schema.withSchema(parts[0]).hasTable(parts[1])) return;
  const V = C.VARIANT;
  const row = await trx(T.VARIANT).where(V.ID, 267).forUpdate().first();
  if (!row || String(row[V.PRODUCT_ID]) !== '1' || row[V.VARIANT_NAME] !== 'Paid') return;
  if (String(row[V.DISPLAY_NAME] || '').trim()) return;
  await trx(T.VARIANT).where(V.ID, row[V.ID]).update({ [V.DISPLAY_NAME]: 'Adobe_Paid--6m' });
};
exports.down = async () => {
  throw new Error('Restore the matching database backup to reverse the approved legacy duration correction.');
};
