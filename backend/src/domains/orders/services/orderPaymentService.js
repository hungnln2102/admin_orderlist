/**
 * orderPaymentService.js (V2)
 * Dịch vụ xử lý Thanh Toán & Gia Hạn Đơn Hàng - Dùng chung cho:
 *   1. Luồng tự động: Webhook SePay/Ngân Hàng
 *   2. Luồng thủ công: Admin phân bổ biên lai bằng tay
 *
 * Đảm bảo: Cập nhật trạng thái đơn, cộng ngày gia hạn, phát EventBus đều đi qua 1 điểm duy nhất.
 */
const { db, TABLES, COLS } = require("@/db");
const { assertNoPartialPayment } = require("./orderReceiptCycle");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { publishEventInTrx, EVENTS } = require("@/events");
const { getVietnamDateString } = require("@/utils/time");
const { isMavrykSupplier } = require("@/domains/suppliers/utils/supplierCheck");
const { ensureSupplierCostLog } = require("./supplierCostLogService");

const { validateDuration } = require("@/domains/products/utils/packageTerm");
const { addTermToDate } = require("@/domains/products/utils/termDates");

async function resolveRenewalTerm(order, options = {}) {
  if (options.months != null) return validateDuration(options.months, "month");
  if (options.days != null) return validateDuration(options.days, "day");
  const id = Number(order?.[COLS.ORDER_LIST.ID_PRODUCT]);
  if (Number.isSafeInteger(id) && id > 0) {
    const T = COLS.PACKAGE_TERM;
    const term = await (options.trx || db)(TABLES.PACKAGE_TERM).where(T.ID, id)
      .select(T.DURATION_VALUE, T.DURATION_UNIT).first();
    if (!term) throw new Error(`Package term #${id} does not exist.`);
    return validateDuration(term[T.DURATION_VALUE], term[T.DURATION_UNIT]);
  }
  // Historical orders without a catalog ID retain their stored day count.
  return validateDuration(order?.days, "day");
}

async function resolveMonthsToAdd(order, options = {}) {
  const term = await resolveRenewalTerm(order, options);
  return term.duration_unit === "month" ? term.duration_value : 0;
}

function isRenewalOrder(status) {
  if (!status) return false;
  const normalized = String(status).trim().toUpperCase();
  return (
    normalized === ORDER_STATUS.RENEW_REQUIRED ||
    normalized.includes("GIA HẠN") ||
    normalized.includes("GIA HAN")
  );
}

/**
 * Tính ngày bắt đầu mới và ngày hết hạn mới khi gia hạn đơn hàng.
 * Chuẩn hóa theo chỉ đạo của Master:
 * - Ngày bắt đầu mới = Ngày hết hạn hiện tại + 1 ngày
 * - Ngày hết hạn mới = hạn cũ + thời hạn trong catalog (ngày hoặc tháng lịch).
 *
 * @param {object|string|Date} orderOrExpiry - Đối tượng order (hoặc chuỗi expired_at)
 * @param {object|number} [optionsOrDays={}] - Options bổ sung (trx, months, days) hoặc số ngày
 * @returns {Promise<{newOrderDate: string, newExpiredAt: string, days: number, monthsAdded: number} & string>}
 */
async function calculateNewExpiry(orderOrExpiry, optionsOrDays = {}) {
  let order = {};
  let options = {};

  if (typeof orderOrExpiry === "string" || orderOrExpiry instanceof Date) {
    order = { expired_at: orderOrExpiry };
    if (typeof optionsOrDays === "number") {
      options = { days: optionsOrDays };
    } else if (optionsOrDays && typeof optionsOrDays === "object") {
      options = optionsOrDays;
    }
  } else if (orderOrExpiry && typeof orderOrExpiry === "object") {
    order = orderOrExpiry;
    if (typeof optionsOrDays === "number") {
      options = { days: optionsOrDays };
    } else if (optionsOrDays && typeof optionsOrDays === "object") {
      options = optionsOrDays;
    }
  }

  const term = await resolveRenewalTerm(order, options);
  const expStr = getVietnamDateString(order?.expired_at || options.currentExpiredAt || new Date());
  const newOrderDate = addTermToDate(expStr, 1, "day");
  const newExpiredAt = addTermToDate(expStr, term.duration_value, term.duration_unit);
  const newDays = Math.round((Date.parse(`${newExpiredAt}T00:00:00Z`) - Date.parse(`${expStr}T00:00:00Z`)) / 86400000);
  return {
    newOrderDate, newExpiredAt, days: newDays,
    monthsAdded: term.duration_unit === "month" ? term.duration_value : 0,
    duration_value: term.duration_value, duration_unit: term.duration_unit,
    toString() { return newExpiredAt; },
  };
}

