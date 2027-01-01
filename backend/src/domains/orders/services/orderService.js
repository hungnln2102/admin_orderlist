const { db, TABLES, COLS, withTransaction } = require("@/db");
const { positiveId } = require("@/domains/products/services/catalogPackageService");
const { EVENTS } = require("@/events");
const { getAvailableSuffix, getUsedSuffixes, applySuffixToPrice, extractSlotSuffix } = require("@/domains/payments/services/slotSuffixService");
const { ORDER_STATUS, getOrderStatusLabel } = require("@/constants/orderStatus");
const { SUPPLIER_PAYMENT_STATUS } = require("@/constants/supplierStatus");
const { isRenewalOrder, calculateNewExpiry } = require("./orderPaymentService");
const { isMavrykSupplier } = require("@/domains/suppliers/utils/supplierCheck");
const { resolveOrderCatalogPricing, getOrderPrefix, selectCatalogPrice } = require("@/domains/products/services/catalogPricingService");
const { generateOrderActivationKey, resolveOrderActivationRule } = require("@/domains/products/services/activationKeyService");
const { listImportWarehouseTags } = require("@/domains/warehouse/services/importWarehouseTagService");
const { ensureSupplierCostLog } = require("./supplierCostLogService");
const { assertSupplierCostLogsUnallocated } = require("@/domains/suppliers/services/supplierOrderDebt");
const { normalizeDateOnly, calculateRemainingDaysVietnam } = require("@/utils/time");

const O_COLS = COLS.ORDER_LIST;
const { hasPartialPayment, assertNoPartialPayment, MATCHABLE_ORDER_STATUSES } = require("./orderReceiptCycle");
const {
  isPurchaseCode, orderTable: getOrderTable, orderRecord, orderWriteFields,
  purchaseColumn, supplierLogOrderColumn,
} = require("./orderStorage");
const { emitOrderEvent, isCustomerMavryk } = require("./orderMutationEvents");
const {
  pickNonEmptyText,
  resolveImportSupplierNameInTrx,
  buildPreservedSlotUpdates,
  syncMatchingPackageProductsInTrx,
  syncExistingImportOrderToWarehouseInTrx,
} = require("./orderWarehouseSyncService");
const { renewOrder } = require("./orderRenewalService");
const { getSafeUsdtRate, assignOrderUsdtQuoteInTrx } = require("./orderUsdtQuoteService");

// Các sub-services phân rã theo Giai Đoạn 4 (Master Refactoring Plan)
const {
  getOrders,
  getOrderById,
  getDefaultShopBank,
  attachVietQrToOrder,
} = require("./orderQueryService");

const {
  payOrderWithCredit,
  calculateOrderRemainingValue,
} = require("./orderCreditService");

const AS = COLS.ACCOUNT_SLOTS;
const PP = COLS.PACKAGE_PRODUCT;
const LOG = COLS.SUPPLIER_ORDER_COST_LOG;

async function cancelImportCostLogs(trx, order, purchase) {
  const where = { [supplierLogOrderColumn(purchase)]: order.id };
  const logs = trx(TABLES.SUPPLIER_ORDER_COST_LOG).where(where);
  let supplyId = order.supply_id || null;
  if (purchase) {
    await assertSupplierCostLogsUnallocated(trx, where);
    if (!supplyId) {
      const latestLog = await logs.clone().whereNotNull(LOG.SUPPLY_ID).orderBy(LOG.ID, "desc").first(LOG.SUPPLY_ID);
      supplyId = latestLog?.[LOG.SUPPLY_ID] || null;
    }
    logs.where(LOG.NCC_PAYMENT_STATUS, SUPPLIER_PAYMENT_STATUS.UNPAID);
  }
  await logs.update({ [LOG.NCC_PAYMENT_STATUS]: SUPPLIER_PAYMENT_STATUS.CANCELED });

  const remainingAmount = calculateOrderRemainingValue(order);
  if (remainingAmount <= 0) return;
  await emitOrderEvent(trx, EVENTS.ORDER_IMPORT_CANCELED, {
    orderKind: order.order_kind,
    orderId: order.id,
    id_order: order.id_order,
    orderCode: order.id_order,
    remainingAmount,
    cost: Number(order.cost || order.price || 0),
    customer: order.customer,
    ...(purchase ? {
      supply_id: supplyId,
      isSupplierMavryk: await isMavrykSupplier(trx, supplyId),
    } : {}),
  });
}

async function createRefundCreditNoteForCanceledOrder(trx, order, refundAmount, canceledAt) {
  if (!refundAmount || refundAmount <= 0) return;
  if (order.order_kind === "purchase" || isCustomerMavryk(order.customer)) return;

  const creditCode = `RFC-${order.id_order || "ORDER"}-${order.id}`;
  await trx(TABLES.REFUND_CREDIT_NOTES)
    .insert({
      credit_code: creditCode,
      source_order_list_id: order.id,
      source_order_code: order.id_order,
      customer_name: order.customer || "Khách hàng",
      customer_contact: order.contact || "",
      refund_amount: refundAmount,
      available_amount: refundAmount,
      status: "OPEN",
      note: `Tự động tạo credit khi hủy đơn #${order.id_order} vào ngày ${canceledAt}`,
      source_kind: "ORDER_REFUND",
      created_at: trx.fn.now(),
      updated_at: trx.fn.now(),
    })
    .onConflict("credit_code")
    .ignore();
}

const VALID_ORDER_PREFIXES = ["MAVC", "MAVL", "MAVN", "MAVK", "MAVS", "MAVT"];

/**
 * Trích xuất mã đơn ngẫu nhiên chuẩn tiền tố (MAVN, MAVC, MAVL...)
 */
