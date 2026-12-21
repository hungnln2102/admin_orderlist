const { catalogTerms } = require("@/domains/products/services/catalogTermQuery");
const { enqueueMessage } = require("@/domains/notifications/telegram/core/telegramClient");
const { 
  buildOrderCreatedMessage, 
  buildBatchOrderCreatedMessage,
  buildDueOrderMessage, 
  buildExpiredOrderMessage 
} = require("@/domains/notifications/telegram/builders/orderMessageBuilder");
const { db, TABLES } = require("@/db");
const { getVietnamDateString } = require("@/utils/time");
const { listBankAccounts } = require("@/domains/wallets/services/walletService");

async function resolveDefaultShopBankAccount() {
  try {
    const accounts = await listBankAccounts();
    return accounts.find((a) => a.isDefault && a.isActive) || accounts[0] || null;
  } catch {
    return null;
  }
}
const { fetchQrImageBytes } = require("@/domains/notifications/telegram/services/qr");
const { 
  TELEGRAM_CHAT_ID,
  ORDER_CREATED_TOPIC_ID, 
  ZERO_DAYS_TOPIC_ID, 
  FOUR_DAYS_TOPIC_ID,
  TELEGRAM_RENEWAL_TOPIC_ID,
  SEND_ORDER_NOTIFICATION 
} = require("@/domains/notifications/telegram/core/constants");

/**
 * Helper dùng chung: fetch QR (nếu đủ điều kiện) rồi enqueue 1 message vào topic.
 * Nếu QR thành công → gửi ảnh + caption. Nếu không → gửi text thuần.
 *
 * @param {{ topicId: string|number, text: string, bank: object|null, price: number }} opts
 */
async function enqueueOrderMessage({ topicId, text, bank, price, idempotencyKey = null, eventType = "GENERAL_MESSAGE" }) {
  let qrBuffer = null;

  if (price > 0 && bank?.accountNumber && (bank?.bankShortCode || bank?.bankBin)) {
    const qrResult = await fetchQrImageBytes({
      bankCode: bank.bankShortCode || bank.bankBin,
      bankBin: bank.bankBin,
      accountNumber: bank.accountNumber,
      amount: price,
      accountName: bank.accountHolder || "",
    }).catch(() => null);

    if (qrResult?.buffer) {
      qrBuffer = qrResult.buffer;
    }
  }

  if (qrBuffer) {
    return await enqueueMessage({
      chat_id: TELEGRAM_CHAT_ID,
      message_thread_id: topicId,
      photo: qrBuffer,
      caption: text,
      parse_mode: "HTML",
    }, { idempotencyKey, eventType });
  } else {
    return await enqueueMessage({
      chat_id: TELEGRAM_CHAT_ID,
      message_thread_id: topicId,
      text,
      parse_mode: "HTML",
    }, { idempotencyKey, eventType });
  }
}

/**
 * Hàm trừu tượng hóa việc bắn Telegram cho nhiều đơn cùng lúc (deduping).
 */
