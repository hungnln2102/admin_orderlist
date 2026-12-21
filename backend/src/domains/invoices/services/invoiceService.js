const { excludeLegacyPurchases } = require("@/domains/orders/services/orderStorage");
/**
 * invoiceService.js (V2)
 * Quản lý Biên lai thanh toán (Admin UI):
 *   - getInvoices(): Lấy danh sách biên lai chia theo tab (orders, other, unlisted) + thống kê.
 *   - allocateReceipt(): Phân bổ số dư biên lai bằng tay (gán mã đơn, chi phí, credit...).
 *     → Dùng chung processOrderPayment (cập nhật trạng thái đơn, cộng ngày gia hạn, phát EventBus).
 */
const { db, TABLES, COLS, withTransaction } = require("@/db");
const { usesVpbankNotificationBalance } = require("@/domains/finance/services/vpbankBalanceSource");
const { getVietnamDateString } = require("@/utils/time");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { RECEIPT_STATUS, ALLOCATION_TYPE, ALLOCATION_CREATOR } = require("@/constants/receiptStatus");
const { processOrderPayment } = require("@/domains/orders/services/orderPaymentService");
const { resolveOrdersWithCatalogPrices } = require("./batchPaymentService");
const { MATCHABLE_ORDER_STATUSES, paymentSnapshot, paymentAmounts, replayPaymentAmounts, assertNoPartialPayment } = require("@/domains/orders/services/orderReceiptCycle");
const receiptAllocationService = require("./receiptAllocationService");

const getReceiptTable = () => db(TABLES.PAYMENT_RECEIPT);
const allocations = COLS.PAYMENT_RECEIPT_ALLOCATIONS;
const costLog = COLS.SUPPLIER_ORDER_COST_LOG;
const sales = COLS.ORDER_LIST;
const purchases = COLS.PURCHASE_ORDERS;
const allocationTable = TABLES.PAYMENT_RECEIPT_ALLOCATIONS;

function joinSupplierOrder(query, allocationTable) {
  return query.leftJoin(`${TABLES.SUPPLIER_ORDER_COST_LOG} as supplier_order`, function () {
    this.on(db.raw("?? = ??::text", [
      `${allocationTable}.${allocations.TARGET_CODE}`, `supplier_order.${costLog.ID}`,
    ])).andOnVal(`${allocationTable}.${allocations.ALLOCATION_TYPE}`, ALLOCATION_TYPE.SUPPLIER_ORDER);
  });
}

// Shared by Finance Hub payment commands so all receipt mutations keep one transaction contract.
const allocateReceiptInTrx = (...args) => receiptAllocationService.allocateReceiptInTrx(...args);

// ────────────── Tab Filter Helpers ──────────────

function applyOrdersTabFilter(builder) {
  builder.whereExists(function () {
    this.select(db.raw("1"))
      .from(TABLES.PAYMENT_RECEIPT_ALLOCATIONS)
      .whereRaw(`${TABLES.PAYMENT_RECEIPT_ALLOCATIONS}.receipt_id = ${TABLES.PAYMENT_RECEIPT}.id`)
      .where(`${TABLES.PAYMENT_RECEIPT_ALLOCATIONS}.allocation_type`, ALLOCATION_TYPE.ORDER);
  });
}

function applyOtherTabFilter(builder) {
  builder.where((b) => {
    b.where((b2) => {
      b2.where(`${TABLES.PAYMENT_RECEIPT}.transfer_type`, "out")
        .where(`${TABLES.PAYMENT_RECEIPT}.status`, "!=", RECEIPT_STATUS.UNALLOCATED);
    }).orWhereExists(function () {
      this.select(db.raw("1"))
        .from(TABLES.PAYMENT_RECEIPT_ALLOCATIONS)
        .whereRaw(`${TABLES.PAYMENT_RECEIPT_ALLOCATIONS}.receipt_id = ${TABLES.PAYMENT_RECEIPT}.id`)
        .where(`${TABLES.PAYMENT_RECEIPT_ALLOCATIONS}.allocation_type`, "!=", ALLOCATION_TYPE.ORDER);
    });
  });
}