function generateOrderCode(prefix = "MAVC") {
  const normalizedPrefix = VALID_ORDER_PREFIXES.includes(String(prefix || "").toUpperCase())
    ? String(prefix).toUpperCase()
    : "MAVC";
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let random = "";
  for (let i = 0; i < 5; i++) {
    random += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${normalizedPrefix}${random}`;
}

async function resolveSupplyId(trx, supplyInput) {
  if (!supplyInput) return null;
  const num = Number(supplyInput);
  if (!isNaN(num) && num > 0) {
    const foundById = await trx(TABLES.SUPPLIER).where({ id: num }).first();
    if (foundById) return Number(foundById.id);
  }
  const foundByName = await trx(TABLES.SUPPLIER)
    .whereILike(COLS.SUPPLIER.SUPPLIER_NAME, String(supplyInput).trim())
    .first();
  if (foundByName) return Number(foundByName.id);
  return null;
}

/**
 * Tạo đơn hàng mới + phát event ORDER_CREATED (Bọc Transaction)
 */

async function createOrder(payload, purchase = false) {
  const usdtRateInfo = purchase ? null : await getSafeUsdtRate();
  return await withTransaction(async (trx) => {
    const rawPrefix = String(payload.order_prefix || "").trim().toUpperCase();
    const requestedOrderCode = String(payload.id_order || "").trim().toUpperCase();
    if (!purchase && (rawPrefix === "MAVN" || isPurchaseCode(requestedOrderCode))) {
      throw new Error("Đơn nhập MAVN phải được tạo tại luồng đơn nhập hàng.");
    }
    if (purchase && requestedOrderCode && !isPurchaseCode(requestedOrderCode)) {
      throw new Error("Mã đơn nhập hàng phải bắt đầu bằng MAVN.");
    }
    const isMavn = purchase;
    const effectivePrefix = isMavn ? "MAVN" : (VALID_ORDER_PREFIXES.includes(rawPrefix) ? rawPrefix : "MAVC");
    const id_order = requestedOrderCode || generateOrderCode(effectivePrefix);

    const existingOrder = await getOrderTable(trx, purchase)
      .whereRaw("UPPER(BTRIM(??)) = ?", [purchase ? purchaseColumn(O_COLS.ID_ORDER) : O_COLS.ID_ORDER, id_order])
      .first(O_COLS.ID);
    if (existingOrder) {
      throw new Error("M\u00e3 \u0111\u01a1n h\u00e0ng " + id_order + " \u0111\u00e3 t\u1ed3n t\u1ea1i.");
    }
    const rawPrice = Number(payload.price || 0);
    const basePrice = payload.gross_selling_price != null ? Number(payload.gross_selling_price) : rawPrice;
    const status = payload.status || (isMavn ? ORDER_STATUS.PAID : ORDER_STATUS.UNPAID);

    let finalPrice = basePrice;
    if (status === ORDER_STATUS.UNPAID || status === ORDER_STATUS.RENEW_REQUIRED) {
      if (basePrice > 0) {
        const suffix = await getAvailableSuffix(trx);
        finalPrice = applySuffixToPrice(basePrice, suffix);
      }
    }

    const customerVal = payload.customer || (isMavn ? "Mavryk" : "Khách hàng");
    const isMavryk = isCustomerMavryk(customerVal);
    const rawCost = Number(payload.cost || 0);

    let finalCost = 0;
    if (isMavn) {
      finalCost = Number(payload.cost || payload.price || 0);
      finalPrice = 0;
    } else {
      finalCost = isMavryk ? 0 : rawCost;
    }

    const isPaid = status === ORDER_STATUS.PAID || isMavn;
    let initialUsdtQuote = null;
    if (!isMavn && !isPaid && finalPrice > 0 && usdtRateInfo?.effectiveRate > 0) {
      initialUsdtQuote = await assignOrderUsdtQuoteInTrx(trx, {
        vndAmount: finalPrice,
        fallbackRate: usdtRateInfo.effectiveRate,
      });
    }

    const newOrderData = {
      id_order,
      customer: customerVal,
      contact: payload.contact || "",
      information_order: payload.information_order || "",
      slot: payload.slot || "",
      price: finalPrice,
      gross_selling_price: isMavn ? 0 : basePrice,
      cost: finalCost,
      status: isMavn ? ORDER_STATUS.PAID : status,
      was_paid: isPaid,
      payment_method: payload.payment_method || "bank",
      ...(initialUsdtQuote
        ? {
            [O_COLS.USDT_AMOUNT_USD]: initialUsdtQuote.usdtAmount,
            [O_COLS.USDT_EXCHANGE_RATE]: initialUsdtQuote.exchangeRate,
          }
        : {}),
      note: payload.note || "",
      days: payload.days ? Number(payload.days) : 365,
      order_date: normalizeDateOnly(payload.order_date),
      expired_at: normalizeDateOnly(payload.expired_at),
      supply_id: await resolveSupplyId(trx, payload.supply_id),
      created_at: db.fn.now(),
    };

    if (payload.id_product != null && payload.id_product !== "") {
      const termId = positiveId(payload.id_product, "Thời hạn");
      const term = await trx(TABLES.PACKAGE_TERM).where(COLS.PACKAGE_TERM.ID, termId).forKeyShare().first();
      if (!term) throw Object.assign(new Error("Thời hạn không tồn tại."), { statusCode: 400 });
      newOrderData.id_product = termId;
    }

    const checkDuplicateActive = payload.prevent_duplicate_active_order === true
      || payload.prevent_duplicate_active_purchase === true;
    if (checkDuplicateActive) {
      const normalizedInfo = String(newOrderData.information_order || "").trim().toLowerCase();
      if (isMavn) {
        const P_COLS = COLS.PURCHASE_ORDERS;
        if (newOrderData.id_product == null || newOrderData.supply_id == null || !normalizedInfo) {
          throw Object.assign(
            new Error("Đơn nhập hàng cần có đủ sản phẩm, thông tin đơn và NCC để đối chiếu trước khi tạo lại."),
            { statusCode: 400 }
          );
        }
        const duplicate = await trx(TABLES.PURCHASE_ORDERS)
          .whereNotIn(P_COLS.STATUS, [ORDER_STATUS.CANCELED, ORDER_STATUS.EXPIRED])
          .where(P_COLS.PRODUCT_ID, newOrderData.id_product)
          .where(P_COLS.SUPPLIER_ID, newOrderData.supply_id)
          .whereRaw("LOWER(BTRIM(COALESCE(??, ''))) = ?", [P_COLS.ORDER_INFO, normalizedInfo])
          .first(P_COLS.ID, P_COLS.ORDER_CODE);
        if (duplicate) {
          throw Object.assign(
            new Error(`Đơn nhập hàng trùng sản phẩm, thông tin đơn và NCC đã tồn tại ở bảng Nhập Hàng (#${duplicate[P_COLS.ORDER_CODE]}).`),
            { statusCode: 409 }
          );
        }
      } else {
        const normalizedCustomer = String(newOrderData.customer || "").trim().toLowerCase();
        if (newOrderData.id_product == null || newOrderData.supply_id == null || !normalizedInfo || !normalizedCustomer) {
          throw Object.assign(
            new Error("Đơn hàng cần có đủ sản phẩm, NCC, thông tin đơn và khách hàng để đối chiếu trước khi tạo lại."),
            { statusCode: 400 }
          );
        }
        const duplicate = await getOrderTable(trx, false)
          .whereNotIn(O_COLS.STATUS, [ORDER_STATUS.CANCELED, ORDER_STATUS.EXPIRED])
          .where(O_COLS.ID_PRODUCT, newOrderData.id_product)
          .where(O_COLS.SUPPLY_ID, newOrderData.supply_id)
          .whereRaw("LOWER(BTRIM(COALESCE(??, ''))) = ?", [O_COLS.INFORMATION_ORDER, normalizedInfo])
          .whereRaw("LOWER(BTRIM(COALESCE(??, ''))) = ?", [O_COLS.CUSTOMER, normalizedCustomer])
          .first(O_COLS.ID, O_COLS.ID_ORDER);
        if (duplicate) {
          throw Object.assign(
            new Error(`Đơn hàng trùng sản phẩm, NCC, thông tin đơn và khách hàng đã tồn tại (#${duplicate[O_COLS.ID_ORDER]}).`),
            { statusCode: 409 }
          );
        }
      }
    }

    const warehouseTag = typeof payload.warehouse_variant_tag === "string"
      ? payload.warehouse_variant_tag.trim() : "";
    if (isMavn && (payload.save_to_warehouse === true || payload.save_to_package === true)) {
      if (!warehouseTag) throw new Error("Vui lòng chọn tag sản phẩm khi lưu kho.");
      const tags = await listImportWarehouseTags(Number(newOrderData.id_product), trx);
      if (!tags.includes(warehouseTag)) throw new Error("Tag không thuộc sản phẩm đã chọn.");
    }

    let createdOrder;
    try {
      const [row] = await getOrderTable(trx, purchase)
        .insert(orderWriteFields(newOrderData, purchase))
        .returning("*");
      createdOrder = orderRecord(row, purchase);
    } catch (error) {
      if (error?.code === "23505" && (purchase || error?.constraint === "uq_order_list_id_order_upper_trim")) {
        throw new Error("Mã đơn hàng " + id_order + " đã tồn tại.");
      }
      throw error;
    }

    // Auto-generated activation keys belong to the shop-owned Mavryk supplier only.
    // External suppliers provide their own credentials and must not receive a key.
    if (await isMavrykSupplier(trx, newOrderData)) {
      const { adobeSource, rule } = await resolveOrderActivationRule({
        variantId: newOrderData.id_product,
        supplierId: newOrderData.supply_id,
      }, trx);
      if (payload.require_activation_key_rule === true && !rule) {
        throw new Error("Quy t\u1eafc c\u1ea5p key \u0111\u00e3 thay \u0111\u1ed5i. Vui l\u00f2ng ch\u1ecdn l\u1ea1i s\u1ea3n ph\u1ea9m v\u00e0 NCC.");
      }

      const currentInfo = String(createdOrder.information_order || "").trim();
      if (adobeSource && !rule &&
          (!currentInfo || (adobeSource === "ades" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(currentInfo)))) {
        throw new Error("Vui l\u00f2ng nh\u1eadp th\u00f4ng tin t\u00e0i kho\u1ea3n Adobe do nh\u00e0 cung c\u1ea5p c\u1ea5p.");
      }

      if (rule) {
        const K = COLS.ACTIVATION_KEYS;
        const R = COLS.ACTIVATION_KEY_RULES;
        const keyCode = /^MAVKEY[A-Z0-9]{6}$/i.test(currentInfo)
          ? currentInfo.toUpperCase() : generateOrderActivationKey();
        if (createdOrder.information_order !== keyCode) {
          await getOrderTable(trx).where(O_COLS.ID, createdOrder.id).update({ [O_COLS.INFORMATION_ORDER]: keyCode });
          createdOrder.information_order = keyCode;
        }

        await trx(TABLES.ACTIVATION_KEYS).insert({
          [K.KEY_CODE]: keyCode,
          [K.PRODUCT_NAME_ID]: rule[R.PRODUCT_NAME_ID],
          [K.TARGET_VARIANT_TAG]: rule[R.TARGET_VARIANT_TAG],
          [K.PRODUCT_ID]: rule.parent_product_id || null,
          [K.ID_ORDER]: createdOrder.id_order,
          [K.NOTE]: payload.note || `T\u1ef1 \u0111\u1ed9ng c\u1ea5p theo quy t\u1eafc Variant #${rule[R.PACKAGE_TERM_ID]} + NCC #${rule[R.SUPPLIER_ID]}`,
          [K.CREATED_BY]: "AutoRule",
          [K.CREATED_AT]: db.fn.now(),
          [K.UPDATED_AT]: db.fn.now(),
        });
      }
    }

    const shouldSyncWarehouseOrPackage = isMavn && (payload.save_to_package === true || payload.save_to_warehouse === true);
    if (shouldSyncWarehouseOrPackage) {
      const isSaveToWarehouse = payload.save_to_warehouse === true || payload.save_to_package === true;
      const isSaveToPackage = payload.save_to_package === true;
      const accountUsername = payload.information_order
        ? String(payload.information_order).trim().toLowerCase()
        : (payload.slot ? (payload.slot.split('|')[0] || payload.customer).trim().toLowerCase() : String(payload.customer || "mavryk").trim().toLowerCase());

      let productName = payload.information_order || "Dịch vụ";
      const prodIdToLookup = newOrderData.id_product || payload.id_product;
      if (prodIdToLookup) {
        try {
          const numProdId = Number(prodIdToLookup);
          const variantQuery = trx(TABLES.PACKAGE_TERM)
            .join(TABLES.PRODUCT_PACKAGE, `${TABLES.PRODUCT_PACKAGE}.${COLS.PRODUCT_PACKAGE.ID}`, `${TABLES.PACKAGE_TERM}.${COLS.PACKAGE_TERM.PACKAGE_ID}`)
            .leftJoin(TABLES.PRODUCT, `${TABLES.PRODUCT}.id`, `${TABLES.PRODUCT_PACKAGE}.${COLS.PRODUCT_PACKAGE.PRODUCT_ID}`)
            .select(
              `${TABLES.PRODUCT_PACKAGE}.${COLS.PRODUCT_PACKAGE.NAME} as variant_name`,
              `${TABLES.PRODUCT}.package_name as parent_package_name`
            );
          if (!isNaN(numProdId) && numProdId > 0) {
            variantQuery.where(`${TABLES.PACKAGE_TERM}.id`, numProdId);
          }
          const variantRow = await variantQuery.first();
          if (variantRow) {
            productName = variantRow.parent_package_name || variantRow.variant_name || variantRow.variant_display || productName;
          }
        } catch (e) {
          console.log("[OrderService] Không resolve được sản phẩm chính cho kho:", e.message);
        }
      }

      let pName = await trx(TABLES.PRODUCT_NAMES)
        .whereRaw("LOWER(name) = ?", [productName.toLowerCase().trim()])
        .first();

      let nameId = pName?.id;
      if (!nameId && (isSaveToWarehouse || isSaveToPackage)) {
        const [insertedP] = await trx(TABLES.PRODUCT_NAMES)
          .insert({ name: productName.trim() })
          .returning("id");
        nameId = insertedP.id || insertedP;
      }

      let stockId = null;
      if (accountUsername) {
        let stock = await trx(TABLES.PRODUCT_KEYS)
          .whereRaw("LOWER(account_username) = ?", [accountUsername])
          .first();

        stockId = stock?.id;
        if (!stockId && (isSaveToWarehouse || isSaveToPackage)) {
          const [newStock] = await trx(TABLES.PRODUCT_KEYS)
            .insert({
              account_username: accountUsername,
              created_at: new Date(),
            })
            .returning("*");
          stockId = newStock.id;
        }
      }

      let warehouseSlotId;
      if (stockId && nameId && isSaveToWarehouse) {
        let existingService = await trx(TABLES.STOCK_SERVICES)
          .where({
            [AS.ACCOUNT_ID]: stockId,
            [AS.NAME_ID]: nameId,
            [AS.VARIANT_TAG]: warehouseTag,
          })
          .forUpdate()
          .first();

        if (!existingService) {
          const untaggedSlots = await trx(TABLES.STOCK_SERVICES)
            .where({ [AS.ACCOUNT_ID]: stockId, [AS.NAME_ID]: nameId })
            .whereRaw("NULLIF(BTRIM(COALESCE(??, '')), '') IS NULL", [AS.VARIANT_TAG])
            .forUpdate();
          if (untaggedSlots.length === 1) {
            existingService = untaggedSlots[0];
          }
        }

        if (existingService) {
          warehouseSlotId = existingService.id;
          const updateData = buildPreservedSlotUpdates(trx, payload, {
            days: createdOrder.days,
            expiredAt: payload.expired_at || createdOrder.expired_at,
            variantTag: warehouseTag,
          });
          await trx(TABLES.STOCK_SERVICES)
            .where({ [AS.ID]: existingService.id })
            .update(updateData);
          console.log(`✅ [WarehouseSync] Đã đồng bộ dữ liệu mới cho tài khoản "${accountUsername}" từ đơn ${id_order}`);
        } else {
          const { encryptForStorage } = require("@/utils/secretCipher");
          const rawWarehousePassword = pickNonEmptyText(payload.warehouse_password);
          const rawWarehouseTwoFa = pickNonEmptyText(payload.warehouse_two_fa);
          // Chưa có trong kho nhưng bật lưu kho -> tạo mới
          const [warehouseSlot] = await trx(TABLES.STOCK_SERVICES).insert({
            account_id: stockId,
            name_id: nameId,
            slot_index: 1,
            password: rawWarehousePassword ? encryptForStorage(rawWarehousePassword) : null,
            [AS.VARIANT_TAG]: warehouseTag,
            backup_email: pickNonEmptyText(payload.warehouse_backup_email) || "",
            two_fa: rawWarehouseTwoFa ? encryptForStorage(rawWarehouseTwoFa) : null,
            otp_type: pickNonEmptyText(payload.warehouse_otp_type) || pickNonEmptyText(payload.otp_type),
            expired_at: payload.expired_at ? new Date(payload.expired_at) : null,
            status: "AVAILABLE",
            service_note: pickNonEmptyText(payload.note),
            created_at: new Date(),
            updated_at: new Date(),
          }).returning(AS.ID);
          warehouseSlotId = warehouseSlot[AS.ID];
        }
        if (warehouseSlotId && warehouseTag) await require("@/domains/warehouse/services/warehouseResourceService")
          .syncLegacyTagsInTrx(trx, warehouseSlotId, warehouseTag);
      }

      if (stockId) {
        await emitOrderEvent(trx, EVENTS.WAREHOUSE_STOCK_CREATED, {
          orderKind: createdOrder.order_kind,
          id: stockId,
          account: accountUsername,
          source: "order_sync",
          orderId: createdOrder.id,
          orderCode: createdOrder.id_order,
        });
      }

      // 4. Đối chiếu và đồng bộ Kho Gói Sản Phẩm (warehouse.package_products)
      if (stockId && nameId) {
        if (isSaveToPackage && !warehouseSlotId) {
          throw new Error("Chưa lưu được dịch vụ vào Kho Hàng.");
        }

        const updatedPackageIds = await syncMatchingPackageProductsInTrx(trx, {
          accountId: stockId,
          productNameId: nameId,
          slotId: warehouseSlotId || null,
          accountUsername,
          cost: createdOrder.cost,
          supplyId: createdOrder.supply_id,
        });

        if (updatedPackageIds.length > 0) {
          console.log(`📦 [PackageSync] Đã đối chiếu & cập nhật giá/NCC cho gói #${updatedPackageIds[0]} (${accountUsername})`);
        } else if (isSaveToPackage) {
          let storageAccountId = null;
          if (payload.storage_account_username && String(payload.storage_account_username).trim()) {
            const storageAccUser = String(payload.storage_account_username).trim().toLowerCase();
            let storageStock = await trx(TABLES.PRODUCT_KEYS)
              .whereRaw("LOWER(account_username) = ?", [storageAccUser])
              .first();
            if (storageStock) {
              storageAccountId = storageStock.id;
            } else {
              const [newStorageStock] = await trx(TABLES.PRODUCT_KEYS)
                .insert({
                  account_username: storageAccUser,
                  created_at: new Date(),
                })
                .returning("*");
              storageAccountId = newStorageStock.id;
            }
          }

          const supplierName = await resolveImportSupplierNameInTrx(trx, createdOrder.supply_id);

          await trx(TABLES.PACKAGE_PRODUCT).insert({
            [PP.ACCOUNT_SLOT_ID]: warehouseSlotId,
            [PP.PRODUCT_NAME_ID]: nameId,
            [PP.ACCOUNT_ID]: stockId,
            [PP.PACKAGE_NAME]: productName.trim(),
            [PP.SUPPLIER]: supplierName,
            [PP.COST]: Number(createdOrder.cost || 0),
            [PP.SLOT]: Number(payload.package_slots || 2),
            [PP.MATCH_RULE]: payload.package_match_rule || "information",
            [PP.PACKAGE_NOTE]: pickNonEmptyText(payload.note),
            [PP.STORAGE_ACCOUNT_ID]: storageAccountId,
            [PP.STORAGE_TOTAL]: payload.storage_total || null,
            [PP.CREATED_AT]: new Date(),
            [PP.UPDATED_AT]: new Date(),
          });
          console.log(`📦 [PackageSync] Đã tự động tạo mới Gói sản phẩm cho tài khoản "${accountUsername}" - dịch vụ ID ${nameId}`);
        }
      }
    }


    // 5. Tự động ghi nhận log chi phí NCC cho đơn nhập hàng (MAVN)
    const importCost = Number(createdOrder.cost || 0);
    const isSupplierMavryk = isMavn ? await isMavrykSupplier(trx, createdOrder.supply_id) : false;
    if (isMavn && !isSupplierMavryk && createdOrder.supply_id && importCost > 0) {
      await trx(TABLES.SUPPLIER_ORDER_COST_LOG).insert({
        [LOG.PURCHASE_ORDER_ID]: createdOrder.id,
        [LOG.SUPPLY_ID]: createdOrder.supply_id,
        [LOG.ID_ORDER]: createdOrder.id_order,
        [LOG.IMPORT_COST]: importCost,
        [LOG.NCC_PAYMENT_STATUS]: SUPPLIER_PAYMENT_STATUS.UNPAID,
        [LOG.LOGGED_AT]: trx.fn.now(),
      });

      await emitOrderEvent(trx, EVENTS.SUPPLIER_COST_ADDED, {
        orderKind: createdOrder.order_kind,
        cost: importCost,
        supplier_id: createdOrder.supply_id,
        order_id: createdOrder.id,
        id_order: createdOrder.id_order,
        summary: `Thêm chi phí nhập hàng cho đơn #${createdOrder.id_order}: ${importCost} ₫`,
      });
    }

    const formatMoney = (v) => new Intl.NumberFormat("vi-VN").format(v) + " ₫";
    const statusLabel = getOrderStatusLabel(createdOrder.status);
    const summary = `Tạo mới đơn hàng #${createdOrder.id_order} cho khách "${createdOrder.customer}" với tổng tiền ${formatMoney(createdOrder.price)} [Trạng thái: ${statusLabel}]`;

    const normalizedCreatedOrder = {
      ...createdOrder,
      order_date: normalizeDateOnly(createdOrder.order_date) || createdOrder.order_date,
      expired_at: normalizeDateOnly(createdOrder.expired_at) || createdOrder.expired_at,
    };

    // Phát event Domain: ORDER_CREATED
    await emitOrderEvent(trx, EVENTS.ORDER_CREATED, {
      ...normalizedCreatedOrder,
      orderKind: createdOrder.order_kind,
      orderId: createdOrder.id,
      summary,
      action: "CREATE",
    });

    if (isMavn && Number(createdOrder.cost) > 0) {
      await emitOrderEvent(trx, EVENTS.ORDER_IMPORT_CREATED, {
        orderKind: createdOrder.order_kind,
        orderId: createdOrder.id,
        id_order: createdOrder.id_order,
        orderCode: createdOrder.id_order,
        cost: Number(createdOrder.cost),
        order_date: normalizedCreatedOrder.order_date,
        created_at: createdOrder.created_at,
        customer: createdOrder.customer,
        supply_id: createdOrder.supply_id,
        isSupplierMavryk,
      });
    }

    return await attachVietQrToOrder(createdOrder, trx);
  });
}

