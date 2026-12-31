const { db, TABLES, withTransaction } = require("@/db");
const { publishEventInTrx, EVENTS } = require("@/events");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { isRenewalOrder, calculateNewExpiry } = require("./orderPaymentService");
const { getDefaultShopBank } = require("./orderQueryService");
const { buildVietQrImageUrl } = require("@/utils/qrUrl");
const { ensureSupplierCostLog } = require("./supplierCostLogService");
const { isMavrykSupplier } = require("@/domains/suppliers/utils/supplierCheck");
const { excludeOrderFromPendingBatches } = require("@/domains/invoices/services/batchPaymentService");
const { calculateRemainingDaysVietnam } = require("@/utils/time");
const { orderTable: getOrderTable } = require("./orderStorage");
const { assertNoPartialPayment } = require("./orderReceiptCycle");

async function emitOrderEvent(trx, eventName, payload) {
  const aggregateId = payload.orderId || payload.order_id || payload.id || payload.id_order || "";
  const aggregateType = eventName.startsWith("WAREHOUSE_")
    ? "WAREHOUSE"
    : eventName.startsWith("SUPPLIER_")
      ? "SUPPLIER"
      : "ORDER";

  return publishEventInTrx(trx, {
    eventName,
    aggregateType,
    aggregateId,
    action: payload.action || eventName,
    beforeState: payload.old_values || payload.beforeState || null,
    afterState: payload.new_values || payload.afterState || (eventName === EVENTS.ORDER_CREATED ? payload : null),
    changedFields: payload.changes || payload.changed_fields || {},
    source: "ORDER_SERVICE",
    payload,
  });
}

/**
 * Tính số tiền còn lại của đơn hàng dựa trên thời gian sử dụng
 */
function calculateOrderRemainingValue(order, baseAmount) {
  if (!order) return 0;
  const cost = baseAmount != null ? Number(baseAmount) || 0 : Number(order.cost || order.price || 0);
  if (cost <= 0) return 0;
  if (!order.expired_at) return cost;

  const remainingDays = calculateRemainingDaysVietnam(order.expired_at);
  if (remainingDays <= 0) return 0;

  const totalDays = Math.max(Number(order.days || 365), 1);
  return Math.min(cost, Math.max(0, Math.round((cost / totalDays) * remainingDays)));
}

function resolveBaseOrderPrice(order) {
  const p = Number(order?.price || 0);
  const g = Number(order?.gross_selling_price || 0);
  if (p > 0 && g > 0 && p > g && Math.round(p - g) >= 1 && Math.round(p - g) <= 100) {
    return g;
  }
  if (p > 0 && g <= 0) {
    const rem = Math.round(p) % 100;
    if (rem >= 1 && rem <= 99) return p - rem;
  }
  return p;
}

