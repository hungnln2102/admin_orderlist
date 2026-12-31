const { COLS } = require("@/db");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const systemConfigService = require("@/domains/system/services/systemConfigService");
const {
  getOrderPrefix,
  resolveOrderCatalogPricing,
  syncRenewRequiredOrdersPricing,
} = require("@/domains/products/services/catalogPricingService");
const {
  getAvailableSuffix,
  applySuffixToPrice,
  extractSlotSuffix,
} = require("@/domains/payments/services/slotSuffixService");
const { withTransactionalAdvisoryLock } = require("../withAdvisoryLock");

const { orderTable } = require("@/domains/orders/services/orderStorage");
const { todaySql } = require("../orderExpiry");

/**
 * Task cập nhật trạng thái đơn hàng dựa theo ngày hết hạn (expired_at)
 * - Đơn có (expired_at - hôm nay) < 0 và đang ở PAID / RENEW_REQUIRED -> Đổi thành EXPIRED (GIỮ NGUYÊN GIÁ)
 * - Đơn có 0 <= (expired_at - hôm nay) <= warnDays và đang ở PAID -> Đổi thành RENEW_REQUIRED (LẤY GIÁ CATALOG + CẤP SLOT SUFFIX)
 * - Đồng bộ lại giá theo Catalog mới nhất cho toàn bộ đơn đang ở RENEW_REQUIRED (Cố định slot suffix)
 * - TUYỆT ĐỐI GIỮ NGUYÊN GIÁ CHO ĐƠN ĐÃ THANH TOÁN (PAID) VÀ ĐÃ HẾT HẠN (EXPIRED)
 */
async function updateOrderStatusTask(trigger = "cron") {
  return withTransactionalAdvisoryLock("update_order_status", async (trx) => {
    const warnDays = systemConfigService.getInteger("RENEWAL_WARN_DAYS", 4, 0, 365);
    console.log(`[CRON 0H] Bắt đầu cập nhật trạng thái đơn hàng (Trigger: ${trigger}, warnDays: ${warnDays})...`);

    try {
      let expiredCount = 0;
      let renewalCount = 0;
      for (const purchase of [false, true]) {
        const column = purchase ? COLS.PURCHASE_ORDERS : COLS.ORDER_LIST;
        expiredCount += await orderTable(trx, purchase)
          .modify((query) => {
            if (!purchase) query.whereRaw("?? ->> 'settled' IS DISTINCT FROM 'false'", [column.PAYMENT_CYCLE]);
          })
          .whereRaw(`(??::date - ${todaySql}) < 0`, [column.EXPIRED_AT])
          .whereIn(column.STATUS, [ORDER_STATUS.PAID, ORDER_STATUS.RENEW_REQUIRED, "Đã Thanh Toán", "Cần Gia Hạn"])
          .update({ [column.STATUS]: ORDER_STATUS.EXPIRED });

        if (purchase) {
          renewalCount += await orderTable(trx, true)
            .whereRaw(`(??::date - ${todaySql}) BETWEEN 0 AND ?`, [column.EXPIRED_AT, warnDays])
            .whereIn(column.STATUS, [ORDER_STATUS.PAID, "Đã Thanh Toán"])
            .update({ [column.STATUS]: ORDER_STATUS.RENEW_REQUIRED });
        } else {
          const dueOrders = await orderTable(trx, false)
            .whereRaw(`(??::date - ${todaySql}) BETWEEN 0 AND ?`, [column.EXPIRED_AT, warnDays])
            .whereIn(column.STATUS, [ORDER_STATUS.PAID, "Đã Thanh Toán"])
            .select(
              column.ID,
              column.ID_ORDER,
              column.ID_PRODUCT,
              column.INFORMATION_ORDER,
              column.PRICE,
              column.GROSS_SELLING_PRICE,
              column.COST,
              column.SUPPLY_ID,
              column.STATUS
            )
            .forUpdate();

          for (const order of dueOrders) {
            const { catalogBasePrice, catalogCostPrice } = await resolveOrderCatalogPricing(trx, order);
            let basePrice = 0;
            if (catalogBasePrice > 0) {
              basePrice = catalogBasePrice;
            } else if (getOrderPrefix(order[column.ID_ORDER]) !== "MAVT") {
              if (order[column.GROSS_SELLING_PRICE] != null) {
                basePrice = Number(order[column.GROSS_SELLING_PRICE] || 0);
              } else {
                const rawPrice = Number(order[column.PRICE] || 0);
                const oldSuffix = extractSlotSuffix(order) || 0;
                basePrice = Math.max(0, rawPrice - oldSuffix);
              }
            }

            let finalPrice = 0;
            if (basePrice > 0) {
              const newSuffix = await getAvailableSuffix(trx, order[column.ID]);
              finalPrice = applySuffixToPrice(basePrice, newSuffix);
            }

            const updateData = {
              [column.STATUS]: ORDER_STATUS.RENEW_REQUIRED,
              [column.PAYMENT_CYCLE]: null,
              [column.CREDIT_PAID_AMOUNT]: 0,
              [column.GROSS_SELLING_PRICE]: basePrice,
              [column.PRICE]: finalPrice,
            };
            if (catalogCostPrice != null && Number.isFinite(catalogCostPrice)) {
              updateData[column.COST] = catalogCostPrice;
            }

            renewalCount += await orderTable(trx, false)
              .where({ [column.ID]: order[column.ID] })
              .update(updateData);
          }
        }
      }
      console.log(`[CRON 0H] Expiration transition completed for ${expiredCount} orders.`);
      console.log(`[CRON 0H] Renewal transition completed for ${renewalCount} orders.`);

      const pricingSync = await syncRenewRequiredOrdersPricing(trx);
      console.log(`[CRON 0H] Đồng bộ ${pricingSync.updatedCount} đơn cần gia hạn theo bảng giá Catalog mới nhất.`);

      return {
        success: true,
        expiredCount,
        renewalCount,
        pricingUpdatedCount: pricingSync.updatedCount,
        timestamp: new Date().toISOString(),
      };
    } catch (err) {
      console.error("[CRON 0H] Lỗi khi cập nhật trạng thái đơn hàng:", err);
      throw err;
    }
  });
}

module.exports = { updateOrderStatusTask };
