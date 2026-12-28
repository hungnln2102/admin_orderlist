const { catalogTerms } = require("@/domains/products/services/catalogTermQuery");
const { db, TABLES, COLS } = require("@/db");
const { getAvailableSuffix, applySuffixToPrice, extractSlotSuffix } = require("@/domains/payments/services/slotSuffixService");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { buildVietQrImageUrl } = require("@/utils/qrUrl");
const { resolveOrderCatalogPricing, getOrderPrefix, selectCatalogPrice } = require("@/domains/products/services/catalogPricingService");
const { getVietnamDateString } = require("@/utils/time");
const { orderTable, orderRecord, projectOrders, supplierLogOrderColumn } = require("./orderStorage");

const { MATCHABLE_ORDER_STATUSES, paymentSnapshot, paymentAmounts, hasPartialPayment } = require("./orderReceiptCycle");
const O_COLS = COLS.ORDER_LIST;
const LOG = COLS.SUPPLIER_ORDER_COST_LOG;

// In-memory cache for default shop bank account (1 minute TTL)
let cachedDefaultBank = null;
let cachedBankTimestamp = 0;
const BANK_CACHE_TTL_MS = 60 * 1000;

async function getDefaultShopBank(trx) {
  const now = Date.now();
  if (cachedDefaultBank && now - cachedBankTimestamp < BANK_CACHE_TTL_MS) {
    return cachedDefaultBank;
  }
  const queryDb = trx || db;
  let defaultBank = await queryDb(TABLES.SHOP_BANK_ACCOUNTS)
    .where({ account_type: "bank", is_deleted: false, is_default: true, is_active: true })
    .first();
  if (!defaultBank) {
    defaultBank = await queryDb(TABLES.SHOP_BANK_ACCOUNTS)
      .where({ account_type: "bank", is_deleted: false, is_active: true })
      .first();
  }
  if (!defaultBank) {
    defaultBank = await queryDb(TABLES.SHOP_BANK_ACCOUNTS)
      .where({ account_type: "bank", is_deleted: false })
      .first();
  }
  if (defaultBank) {
    cachedDefaultBank = defaultBank;
    cachedBankTimestamp = now;
  }
  return defaultBank;
}

// A balance payment must never use a cached, disabled or personal account.
async function getBalancePaymentBank(queryDb) {
  const A = COLS.FINANCIAL_ACCOUNTS;
  return queryDb(TABLES.SHOP_BANK_ACCOUNTS)
    .where({ [A.ACCOUNT_TYPE]: "bank", [A.ACCOUNT_SCOPE]: "SHOP", [A.IS_ACTIVE]: true, [A.IS_DELETED]: false })
    .whereRaw("NULLIF(BTRIM(??), '') IS NOT NULL", [A.ACCOUNT_NUMBER])
    .whereRaw("COALESCE(NULLIF(BTRIM(??), ''), NULLIF(BTRIM(??), '')) IS NOT NULL", [A.BANK_BIN, A.BANK_SHORT_CODE])
    .orderBy(A.IS_DEFAULT, "desc", "last")
    .orderBy(A.ID)
    .first();
}

function applyCanceledFilter(builder) {
  builder.where("status", ORDER_STATUS.CANCELED);
}

function applyExpiredFilter(builder) {
  builder.whereNot(applyCanceledFilter)
    .where("status", ORDER_STATUS.EXPIRED);
}

function applyActiveFilter(builder) {
  builder.whereNot(applyCanceledFilter)
    .whereNot(applyExpiredFilter);
}

/**
 * Tối ưu hóa truy vấn hàng loạt (Batch Loader): Nạp toàn bộ thông tin NCC và VietQR
 * cho danh sách đơn hàng chỉ bằng 1-2 queries (Loại bỏ triệt để lỗi N+1 Query).
 */
