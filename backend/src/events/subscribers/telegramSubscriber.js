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

  // 4. Lắng nghe Event Gia Hạn Thành Công (ORDER_RENEWED) -> Bắn Telegram vào Topic Gia Hạn
  eventBus.on(eventTypes.ORDER_RENEWED, async (renewData) => {
    try {
      console.log(`[TelegramSubscriber] Nhận sự kiện ORDER_RENEWED cho đơn #${renewData.id_order || renewData.orderId}`);
      if (typeof orderNotifier.notifyOrderRenewed === "function") {
        await orderNotifier.notifyOrderRenewed(renewData);
      }
    } catch (err) {
      console.error("[TelegramSubscriber] Lỗi khi xử lý ORDER_RENEWED:", err.message);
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