/**
 * Cập nhật đơn hàng + phát event ORDER_UPDATED với chi tiết diff (Bọc Transaction)
 */
async function updateOrder(id, payload, purchase = false) {
  const usdtRateInfo = !purchase && payload.price !== undefined ? await getSafeUsdtRate() : null;
  return await withTransaction(async (trx) => {
    const existingOrder = orderRecord(
      await getOrderTable(trx, purchase).where(O_COLS.ID, Number(id)).forUpdate().first(), purchase
    );
    if (!existingOrder) {
      throw new Error("Không tìm thấy đơn hàng cần sửa.");
    }

    const targetCustomer = payload.customer !== undefined ? payload.customer : existingOrder.customer;
    const isMavryk = isCustomerMavryk(targetCustomer);

    const updateFields = {};
    if (payload.customer !== undefined) updateFields.customer = payload.customer;
    if (payload.contact !== undefined) updateFields.contact = payload.contact;
    if (payload.information_order !== undefined) updateFields.information_order = payload.information_order;
    if (payload.slot !== undefined) updateFields.slot = payload.slot;
    if (payload.id_product !== undefined) {
      const termId = positiveId(payload.id_product, "Thời hạn");
      const term = await trx(TABLES.PACKAGE_TERM).where(COLS.PACKAGE_TERM.ID, termId).forKeyShare().first();
      if (!term) throw Object.assign(new Error("Thời hạn không tồn tại."), { statusCode: 400 });
      updateFields.id_product = termId;
    }
    const isMavn = purchase;
    const logOrderColumn = supplierLogOrderColumn(purchase);

    const nextStatus = payload.status !== undefined ? payload.status : existingOrder.status;
    if (!purchase && MATCHABLE_ORDER_STATUSES.includes(nextStatus) && !MATCHABLE_ORDER_STATUSES.includes(existingOrder.status)) {
      updateFields[O_COLS.PAYMENT_CYCLE] = null;
      updateFields[O_COLS.CREDIT_PAID_AMOUNT] = 0;
    }
    const isPendingPayment = nextStatus === ORDER_STATUS.UNPAID || nextStatus === ORDER_STATUS.RENEW_REQUIRED;

    if (isMavn) {
      if (payload.cost !== undefined) {
        updateFields.cost = Number(payload.cost);
      } else if (payload.price !== undefined && (!existingOrder.cost || Number(existingOrder.cost) === 0)) {
        updateFields.cost = Number(payload.price);
      }
      updateFields.price = 0;
      updateFields.gross_selling_price = 0;
    } else if (hasPartialPayment(existingOrder)) {
      if ((payload.price != null && Number(payload.price) !== Number(existingOrder.price)) ||
          (payload.gross_selling_price != null && Number(payload.gross_selling_price) !== Number(existingOrder.gross_selling_price))) {
        assertNoPartialPayment(existingOrder);
      }
      if (payload.cost !== undefined) updateFields.cost = Number(payload.cost);
    } else if (isPendingPayment) {
      // Đơn bán hàng ở trạng thái chờ thanh toán / cần gia hạn:
      // Nếu mới chuyển từ trạng thái khác sang (PAID/EXPIRED/CANCELED -> UNPAID/RENEW_REQUIRED)
      // thì BẮT BUỘC cấp mới Slot Suffix, tuyệt đối không tận dụng slot cũ.
      const wasPendingPayment =
        existingOrder.status === ORDER_STATUS.UNPAID ||
        existingOrder.status === ORDER_STATUS.RENEW_REQUIRED;
      const existingSuffix = extractSlotSuffix(existingOrder);

      // Xác định đúng giá gốc sản phẩm (KHÔNG LÀM TRÒN!)
      let basePrice = null;
      if (payload.gross_selling_price !== undefined && Number(payload.gross_selling_price) > 0) {
        basePrice = Number(payload.gross_selling_price);
      } else if (payload.price !== undefined && Number(payload.price) > 0) {
        // Nếu payload.price gửi lên trùng khớp với price cũ của đơn (không đổi sản phẩm):
        if (existingSuffix && Math.round(Number(payload.price)) === Math.round(Number(existingOrder.price || 0))) {
          basePrice = existingOrder.gross_selling_price != null
            ? Number(existingOrder.gross_selling_price)
            : (Number(payload.price) - existingSuffix);
        } else {
          basePrice = Number(payload.price);
        }
      } else {
        basePrice = Number(existingOrder.gross_selling_price != null ? existingOrder.gross_selling_price : existingOrder.price || 0);
      }

      // Giữ nguyên đúng giá sản phẩm không làm tròn
      if (basePrice > 0) {
        let suffixToUse;
        if (!wasPendingPayment || !existingSuffix) {
          suffixToUse = await getAvailableSuffix(trx, existingOrder.id);
        } else {
          const usedSuffixes = await getUsedSuffixes(trx, existingOrder.id);
          suffixToUse = !usedSuffixes.has(existingSuffix)
            ? existingSuffix
            : await getAvailableSuffix(trx, existingOrder.id);
        }
        updateFields.gross_selling_price = basePrice;
        updateFields.price = applySuffixToPrice(basePrice, suffixToUse);
        if (Number(updateFields.price) !== Number(existingOrder.price) && updateFields.price > 0) {
          const creditPaid = Number(existingOrder.credit_paid_amount || 0);
          const vndRemaining = Math.max(0, Number(updateFields.price) - creditPaid);
          if (vndRemaining > 0) {
            const lockedRate = Number(existingOrder.usdt_exchange_rate || 0);
            const recalculatedUsdt = await assignOrderUsdtQuoteInTrx(trx, {
              orderId: existingOrder.id,
              vndAmount: vndRemaining,
              lockedRate: lockedRate > 0 ? lockedRate : null,
              fallbackRate: usdtRateInfo?.effectiveRate,
            });
            if (recalculatedUsdt) {
              updateFields[O_COLS.USDT_AMOUNT_USD] = recalculatedUsdt.usdtAmount;
              updateFields[O_COLS.USDT_EXCHANGE_RATE] = recalculatedUsdt.exchangeRate;
            }
          }
        }
      } else {
        updateFields.gross_selling_price = 0;
        updateFields.price = 0;
      }

      if (payload.cost !== undefined) updateFields.cost = Number(payload.cost);
    } else {
      // Trạng thái đã thanh toán hoặc hủy (PAID, REFUNDED, CANCELED):
      if (payload.price !== undefined) updateFields.price = Number(payload.price);
      if (payload.gross_selling_price !== undefined) updateFields.gross_selling_price = Number(payload.gross_selling_price);
      if (payload.cost !== undefined) updateFields.cost = Number(payload.cost);
    }

    if (payload.status !== undefined) {
      updateFields.status = payload.status;
      if (payload.status === ORDER_STATUS.PAID) {
        updateFields.was_paid = true;
      } else if (purchase && payload.status === ORDER_STATUS.CANCELED && existingOrder.status !== ORDER_STATUS.CANCELED) {
        updateFields.canceled_at = new Date();
      }
    }

    if (payload.payment_method !== undefined) updateFields.payment_method = payload.payment_method;
    if (payload.note !== undefined) updateFields.note = payload.note;
    if (payload.days !== undefined) updateFields.days = Number(payload.days);
    if (payload.order_date !== undefined) updateFields.order_date = normalizeDateOnly(payload.order_date);
    if (payload.expired_at !== undefined) updateFields.expired_at = normalizeDateOnly(payload.expired_at);
    const oldSupplyId = existingOrder.supply_id ? Number(existingOrder.supply_id) : null;
    let resolvedNewSupplyId = oldSupplyId;
    if (payload.supply_id !== undefined) {
      resolvedNewSupplyId = await resolveSupplyId(trx, payload.supply_id);
      if (resolvedNewSupplyId !== oldSupplyId) {
        updateFields.supply_id = resolvedNewSupplyId;
      }
    }

    if (hasPartialPayment(existingOrder)) {
      const locked = [O_COLS.STATUS, O_COLS.ID_PRODUCT, O_COLS.DAYS, O_COLS.PAYMENT_METHOD, O_COLS.SUPPLY_ID];
      const dates = [O_COLS.ORDER_DATE, O_COLS.EXPIRED_AT];
      if (locked.some((key) => key in updateFields && String(updateFields[key]) !== String(existingOrder[key])) ||
          dates.some((key) => key in updateFields && updateFields[key] !== normalizeDateOnly(existingOrder[key]))) {
        assertNoPartialPayment(existingOrder);
      }
    }
    const isSupplierChanged = resolvedNewSupplyId !== oldSupplyId;
    const isOrderPaid = existingOrder.status === ORDER_STATUS.PAID || Boolean(existingOrder.was_paid);

    if (isOrderPaid && isSupplierChanged) {
      // 1. Tính số ngày còn lại của gói dịch vụ theo ngày lịch YYYY-MM-DD (UTC+7)
      const totalDays = Math.max(Number(existingOrder.days || 365), 1);
      const targetExpiryStr = updateFields.expired_at !== undefined ? updateFields.expired_at : existingOrder.expired_at;
      const remainingDays = calculateRemainingDaysVietnam(targetExpiryStr);
      const effectiveRemainingDays = Math.min(remainingDays, totalDays);

      // 2. Với NCC cũ (oldSupplyId): nếu là NCC ngoài (khác Mavryk/ID 1)
      const isOldMavryk = !oldSupplyId || oldSupplyId === 1;
      let refundOldAmount = 0;
      if (!isOldMavryk) {
        const oldPositiveLog = await trx(TABLES.SUPPLIER_ORDER_COST_LOG)
          .where({ [logOrderColumn]: existingOrder.id, supply_id: oldSupplyId })
          .where("import_cost", ">", 0)
          .orderBy("id", "desc")
          .first();
        const baseOldCost = oldPositiveLog ? Number(oldPositiveLog.import_cost || 0) : Number(existingOrder.cost || 0);
        refundOldAmount = effectiveRemainingDays > 0
          ? Math.min(baseOldCost, Math.round((baseOldCost / totalDays) * effectiveRemainingDays))
          : 0;

        if (refundOldAmount > 0) {
          await trx(TABLES.SUPPLIER_ORDER_COST_LOG).insert({
            [logOrderColumn]: existingOrder.id,
            supply_id: oldSupplyId,
            id_order: existingOrder.id_order,
            import_cost: -refundOldAmount,
            ncc_payment_status: SUPPLIER_PAYMENT_STATUS.UNPAID,
            logged_at: trx.fn.now(),
          });
        }
      }

      // 3. Với NCC mới (resolvedNewSupplyId): nếu là NCC ngoài
      const isNewMavryk = !resolvedNewSupplyId || resolvedNewSupplyId === 1;
      let newProratedCost = 0;
      if (!isNewMavryk) {
        let newPackagePrice = null;
        const targetProductId = updateFields.id_product !== undefined ? updateFields.id_product : existingOrder.id_product;
        if (targetProductId) {
          const sc = await trx(TABLES.SUPPLIER_COST)
            .where({ [COLS.SUPPLIER_COST.PACKAGE_TERM_ID]: Number(targetProductId), [COLS.SUPPLIER_COST.SUPPLIER_ID]: resolvedNewSupplyId })
            .first();
          if (sc && Number(sc.price) > 0) {
            newPackagePrice = Number(sc.price);
          }
        }
        if (newPackagePrice == null) {
          if (payload.cost !== undefined && Number(payload.cost) > 0) {
            newPackagePrice = Number(payload.cost);
          } else {
            newPackagePrice = Number(existingOrder.cost || 0);
          }
        }

        newProratedCost = effectiveRemainingDays > 0
          ? Math.min(newPackagePrice, Math.round((newPackagePrice / totalDays) * effectiveRemainingDays))
          : 0;
        if (newProratedCost > 0) {
          await trx(TABLES.SUPPLIER_ORDER_COST_LOG).insert({
            [logOrderColumn]: existingOrder.id,
            supply_id: resolvedNewSupplyId,
            id_order: existingOrder.id_order,
            import_cost: newProratedCost,
            ncc_payment_status: SUPPLIER_PAYMENT_STATUS.UNPAID,
            logged_at: trx.fn.now(),
          });
        }
        updateFields.cost = newProratedCost;
      } else {
        updateFields.cost = 0;
      }
    } else if (!isOrderPaid && isSupplierChanged && resolvedNewSupplyId) {
      // Keep every historical cost log intact. A new renewal cycle creates its own log.
      if (nextStatus !== ORDER_STATUS.RENEW_REQUIRED) {
        await assertSupplierCostLogsUnallocated(trx, { [logOrderColumn]: existingOrder.id });
        await trx(TABLES.SUPPLIER_ORDER_COST_LOG)
          .where({ [logOrderColumn]: existingOrder.id, ncc_payment_status: SUPPLIER_PAYMENT_STATUS.UNPAID })
          .update({
            supply_id: resolvedNewSupplyId,
            ...(updateFields.cost !== undefined ? { import_cost: updateFields.cost } : {}),
          });
      }
    }

    const [row] = await getOrderTable(trx, purchase)
      .where(O_COLS.ID, Number(id))
      .update(orderWriteFields(purchase ? { ...updateFields, [O_COLS.UPDATED_AT]: trx.fn.now() } : updateFields, purchase))
      .returning("*");
    const updatedOrder = orderRecord(row, purchase);

    const warehouseSync = await syncExistingImportOrderToWarehouseInTrx(trx, {
      existingOrder,
      updatedOrder,
      payload,
    });
    if (warehouseSync) {
      await emitOrderEvent(trx, EVENTS.WAREHOUSE_STOCK_UPDATED, {
        id: warehouseSync.slotId,
        orderKind: updatedOrder.order_kind,
        orderId: updatedOrder.id,
        orderCode: updatedOrder.id_order,
        accountId: warehouseSync.accountId,
        packageProductId: warehouseSync.packageProductId,
        action: "SYNC_IMPORT_ORDER_UPDATE",
      });
    }

    // Tính toán diff chi tiết (trường nào bị sửa, từ giá trị cũ sang mới)
    const changes = {};
    const changedFields = [];
    const formatMoney = (v) => new Intl.NumberFormat("vi-VN").format(v) + " ₫";
    const summaryParts = [];

    const labels = {
      customer: "Khách hàng",
      contact: "Liên hệ",
      information_order: "Sản phẩm / Thông tin gói",
      slot: "Slot / Tài khoản",
      id_product: "Mã sản phẩm",
      price: "Giá bán",
      gross_selling_price: "Giá bán gộp",
      cost: "Giá nhập",
      status: "Trạng thái",
      payment_method: "Phương thức thanh toán",
      note: "Ghi chú",
      days: "Thời hạn (ngày)",
      order_date: "Ngày đặt hàng",
      expired_at: "Ngày hết hạn",
      supply_id: "Nhà cung cấp",
    };

    const isMoneyField = (f) => ["price", "gross_selling_price", "cost"].includes(f);

    const isDateField = (f) => ["order_date", "expired_at"].includes(f);

    for (const [key, newVal] of Object.entries(updateFields)) {
      const oldVal = existingOrder[key];
      const normalizedOld = isDateField(key) ? (normalizeDateOnly(oldVal) || "") : oldVal;
      const normalizedNew = isDateField(key) ? (normalizeDateOnly(newVal) || "") : newVal;
      const oldCompare = normalizedOld == null ? "" : String(normalizedOld).trim();
      const newCompare = normalizedNew == null ? "" : String(normalizedNew).trim();

      if (oldCompare !== newCompare) {
        changedFields.push(key);
        changes[key] = { old: normalizedOld, new: normalizedNew };
        const label = labels[key] || key;

        if (isMoneyField(key)) {
          summaryParts.push(`${label}: ${formatMoney(Number(oldVal || 0))} ➔ ${formatMoney(Number(newVal || 0))}`);
        } else if (key === "status") {
          summaryParts.push(`${label}: "${getOrderStatusLabel(oldVal)}" ➔ "${getOrderStatusLabel(newVal)}"`);
        } else {
          summaryParts.push(`${label}: "${normalizedOld ?? ""}" ➔ "${normalizedNew ?? ""}"`);
        }
      }
    }

    const updatePayload = {
      orderKind: updatedOrder.order_kind,
      orderId: updatedOrder.id,
      id_order: updatedOrder.id_order,
      customer: updatedOrder.customer,
      previousStatus: existingOrder.status,
      newStatus: updatedOrder.status,
      changed_fields: changedFields,
      changes,
      old_values: existingOrder,
      new_values: updatedOrder,
      summary: summaryParts.length > 0 ? summaryParts.join("; ") : `Cập nhật đơn hàng #${updatedOrder.id_order}`,
      action: "UPDATE",
    };

    // Phát event Domain: ORDER_UPDATED
    await emitOrderEvent(trx, EVENTS.ORDER_UPDATED, updatePayload);

    if (isMavn && updateFields.status === ORDER_STATUS.CANCELED && existingOrder.status !== ORDER_STATUS.CANCELED) {
      await cancelImportCostLogs(trx, existingOrder, purchase);
    }

    return await attachVietQrToOrder(updatedOrder, trx);
  });
}