async function attachBatchSupplierAndQrInfo(orders, trx) {
  if (!orders || orders.length === 0) return [];
  const queryDb = trx || db;

  // 1. Gom các đơn chưa có supply_id để truy vấn bảng log chi phí NCC trong 1 query duy nhất
  const logSupplyMap = new Map();
  const logOrderKey = (order) => `${order.order_kind === "purchase" ? "purchase" : "sales"}:${order.id}`;
  await Promise.all([false, true].map(async (purchase) => {
    const orderIds = orders
      .filter((o) => !o.supply_id && (o.order_kind === "purchase") === purchase)
      .map((o) => o.id);
    if (orderIds.length === 0) return;
    const fk = supplierLogOrderColumn(purchase);
    const logs = await queryDb(TABLES.SUPPLIER_ORDER_COST_LOG)
      .whereIn(fk, orderIds)
      .select(fk, LOG.SUPPLY_ID);
    for (const l of logs) {
      if (l[fk] && l[LOG.SUPPLY_ID]) {
        logSupplyMap.set(`${purchase ? "purchase" : "sales"}:${l[fk]}`, Number(l[LOG.SUPPLY_ID]));
      }
    }
  }));

  // 2. Gom danh sách tất cả unique supply_ids cần nạp
  const neededSupplyIds = new Set();
  for (const o of orders) {
    const sId = o.supply_id || logSupplyMap.get(logOrderKey(o));
    if (sId) {
      const num = Number(sId);
      if (!isNaN(num) && num > 0) neededSupplyIds.add(num);
    }
  }

  // 3. Truy vấn nạp danh sách NCC trong 1 query duy nhất
  const supplierMap = new Map();
  if (neededSupplyIds.size > 0) {
    const suppliers = await queryDb(TABLES.SUPPLIER)
      .whereIn("id", Array.from(neededSupplyIds))
      .select("id", COLS.SUPPLIER.SUPPLIER_NAME, "number_bank", "bin_bank", "account_holder");
    for (const s of suppliers) {
      supplierMap.set(Number(s.id), s);
    }
  }

  // 3b. Gom danh sách tất cả unique variantIds (id_product) cần nạp
  const neededVariantIds = new Set();
  for (const o of orders) {
    if (o.id_product) {
      const num = Number(o.id_product);
      if (!isNaN(num) && num > 0) neededVariantIds.add(num);
    }
  }

  // 3c. Truy vấn nạp danh sách variant trong 1 query duy nhất
  const variantMap = new Map();
  if (neededVariantIds.size > 0) {
    const variants = await catalogTerms(queryDb)
      .whereIn("id", Array.from(neededVariantIds))
      .select("id", "variant_name", "display_name", "package_id", "duration_value", "duration_unit", "is_active", "base_price");
    for (const v of variants) {
      variantMap.set(Number(v.id), v);
    }
  }

  // 3d. Truy vấn nạp danh sách giá tier (variant_price) trong 1 query duy nhất để đối chiếu giá Catalog
  const variantPricesMap = new Map();
  if (neededVariantIds.size > 0) {
    const prices = await queryDb(TABLES.TERM_PRICE)
      .whereIn(COLS.TERM_PRICE.PACKAGE_TERM_ID, Array.from(neededVariantIds))
      .select(COLS.TERM_PRICE.PACKAGE_TERM_ID, COLS.TERM_PRICE.TIER_ID, COLS.TERM_PRICE.PRICE);
    for (const p of prices) {
      const vId = Number(p[COLS.TERM_PRICE.PACKAGE_TERM_ID]);
      if (!variantPricesMap.has(vId)) variantPricesMap.set(vId, []);
      variantPricesMap.get(vId).push(p);
    }
  }

  // 4. Lấy tài khoản ngân hàng mặc định của shop (đã có in-memory cache)
  const defaultBank = orders.some((order) => !hasPartialPayment(order)) ? await getDefaultShopBank(trx) : null;
  const balanceBank = orders.some(hasPartialPayment) ? await getBalancePaymentBank(queryDb) : null;

  // 4b. Nạp số tiền đã khớp thanh toán qua webhook/biên lai từ payment_receipt_allocations trong 1 batch query
  const orderCodes = orders.map((o) => o.id_order).filter(Boolean);
  const webhookAmountMap = new Map();
  const batchPaymentMap = new Map();
  if (orderCodes.length > 0) {
    try {
      const allocations = await queryDb(TABLES.PAYMENT_RECEIPT_ALLOCATIONS)
        .whereIn(COLS.PAYMENT_RECEIPT_ALLOCATIONS.TARGET_CODE, orderCodes)
        .where(COLS.PAYMENT_RECEIPT_ALLOCATIONS.ALLOCATION_TYPE, "ORDER")
        .groupBy("target_code")
        .select("target_code", queryDb.raw("COALESCE(SUM(amount), 0)::numeric as total_allocated"));
      for (const a of allocations) {
        webhookAmountMap.set(a.target_code, Number(a.total_allocated || 0));
      }
      const a = COLS.PAYMENT_RECEIPT_ALLOCATIONS;
      const b = COLS.BATCH_PAYMENT_REQUESTS;
      const batchAllocations = await queryDb({ allocation: TABLES.PAYMENT_RECEIPT_ALLOCATIONS })
        .join({ batch: TABLES.BATCH_PAYMENT_REQUESTS }, `batch.${b.PAYMENT_RECEIPT_ID}`, `allocation.${a.RECEIPT_ID}`)
        .whereIn(`allocation.${a.TARGET_CODE}`, orderCodes)
        .where(`allocation.${a.ALLOCATION_TYPE}`, "ORDER")
        .where(`batch.${b.STATUS}`, "COMPLETED")
        .orderBy(`allocation.${a.ID}`, "desc")
        .select({
          orderCode: `allocation.${a.TARGET_CODE}`,
          amount: `allocation.${a.AMOUNT}`,
          plan: `batch.${b.ORDER_ALLOCATIONS}`,
          suffix: `batch.${b.SLOT_SUFFIX}`,
          receivesSuffix: queryDb.raw(`?? = (
            SELECT MAX(??) FROM ?? AS ??
            WHERE ?? = ?? AND ?? = ?
          )`, [
            `allocation.${a.ID}`, `child.${a.ID}`, TABLES.PAYMENT_RECEIPT_ALLOCATIONS, "child",
            `child.${a.RECEIPT_ID}`, `allocation.${a.RECEIPT_ID}`, `child.${a.ALLOCATION_TYPE}`, "ORDER",
          ]),
        });
      for (const row of batchAllocations) {
        if (batchPaymentMap.has(row.orderCode)) continue;
        const plan = Array.isArray(row.plan) ? row.plan : JSON.parse(row.plan || "[]");
        const entry = plan.find((item) => item.orderCode === row.orderCode);
        if (!entry || !Number.isFinite(Number(entry.basePrice))) continue;
        const base = Number(entry.basePrice);
        const received = Number(row.amount);
        // Both old and new webhook allocations put the suffix on the last inserted order.
        const expected = base + (row.receivesSuffix ? Number(row.suffix || 0) : 0);
        batchPaymentMap.set(row.orderCode, { received, expected });
      }
    } catch (allocErr) {
      console.warn("[attachBatchSupplierAndQrInfo] Không thể nạp allocations:", allocErr.message);
    }
  }

  // 4c. Kiểm tra đơn hàng nào thỏa điều kiện tự động cấp key
  let eligibleKeyOrderIds = new Set();
  try {
    const { getEligibleKeyOrderIds } = require("@/domains/products/services/activationKeyService");
    eligibleKeyOrderIds = await getEligibleKeyOrderIds(orders, queryDb);
  } catch (keyCheckErr) {
    console.warn("[attachBatchSupplierAndQrInfo] Không thể kiểm tra điều kiện cấp key:", keyCheckErr.message);
  }

  // 5. Gắn thông tin hoàn toàn in-memory (0 extra queries)
  return orders.map((order) => {
    const resolvedSupplyId = order.supply_id || logSupplyMap.get(logOrderKey(order)) || null;
    const numSupplyId = Number(resolvedSupplyId);
    const supplier = !isNaN(numSupplyId) ? supplierMap.get(numSupplyId) : null;
    const supplierName = supplier ? (supplier[COLS.SUPPLIER.SUPPLIER_NAME] || supplier.ncc_name || "") : "";

    const vId = Number(order.id_product);
    const matchedVariant = !isNaN(vId) ? variantMap.get(vId) : null;
    const variantName = matchedVariant ? matchedVariant.variant_name : (order.id_product && isNaN(vId) ? String(order.id_product) : null);
    const displayName = matchedVariant ? matchedVariant.display_name : null;

    // ĐỐI CHIẾU GIÁ CATALOG ĐỘNG CHO ĐƠN CẦN GIA HẠN (Chỉ đạo tối cao của Master)
    const statusUpper = String(order.status || "").trim().toUpperCase();
    const isRenewRequired = statusUpper === ORDER_STATUS.RENEW_REQUIRED || statusUpper === "CẦN GIA HẠN";

    let effectivePrice = Number(order.price || 0);
    let effectiveGrossPrice = order.gross_selling_price != null ? Number(order.gross_selling_price) : null;
    let isVariantActive = true;

    if (isRenewRequired && matchedVariant) {
      isVariantActive = matchedVariant.is_active !== false;
      const prices = variantPricesMap.get(vId) || [];
      const prefix = getOrderPrefix(order.id_order);
      const catalogBasePrice = selectCatalogPrice(prefix, matchedVariant, prices);
      if (catalogBasePrice > 0) {
        const suffix = extractSlotSuffix(order) || 0;
        effectiveGrossPrice = catalogBasePrice;
        effectivePrice = applySuffixToPrice(catalogBasePrice, suffix);
      }
    }

    const isPaid = statusUpper === ORDER_STATUS.PAID || statusUpper === "ĐÃ THANH TOÁN" || Boolean(order.was_paid);
    const payable = MATCHABLE_ORDER_STATUSES.includes(order.status);
    const cycle = order.order_kind !== "purchase" && (payable || order[O_COLS.PAYMENT_CYCLE])
      ? paymentSnapshot(order, isRenewRequired && matchedVariant ? effectiveGrossPrice : 0) : null;
    const amounts = cycle ? paymentAmounts(cycle) : null;
    if (cycle && !cycle.settled) {
      effectivePrice = cycle.price;
      effectiveGrossPrice = cycle.basePrice;
    }
    const webhookAmount = cycle ? cycle.received :
      (webhookAmountMap.get(order.id_order) ?? (isPaid ? Number(effectivePrice || order.price || 0) : 0));

    const enriched = {
      ...order,
      supply_id: resolvedSupplyId,
      supplier_name: supplierName,
      variant_name: variantName,
      display_name: displayName,
      duration_value: matchedVariant?.duration_value ?? null,
      duration_unit: matchedVariant?.duration_unit ?? null,
      price: effectivePrice,
      gross_selling_price: effectiveGrossPrice,
      is_variant_inactive: isRenewRequired && !isVariantActive,
      can_issue_key: eligibleKeyOrderIds.has(order.id),
      webhook_amount: webhookAmount,
      ...amounts,
      batch_payment: isPaid && !cycle ? batchPaymentMap.get(order.id_order) : undefined,
    };

    const isImport = order.order_kind === "purchase";
    const partial = amounts?.has_partial_payment;
    const bank = partial ? balanceBank : defaultBank;
    const accNum = String(bank?.account_number || bank?.accountNumber || "").trim();
    const bankCode = String(bank?.bank_bin || bank?.bankBin || "").trim() ||
      String(bank?.bank_short_code || bank?.bankShortCode || "").trim() || (partial ? "" : "MB");

    if ((isRenewRequired && !isVariantActive) || cycle?.settled ||
        (partial && (!payable || !accNum || !bankCode || !(amounts.remaining_amount > 0)))) {
      enriched.vietqr_url = null;
      enriched.bank_info = null;
    } else if (isImport && supplier && (supplier.number_bank || supplier.numberBank)) {
      const bin = supplier.bin_bank || supplier.binBank || "970422";
      const accNum = supplier.number_bank || supplier.numberBank;
      const accName = supplier.account_holder || supplier.accountHolder || supplier.supplier_name || "";
      const amount = Math.round(Number(order.cost || effectivePrice || 0));
      enriched.vietqr_url = buildVietQrImageUrl({ bankCode: bin, accountNumber: accNum, amount, accountName: accName });
      enriched.bank_info = {
        bank_name: supplier.bin_bank || bin,
        bank_bin: bin,
        account_number: accNum,
        account_holder: accName,
        type: "supplier",
      };
    } else if (accNum && bankCode) {
      const amount = Math.round(payable && amounts ? amounts.remaining_amount : effectivePrice);
      const accountName = bank.account_holder || bank.accountHolder || "";
      enriched.vietqr_url = buildVietQrImageUrl({
        bankCode, accountNumber: accNum, amount, accountName,
        addInfo: partial ? order[O_COLS.ID_ORDER] : undefined,
      });
      enriched.bank_info = {
        bank_name: bank.bank_display_name || bank.bankShortCode || bankCode,
        bank_bin: bankCode,
        account_number: accNum,
        account_holder: accountName,
        type: "shop",
      };
    }

    return enriched;
  });
}

