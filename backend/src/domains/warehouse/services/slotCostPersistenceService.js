/**
 * Persists daily vacant-slot cost logs atomically and returns the finance delta.
 */
const { TABLES, COLS, withTransaction } = require("@/db");

const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

async function persistDailySlotCostLogs({ date, logs, totalVacantCost }) {
  const column = COLS.PACKAGE_SLOT_DAILY_LOGS;
  return withTransaction(async (trx) => {
    const existingLogs = await trx(TABLES.PACKAGE_SLOT_DAILY_LOGS)
      .where(column.LOG_DATE, date)
      .select(column.VACANT_COST);

    const previousTotalVacantCost = existingLogs.reduce(
      (sum, row) => sum + toNumber(row[column.VACANT_COST]),
      0
    );

    if (logs.length > 0) {
      const rows = logs.map(({ [column.IMPORT_ORDER_ID]: legacyId, ...log }) => ({
        ...log,
        [column.UPDATED_AT]: trx.fn.now(),
      }));
      await trx(TABLES.PACKAGE_SLOT_DAILY_LOGS)
        .insert(rows)
        .onConflict([column.LOG_DATE, column.PACKAGE_PRODUCT_ID, column.PURCHASE_ORDER_ID])
        .merge([
          column.IMPORT_ORDER_CODE,
          column.ACCOUNT_USERNAME,
          column.TOTAL_SLOTS,
          column.OCCUPIED_SLOTS,
          column.VACANT_SLOTS,
          column.COST_PER_SLOT_DAY,
          column.VACANT_COST,
          column.NOTE,
          column.METADATA,
          column.UPDATED_AT,
        ]);
    }

    const costDelta = Math.round((totalVacantCost - previousTotalVacantCost) * 100) / 100;
    return { previousTotalVacantCost, costDelta };
  });
}

module.exports = { persistDailySlotCostLogs };