async function sendBulkTelegramOrders(orders = [], config) {
  if (!SEND_ORDER_NOTIFICATION) return;

  try {
    const { topicId, headerMessage, messageBuilder, includeQR } = config;

    // 1. Deduping logic
    const deduped = [];
    const seenCodes = new Set();
    for (const o of orders) {
      const code = String(o?.id_order ?? o?.idOrder ?? "").trim();
      if (code && seenCodes.has(code)) continue;
      if (code) seenCodes.add(code);
      deduped.push(o);
    }

    if (deduped.length === 0) return;

    const total = deduped.length;

    // 2. Gửi Header nếu có
    if (headerMessage) {
      const todayStr = new Date(new Date().getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
      await enqueueMessage({
        chat_id: TELEGRAM_CHAT_ID,
        message_thread_id: topicId,
        text: headerMessage,
        parse_mode: "HTML",
      }, {
        idempotencyKey: `bulk_header:${topicId}:${todayStr}`,
        eventType: "BULK_ORDER_HEADER",
      });
    }

    // 3. Resolve bank 1 lần cho cả batch
    const defaultBank = includeQR ? await resolveDefaultShopBankAccount() : null;

    // 4. Đẩy từng đơn vào hàng đợi
    const { resolveOrderCatalogPricing } = require("@/domains/products/services/catalogPricingService");
    let queued = 0;
    let skipped = 0;
    let failed = 0;

    for (let i = 0; i < deduped.length; i++) {
      let order = deduped[i];
      if (!order.productName && order.id_product) {
        const productName = await resolveProductName(order.id_product);
        order = { ...order, productName };
      }

      // Tra cứu trạng thái hoạt động của sản phẩm từ Catalog
      let isProductActive = true;
      try {
        const pricingInfo = await resolveOrderCatalogPricing(db, order);
        if (pricingInfo && pricingInfo.isActive === false) {
          isProductActive = false;
        }
      } catch (checkErr) {
        // Fallback mặc định là active nếu tra cứu lỗi
        isProductActive = true;
      }

      order = { ...order, is_active: isProductActive, isActive: isProductActive };

      const text = messageBuilder(order, i + 1, total, defaultBank);
      const price = Number(order.price) || 0;

      const orderCode = String(order?.id_order ?? order?.idOrder ?? order?.id ?? "").trim();
      const expDateStr = order.expired_at ? getVietnamDateString(order.expired_at) : "";
      let orderIdempotencyKey = null;
      let eventType = "DUE_ORDER_NOTIFICATION";

      if (topicId === FOUR_DAYS_TOPIC_ID) {
        orderIdempotencyKey = `order:${orderCode}:renew_reminder:${expDateStr}`;
        eventType = "ORDER_RENEW_REMINDER";
      } else if (topicId === ZERO_DAYS_TOPIC_ID) {
        orderIdempotencyKey = `order:${orderCode}:expired:${expDateStr}`;
        eventType = "ORDER_EXPIRED";
      } else {
        orderIdempotencyKey = `order:${orderCode}:bulk_item:${expDateStr}`;
      }

      const enqueued = await enqueueOrderMessage({
        topicId,
        text,
        bank: (includeQR && isProductActive) ? defaultBank : null,
        price: isProductActive ? price : 0,
        idempotencyKey: orderIdempotencyKey,
        eventType,
      });

      if (enqueued === true) {
        queued++;
      } else if (enqueued === false) {
        skipped++;
      } else {
        failed++;
      }
    }

    return { success: true, total: deduped.length, queued, skipped, failed };
  } catch (error) {
    const logger = require("@/utils/logger");
    logger.error("[OrderNotifier] Lỗi khi sendBulkTelegramOrders", { error: error.message });
    throw error;
  }
}

async function resolveProductName(rawProduct) {
  if (!rawProduct) return "";
  const str = String(rawProduct).trim();
  const num = Number(str);
  const isNumeric = Number.isFinite(num) && num >= 1 && String(num) === str;

  try {
    let variantRow = null;
    if (isNumeric) {
      variantRow = await catalogTerms(db).where("id", num).first();
    } else {
      variantRow = await catalogTerms(db)
        .where("display_name", str)
        .orWhere("variant_name", str)
        .first();
    }

    if (variantRow) {
      const variantName = variantRow.variant_name ? String(variantRow.variant_name).trim() : "";
      const displayName = variantRow.display_name ? String(variantRow.display_name).trim() : "";
      return displayName || variantName || str;
    }
  } catch (_e) {
    // Fallback về chuỗi ban đầu nếu lỗi query
  }
  return str;
}

/**
 * Thông báo đơn tạo mới — enrich productName từ DB trước rồi gửi QR.
 */
async function notifyOrderCreated(order) {
  if (!SEND_ORDER_NOTIFICATION) return;

  try {
    const productName = await resolveProductName(order.productName || order.id_product);
    const enrichedOrder = { ...order, productName };

    const defaultBank = await resolveDefaultShopBankAccount();
    const text = buildOrderCreatedMessage(enrichedOrder, defaultBank);
    const price = Number(order.price) || 0;

    await enqueueOrderMessage({
      topicId: ORDER_CREATED_TOPIC_ID,
      text,
      bank: defaultBank,
      price,
    });
  } catch (error) {
    const logger = require("@/utils/logger");
    logger.error("[OrderNotifier] Lỗi khi notifyOrderCreated", { error: error.message });
  }
}

async function notifyFourDaysRemaining(orders, warnDays = 4) {
  const total = orders.length;
  return await sendBulkTelegramOrders(orders, {
    topicId: FOUR_DAYS_TOPIC_ID,
    headerMessage: `☀️ THÔNG BÁO GIA HẠN (7:00 Sáng)\n\nPhát hiện ${total} đơn hàng cần gia hạn (còn ${warnDays} ngày):`,
    messageBuilder: buildDueOrderMessage,
    includeQR: true,
  });
}

async function notifyZeroDaysRemaining(orders) {
  return await sendBulkTelegramOrders(orders, {
    topicId: ZERO_DAYS_TOPIC_ID,
    headerMessage: null,
    messageBuilder: buildExpiredOrderMessage,
    includeQR: false,
  });
}

async function notifyBatchCreated(batch, orders) {
  if (!SEND_ORDER_NOTIFICATION) return;

  try {
    const defaultBank = await resolveDefaultShopBankAccount();
    const text = buildBatchOrderCreatedMessage(batch, orders, defaultBank);
    const price = Number(batch.totalAmount) || 0;

    await enqueueOrderMessage({
      topicId: ORDER_CREATED_TOPIC_ID,
      text,
      bank: defaultBank,
      price,
    });
  } catch (error) {
    const logger = require("@/utils/logger");
    logger.error("[OrderNotifier] Lỗi khi notifyBatchCreated", { error: error.message });
  }
}

async function notifyOrderRenewed(orderData) {
  if (!SEND_ORDER_NOTIFICATION) return;

  try {
    const { formatDateDMY, formatCurrency } = require("@/domains/notifications/telegram/builders/formatters");
    const orderCode = orderData.id_order || orderData.orderCode || "...";
    const customer = orderData.customer || "N/A";
    const daysAdded = orderData.daysAdded || 30;
    const expiryDate = orderData.newExpiredAt ? formatDateDMY(orderData.newExpiredAt) : "N/A";

    let rawProduct = orderData.id_product || orderData.productId;
    let price = orderData.price;

    // Nếu thiếu rawProduct hoặc price, query nhanh từ DB
    if ((!rawProduct || price == null) && (orderData.id_order || orderData.orderId)) {
      try {
        const { orderTable, orderRecord, purchaseColumn } = require("@/domains/orders/services/orderStorage");
        const code = orderData.id_order || orderData.orderCode;
        const orderColumns = require("@/db").COLS.ORDER_LIST;
        const purchaseRow = code ? await orderTable(db, true)
          .where(purchaseColumn(orderColumns.ID_ORDER), code).first() : null;
        const orderRow = purchaseRow ? orderRecord(purchaseRow, true) : await orderTable(db)
          .where(code ? { id_order: code } : { id: orderData.orderId })
          .select(orderColumns.ID_PRODUCT, orderColumns.PRICE).first();
        if (orderRow) {
          if (!rawProduct) rawProduct = orderRow.id_product;
          if (price == null) price = orderRow.price;
        }
      } catch (_dbErr) {
        // Tiếp tục fallback
      }
    }

    // Tra cứu chuẩn variant_name từ bảng business.variant theo chỉ đạo của Master
    let productName = orderData.display_name || orderData.displayName;
    if (!productName && rawProduct) {
      try {
        const str = String(rawProduct).trim();
        const num = Number(str);
        const isNumeric = Number.isFinite(num) && num >= 1 && String(num) === str;
        let variantRow = null;
        if (isNumeric) {
          variantRow = await catalogTerms(db).where("id", num).select("variant_name", "display_name").first();
        } else {
          variantRow = await catalogTerms(db)
            .where("display_name", str)
            .orWhere("variant_name", str)
            .select("variant_name", "display_name")
            .first();
        }
        if (variantRow) {
          productName = variantRow.display_name || variantRow.variant_name;
        }
      } catch (_vErr) {
        // Fallback
      }
    }

    if (!productName || !isNaN(Number(productName))) {
      productName = orderData.productName || (rawProduct && isNaN(Number(rawProduct)) ? rawProduct : "N/A");
    }

    const priceStr = price ? `${formatCurrency(price)} đ` : "";

    const lines = [
      `🎉 <b>Gia hạn đơn hàng thành công!</b>`,
      `📦 Sản phẩm: <b>${productName}</b>`,
      `🆔 Mã đơn: <code>${orderCode}</code>`,
      `👤 Khách hàng: <code>${customer}</code>`,
      daysAdded ? `⏳ Gia hạn thêm: <b>+${daysAdded} ngày</b>` : null,
      expiryDate ? `📆 Hạn dùng mới: <b>${expiryDate}</b>` : null,
      priceStr ? `💰 Số tiền: <b>${priceStr}</b>` : null,
    ].filter(Boolean);

    const topicId = Number.isFinite(TELEGRAM_RENEWAL_TOPIC_ID) 
      ? TELEGRAM_RENEWAL_TOPIC_ID 
      : (Number.isFinite(FOUR_DAYS_TOPIC_ID) ? FOUR_DAYS_TOPIC_ID : 2);

    enqueueMessage({
      chat_id: TELEGRAM_CHAT_ID,
      message_thread_id: topicId,
      text: lines.join("\n"),
      parse_mode: "HTML",
    });
  } catch (error) {
    const logger = require("@/utils/logger");
    logger.error("[OrderNotifier] Lỗi khi notifyOrderRenewed", { error: error.message });
  }
}

function escapeHtmlText(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function notifyBatchOrdersRenewed(batchData = {}) {
  if (!SEND_ORDER_NOTIFICATION) return;

  try {
    const orders = Array.isArray(batchData.orders) ? batchData.orders : [];
    const renewedOrders = orders.filter((o) => o && o.isRenewal);
    if (renewedOrders.length === 0) return;

    const { formatDateDMY, formatCurrency } = require("@/domains/notifications/telegram/builders/formatters");
    const batchCode = escapeHtmlText(batchData.batchCode || "BATCH");
    const customer = escapeHtmlText(batchData.customerName || renewedOrders[0]?.customer || "N/A");
    const totalAmount = Number(batchData.transferAmount || 0);

    const headerLines = [
      `🎉 <b>Gia hạn gộp đơn thành công!</b>`,
      `📦 Đợt gộp: <code>${batchCode}</code>`,
      `👤 Khách hàng: <code>${customer}</code>`,
      `🔢 Số đơn gia hạn: <b>${renewedOrders.length}/${orders.length} đơn</b>`,
      totalAmount > 0 ? `💰 Tổng thanh toán: <b>${formatCurrency(totalAmount)} đ</b>` : null,
      ``,
      `📋 <b>Chi tiết đơn gia hạn:</b>`,
    ].filter((line) => line !== null);

    const MAX_LEN = 3900;
    const itemLines = [];
    let hiddenCount = 0;

    for (let i = 0; i < renewedOrders.length; i++) {
      const o = renewedOrders[i];
      const code = escapeHtmlText(o.id_order || o.orderCode || "...");
      const info = o.information_order ? ` • <code>${escapeHtmlText(String(o.information_order).trim())}</code>` : "";
      const exp = o.newExpiredAt ? ` → ${formatDateDMY(o.newExpiredAt)}` : "";
      const line = `${i + 1}. <code>${code}</code>${info}${exp}`;

      const candidate = [...headerLines, ...itemLines, line].join("\n");
      if (candidate.length > MAX_LEN) {
        hiddenCount = renewedOrders.length - i;
        break;
      }
      itemLines.push(line);
    }

    if (hiddenCount > 0) {
      itemLines.push(`<i>... và ${hiddenCount} đơn gia hạn khác.</i>`);
    }

    const topicId = Number.isFinite(TELEGRAM_RENEWAL_TOPIC_ID)
      ? TELEGRAM_RENEWAL_TOPIC_ID
      : (Number.isFinite(FOUR_DAYS_TOPIC_ID) ? FOUR_DAYS_TOPIC_ID : 2);

    await enqueueMessage({
      chat_id: TELEGRAM_CHAT_ID,
      message_thread_id: topicId,
      text: [...headerLines, ...itemLines].join("\n"),
      parse_mode: "HTML",
    }, {
      idempotencyKey: `batch_renewed:${batchData.batchCode || batchData.batchId || Date.now()}`,
      eventType: "BATCH_ORDER_RENEWED",
    });
  } catch (error) {
    const logger = require("@/utils/logger");
    logger.error("[OrderNotifier] Lỗi khi notifyBatchOrdersRenewed", { error: error.message });
  }
}

module.exports = {
  sendOrderCreatedNotification: notifyOrderCreated,
  sendFourDaysRemainingNotification: notifyFourDaysRemaining,
  sendZeroDaysRemainingNotification: notifyZeroDaysRemaining,
  notifyOrderCreated,
  notifyOrderRenewed,
  notifyBatchOrdersRenewed,
  notifyFourDaysRemaining,
  notifyZeroDaysRemaining,
  notifyBatchCreated,
};