async function attachSupplierInfo(order, trx) {
  if (!order) return order;
  try {
    const queryDb = trx || db;
    let supplyId = order.supply_id;
    if (!supplyId) {
      const log = await queryDb(TABLES.SUPPLIER_ORDER_COST_LOG)
        .where({ [supplierLogOrderColumn(order.order_kind === "purchase")]: order.id })
        .first();
      if (log && log.supply_id) {
        supplyId = log.supply_id;
      }
    }

    let supplierName = "";
    if (supplyId) {
      const supplier = await queryDb(TABLES.SUPPLIER)
        .where({ id: Number(supplyId) })
        .first();
      if (supplier) {
        supplierName = supplier[COLS.SUPPLIER.SUPPLIER_NAME] || "";
      }
    }

    let variantName = null;
    let displayName = null;
    let matchedVariant = null;
    if (order.id_product) {
      const vId = Number(order.id_product);
      if (!isNaN(vId) && vId > 0) {
        const variant = await catalogTerms(queryDb).where({ id: vId }).first();
        if (variant) {
          matchedVariant = variant;
          variantName = variant.variant_name;
          displayName = variant.display_name;
        }
      } else {
        variantName = String(order.id_product);
      }
    }

    return {
      ...order,
      supply_id: supplyId || order.supply_id || null,
      supplier_name: supplierName,
      variant_name: variantName,
      display_name: displayName,
      duration_value: matchedVariant?.duration_value ?? null,
      duration_unit: matchedVariant?.duration_unit ?? null,
    };
  } catch (err) {
    console.error("[attachSupplierInfo] Lỗi:", err.message);
    return order;
  }
}