function applyUnlistedTabFilter(builder) {
  builder.where((b) => {
    b.where(`${TABLES.PAYMENT_RECEIPT}.status`, RECEIPT_STATUS.UNALLOCATED)
      .orWhere((b2) => {
        b2.where(`${TABLES.PAYMENT_RECEIPT}.status`, RECEIPT_STATUS.PARTIALLY_ALLOCATED)
          .whereRaw(`COALESCE(${TABLES.PAYMENT_RECEIPT}.unallocated_amount, 0) > 0`);
      });
  });
}

// ────────────── getInvoices ──────────────

/**
 * Lấy danh sách biên lai thanh toán chia theo 3 tab (orders, other, unlisted) + Thống kê song song
 */
async function getInvoices({ page = 1, limit = 20, search = "", tab = "all", type = "all", matched = "all" } = {}) {
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.max(1, Math.min(100, Number(limit) || 20));
  const offset = (pageNum - 1) * limitNum;

  // 1. Thống kê số lượng 3 tab song song (Promise.all)
  const [[ordersRes], [otherRes], [unlistedRes], [totalRes]] = await Promise.all([
    getReceiptTable().where(applyOrdersTabFilter).count("id as count"),
    getReceiptTable().where(applyOtherTabFilter).count("id as count"),
    getReceiptTable().where(applyUnlistedTabFilter).count("id as count"),
    getReceiptTable().count("id as count"),
  ]);

  const tabCounts = {
    orders: Number(ordersRes?.count || 0),
    other: Number(otherRes?.count || 0),
    unlisted: Number(unlistedRes?.count || 0),
    all: Number(totalRes?.count || 0),
  };

  const stats = {
    totalReceipts: tabCounts.orders,
    unmatchedReceipts: tabCounts.unlisted,
    expenseReceipts: tabCounts.other,
  };

  // 2. Truy vấn danh sách biên lai
  let query = joinSupplierOrder(getReceiptTable()
    .leftJoin(TABLES.PAYMENT_RECEIPT_ALLOCATIONS, `${TABLES.PAYMENT_RECEIPT}.id`, `${TABLES.PAYMENT_RECEIPT_ALLOCATIONS}.receipt_id`),
    TABLES.PAYMENT_RECEIPT_ALLOCATIONS)
    .leftJoin({ purchase: TABLES.PURCHASE_ORDERS }, function () {
      this.on(function () {
        this.on(`purchase.${purchases.ORDER_CODE}`, `${allocationTable}.${allocations.TARGET_CODE}`)
          .andOnVal(`${allocationTable}.${allocations.ALLOCATION_TYPE}`, ALLOCATION_TYPE.ORDER);
      }).orOn(`purchase.${purchases.ID}`, `supplier_order.${costLog.PURCHASE_ORDER_ID}`);
    })
    .leftJoin({ sale: TABLES.ORDER_LIST }, function () {
      this.onNull(`purchase.${purchases.ID}`).andOn(function () {
        this.on(function () {
          this.on(`sale.${sales.ID_ORDER}`, `${allocationTable}.${allocations.TARGET_CODE}`)
            .andOnVal(`${allocationTable}.${allocations.ALLOCATION_TYPE}`, ALLOCATION_TYPE.ORDER);
        }).orOn(function () {
          this.on(`sale.${sales.ID}`, `supplier_order.${costLog.ORDER_LIST_ID}`)
            .andOnNull(`supplier_order.${costLog.PURCHASE_ORDER_ID}`);
        });
      });
    })
    .select(
      `${TABLES.PAYMENT_RECEIPT}.id`,
      `${TABLES.PAYMENT_RECEIPT}.payment_date`,
      `${TABLES.PAYMENT_RECEIPT}.amount`,
      `${TABLES.PAYMENT_RECEIPT}.unallocated_amount`,
      `${TABLES.PAYMENT_RECEIPT}.status`,
      `${TABLES.PAYMENT_RECEIPT}.sender`,
      `${TABLES.PAYMENT_RECEIPT}.receiver`,
      `${TABLES.PAYMENT_RECEIPT}.gateway`,
      `${TABLES.PAYMENT_RECEIPT}.reference_code`,
      `${TABLES.PAYMENT_RECEIPT}.sepay_transaction_id`,
      `${TABLES.PAYMENT_RECEIPT}.transfer_type`,
      `${TABLES.PAYMENT_RECEIPT}.note`,
      db.raw("MAX(COALESCE(??, ??)) as id_order", [
        `supplier_order.${costLog.ID_ORDER}`, `${TABLES.PAYMENT_RECEIPT_ALLOCATIONS}.${allocations.TARGET_CODE}`,
      ]),
      db.raw(`MAX(${TABLES.PAYMENT_RECEIPT_ALLOCATIONS}.allocation_type) as allocation_type`),
      db.raw(`MAX(${TABLES.PAYMENT_RECEIPT_ALLOCATIONS}.note) as alloc_note`),
      db.raw("MAX(COALESCE(??, ??)) as order_customer", [`purchase.${purchases.CUSTOMER}`, `sale.${sales.CUSTOMER}`]),
      db.raw("MAX(COALESCE(??, ??)) as order_status", [`purchase.${purchases.STATUS}`, `sale.${sales.STATUS}`])
    )
    .groupBy(`${TABLES.PAYMENT_RECEIPT}.id`);

  // Lọc theo Tab
  if (tab === "orders") {
    query = query.where(applyOrdersTabFilter);
  } else if (tab === "other") {
    query = query.where(applyOtherTabFilter);
  } else if (tab === "unlisted") {
    query = query.where(applyUnlistedTabFilter);
  }

  // Lọc thêm theo type nếu có
  if (type === "in") {
    query = query.where(`${TABLES.PAYMENT_RECEIPT}.transfer_type`, "in");
  } else if (type === "out") {
    query = query.where(`${TABLES.PAYMENT_RECEIPT}.transfer_type`, "out");
  }

  // Lọc thêm theo matched nếu có
  if (matched === "yes") {
    query = query.where(`${TABLES.PAYMENT_RECEIPT}.status`, "!=", RECEIPT_STATUS.UNALLOCATED);
  } else if (matched === "no") {
    query = query.where(`${TABLES.PAYMENT_RECEIPT}.status`, RECEIPT_STATUS.UNALLOCATED);
  }

  // Tìm kiếm từ khóa
  if (search && search.trim()) {
    const s = `%${search.trim()}%`;
    query = query.where((b) => {
      b.whereILike(`${TABLES.PAYMENT_RECEIPT_ALLOCATIONS}.target_code`, s)
       .orWhereILike(`supplier_order.${costLog.ID_ORDER}`, s)
       .orWhereILike(`${TABLES.PAYMENT_RECEIPT}.sender`, s)
       .orWhereILike(`${TABLES.PAYMENT_RECEIPT}.reference_code`, s)
       .orWhereILike(`${TABLES.PAYMENT_RECEIPT}.sepay_transaction_id`, s)
       .orWhereILike(`${TABLES.PAYMENT_RECEIPT}.note`, s)
       .orWhereILike(`purchase.${purchases.CUSTOMER}`, s)
       .orWhereILike(`sale.${sales.CUSTOMER}`, s);
    });
  }

  // Count filtered total
  const countQuery = getReceiptTable();
  if (tab === "orders") countQuery.where(applyOrdersTabFilter);
  else if (tab === "other") countQuery.where(applyOtherTabFilter);
  else if (tab === "unlisted") countQuery.where(applyUnlistedTabFilter);

  const [totalCountRes] = await countQuery.count("id as count");
  const filteredTotal = Number(totalCountRes?.count || 0);

  const data = await query
    .orderBy(`${TABLES.PAYMENT_RECEIPT}.id`, "desc")
    .limit(limitNum)
    .offset(offset);

  // 3. Đính kèm danh sách phân bổ con (allocations) cho từng biên lai để phục vụ dropdown list
  const receiptIds = data.map((r) => r.id);
  if (receiptIds.length > 0) {
    const rawAllocations = await joinSupplierOrder(db(`${TABLES.PAYMENT_RECEIPT_ALLOCATIONS} as a`), "a")
      .select("a.*", `supplier_order.${costLog.ID_ORDER} as supplier_order_code`)
      .whereIn(`a.${allocations.RECEIPT_ID}`, receiptIds)
      .orderBy(`a.${allocations.ID}`, "asc");

    const allocMap = {};
    for (const alloc of rawAllocations) {
      if (!allocMap[alloc.receipt_id]) {
        allocMap[alloc.receipt_id] = [];
      }
      allocMap[alloc.receipt_id].push({
        id: Number(alloc.id),
        receipt_id: Number(alloc.receipt_id),
        allocation_type: alloc.allocation_type,
        target_code: alloc.target_code,
        supplier_order_code: alloc.supplier_order_code,
        amount: Number(alloc.amount || 0),
        remaining_balance: Number(alloc.remaining_balance || 0),
        note: alloc.note,
        created_by: alloc.created_by,
        created_at: alloc.created_at,
      });
    }

    for (const item of data) {
      item.allocations = allocMap[item.id] || [];
      item.allocation_count = item.allocations.length;
      item.total_allocated = item.allocations.reduce((sum, a) => sum + a.amount, 0);
    }
  } else {
    for (const item of data) {
      item.allocations = [];
      item.allocation_count = 0;
      item.total_allocated = 0;
    }
  }

  return {
    data,
    pagination: {
      page: pageNum,
      limit: limitNum,
      totalOrders: filteredTotal,
      totalPages: Math.ceil(filteredTotal / limitNum) || 1,
    },
    tabCounts,
    stats,
  };
}