/**
 * Gia hạn đơn hàng: Chuyển trạng thái sang ORDER_STATUS.RENEW_REQUIRED, cấp phát Slot Suffix và tính lại tổng tiền
 */
/**
 * Xóa đơn hàng (Hard Delete) hoặc Hủy & Chuyển Trạng Thái (Soft Delete) + phát event
 */
async function deleteOrder(id, purchase = false) {
  return await withTransaction(async (trx) => {
    const existingOrder = orderRecord(
      await getOrderTable(trx, purchase).where(O_COLS.ID, Number(id)).forUpdate().first(), purchase
    );
    if (!existingOrder) {
      throw new Error("Không tìm thấy đơn hàng cần xóa.");
    }

    assertNoPartialPayment(existingOrder);
    const status = existingOrder.status;
    if (status === ORDER_STATUS.CANCELED || status === "Đã Hủy") {
      throw new Error("Đơn hàng đã hủy không thể bị xóa vĩnh viễn.");
    }
    const formatMoney = (v) => new Intl.NumberFormat("vi-VN").format(v) + " ₫";
    const todayYMD = new Date(new Date().getTime() + 7 * 60 * 60 * 1000).toISOString().split("T")[0];

    const logOrderColumn = supplierLogOrderColumn(purchase);

    if (purchase) {
      await cancelImportCostLogs(trx, existingOrder, true);
      const cancellation = {
        [O_COLS.STATUS]: ORDER_STATUS.CANCELED,
        [O_COLS.CANCELED_AT]: trx.fn.now(),
        [O_COLS.UPDATED_AT]: trx.fn.now(),
      };
      const [row] = await getOrderTable(trx, true).where(O_COLS.ID, Number(id)).update(cancellation).returning("*");
      const updatedOrder = orderRecord(row, true);
      const summary = `Đã hủy đơn nhập hàng #${existingOrder.id_order}`;
      await emitOrderEvent(trx, EVENTS.ORDER_UPDATED, {
        orderKind: updatedOrder.order_kind,
        orderId: updatedOrder.id,
        id_order: updatedOrder.id_order,
        customer: updatedOrder.customer,
        previousStatus: existingOrder.status,
        newStatus: updatedOrder.status,
        old_values: existingOrder,
        new_values: updatedOrder,
        summary,
        action: "CANCEL_IMPORT",
      });
      return { success: true, action: "canceled", message: summary };
    }

    const { excludeOrderFromPendingBatches } = require("@/domains/invoices/services/batchPaymentService");

    // 1. Đơn Cần Gia Hạn (RENEW_REQUIRED) -> Chuyển sang Tab "Hết Hạn" (EXPIRED)
    // Bảo lưu an toàn 100% dữ liệu tài khoản, mật khẩu, email của khách hàng
    if (status === ORDER_STATUS.RENEW_REQUIRED || status === "Cần Gia Hạn") {
      await trx(TABLES.ORDER_LIST).where({ id: Number(id) }).update({
        status: ORDER_STATUS.EXPIRED,
        updated_at: trx.fn ? trx.fn.now() : new Date(),
      });

      // Tự động loại trừ khỏi các đợt gộp pending nếu có
      await excludeOrderFromPendingBatches(trx, existingOrder.id_order, "Đơn cần gia hạn chuyển sang Hết Hạn");

      const summary = `Đã chuyển đơn hàng #${existingOrder.id_order} của khách "${existingOrder.customer}" sang danh sách Hết Hạn`;

      await emitOrderEvent(trx, EVENTS.ORDER_EXPIRED, {
        orderId: existingOrder.id,
        id_order: existingOrder.id_order,
        orderCode: existingOrder.id_order,
        customer: existingOrder.customer,
        price: existingOrder.price,
        order: { ...existingOrder, status: ORDER_STATUS.EXPIRED },
        summary,
        action: "ORDER_EXPIRED",
      });

      return { success: true, action: "expired", message: summary };
    }

    // 2. Đơn Đã Thanh Toán (PAID) -> Chuyển thành "Đã Hủy" (CANCELED)
    if (status === ORDER_STATUS.PAID || status === "Đã Thanh Toán") {
      await trx(TABLES.ORDER_LIST).where({ id: Number(id) }).update({
        status: ORDER_STATUS.CANCELED,
        canceled_at: existingOrder.canceled_at || todayYMD,
        updated_at: trx.fn ? trx.fn.now() : new Date(),
      });

      // Tự động loại trừ khỏi các đợt gộp pending nếu có
      await excludeOrderFromPendingBatches(trx, existingOrder.id_order, "Đơn đã thanh toán bị hủy");

      const refundAmount = calculateOrderRemainingValue(existingOrder, Number(existingOrder.price || 0));
      await createRefundCreditNoteForCanceledOrder(trx, existingOrder, refundAmount, todayYMD);

      const summary = `Đã hủy đơn hàng đã thanh toán #${existingOrder.id_order} của khách "${existingOrder.customer}" (${formatMoney(existingOrder.price)}), hoàn credit theo ngày còn lại: ${formatMoney(refundAmount)}`;

      await emitOrderEvent(trx, EVENTS.ORDER_CANCELED_REFUNDED, {
        orderId: existingOrder.id,
        orderCode: existingOrder.id_order,
        order: existingOrder,
        refundAmount,
        canceledAt: todayYMD,
        summary,
        action: "ORDER_CANCELED",
      });

      return { success: true, action: "canceled", message: summary };
    }

    // 3. Đơn Chưa Thanh Toán (UNPAID) hoặc đơn nháp khác -> Xóa vĩnh viễn (Hard Delete)
    if (existingOrder[O_COLS.WAS_PAID]) {
      throw new Error("Đơn hàng có lịch sử thanh toán nên không thể xóa vĩnh viễn.");
    }

    const K = COLS.ACTIVATION_KEYS;
    const linkedKeys = await trx(TABLES.ACTIVATION_KEYS)
      .where(K.ID_ORDER, existingOrder[O_COLS.ID_ORDER])
      .forUpdate()
      .select(K.ID, K.STATUS, K.ACTIVATED_AT, K.ACCOUNT_SLOT_ID, K.PACKAGE_PRODUCT_ID, K.ASSIGNED_ACCOUNT);
    if (linkedKeys.some((key) => key[K.STATUS] === "ACTIVATED" || key[K.ACTIVATED_AT] ||
      key[K.ACCOUNT_SLOT_ID] || key[K.PACKAGE_PRODUCT_ID] || key[K.ASSIGNED_ACCOUNT])) {
      throw new Error("Mã kích hoạt của đơn đã được sử dụng nên không thể xóa vĩnh viễn.");
    }
    if (linkedKeys.length && status !== ORDER_STATUS.UNPAID && status !== "Chưa Thanh Toán") {
      throw new Error("Chỉ đơn chưa thanh toán mới được xóa cùng mã kích hoạt.");
    }

    await assertSupplierCostLogsUnallocated(trx, {
      [logOrderColumn]: existingOrder[O_COLS.ID],
    });
    await excludeOrderFromPendingBatches(trx, existingOrder.id_order, "Đơn chưa thanh toán bị xóa");

    if (linkedKeys.length) {
      await trx(TABLES.ACTIVATION_KEYS).whereIn(K.ID, linkedKeys.map((key) => key[K.ID])).del();
    }

    await trx(TABLES.ORDER_LIST).where({ id: Number(id) }).del();
    const summary = `Đã xóa vĩnh viễn đơn hàng #${existingOrder.id_order} của khách "${existingOrder.customer}" (${formatMoney(existingOrder.price)})`;

    await emitOrderEvent(trx, EVENTS.ORDER_DELETED, {
      orderId: existingOrder.id,
      id_order: existingOrder.id_order,
      customer: existingOrder.customer,
      price: existingOrder.price,
      deletedOrder: existingOrder,
      summary,
      action: "HARD_DELETE",
    });

    return { success: true, action: "deleted", message: `Đã xóa vĩnh viễn đơn hàng #${existingOrder.id_order}` };
  });
}

