const { db } = require("@/db");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const systemConfigService = require("@/domains/system/services/systemConfigService");
const { syncRenewRequiredOrdersPricing } = require("@/domains/products/services/catalogPricingService");
const { withAdvisoryLock } = require("../withAdvisoryLock");
const { notifyFourDaysRemaining } = require("@/domains/notifications/telegram/dispatchers/orderNotifier");

const { selectOrdersAtExpiry } = require("../orderExpiry");

/**
 * Task rà soát & thông báo cho các đơn hàng còn đúng N ngày sử dụng (Nhắc nhở gia hạn lúc 7h sáng)
 * Chỉ thông báo duy nhất tại mốc warnDays (mặc định đúng 4 ngày) theo chỉ đạo của Master.
 */
async function notifyFourDaysTask(trigger = "cron") {
  return withAdvisoryLock("notify_four_days", async () => {
    const warnDays = systemConfigService.getInteger("RENEWAL_WARN_DAYS", 4, 0, 365);
    console.log(`[CRON 7H] Bắt đầu rà soát đơn hàng còn đúng ${warnDays} ngày hết hạn (Trigger: ${trigger})...`);

    try {
      const pricingSync = await syncRenewRequiredOrdersPricing();
      console.log(`[CRON 7H] Đồng bộ ${pricingSync.updatedCount} đơn cần gia hạn theo bảng giá Catalog mới nhất.`);
      const orders = await selectOrdersAtExpiry(db, warnDays, [ORDER_STATUS.PAID, ORDER_STATUS.RENEW_REQUIRED]);
      console.log(`[CRON 7H] Tìm thấy ${orders.length} đơn hàng còn đúng ${warnDays} ngày hết hạn.`);

      for (const order of orders) {
        console.log(` -> Đơn #${order.id_order || order.id} (${order.customer}): Còn ${order.days_left} ngày (Hạn: ${order.expired_at})`);
      }

      if (orders.length > 0) {
        await notifyFourDaysRemaining(orders, warnDays);
      }

      return {
        success: true,
        count: orders.length,
        pricingUpdatedCount: pricingSync.updatedCount,
        orders,
        timestamp: new Date().toISOString(),
      };
    } catch (err) {
      console.error("[CRON 7H] Lỗi khi chạy task notifyFourDaysTask:", err);
      throw err;
    }
  });
}

module.exports = { notifyFourDaysTask };