/**
 * Tự động gắn ảnh VietQR (vietqr_url) & thông tin ngân hàng cho đơn hàng (Có cache bank)
 */
async function attachVietQrToOrder(order, trx) {
  if (!order) return order;
  if (order[O_COLS.PAYMENT_CYCLE]) {
    const [enriched] = await attachBatchSupplierAndQrInfo([order], trx);
    return enriched;
  }
  try {
    const isImport = order.order_kind === "purchase";

    let numSupplyId = Number(order.supply_id);
    if (isImport && !isNaN(numSupplyId) && numSupplyId > 0) {
      const queryDb = trx || db;
      const supplier = await queryDb(TABLES.SUPPLIER)
        .where({ id: numSupplyId })
        .first();

      if (supplier && (supplier.number_bank || supplier.numberBank)) {
        const bin = supplier.bin_bank || supplier.binBank || "970422";
        const accNum = supplier.number_bank || supplier.numberBank;
        const accName = supplier.account_holder || supplier.accountHolder || supplier.supplier_name || supplier.supplierName || "";
        const amount = Math.round(Number(order.cost || order.price || 0));
        return {
          ...order,
          vietqr_url: buildVietQrImageUrl({ bankCode: bin, accountNumber: accNum, amount, accountName: accName }),
          bank_info: {
            bank_name: supplier.bin_bank || bin,
            account_number: accNum,
            account_holder: accName,
            type: "supplier",
          },
        };
      }
    }

    // Default shop bank account for sales orders (cached)
    const defaultBank = await getDefaultShopBank(trx);
    if (defaultBank) {
      const accNum = defaultBank.account_number || defaultBank.accountNumber;
      const bin = defaultBank.bank_bin || defaultBank.bankBin || defaultBank.bank_short_code || defaultBank.bankShortCode || "MB";
      const accName = defaultBank.account_holder || defaultBank.accountHolder || "";
      const amount = Math.round(Number(order.price || 0));
      if (accNum) {
        return {
          ...order,
          vietqr_url: buildVietQrImageUrl({ bankCode: bin, accountNumber: accNum, amount, accountName: accName }),
          bank_info: {
            bank_name: defaultBank.bank_display_name || defaultBank.bankShortCode || bin,
            bank_bin: defaultBank.bank_bin || defaultBank.bankBin || bin,
            account_number: accNum,
            account_holder: accName,
            type: "shop",
          },
        };
      }
    }
  } catch (err) {
    console.error("[attachVietQrToOrder] Lỗi khi tạo VietQR:", err.message);
  }
  return order;
}