async function payOrderWithCredit(id, creditNoteIdOrIds, { waiveSuffix = false } = {}) {
  const rawIds = Array.isArray(creditNoteIdOrIds) ? creditNoteIdOrIds : [creditNoteIdOrIds];
  const uniqueIds = [...new Set(rawIds.map((item) => Number(item)).filter((n) => Number.isSafeInteger(n) && n > 0))];
  if (uniqueIds.length === 0) {
    throw new Error("Thiếu mã credit hợp lệ.");
  }

  return await withTransaction(async (trx) => {
    const order = await getOrderTable(trx).where({ id: Number(id) }).forUpdate().first();
    if (!order) throw new Error("Không tìm thấy đơn hàng.");
    assertNoPartialPayment(order);

    const lockedNotes = await trx(TABLES.REFUND_CREDIT_NOTES)
      .whereIn("id", uniqueIds)
      .orderBy("id", "asc")
      .forUpdate();
    const noteById = new Map(lockedNotes.map((row) => [Number(row.id), row]));
    const orderedNotes = uniqueIds.map((noteId) => noteById.get(noteId)).filter(Boolean);
    if (orderedNotes.length !== uniqueIds.length) {
      throw new Error("Không tìm thấy mã credit.");
    }

    if (![ORDER_STATUS.UNPAID, ORDER_STATUS.RENEW_REQUIRED].includes(order.status)) {
      throw new Error("Chỉ đơn chưa thanh toán hoặc cần gia hạn mới có thể thanh toán bằng credit.");
    }

    for (const note of orderedNotes) {
      if (!["OPEN", "PARTIALLY_APPLIED"].includes(note.status)) {
        throw new Error(`Credit ${note.credit_code} không còn hiệu lực để thanh toán.`);
      }
    }

    const fullPrice = Number(order.price || 0);
    const basePrice = resolveBaseOrderPrice(order);
    const alreadyApplied = Number(order.credit_paid_amount || 0);
    const fullRemaining = Math.max(0, fullPrice - alreadyApplied);
    const baseRemaining = Math.max(0, basePrice - alreadyApplied);

    if (fullPrice <= 0) {
      throw new Error("Số tiền đơn hàng phải lớn hơn 0 để thanh toán bằng credit.");
    }

    if (fullRemaining <= 0) {
      throw new Error("Đơn hàng đã đủ số tiền Credit trước đó.");
    }

    const totalAvailable = orderedNotes.reduce(
      (sum, note) => sum + Math.max(0, Number(note.available_amount || 0)),
      0
    );
    if (totalAvailable <= 0) {
      throw new Error("Credit không còn số dư khả dụng.");
    }

    const shouldWaiveSuffix = Boolean(waiveSuffix) && baseRemaining > 0 && totalAvailable >= baseRemaining;
    const remainingAmount = shouldWaiveSuffix ? baseRemaining : fullRemaining;

    let remainingToCover = remainingAmount;
    let appliedAmount = 0;

    for (const creditNote of orderedNotes) {
      if (remainingToCover <= 0) break;
      const availableAmount = Math.max(0, Number(creditNote.available_amount || 0));
      const deduct = Math.min(availableAmount, remainingToCover);
      if (deduct <= 0) continue;

      await trx(TABLES.REFUND_CREDIT_APPLICATIONS).insert({
        credit_note_id: creditNote.id,
        target_order_list_id: order.id,
        target_order_code: order.id_order,
        applied_amount: deduct,
        note: `Thanh toán đơn #${order.id_order} bằng credit ${creditNote.credit_code}`,
        applied_by: "ADMIN",
        applied_at: trx.raw("clock_timestamp()"),
      });

      const newAvailable = availableAmount - deduct;
      const newStatus = newAvailable <= 0 ? "FULLY_APPLIED" : "PARTIALLY_APPLIED";
      await trx(TABLES.REFUND_CREDIT_NOTES)
        .where({ id: creditNote.id })
        .update({
          available_amount: newAvailable,
          status: newStatus,
          updated_at: db.fn.now(),
        });

      appliedAmount += deduct;
      remainingToCover -= deduct;
    }

    if (appliedAmount <= 0) {
      throw new Error("Credit không còn số dư khả dụng.");
    }

    const isRenewal = isRenewalOrder(order.status);
    const totalCreditPaid = alreadyApplied + appliedAmount;
    const isFullyPaid = appliedAmount >= remainingAmount;
    const updateFields = {
      status: isFullyPaid ? ORDER_STATUS.PAID : order.status,
      payment_method: isFullyPaid ? "credit" : "credit_partial",
      credit_paid_amount: totalCreditPaid,
      ...(isFullyPaid ? { was_paid: true } : {}),
    };

    let renewal = null;
    if (isRenewal && isFullyPaid) {
      renewal = await calculateNewExpiry(order, { trx });
      updateFields.order_date = renewal.newOrderDate;
      updateFields.expired_at = renewal.newExpiredAt;
      updateFields.days = renewal.days;
    }

    const [updatedOrder] = await getOrderTable(trx)
      .where({ id: order.id })
      .update(updateFields)
      .returning("*");


    if (!isFullyPaid) {
      const defaultBank = await getDefaultShopBank(trx);
      const remainingToPay = Math.max(0, remainingAmount - appliedAmount);
      const bankAccount = defaultBank?.account_number || defaultBank?.accountNumber;
      const bankCode = defaultBank?.bank_bin || defaultBank?.bankBin || defaultBank?.bank_short_code || defaultBank?.bankShortCode;
      const qrUrl = bankAccount && bankCode
        ? buildVietQrImageUrl({
          bankCode,
          accountNumber: bankAccount,
          amount: remainingToPay,
          accountName: defaultBank.account_holder || defaultBank.accountHolder || "",
        })
        : "";
      return {
        ...updatedOrder,
        success: true,
        partial: true,
        appliedAmount,
        remainingAmount: remainingToPay,
        vietqr_url: qrUrl,
      };
    }

    await excludeOrderFromPendingBatches(trx, order.id);

    const isSupplierMavryk = await isMavrykSupplier(trx, updatedOrder);
    const effectiveCost = isSupplierMavryk ? 0 : Number(updatedOrder.cost || 0);
    const revenueAmount = shouldWaiveSuffix ? basePrice : fullPrice;
    const paidAt = new Date();

    const supplierCostLog = await ensureSupplierCostLog({
      trx,
      order: updatedOrder,
      isRenewal,
    });
    if (supplierCostLog.inserted) {
      await emitOrderEvent(trx, EVENTS.SUPPLIER_COST_ADDED, {
        cost: supplierCostLog.importCost,
        supplier_id: supplierCostLog.supplierId,
        summary: `Thêm chi phí nhập hàng cho đơn #${updatedOrder.id_order} thanh toán bằng credit: ${supplierCostLog.importCost} ₫`,
      });
    }

    await emitOrderEvent(trx, EVENTS.ORDER_PAID, {
      orderId: updatedOrder.id,
      id_order: updatedOrder.id_order,
      customer: updatedOrder.customer,
      amount: revenueAmount,
      revenueAmount,
      creditPaidAmount: totalCreditPaid,
      transactionDate: paidAt,
      cost: effectiveCost,
      isSupplierMavryk,
      supply_id: updatedOrder.supply_id,
      status: updatedOrder.status,
      order_date: updatedOrder.order_date,
      updated_at: updatedOrder.updated_at,
      isRenewal,
      paymentMethod: "credit",
      action: "CREDIT_PAYMENT",
      old_values: order,
      new_values: updatedOrder,
      changes: updateFields,
    });

    if (isRenewal) {
      await emitOrderEvent(trx, EVENTS.ORDER_RENEWED, {
        orderId: updatedOrder.id,
        id_order: updatedOrder.id_order,
        id_product: updatedOrder.id_product,
        customer: updatedOrder.customer,
        newOrderDate: updatedOrder.order_date,
        newExpiredAt: updatedOrder.expired_at,
        daysAdded: renewal?.days ?? updatedOrder.days,
        monthsAdded: renewal?.monthsAdded ?? null,
        action: "CREDIT_PAYMENT",
        old_values: order,
        new_values: updatedOrder,
        changes: updateFields,
      });
    }

    return updatedOrder;
  });
}

module.exports = {
  payOrderWithCredit,
  calculateOrderRemainingValue,
};

