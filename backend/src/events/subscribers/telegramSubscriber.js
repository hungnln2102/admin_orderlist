/**
 * telegramSubscriber.js (V2)
 * Event Subscriber lắng nghe các sự kiện hệ thống và gửi thông báo Telegram tự động
 */

const eventBus = require("@/events/eventBus");
const eventTypes = require("@/events/eventTypes");
const { orderNotifier, financeNotifier } = require("@/domains/notifications/telegram");

function registerTelegramSubscriber() {
  // 1. Lắng nghe Event Đơn Hàng Mới -> Bắn Telegram
  eventBus.on(eventTypes.ORDER_CREATED, async (orderData) => {
    try {
      console.log(`[TelegramSubscriber] Nhận sự kiện ORDER_CREATED cho đơn #${orderData.id_order || orderData.id}`);
      await orderNotifier.notifyOrderCreated(orderData);
    } catch (err) {
      console.error("[TelegramSubscriber] Lỗi khi xử lý ORDER_CREATED:", err.message);
    }
  });

  for (const eventType of [eventTypes.WEBHOOK_MONEY_IN, eventTypes.WEBHOOK_MONEY_OUT]) {
    eventBus.on(eventType, async (webhookData) => {
      try {
        await financeNotifier.notifyWebhookTransfer(webhookData, eventType);
      } catch (err) {
        console.error(`[TelegramSubscriber] Lỗi khi xử lý ${eventType}:`, err.message);
      }
    });
  }

  // 4. Lắng nghe Event Gia Hạn Thành Công (ORDER_RENEWED) -> Bắn Telegram vào Topic Gia Hạn (bỏ qua đơn thuộc Đợt Gộp)
  eventBus.on(eventTypes.ORDER_RENEWED, async (renewData) => {
    try {
      if (renewData?.isBatch || renewData?.skipRenewalNotification) {
        console.log(`[TelegramSubscriber] Bỏ qua ORDER_RENEWED lẻ cho đơn #${renewData.id_order || renewData.orderId} (đã gom vào thông báo Đợt Gộp).`);
        return;
      }
      console.log(`[TelegramSubscriber] Nhận sự kiện ORDER_RENEWED cho đơn #${renewData.id_order || renewData.orderId}`);
      if (typeof orderNotifier.notifyOrderRenewed === "function") {
        await orderNotifier.notifyOrderRenewed(renewData);
      }
    } catch (err) {
      console.error("[TelegramSubscriber] Lỗi khi xử lý ORDER_RENEWED:", err.message);
    }
  });

  // 4b. Lắng nghe Event Hoàn Tất Đợt Gộp (BATCH_PAYMENT_COMPLETED) -> Gom các đơn gia hạn thành 1 tin nhắn duy nhất
  eventBus.on(eventTypes.BATCH_PAYMENT_COMPLETED, async (batchData) => {
    try {
      const hasRenewals = Array.isArray(batchData?.orders) && batchData.orders.some((o) => o && o.isRenewal);
      if (!hasRenewals) return;
      console.log(`[TelegramSubscriber] Gom thông báo gia hạn Đợt Gộp #${batchData.batchCode} (${batchData.orders.filter((o) => o.isRenewal).length} đơn).`);
      if (typeof orderNotifier.notifyBatchOrdersRenewed === "function") {
        await orderNotifier.notifyBatchOrdersRenewed(batchData);
      }
    } catch (err) {
      console.error("[TelegramSubscriber] Lỗi khi xử lý BATCH_PAYMENT_COMPLETED:", err.message);
    }
  });

  // 5. Lắng nghe Event Thay Đổi Cấu Hình Hệ Thống -> Chỉ log nội bộ, không spam Telegram
  eventBus.on(eventTypes.SYSTEM_CONFIG_UPDATED, async (configData) => {
    const key = configData?.key || "N/A";
    const actor = configData?.updated_by || "Admin";
    console.log(`[TelegramSubscriber] Cấu hình hệ thống [${key}] đã được cập nhật bởi [${actor}].`);
  });

  console.log("✅ [EventBus] Telegram Event Subscriber registered successfully.");
}

module.exports = { registerTelegramSubscriber };
