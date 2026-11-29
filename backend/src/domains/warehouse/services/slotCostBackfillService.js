/**
 * Orchestrates historical daily vacant-slot cost recalculation.
 */
const { db, TABLES, COLS } = require("@/db");
const { getVietnamDateString } = require("@/utils/time");
const { calculateDailySlotCosts } = require("./slotCostService");
async function backfillSlotCosts({ fromDate, toDate } = {}) {
  const purchase = COLS.PURCHASE_ORDERS;
  let startStr = fromDate;
  if (!startStr) {
    // Tìm ngày đơn MAVN sớm nhất
    const earliestOrder = await db(TABLES.PURCHASE_ORDERS)
      .whereNotNull(purchase.ORDER_DATE)
      .orderBy(purchase.ORDER_DATE, "asc")
      .first();

    startStr = earliestOrder?.[purchase.ORDER_DATE]
      ? getVietnamDateString(earliestOrder[purchase.ORDER_DATE])
      : getVietnamDateString();
  }

  const endStr = toDate ? getVietnamDateString(toDate) : getVietnamDateString();

  console.log(`[SlotCostService] 🚀 Bắt đầu hồi tố chi phí slot từ ${startStr} đến ${endStr}...`);

  const current = new Date(`${startStr}T00:00:00+07:00`);
  const end = new Date(`${endStr}T00:00:00+07:00`);

  let daysCount = 0;
  let totalCostGenerated = 0;

  while (current <= end) {
    const curDateStr = getVietnamDateString(current);
    try {
      const res = await calculateDailySlotCosts(curDateStr);
      daysCount++;
      totalCostGenerated += res.totalVacantCost || 0;
    } catch (err) {
      console.error(`[SlotCostService] Lỗi tính ngày ${curDateStr}:`, err.message);
    }
    current.setUTCDate(current.getUTCDate() + 1);
  }

  console.log(
    `✅ [SlotCostService] Hoàn tất hồi tố ${daysCount} ngày. Tổng chi phí slot trống ghi nhận: ${totalCostGenerated.toLocaleString()} đ`
  );

  return {
    success: true,
    fromDate: startStr,
    toDate: endStr,
    daysProcessed: daysCount,
    totalCostGenerated,
  };
}

module.exports = { backfillSlotCosts };