async function processOrderToProcessing(id) {
  return await withTransaction(async (trx) => {
    const existingOrder = await getOrderTable(trx).where({ id: Number(id) }).forUpdate().first();
    if (!existingOrder) {
      throw new Error("Không tìm thấy đơn hàng.");
    }

    assertNoPartialPayment(existingOrder);
    const isRenewal = isRenewalOrder(existingOrder.status);
    const daysToAdd = Number(existingOrder.days || 365);

    const updateFields = {
      status: ORDER_STATUS.PROCESSING,
    };

    let newExpiredAt = null;
    let newOrderDate = null;
    let renewalDays = null;
    if (isRenewal) {
      const renewal = await calculateNewExpiry(existingOrder, { trx });
      newOrderDate = renewal.newOrderDate;
      newExpiredAt = renewal.newExpiredAt;
      renewalDays = renewal.days;
      updateFields.order_date = newOrderDate;
      updateFields.expired_at = newExpiredAt;
      updateFields.days = renewalDays;
    }

    const [updatedOrder] = await getOrderTable(trx)
      .where({ id: Number(id) })
      .update(updateFields)
      .returning("*");

    const warehouseSync = await syncExistingImportOrderToWarehouseInTrx(trx, {
      existingOrder,
      updatedOrder,
      payload: updateFields,
    });
    if (warehouseSync) {
      await emitOrderEvent(trx, EVENTS.WAREHOUSE_STOCK_UPDATED, {
        id: warehouseSync.slotId,
        orderId: updatedOrder.id,
        orderCode: updatedOrder.id_order,
        accountId: warehouseSync.accountId,
        packageProductId: warehouseSync.packageProductId,
        action: "SYNC_IMPORT_ORDER_UPDATE",
      });
    }

    const isSupplierMavryk = await isMavrykSupplier(trx, updatedOrder);
    const existingLog = await trx(TABLES.SUPPLIER_ORDER_COST_LOG)
      .where({ order_list_id: updatedOrder.id })
      .first();

    const importCost = Number(updatedOrder.cost || 0);
    if (!isSupplierMavryk && !existingLog && importCost > 0) {
      let supplyId = updatedOrder.supply_id ? Number(updatedOrder.supply_id) : null;
      if (!supplyId) {
        const defaultSupplier = await trx(TABLES.SUPPLIER).orderBy("id", "asc").first();
        supplyId = defaultSupplier ? defaultSupplier.id : 1;
      }
      await trx(TABLES.SUPPLIER_ORDER_COST_LOG).insert({
        order_list_id: updatedOrder.id,
        supply_id: supplyId,
        id_order: updatedOrder.id_order,
        import_cost: importCost,
        [LOG.NCC_PAYMENT_STATUS]: SUPPLIER_PAYMENT_STATUS.UNPAID,
        logged_at: db.fn.now(),
      });

      await emitOrderEvent(trx, EVENTS.SUPPLIER_COST_ADDED, {
        cost: importCost,
        supplier_id: updatedOrder.supply_id,
        summary: `Thêm chi phí nhập hàng cho đơn #${updatedOrder.id_order}: ${importCost} ₫`,
      });
    }

    const summary = `Đơn hàng #${updatedOrder.id_order} đã chuyển sang Đang Xử Lý. Đã ghi nhận chi phí nhập hàng.`;
    await emitOrderEvent(trx, EVENTS.ORDER_UPDATED, {
      orderId: updatedOrder.id,
      id_order: updatedOrder.id_order,
      customer: updatedOrder.customer,
      previousStatus: existingOrder.status,
      newStatus: updatedOrder.status,
      summary,
      action: "SET_PROCESSING",
    });

    return updatedOrder;
  });
}