// ────────────── allocateReceipt ──────────────

/**
 * Phân bổ số dư biên lai thanh toán (Admin bấm gán thủ công).
 * Nếu gán cho Đơn hàng (ORDER): Cập nhật trạng thái đơn + cộng ngày gia hạn + phát EventBus.
 *
 * @param {number|string} receiptId
 * @param {object} payload - { allocation_type, target_code, amount, note, created_by }
 */
const allocateReceipt = (...args) => receiptAllocationService.allocateReceipt(...args);

async function getMatchableOrders({ q = "", status = "", limit = 50 } = {}) {
  const limitNum = Math.max(1, Math.min(200, Number(limit) || 50));
  const normalizedStatus = String(status || "").trim().toUpperCase();
  const statusFilter = MATCHABLE_ORDER_STATUSES.includes(normalizedStatus)
    ? [normalizedStatus]
    : MATCHABLE_ORDER_STATUSES;

  let query = db(TABLES.ORDER_LIST)
    .select(
      "id",
      "id_order",
      "customer",
      "price",
      "status",
      "order_date",
      "information_order",
      sales.GROSS_SELLING_PRICE,
      sales.CREDIT_PAID_AMOUNT,
      sales.PAYMENT_CYCLE,
      sales.SUPPLY_ID,
      "id_product"
    )
    .whereIn("status", statusFilter)
    .whereNotNull("id_order")
    .modify(excludeLegacyPurchases)
    .whereRaw("TRIM(id_order) != ''");

  if (q && q.trim()) {
    const s = `%${q.trim()}%`;
    query = query.where((b) => {
      b.whereILike("id_order", s)
       .orWhereILike("customer", s)
       .orWhereILike("information_order", s)
       .orWhereILike("transaction", s);
    }).orderByRaw("UPPER(??) = ? DESC", [sales.ID_ORDER, q.trim().toUpperCase()]);
  }

  const rows = await query
    .orderBy("id", "desc")
    .limit(limitNum);

  const enrichedRows = await resolveOrdersWithCatalogPrices(db, rows);

  return enrichedRows.map((r) => {
    const cycle = paymentSnapshot(r, r.catalogBasePrice);
    return {
      ...paymentAmounts(cycle),
      id: Number(r.id),
      id_order: r.id_order,
      orderCode: r.id_order,
      orderPrefix: r.orderPrefix || "MAVL",
      catalogBasePrice: Number(r.catalogBasePrice || r.price || 0),
      displayName: r.display_name || "",
      variantName: r.variant_name || "",
      customer: r.customer || "",
      price: cycle.price,
      gross_selling_price: cycle.basePrice,
      status: r.status,
      orderDate: r.order_date,
      informationOrder: r.information_order || "",
      productId: r.id_product || "",
    };
  });
}