/**
 * Lấy danh sách đơn hàng có phân trang, lọc theo tab & tìm kiếm (Tối ưu SQL Aggregation)
 */
async function getOrders({ page = 1, limit = 20, search = "", status = "", tab = "", includeStats = true } = {}, purchase = false) {
  page = Math.max(1, parseInt(page, 10) || 1);
  limit = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
  const offset = (page - 1) * limit;
  const shouldIncludeStats = includeStats !== false;

  let tabCounts;
  if (shouldIncludeStats) {
    const [[salesCanceled], [purchaseCanceled], [salesExpired], [purchaseExpired], [importRes], [activeRes]] = await Promise.all([
      orderTable().where(applyCanceledFilter).count("id as count"),
      orderTable(null, true).where(applyCanceledFilter).count("id as count"),
      orderTable().where(applyExpiredFilter).count("id as count"),
      orderTable(null, true).where(applyExpiredFilter).count("id as count"),
      orderTable(null, true).where(applyActiveFilter).count("id as count"),
      orderTable().where(applyActiveFilter).count("id as count"),
    ]);

    tabCounts = {
      active: Number(activeRes?.count || 0),
      import: Number(importRes?.count || 0),
      expired: Number(salesExpired?.count || 0) + Number(purchaseExpired?.count || 0),
      canceled: Number(salesCanceled?.count || 0) + Number(purchaseCanceled?.count || 0),
    };
  }

  const inactive = tab === "canceled" || tab === "expired";
  const source = !purchase && inactive
    ? db.unionAll([projectOrders(false), projectOrders(true)], true)
    : projectOrders(purchase);
  let query = db.from(source.as("orders"));

  if (tab === "canceled") {
    query = query.where(applyCanceledFilter);
  } else if (tab === "expired") {
    query = query.where(applyExpiredFilter);
  } else if (purchase || tab === "active") {
    query = query.where(applyActiveFilter);
  } else if (tab === "import") {
    query = query.whereRaw("FALSE");
  }

  if (status && status !== "ALL") {
    query = query.where("status", status);
  }

  const trimmedSearch = String(search || "").trim();
  if (trimmedSearch) {
    query = query.where((builder) => {
      builder
        .whereILike(O_COLS.ID_ORDER, `%${trimmedSearch}%`)
        .orWhereILike(O_COLS.CUSTOMER, `%${trimmedSearch}%`)
        .orWhereILike(O_COLS.CONTACT, `%${trimmedSearch}%`)
        .orWhereILike(O_COLS.INFORMATION_ORDER, `%${trimmedSearch}%`)
        .orWhereILike(O_COLS.SLOT, `%${trimmedSearch}%`)
        .orWhereILike(O_COLS.NOTE, `%${trimmedSearch}%`)
        .orWhereILike(O_COLS.ID_PRODUCT, `%${trimmedSearch}%`)
        .orWhereIn(O_COLS.ID_PRODUCT, function () {
          this.select(db.raw(`CAST(${TABLES.PACKAGE_TERM}.${COLS.PACKAGE_TERM.ID} AS VARCHAR)`))
            .from(TABLES.PACKAGE_TERM)
            .join(TABLES.PRODUCT_PACKAGE, `${TABLES.PRODUCT_PACKAGE}.${COLS.PRODUCT_PACKAGE.ID}`, `${TABLES.PACKAGE_TERM}.${COLS.PACKAGE_TERM.PACKAGE_ID}`)
            .leftJoin(TABLES.PRODUCT, `${TABLES.PRODUCT}.${COLS.PRODUCT.ID}`, `${TABLES.PRODUCT_PACKAGE}.${COLS.PRODUCT_PACKAGE.PRODUCT_ID}`)
            .whereILike(`${TABLES.PRODUCT_PACKAGE}.${COLS.PRODUCT_PACKAGE.NAME}`, `%${trimmedSearch}%`)
            .orWhereILike(`${TABLES.PRODUCT}.${COLS.PRODUCT.PACKAGE_NAME}`, `%${trimmedSearch}%`);
        })
        .orWhereIn(O_COLS.SUPPLY_ID, function () {
          this.select(COLS.SUPPLIER.ID)
            .from(TABLES.SUPPLIER)
            .whereILike(COLS.SUPPLIER.SUPPLIER_NAME, `%${trimmedSearch}%`);
        })
        .orWhereExists(function () {
          this.select(db.raw("1"))
            .from(TABLES.SUPPLIER_ORDER_COST_LOG + " as log")
            .whereRaw(
              "CASE WHEN ?? = ? THEN ?? ELSE ?? END = ??",
              ["orders.order_kind", "purchase", "log." + LOG.PURCHASE_ORDER_ID, "log." + LOG.ORDER_LIST_ID, "orders." + O_COLS.ID]
            )
            .whereIn("log." + LOG.SUPPLY_ID, function () {
              this.select(COLS.SUPPLIER.ID)
                .from(TABLES.SUPPLIER)
                .whereILike(COLS.SUPPLIER.SUPPLIER_NAME, `%${trimmedSearch}%`);
            });
        });
    });
  }

  const [countResult] = await query.clone().count("id as total");
  const total = Number(countResult?.total || 0);

  const todayStr = getVietnamDateString();

  let summary;
  if (shouldIncludeStats) {
    const [summaryRow] = await query.clone().select(
      db.raw(`
        COALESCE(SUM(price), 0)::numeric as "totalRevenue",
        COALESCE(SUM(cost), 0)::numeric as "totalCost",
        COALESCE(SUM(
          CASE
            WHEN status = '${ORDER_STATUS.CANCELED}' THEN price
            ELSE 0
          END
        ), 0)::numeric as "refundedCustomerAmount",
        COALESCE(SUM(
          CASE
            WHEN status = '${ORDER_STATUS.CANCELED}' THEN cost
            ELSE 0
          END
        ), 0)::numeric as "refundSupplierAmount",
        COUNT(*) FILTER (
          WHERE status = '${ORDER_STATUS.PAID}'
        ) as "paidCount",
        COUNT(*) FILTER (
          WHERE status = '${ORDER_STATUS.PROCESSING}'
        ) as "processingCount",
        COUNT(*) FILTER (
          WHERE status = '${ORDER_STATUS.RENEW_REQUIRED}'
        ) as "renewCount",
        COUNT(*) FILTER (
          WHERE status = '${ORDER_STATUS.UNPAID}'
        ) as "pendingCount",

        COUNT(*) FILTER (
          WHERE status = '${ORDER_STATUS.CANCELED}'
        ) as "canceledCount",
        COUNT(*) FILTER (
          WHERE order_date::date = '${todayStr}'::date OR (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = '${todayStr}'::date
        ) as "todayCount"
      `)
    );

    const [remRow] = await query.clone().select(
      db.raw(`
        COALESCE(SUM(
          CASE
            WHEN status <> '${ORDER_STATUS.CANCELED}' AND expired_at > CURRENT_DATE
            THEN ROUND((price::numeric / GREATEST(COALESCE(NULLIF(days::numeric, 0), 365), 1)) * LEAST(GREATEST((expired_at::date - CURRENT_DATE), 0), GREATEST(COALESCE(NULLIF(days::numeric, 0), 365), 1)))
            ELSE 0
          END
        ), 0)::numeric as "totalRemainingValue",
        COALESCE(SUM(
          CASE
            WHEN status <> '${ORDER_STATUS.CANCELED}' AND expired_at > CURRENT_DATE
            THEN ROUND((cost::numeric / GREATEST(COALESCE(NULLIF(days::numeric, 0), 365), 1)) * LEAST(GREATEST((expired_at::date - CURRENT_DATE), 0), GREATEST(COALESCE(NULLIF(days::numeric, 0), 365), 1)))
            ELSE 0
          END
        ), 0)::numeric as "supplierRemainingValue"
        `)
    );

    summary = {
      totalRevenue: Number(summaryRow?.totalRevenue || 0),
      totalCost: Number(summaryRow?.totalCost || 0),
      totalRemainingValue: Number(remRow?.totalRemainingValue || 0),
      supplierRemainingValue: Number(remRow?.supplierRemainingValue || 0),
      refundCustomerAmount: 0,
      refundedCustomerAmount: Number(summaryRow?.refundedCustomerAmount || 0),
      refundSupplierAmount: Number(summaryRow?.refundSupplierAmount || 0),
      paidCount: Number(summaryRow?.paidCount || 0),
      renewCount: Number(summaryRow?.renewCount || 0),
      processingCount: Number(summaryRow?.processingCount || 0),
      pendingCount: Number(summaryRow?.pendingCount || 0),
      pendingRefundCount: 0,
      refundedCount: Number(summaryRow?.canceledCount || 0),
      canceledCount: Number(summaryRow?.canceledCount || 0),
      todayCount: Number(summaryRow?.todayCount || 0),
      totalOrders: total,
    };
  }

  const ordersQuery = query.select("*");
  if (tab === "expired") {
    ordersQuery.orderByRaw("expired_at DESC NULLS LAST, id DESC, order_kind ASC");
  } else {
    ordersQuery.orderByRaw(`
      CASE
        WHEN status = '${ORDER_STATUS.UNPAID}' THEN 1
        WHEN status = '${ORDER_STATUS.PROCESSING}' THEN 2
        WHEN status = '${ORDER_STATUS.RENEW_REQUIRED}' THEN 3
        WHEN status = '${ORDER_STATUS.PAID}' THEN 4
        ELSE 5
      END ASC,
      expired_at ASC NULLS LAST,
      id DESC,
      order_kind ASC
    `);
  }
async function attachExpiredActiveDuplicateInfo(orders, trx) {
  if (!orders || orders.length === 0) return orders;
  const queryDb = trx || db;
  const expiredOrders = orders.filter((o) => o.status === ORDER_STATUS.EXPIRED);
  if (expiredOrders.length === 0) return orders;

  const P = COLS.PURCHASE_ORDERS;
  const expiredPurchases = expiredOrders.filter((o) => o.order_kind === "purchase");
  const expiredSales = expiredOrders.filter((o) => o.order_kind !== "purchase");

  const purchaseMap = new Map();
  if (expiredPurchases.length > 0) {
    const productIds = [...new Set(expiredPurchases.map((o) => Number(o.id_product)).filter((n) => Number.isFinite(n) && n > 0))];
    if (productIds.length > 0) {
      const activePurchases = await queryDb(TABLES.PURCHASE_ORDERS)
        .whereNotIn(P.STATUS, [ORDER_STATUS.CANCELED, ORDER_STATUS.EXPIRED])
        .whereIn(P.PRODUCT_ID, productIds)
        .select(P.ORDER_CODE, P.PRODUCT_ID, P.SUPPLIER_ID, P.ORDER_INFO);
      for (const row of activePurchases) {
        const info = String(row[P.ORDER_INFO] || "").trim().toLowerCase();
        if (row[P.PRODUCT_ID] != null && row[P.SUPPLIER_ID] != null && info) {
          const key = `${row[P.PRODUCT_ID]}|${row[P.SUPPLIER_ID]}|${info}`;
          if (!purchaseMap.has(key)) purchaseMap.set(key, row[P.ORDER_CODE]);
        }
      }
    }
  }

  const salesMap = new Map();
  if (expiredSales.length > 0) {
    const productIds = [...new Set(expiredSales.map((o) => String(o.id_product ?? "").trim()).filter(Boolean))];
    if (productIds.length > 0) {
      const activeSales = await orderTable(queryDb, false)
        .whereNotIn(O_COLS.STATUS, [ORDER_STATUS.CANCELED, ORDER_STATUS.EXPIRED])
        .whereIn(O_COLS.ID_PRODUCT, productIds)
        .select(O_COLS.ID_ORDER, O_COLS.ID_PRODUCT, O_COLS.SUPPLY_ID, O_COLS.INFORMATION_ORDER, O_COLS.CUSTOMER);
      for (const row of activeSales) {
        const info = String(row[O_COLS.INFORMATION_ORDER] || "").trim().toLowerCase();
        const customer = String(row[O_COLS.CUSTOMER] || "").trim().toLowerCase();
        if (row[O_COLS.ID_PRODUCT] != null && row[O_COLS.SUPPLY_ID] != null && info && customer) {
          const key = `${String(row[O_COLS.ID_PRODUCT]).trim()}|${row[O_COLS.SUPPLY_ID]}|${info}|${customer}`;
          if (!salesMap.has(key)) salesMap.set(key, row[O_COLS.ID_ORDER]);
        }
      }
    }
  }

  return orders.map((order) => {
    if (order.status !== ORDER_STATUS.EXPIRED) return order;
    const info = String(order.information_order || "").trim().toLowerCase();
    let matchedCode = null;
    if (order.order_kind === "purchase") {
      if (order.id_product != null && order.supply_id != null && info) {
        matchedCode = purchaseMap.get(`${Number(order.id_product)}|${order.supply_id}|${info}`) || null;
      }
    } else {
      const customer = String(order.customer || "").trim().toLowerCase();
      if (order.id_product != null && order.supply_id != null && info && customer) {
        matchedCode = salesMap.get(`${String(order.id_product).trim()}|${order.supply_id}|${info}|${customer}`) || null;
      }
    }
    return { ...order, active_duplicate_order_code: matchedCode };
  });
}

  const orders = await ordersQuery.limit(limit).offset(offset);
  const enrichedOrders = await attachBatchSupplierAndQrInfo(orders);
  const finalOrders = tab === "expired"
    ? await attachExpiredActiveDuplicateInfo(enrichedOrders)
    : enrichedOrders;

  return {
    data: finalOrders,
    pagination: {
      total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(total / Number(limit)) || 1,
    },
    ...(tabCounts ? { tabCounts } : {}),
    ...(summary ? { summary } : {}),
  };
}

/**
 * Lấy chi tiết đơn hàng theo ID (Tự động nạp batch info & đối chiếu Catalog)
 */
async function getOrderById(id, purchase = false) {
  const row = await orderTable(null, purchase).where({ id: Number(id) }).first();
  const order = orderRecord(row, purchase);
  if (!order) return null;
  const [enriched] = await attachBatchSupplierAndQrInfo([order]);
  return enriched || null;
}

module.exports = {
  getOrders,
  getOrderById,
  getDefaultShopBank,
  attachBatchSupplierAndQrInfo,
  attachSupplierInfo,
  attachVietQrToOrder,
  applyCanceledFilter,
  applyExpiredFilter,
  applyActiveFilter,
};