async function processCompleteOrder(trxContext, order, amount, options = {}) {
  const runWithTrx = async (trx) => {
    if (!trxContext) {
      const current = await getOrderTable(trx).where(O_COLS.ID, order.id).forUpdate().first();
      if (!current || !MATCHABLE_ORDER_STATUSES.includes(current.status) || current.status !== order.status) {
        throw new Error("Trạng thái đơn đã thay đổi. Vui lòng tải lại đơn hàng.");
      }
      order = current;
    }
    assertNoPartialPayment(order);
    const isRenewal = isRenewalOrder(order.status);
    const daysToAdd = Number(order.days || 365);

    const updateFields = {
      status: ORDER_STATUS.PAID,
      was_paid: true,
    };

    let newExpiredAt = null;
    let newOrderDate = null;
    let renewalDays = null;
    let monthsAdded = 1;
    if (isRenewal) {
      const renewal = await calculateNewExpiry(order, { trx });
      newOrderDate = renewal.newOrderDate;
      newExpiredAt = renewal.newExpiredAt;
      renewalDays = renewal.days;
      monthsAdded = renewal.monthsAdded;
      updateFields.order_date = newOrderDate;
      updateFields.expired_at = newExpiredAt;
      updateFields.days = renewalDays;

      // Tra cứu và đồng bộ giá nhập mới nhất của NCC từ Catalog
      const { catalogCostPrice } = await resolveOrderCatalogPricing(trx, order);
      if (catalogCostPrice != null && Number.isFinite(catalogCostPrice) && catalogCostPrice > 0) {
        updateFields.cost = catalogCostPrice;
      }
    }

    const [updatedOrder] = await getOrderTable(trx)
      .where({ id: order.id })
      .update(updateFields)
      .returning("*");

    const payAmount = amount != null ? Number(amount) : Number(updatedOrder.price || 0);
    const isSupplierMavryk = await isMavrykSupplier(trx, updatedOrder);
    const effectiveCost = isSupplierMavryk ? 0 : Number(updatedOrder.cost || 0);
    const supplyId = updatedOrder.supply_id ? Number(updatedOrder.supply_id) : null;

    // Quản lý công nợ NCC khi gia hạn thành công (chu kỳ mới, chỉ áp dụng cho NCC ngoài)
    const supplierCostLog = await ensureSupplierCostLog({
      trx,
      order: updatedOrder,
      isRenewal,
    });
    if (supplierCostLog.inserted) {
      const formatCostMoney = (v) => new Intl.NumberFormat("vi-VN").format(v) + " ₫";
      await emitOrderEvent(trx, EVENTS.SUPPLIER_COST_ADDED, {
        cost: supplierCostLog.importCost,
        supplier_id: supplierCostLog.supplierId,
        order_id: updatedOrder.id,
        id_order: updatedOrder.id_order,
        summary: `Thêm chi phí ${isRenewal ? "gia hạn " : ""}nhập hàng cho đơn #${updatedOrder.id_order}: ${formatCostMoney(supplierCostLog.importCost)}`,
      });
    }

    await emitOrderEvent(trx, EVENTS.ORDER_PAID, {
      orderId: updatedOrder.id,
      id_order: updatedOrder.id_order,
      customer: updatedOrder.customer,
      amount: payAmount,
      ...(options.revenueAmount == null ? {} : { revenueAmount: options.revenueAmount }),
      price: Number(updatedOrder.price || 0),
      cost: effectiveCost,
      isSupplierMavryk,
      supply_id: updatedOrder.supply_id,
      order_date: updatedOrder.order_date,
      transactionDate: options.transactionDate,
      status: updatedOrder.status,
      isRenewal,
      action: options.action || "COMPLETED",
      skipFinanceNotification: Boolean(options.skipFinanceNotification),
      isBatch: Boolean(options.isBatch),
    });

    if (isRenewal) {
      await emitOrderEvent(trx, EVENTS.ORDER_RENEWED, {
        orderId: updatedOrder.id,
        id_order: updatedOrder.id_order,
        id_product: updatedOrder.id_product,
        price: payAmount,
        customer: updatedOrder.customer,
        newOrderDate: updatedOrder.order_date,
        newExpiredAt: updatedOrder.expired_at,
        daysAdded: renewalDays,
        monthsAdded,
        action: options.action || "COMPLETED",
        isBatch: Boolean(options.isBatch),
        skipRenewalNotification: Boolean(options.skipRenewalNotification || options.isBatch),
      });
    }

    return { updatedOrder, isRenewal };
  };

  if (trxContext) {
    return await runWithTrx(trxContext);
  } else {
    return await withTransaction(async (trx) => {
      return await runWithTrx(trx);
    });
  }
}

module.exports = {
  getOrders,
  getOrderById,
  createOrder,
  updateOrder,
  renewOrder,
  deleteOrder,
  processOrderToProcessing,
  processCompleteOrder,
  payOrderWithCredit,
  calculateOrderRemainingValue,
  getDefaultShopBank,
};