// ────────────── createInvoice ──────────────

/**
 * Tạo mới một biên lai thanh toán thủ công (Manual Payment Receipt).
 * Hỗ trợ:
 *   - Tạo biên lai Thu (in) hoặc Chi (out).
 *   - Tự động gán và thanh toán Đơn hàng nếu truyền order_code.
 *   - Ghi nhận biến động số dư và sổ cái STK shop nếu truyền financial_account_id.
 */
async function createInvoice(payload) {
  return withTransaction(trx => createInvoiceInTrx(trx, payload));
}

async function createInvoiceInTrx(trx, payload) {
  const {
    amount,
    transfer_type = "in",
    payment_date,
    gateway = "MANUAL",
    sender = "",
    receiver = "",
    reference_code,
    idempotencyKey,
    note = "",
    order_code,
    financial_account_id,
    created_by = "ADMIN",
  } = payload || {};

  const numAmount = Number(amount);
  if (isNaN(numAmount) || numAmount <= 0) {
    throw new Error("Số tiền biên lai phải lớn hơn 0 ₫.");
  }

  {
    const cleanOrderCode = order_code ? String(order_code).trim().toUpperCase() : null;
    if (cleanOrderCode && transfer_type !== "in") throw new Error("Thanh toán đơn hàng cần biên lai tiền vào.");
    const suppliedReference = reference_code?.trim() || (cleanOrderCode && String(idempotencyKey || "").trim());
    if (cleanOrderCode && (!suppliedReference || suppliedReference.length > 255)) {
      throw new Error("Cần mã tham chiếu hoặc mã yêu cầu cố định, tối đa 255 ký tự, khi tạo biên lai gắn đơn.");
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const resolvedDate = payment_date ? String(payment_date).slice(0, 10) : todayStr;
    const refCode = suppliedReference || `MAN-${Date.now().toString(36).toUpperCase()}`;

    const requestKey = cleanOrderCode ? "manual:" + refCode : null;
    if (requestKey) {
      // A concurrent retry must see the committed receipt before inserting a second bank entry.
      await trx.raw("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", [requestKey]);
      const prior = await trx(allocationTable)
        .whereNotNull(allocations.ORDER_PAYMENT_CYCLE)
        .whereRaw("?? ->> 'requestKey' = ?", [allocations.ORDER_PAYMENT_CYCLE, requestKey]).first();
      if (prior) {
        if (prior[allocations.TARGET_CODE] !== cleanOrderCode || Number(prior[allocations.AMOUNT]) !== numAmount) {
          throw new Error("Mã tham chiếu đã được dùng cho giao dịch khác.");
        }
        const receipt = await trx(TABLES.PAYMENT_RECEIPT).where(COLS.PAYMENT_RECEIPT.ID, prior[allocations.RECEIPT_ID]).first();
        const R = COLS.PAYMENT_RECEIPT;
        const savedDate = receipt[R.PAYMENT_DATE];
        const hasDifferentDate = payment_date && (savedDate instanceof Date
          ? getVietnamDateString(savedDate)
          : String(savedDate).slice(0, 10)) !== resolvedDate;
        if (Number(receipt[R.FINANCIAL_ACCOUNT_ID] || 0) !== Number(financial_account_id || 0) ||
            receipt[R.TRANSFER_TYPE] !== transfer_type || receipt[R.GATEWAY] !== (gateway.trim() || "MANUAL") ||
            hasDifferentDate) {
          throw new Error("Mã tham chiếu đã được dùng cho giao dịch khác.");
        }
        return { receipt, alreadyProcessed: true, ...await replayPaymentAmounts(trx, prior[allocations.ORDER_PAYMENT_CYCLE]), orderUpdated: null };
      }
    }

    // 1. Thêm bản ghi vào billing.payment_receipt
    const [receipt] = await trx(TABLES.PAYMENT_RECEIPT)
      .insert({
        payment_date: resolvedDate,
        ...(financial_account_id && { [COLS.PAYMENT_RECEIPT.FINANCIAL_ACCOUNT_ID]: Number(financial_account_id) }),
        amount: numAmount,
        unallocated_amount: numAmount,
        status: RECEIPT_STATUS.UNALLOCATED,
        sender: sender.trim() || null,
        receiver: receiver.trim() || null,
        gateway: gateway.trim() || "MANUAL",
        reference_code: refCode,
        transfer_type: transfer_type === "out" ? "out" : "in",
        note: note.trim() || null,
      })
      .returning("*");

    const receiptId = typeof receipt.id === "object" ? receipt.id.id : receipt.id;

    // 2. Nếu có gán đơn hàng ngay -> Phân bổ và cập nhật đơn
    let allocationResult = null;
    if (cleanOrderCode) {
      allocationResult = await receiptAllocationService.allocateReceiptCommand(trx, receiptId, {
        allocation_type: ALLOCATION_TYPE.ORDER, target_code: cleanOrderCode, amount: numAmount,
        note: note.trim() || "Gán đơn khi tạo biên lai thủ công", created_by, idempotencyKey: requestKey,
      }, true);
      if (allocationResult.alreadyProcessed) throw new Error("Mã tham chiếu đã được ghi nhận.");
      receipt[COLS.PAYMENT_RECEIPT.STATUS] = allocationResult.status;
      receipt[COLS.PAYMENT_RECEIPT.UNALLOCATED_AMOUNT] = allocationResult.unallocated_amount;
      receipt[COLS.PAYMENT_RECEIPT.ID_ORDER] = cleanOrderCode;
    }

    // 3. Nếu chọn tài khoản tài chính (Shop Bank / USDT) -> Cập nhật số dư và ghi ledger
    const accId = Number(financial_account_id);
    if (accId && !isNaN(accId)) {
      const account = await trx(TABLES.FINANCIAL_ACCOUNTS)
        .where({ id: accId })
        .forUpdate()
        .first();

      if (account && !await usesVpbankNotificationBalance(trx, account)) {
        const currentBalance = Number(account.balance || 0);
        const isIncome = transfer_type !== "out";
        const newBalance = isIncome ? currentBalance + numAmount : currentBalance - numAmount;

        const updateData = {
          balance: newBalance,
          updated_at: db.fn.now(),
        };

        if (isIncome) {
          updateData.total_received = Number(account.total_received || 0) + numAmount;
        } else {
          updateData.total_withdrawn = Number(account.total_withdrawn || 0) + numAmount;
        }

        await trx(TABLES.FINANCIAL_ACCOUNTS)
          .where({ id: accId })
          .update(updateData);

        await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).insert({
          financial_account_id: accId,
          [COLS.FINANCIAL_ACCOUNT_LEDGER.RECEIPT_ID]: receiptId,
          amount: isIncome ? numAmount : -numAmount,
          balance_after: newBalance,
          entry_type: isIncome ? "INCOME" : "EXPENSE",
          reference_type: "PAYMENT_RECEIPT",
          reference_id: String(receiptId),
          description: note.trim() || `Biên lai ${refCode}`,
          metadata: JSON.stringify({
            receiptId,
            referenceCode: refCode,
            transferType: transfer_type,
            orderCode: cleanOrderCode,
          }),
        });
      }
    }

    return {
      receipt,
      orderUpdated: allocationResult?.orderUpdated || null,
      ...allocationResult,
    };
  }
}