/**
 * Xử lý cập nhật Đơn hàng khi nhận thanh toán thành công.
 * Cập nhật trạng thái sang PAID, cộng ngày gia hạn (nếu có), và bắn EventBus.
 *
 * @param {import('knex').Knex.Transaction} trx - Knex transaction đang mở
 * @param {object} order - Bản ghi đơn hàng gốc từ DB (bắt buộc có id, id_order, status, days, expired_at)
 * @param {number} amount - Số tiền thanh toán
 * @param {object} options
 * @param {number} options.receiptId - ID biên lai đi kèm
 * @param {string} [options.action] - Nhãn hành động (VD: "WEBHOOK_PAYMENT_MATCH", "ADMIN_MANUAL_ALLOCATE")
 * @returns {Promise<{updatedOrder: object, isRenewal: boolean, newExpiredAt: string|null, newOrderDate: string|null}>}
 */
async function processOrderPayment(trx, order, amount, options = {}) {
  const {
    receiptId,
    action = "PAYMENT_RECEIVED",
    transactionDate,
    unlistedAmountDelta = 0,
    unlistedCountDelta = 0,
    isBatch = false,
    skipFinanceNotification = false,
    skipRenewalNotification = false,
  } = options;

  if (
    ![
      ORDER_STATUS.UNPAID,
      ORDER_STATUS.RENEW_REQUIRED,
      ORDER_STATUS.PROCESSING,
    ].includes(order.status)
  ) {
    throw new Error(
      `Đơn hàng ${order.id_order} đang ở trạng thái ${order.status}, không thể ghi nhận thanh toán.`
    );
  }

  const { cycle } = options;
  if (!cycle) assertNoPartialPayment(order);
  const revenueAmount = cycle ? cycle.received + cycle.credit : amount;
  const isRenewal = isRenewalOrder(order.status);

  // Xây dựng object update
  const updateFields = {
    status: ORDER_STATUS.PAID,
    was_paid: true,
    ...(cycle && {
      [COLS.ORDER_LIST.PAYMENT_CYCLE]: cycle,
      [COLS.ORDER_LIST.CREDIT_PAID_AMOUNT]: cycle.credit,
      [COLS.ORDER_LIST.PRICE]: cycle.price,
      [COLS.ORDER_LIST.GROSS_SELLING_PRICE]: cycle.basePrice,
    }),
  };

  let newExpiredAt = null;
  let newOrderDate = null;
  let newDays = Number(order.days || 365);
  let monthsAdded = 1;

  if (isRenewal) {
    const renewal = await calculateNewExpiry(order, { trx });
    newOrderDate = renewal.newOrderDate;
    newExpiredAt = renewal.newExpiredAt;
    newDays = renewal.days;
    monthsAdded = renewal.monthsAdded;

    updateFields.order_date = newOrderDate;
    updateFields.expired_at = newExpiredAt;
    updateFields.days = newDays;

    if (!cycle && amount > 0) {
      updateFields.price = amount;
      updateFields.gross_selling_price = amount;
    }
  }

  // Cập nhật Đơn hàng trong transaction
  const [updatedOrder] = await trx(TABLES.ORDER_LIST)
    .where({ id: order.id })
    .update(updateFields)
    .returning("*");

  // Kiểm tra xem NCC có phải là Mavryk (Chủ shop) hay không.
  // Nếu là Mavryk -> Không phát sinh chi phí nhập NCC, không tạo công nợ NCC.
  const isSupplierMavryk = await isMavrykSupplier(trx, order);
  const effectiveCost = isSupplierMavryk ? 0 : Number(order.cost || 0);
  const supplyId = order.supply_id ? Number(order.supply_id) : null;

  // Ghi nhận chi phí nhập NCC khi gia hạn thành công (chu kỳ mới, chỉ áp dụng cho NCC ngoài)
  const supplierCostLog = await ensureSupplierCostLog({
    trx,
    order: updatedOrder,
    isRenewal,
  });
  const supplierCostInserted = supplierCostLog.inserted;
  await publishEventInTrx(trx, {
    eventName: EVENTS.ORDER_PAID,
    aggregateType: "ORDER",
    aggregateId: updatedOrder.id,
    action,
    beforeState: order,
    afterState: updatedOrder,
    changedFields: updateFields,
    source: "ORDER_PAYMENT_SERVICE",
    payload: {
      orderId: updatedOrder.id,
      id_order: updatedOrder.id_order,
      customer: updatedOrder.customer,
      amount,
      revenueAmount,
      transactionDate,
      ...(cycle && { paymentCycleId: cycle.id, suffixWaivedAmount: cycle.waived, creditPaidAmount: cycle.credit }),
      cost: effectiveCost,
      isSupplierMavryk,
      supply_id: supplyId,
      status: updatedOrder.status,
      order_date: updatedOrder.order_date,
      updated_at: updatedOrder.updated_at,
      receiptId,
      isRenewal,
      action,
      unlistedAmountDelta,
      unlistedCountDelta,
      isBatch: Boolean(isBatch),
      skipFinanceNotification: Boolean(skipFinanceNotification),
    },
  });

  if (isRenewal) {
    await publishEventInTrx(trx, {
      eventName: EVENTS.ORDER_RENEWED,
      aggregateType: "ORDER",
      aggregateId: updatedOrder.id,
      action,
      beforeState: order,
      afterState: updatedOrder,
      changedFields: updateFields,
      source: "ORDER_PAYMENT_SERVICE",
      payload: {
        orderId: updatedOrder.id,
        id_order: updatedOrder.id_order,
        id_product: updatedOrder.id_product,
        customer: updatedOrder.customer,
        newOrderDate: updatedOrder.order_date,
        newExpiredAt: updatedOrder.expired_at,
        daysAdded: newDays,
        monthsAdded,
        receiptId,
        action,
        productName: updatedOrder.product_name || updatedOrder.package_name || updatedOrder.id_product,
        slot: updatedOrder.slot,
        information_order: updatedOrder.information_order,
        price: revenueAmount,
        cost: effectiveCost,
        isSupplierMavryk,
        isBatch: Boolean(isBatch),
        skipRenewalNotification: Boolean(skipRenewalNotification || isBatch),
      },
    });

    if (supplierCostInserted) {
      await publishEventInTrx(trx, {
        eventName: EVENTS.SUPPLIER_COST_ADDED,
        aggregateType: "SUPPLIER_COST",
        aggregateId: updatedOrder.id,
        action: "CREATE",
        afterState: {
          order_list_id: updatedOrder.id,
          supply_id: supplyId,
          id_order: updatedOrder.id_order,
          import_cost: effectiveCost,
        },
        source: "ORDER_PAYMENT_SERVICE",
        payload: {
          cost: effectiveCost,
          supplier_id: supplyId,
          order_id: updatedOrder.id,
          id_order: updatedOrder.id_order,
        },
      });
    }
  }

  // Tự động đối soát và loại trừ đơn hàng khỏi các đợt gộp PENDING còn hiệu lực (nếu có)
  if (supplierCostInserted && !isRenewal) {
    await publishEventInTrx(trx, {
      eventName: EVENTS.SUPPLIER_COST_ADDED,
      aggregateType: "SUPPLIER_COST",
      aggregateId: updatedOrder.id,
      action: "CREATE",
      afterState: {
        order_list_id: updatedOrder.id,
        supply_id: supplierCostLog.supplierId,
        id_order: updatedOrder.id_order,
        import_cost: supplierCostLog.importCost,
      },
      source: "ORDER_PAYMENT_SERVICE",
      payload: {
        cost: supplierCostLog.importCost,
        supplier_id: supplierCostLog.supplierId,
        order_id: updatedOrder.id,
        id_order: updatedOrder.id_order,
      },
    });
  }
  try {
    const { excludeOrderFromPendingBatches } = require("@/domains/invoices/services/batchPaymentService");
    await excludeOrderFromPendingBatches(trx, updatedOrder.id_order, "Đã thanh toán");
  } catch (exErr) {
    console.warn(`[OrderPayment] Bỏ qua loại trừ batch cho đơn ${updatedOrder.id_order}:`, exErr.message);
  }

  return { updatedOrder, isRenewal, newExpiredAt, newOrderDate };
}

module.exports = {
  processOrderPayment,
  isRenewalOrder,
  calculateNewExpiry,
  resolveMonthsToAdd,
};