// ────────────── completeBatchPayment ──────────────

/**
 * Xác nhận thanh toán hàng loạt nhiều đơn hàng (VietQR / Gộp đơn).
 */
async function completeBatchPayment({ orderCodes = [], financialAccountId, gateway = "VietQR_Batch", note = "", created_by = "ADMIN" } = {}) {
  const codes = Array.isArray(orderCodes)
    ? orderCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
    : [];

  if (codes.length === 0) {
    throw new Error("Vui lòng chọn ít nhất 1 mã đơn hàng để thanh toán.");
  }

  return withTransaction(async (trx) => {
    const orders = await trx(TABLES.ORDER_LIST)
      .whereIn("id_order", codes)
      .modify(excludeLegacyPurchases)
      .forUpdate();

    if (orders.length !== codes.length) {
      const foundCodes = new Set(orders.map((o) => o.id_order));
      const missing = codes.filter((c) => !foundCodes.has(c));
      throw new Error(`Không tìm thấy các đơn hàng: ${missing.join(", ")}`);
    }

    orders.forEach(assertNoPartialPayment);
    const invalidOrders = orders.filter(
      (o) => ![ORDER_STATUS.UNPAID, ORDER_STATUS.RENEW_REQUIRED, ORDER_STATUS.PROCESSING].includes(o.status)
    );
    if (invalidOrders.length > 0) {
      const invalidCodes = invalidOrders.map((o) => `${o.id_order} (${o.status})`).join(", ");
      throw new Error(`Các đơn sau không thể thanh toán: ${invalidCodes}`);
    }

    const totalAmount = orders.reduce((sum, o) => sum + Number(o.price || 0), 0);
    const todayStr = new Date().toISOString().slice(0, 10);
    const refCode = `BATCH-${Date.now().toString(36).toUpperCase()}`;

    // 1. Tạo biên lai tổng
    const [receipt] = await trx(TABLES.PAYMENT_RECEIPT)
      .insert({
        payment_date: todayStr,
        amount: totalAmount,
        unallocated_amount: 0,
        status: RECEIPT_STATUS.FULLY_ALLOCATED,
        sender: "Khách gộp đơn",
        gateway,
        reference_code: refCode,
        transfer_type: "in",
        note: note.trim() || `Thanh toán gộp ${codes.length} đơn: ${codes.join(", ")}`,
      })
      .returning("*");

    const receiptId = typeof receipt.id === "object" ? receipt.id.id : receipt.id;

    // 2. Phân bổ và cập nhật trạng thái từng đơn hàng
    const updatedOrders = [];
    for (const order of orders) {
      const itemPrice = Number(order.price || 0);

      await trx(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).insert({
        receipt_id: receiptId,
        allocation_type: ALLOCATION_TYPE.ORDER,
        target_code: order.id_order,
        amount: itemPrice,
        remaining_balance: 0,
        note: `Thanh toán gộp mã batch ${refCode}`,
        created_by: created_by || ALLOCATION_CREATOR.ADMIN,
      });

      const orderResult = await processOrderPayment(trx, order, itemPrice, {
        receiptId,
        action: "BATCH_COMPLETE",
        skipRenewalNotification: true,
      });

      updatedOrders.push({
        id: orderResult.updatedOrder.id,
        id_order: order.id_order,
        customer: orderResult.updatedOrder.customer,
        amount: itemPrice,
        newStatus: orderResult.updatedOrder.status,
        newExpiredAt: orderResult.updatedOrder.expired_at,
        information_order: orderResult.updatedOrder.information_order,
        isRenewal: orderResult.isRenewal,
      });
    }

    const renewedOrders = updatedOrders.filter((o) => o.isRenewal);
    if (renewedOrders.length > 0 && typeof trx.afterCommit === "function") {
      trx.afterCommit(() => {
        const { orderNotifier } = require("@/domains/notifications/telegram");
        if (typeof orderNotifier.notifyBatchOrdersRenewed === "function") {
          orderNotifier.notifyBatchOrdersRenewed({
            batchCode: refCode,
            transferAmount: totalAmount,
            customerName: renewedOrders[0]?.customer || "Khách gộp đơn",
            ordersCount: updatedOrders.length,
            orders: updatedOrders,
          });
        }
      });
    }

    // 3. Nếu có tài khoản ngân hàng -> Cập nhật số dư và ledger
    const accId = Number(financialAccountId);
    if (accId && !isNaN(accId)) {
      const account = await trx(TABLES.FINANCIAL_ACCOUNTS)
        .where({ id: accId })
        .forUpdate()
        .first();

      if (account && !await usesVpbankNotificationBalance(trx, account)) {
        const currentBalance = Number(account.balance || 0);
        const newBalance = currentBalance + totalAmount;

        await trx(TABLES.FINANCIAL_ACCOUNTS)
          .where({ id: accId })
          .update({
            balance: newBalance,
            total_received: Number(account.total_received || 0) + totalAmount,
            updated_at: db.fn.now(),
          });

        await trx(TABLES.FINANCIAL_ACCOUNT_LEDGER).insert({
          financial_account_id: accId,
          amount: totalAmount,
          balance_after: newBalance,
          entry_type: "INCOME",
          reference_type: "PAYMENT_RECEIPT",
          reference_id: String(receiptId),
          description: `Thanh toán gộp ${codes.length} đơn (${refCode})`,
          metadata: JSON.stringify({ receiptId, refCode, orderCodes: codes }),
        });
      }
    }

    return {
      receipt,
      totalAmount,
      updatedOrders,
      count: codes.length,
    };
  });
}

async function getUnlistedReceiptsSummary(connection = db) {
  const row = await connection(TABLES.PAYMENT_RECEIPT)
    .where(applyUnlistedTabFilter)
    .select(
      connection.raw(`COALESCE(SUM(COALESCE(${TABLES.PAYMENT_RECEIPT}.unallocated_amount, ${TABLES.PAYMENT_RECEIPT}.amount, 0)), 0)::numeric as total_amount`),
      connection.raw(`COUNT(${TABLES.PAYMENT_RECEIPT}.id)::int as count`)
    )
    .first();
  return {
    totalAmount: Number(row?.total_amount || 0),
    count: Number(row?.count || 0),
  };
}

module.exports = {
  getInvoices,
  getUnlistedReceiptsSummary,
  allocateReceipt,
  allocateReceiptInTrx,
  getMatchableOrders,
  createInvoice,
  createInvoiceInTrx,
  completeBatchPayment,
};
