const { excludeLegacyPurchases } = require("@/domains/orders/services/orderStorage");
const { db, TABLES, COLS, withTransaction } = require("@/db");
const { syncReceiptProfit, coverReceiptObligation } = require("@/domains/finance/services/receiptProfitService");
const { resolveObligationIdInTrx } = require("@/domains/finance/services/profitObligationService");
const { EVENTS, publishEventInTrx } = require("@/events");
const { ORDER_STATUS } = require("@/constants/orderStatus");
const { RECEIPT_STATUS, ALLOCATION_TYPE, ALLOCATION_CREATOR, TRANSFER_TYPE } = require("@/constants/receiptStatus");
const { SUPPLIER_PAYMENT_STATUS } = require("@/constants/supplierStatus");
const { lockAllocatableSupplierOrder } = require("@/domains/suppliers/services/supplierOrderDebt");
const { processOrderPayment } = require("@/domains/orders/services/orderPaymentService");
const { resolveOrdersWithCatalogPrices } = require("./batchPaymentService");
const { resolveOrderCatalogPricing } = require("@/domains/products/services/catalogPricingService");
const { extractSlotSuffix, applySuffixToPrice } = require("@/domains/payments/services/slotSuffixService");
const { scheduleMonthlyFinanceDeltaInTrx } = require("@/domains/notifications/telegram/dispatchers/financeNotifier");
const { getVietnamMonthString } = require("@/utils/time");

async function allocateReceiptInTrx(trx, receiptId, allocAmount, allocType, targetCode, note, obligation = null, createdBy = ALLOCATION_CREATOR.ADMIN) {
  if (!Number.isFinite(allocAmount) || allocAmount <= 0) {
    throw new Error("Invalid receipt allocation amount");
  }

  const receipt = await trx(TABLES.PAYMENT_RECEIPT)
    .where({ id: Number(receiptId) })
    .forUpdate()
    .first();
  if (!receipt) throw new Error("Không tìm thấy biên lai thanh toán");

  const currentUnallocated = Number(receipt.unallocated_amount ?? receipt.amount ?? 0);
  if (allocAmount > currentUnallocated) {
    throw new Error(`Số tiền phân bổ vượt quá số dư khả dụng của biên lai (${currentUnallocated.toLocaleString("vi-VN")} ₫)`);
  }

  const newUnallocated = currentUnallocated - allocAmount;
  const newStatus = newUnallocated <= 0 ? RECEIPT_STATUS.FULLY_ALLOCATED : RECEIPT_STATUS.PARTIALLY_ALLOCATED;
  const [insertedAllocation] = await trx(TABLES.PAYMENT_RECEIPT_ALLOCATIONS)
    .insert({
      receipt_id: receipt.id,
      allocation_type: allocType,
      target_code: targetCode ? String(targetCode) : null,
      amount: allocAmount,
      remaining_balance: newUnallocated,
      note: note || null,
      created_by: createdBy,
    })
    .returning("id");
  const allocationId = typeof insertedAllocation === "object" ? insertedAllocation.id : insertedAllocation;

  if (obligation) {
    if (receipt.transfer_type !== "out") throw new Error("Debt payment requires an outgoing receipt");
    await coverReceiptObligation(trx, receipt, allocationId, obligation.type, obligation.target, obligation.periodMonth);
  }

  const changedFields = { unallocated_amount: newUnallocated, status: newStatus };
  await trx(TABLES.PAYMENT_RECEIPT)
    .where({ id: receipt.id })
    .update(changedFields);
  await syncReceiptProfit(trx, receipt.id);
  scheduleMonthlyFinanceDeltaInTrx(trx, {
    unlistedAmountDelta: -allocAmount,
    unlistedCountDelta: newUnallocated <= 0 ? -1 : 0,
    forceNotify: true,
    context: `allocation.${allocType}:#${receipt.id}`,
  });

  if (obligation?.type === ALLOCATION_TYPE.PERSONAL_DEBT) {
    await publishEventInTrx(trx, {
      eventName: EVENTS.PAYMENT_RECEIPT_MUTATED,
      aggregateType: "PAYMENT_RECEIPT",
      aggregateId: receipt.id,
      action: "ALLOCATE",
      beforeState: receipt,
      afterState: { ...receipt, ...changedFields },
      changedFields,
      source: "API",
      reason: note || null,
      payload: { receiptId: receipt.id, allocationId, allocationType: allocType, targetCode, amount: allocAmount, remainingBalance: newUnallocated, orderId: null },
    });
  }

  return { allocationId, financialAccountId: receipt.financial_account_id, unallocatedAmount: newUnallocated, status: newStatus };
}

async function allocateReceipt(receiptId, payload) {
  const { allocation_type, target_code, amount, note, created_by, idempotencyKey, referenceCode } = payload || {};
  const id = Number(receiptId);

  if (!id || isNaN(id)) {
    throw new Error("Mã biên lai không hợp lệ.");
  }

  const allocAmount = Number(amount);
  if (!Number.isFinite(allocAmount) || allocAmount <= 0) {
    throw new Error("Số tiền phân bổ phải lớn hơn 0 ₫.");
  }

  return withTransaction(async (trx) => {
    const receipt = await trx(TABLES.PAYMENT_RECEIPT)
      .where({ id })
      .forUpdate()
      .first();
    if (!receipt) {
      throw new Error("Không tìm thấy biên lai thanh toán.");
    }

    const resolvedAllocType = allocation_type || ALLOCATION_TYPE.ORDER;
    const code = target_code ? String(target_code).trim() : null;
    if (resolvedAllocType === ALLOCATION_TYPE.PERSONAL_DEBT || code?.startsWith("PERSONAL_DEBT_")) {
      const debtId = Number(String(code).replace("PERSONAL_DEBT_", ""));
      if (!Number.isSafeInteger(debtId) || debtId <= 0) throw new Error("Mã khoản nợ cá nhân không hợp lệ.");
      // The finance command calls the receipt helper above inside the same transaction.
      const { payPersonalAssetInTrx } = require("@/domains/finance/services/personalAssetService");
      const { receiptAllocation, alreadyProcessed } = await payPersonalAssetInTrx(trx, debtId, {
        receiptId: id, amount: allocAmount, note: note?.trim() || receipt.note, idempotencyKey, referenceCode,
      }, { type: resolvedAllocType, targetCode: code, createdBy: created_by || ALLOCATION_CREATOR.ADMIN, lockedReceipt: receipt });
      return {
        allocation_id: receiptAllocation.allocationId,
        receipt_id: id,
        allocated_amount: allocAmount,
        unallocated_amount: receiptAllocation.unallocatedAmount,
        status: receiptAllocation.status,
        orderUpdated: null,
        ...(alreadyProcessed && { alreadyProcessed }),
      };
    }
    const isSupplierOrder = resolvedAllocType === ALLOCATION_TYPE.SUPPLIER_ORDER;
    const allocation = COLS.PAYMENT_RECEIPT_ALLOCATIONS;
    const log = COLS.SUPPLIER_ORDER_COST_LOG;
    let supplierOrder = null;
    if (isSupplierOrder) {
      if (receipt.transfer_type !== TRANSFER_TYPE.OUT || !/^[1-9]\d*$/.test(code || "") || !Number.isSafeInteger(allocAmount)) {
        throw new Error("Cần biên lai tiền ra, khoản công nợ NCC hợp lệ và số tiền nguyên đồng.");
      }
      const existing = await trx(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).where({
        [allocation.RECEIPT_ID]: id,
        [allocation.ALLOCATION_TYPE]: resolvedAllocType,
        [allocation.TARGET_CODE]: code,
      }).first();
      if (existing) {
        if (Number(existing[allocation.AMOUNT]) !== allocAmount) {
          throw new Error("Biên lai đã được gán cho khoản công nợ này với số tiền khác.");
        }
        return {
          allocation_id: existing[allocation.ID],
          receipt_id: id,
          allocated_amount: allocAmount,
          unallocated_amount: Number(receipt.unallocated_amount),
          status: receipt.status,
        };
      }
      supplierOrder = await lockAllocatableSupplierOrder(trx, code, allocAmount);
    }

    const currentUnallocated = Number(receipt.unallocated_amount ?? receipt.amount ?? 0);
    if (allocAmount > currentUnallocated) {
      throw new Error(`Số tiền phân bổ (${allocAmount.toLocaleString("vi-VN")} ₫) vượt quá số dư khả dụng (${currentUnallocated.toLocaleString("vi-VN")} ₫).`);
    }

    const newUnallocated = currentUnallocated - allocAmount;
    const newStatus = newUnallocated <= 0 ? RECEIPT_STATUS.FULLY_ALLOCATED : RECEIPT_STATUS.PARTIALLY_ALLOCATED;
    if (receipt.shop_out_expense_id && [ALLOCATION_TYPE.ORDER, "OTHER_INCOME"].includes(resolvedAllocType)) {
      throw new Error("Outgoing receipt cannot be allocated as income");
    }
    const receiptAccount = receipt.financial_account_id
      ? await trx(TABLES.FINANCIAL_ACCOUNTS).where(COLS.FINANCIAL_ACCOUNTS.ID, receipt.financial_account_id).first()
      : null;
    const postExpense = receiptAccount ? receiptAccount.account_scope === "SHOP" : !receipt.sepay_transaction_id;
    if (receipt.sepay_transaction_id && receipt.transfer_type === "out" && !receiptAccount) {
      throw new Error("Webhook receipt account must be resolved before allocation");
    }

    let order = null;
    if (resolvedAllocType === ALLOCATION_TYPE.ORDER) {
      if (!code) throw new Error("Mã đơn hàng là bắt buộc khi phân bổ loại ORDER.");

      order = await trx(TABLES.ORDER_LIST)
        .where({ id_order: code })
        .modify(excludeLegacyPurchases)
        .forUpdate()
        .first();
      if (!order) throw new Error(`Không tìm thấy đơn hàng ${code}.`);
      if (![ORDER_STATUS.UNPAID, ORDER_STATUS.RENEW_REQUIRED, ORDER_STATUS.PROCESSING].includes(order.status)) {
        throw new Error(`Đơn hàng ${code} đang ở trạng thái ${order.status}, không thể phân bổ thanh toán.`);
      }

      if (receipt.transfer_type !== TRANSFER_TYPE.IN) {
        throw new Error("Order payment requires an incoming receipt.");
      }
      const appliedCredit = Number(order[COLS.ORDER_LIST.CREDIT_PAID_AMOUNT] || 0);
      let orderPrice = Number(order.price || order.gross_selling_price || 0);
      let basePrice = Number(order.gross_selling_price || orderPrice);
      const isRenewal = order.status === ORDER_STATUS.RENEW_REQUIRED;
      if (isRenewal && appliedCredit === 0) {
        const { catalogBasePrice } = await resolveOrderCatalogPricing(trx, order);
        if (catalogBasePrice > 0) {
          basePrice = catalogBasePrice;
          orderPrice = applySuffixToPrice(basePrice, extractSlotSuffix(order) || 0);
        }
      }
      const expectedAmount = orderPrice - appliedCredit;
      const baseAmount = basePrice - appliedCredit;
      const suffix = orderPrice - basePrice;
      const waivesSuffix = suffix > 0 && suffix <= 100 && Number.isInteger(suffix) && allocAmount === baseAmount;
      if (allocAmount !== expectedAmount && !waivesSuffix) {
        throw new Error("Order allocation must equal the outstanding payment or that amount excluding the slot suffix.");
      }

    }

    // 1. Thêm bản ghi phân bổ
    const [allocId] = await trx(TABLES.PAYMENT_RECEIPT_ALLOCATIONS).insert({
      receipt_id: id,
      allocation_type: resolvedAllocType,
      target_code: code,
      amount: allocAmount,
      remaining_balance: newUnallocated,
      note: note ? note.trim() : null,
      created_by: created_by || ALLOCATION_CREATOR.ADMIN,
    }).returning("id");

    const allocationId = typeof allocId === "object" ? allocId.id : allocId;

    if (supplierOrder && allocAmount === Number(supplierOrder.remaining_debt)) {
      await trx(TABLES.SUPPLIER_ORDER_COST_LOG).where(log.ID, code)
        .update({ [log.NCC_PAYMENT_STATUS]: SUPPLIER_PAYMENT_STATUS.PAID });
    }

    // 2. Cập nhật số dư và trạng thái Biên lai gốc
    const receiptUpdates = {
      unallocated_amount: newUnallocated,
      status: newStatus,
    };
    if (resolvedAllocType === ALLOCATION_TYPE.ORDER && code && !receipt.id_order) {
      receiptUpdates.id_order = code;
    }
    await trx(TABLES.PAYMENT_RECEIPT)
      .where({ id })
      .update(receiptUpdates);

    // 3. Nếu gán cho Đơn hàng (ORDER): Cập nhật trạng thái đơn + gia hạn + phát EventBus
    let orderResult = null;
    if (order) {
      orderResult = await processOrderPayment(trx, order, allocAmount, {
        receiptId: id,
        action: "ADMIN_MANUAL_ALLOCATE",
        unlistedAmountDelta: -allocAmount,
        unlistedCountDelta: newUnallocated <= 0 ? -1 : 0,
      });
    }

    // 4. Nếu gán cho Chi Phí Cố Định: Ghi nhận thanh toán vào DEBT_PAYMENT_LOGS (KHÔNG ghi vào STORE_PROFIT_EXPENSES để chống double-counting)
    if (resolvedAllocType === "FIXED_COST" || (code && String(code).startsWith("FIXED_COST_"))) {
      const fixedCostId = Number(String(code).replace("FIXED_COST_", ""));
      if (!fixedCostId || !Number.isFinite(fixedCostId)) throw new Error("Invalid fixed cost target");
      {
        const fixedCost = await trx(TABLES.FIXED_COSTS).where("id", fixedCostId).forUpdate().first();
        if (!fixedCost) throw new Error("Fixed cost not found");
        await coverReceiptObligation(trx, receipt, allocationId, "FIXED_COST", fixedCost);
        const paymentDate = receipt.payment_date
          ? new Date(receipt.payment_date).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10);
        const periodMonth = paymentDate.slice(0, 7);

        const existingLog = await trx(TABLES.DEBT_PAYMENT_LOGS)
          .where({ target_type: "FIXED_COST", target_id: fixedCostId, period_month: periodMonth })
          .first();

        if (existingLog) {
          throw new Error(`Khoản chi phí cố định này đã được thanh toán cho tháng ${periodMonth}!`);
        }

        const obligationId = await resolveObligationIdInTrx(trx, "FIXED_COST", fixedCostId);
        await trx(TABLES.DEBT_PAYMENT_LOGS).insert({
          [COLS.DEBT_PAYMENT_LOGS.OBLIGATION_ID]: obligationId,
          [COLS.DEBT_PAYMENT_LOGS.RECEIPT_ALLOCATION_ID]: allocationId,
          target_type: "FIXED_COST",
          target_id: fixedCostId,
          period_month: periodMonth,
          financial_account_id: receipt.financial_account_id || null,
          amount: allocAmount,
          payment_date: paymentDate,
          note: note ? note.trim() : (receipt.note || `Thanh toán chi phí cố định từ Biên lai #${id}`),
        });
      }
    } else if (resolvedAllocType === "INSTALLMENT" || (code && String(code).startsWith("INSTALLMENT_"))) {
      const instId = Number(String(code).replace("INSTALLMENT_", ""));
      if (!instId || isNaN(instId)) {
        throw new Error("Mã hợp đồng trả góp không hợp lệ.");
      }

      const installment = await trx(TABLES.INSTALLMENTS)
        .where({ id: instId })
        .forUpdate()
        .first();
      if (!installment) {
        throw new Error(`Không tìm thấy hợp đồng trả góp #${instId}.`);
      }
      await coverReceiptObligation(trx, receipt, allocationId, "INSTALLMENT", installment);

      const paymentDate = receipt.payment_date
        ? new Date(receipt.payment_date).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10);
      const periodMonth = paymentDate.slice(0, 7);

      const existingLog = await trx(TABLES.DEBT_PAYMENT_LOGS)
        .where({ target_type: "INSTALLMENT", target_id: instId, period_month: periodMonth })
        .first();
      if (existingLog) {
        throw new Error(`Kỳ ${periodMonth} của khoản trả góp "${installment.name}" đã được thanh toán trước đó, không thể thanh toán trùng lặp!`);
      }

      const obligationId = await resolveObligationIdInTrx(trx, "INSTALLMENT", instId);
      await trx(TABLES.DEBT_PAYMENT_LOGS).insert({
        [COLS.DEBT_PAYMENT_LOGS.OBLIGATION_ID]: obligationId,
        [COLS.DEBT_PAYMENT_LOGS.RECEIPT_ALLOCATION_ID]: allocationId,
        target_type: "INSTALLMENT",
        target_id: instId,
        period_month: periodMonth,
        financial_account_id: receipt.financial_account_id || null,
        amount: allocAmount,
        payment_date: paymentDate,
        note: note ? note.trim() : (receipt.note || `Thanh toán trả góp "${installment.name}" kỳ ${periodMonth} từ Biên lai #${id}`),
      });
    } else if (postExpense && (resolvedAllocType === ALLOCATION_TYPE.EXTERNAL_IMPORT || resolvedAllocType === "EXTERNAL_IMPORT")) {
      const expenseDate = receipt.payment_date
        ? new Date(receipt.payment_date).toISOString().slice(0, 10)
        : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

      await trx(TABLES.STORE_PROFIT_EXPENSES).insert({
        amount: allocAmount,
        expense_type: "external_import",
        expense_date: expenseDate,
        reason: note ? note.trim() : (receipt.note || `Nhập ngoài luồng từ Biên lai #${id}`),
        linked_order_code: code || null,
        payment_receipt_id: id,
        shop_bank_account_id: receipt.financial_account_id || null,
        status: "completed",
      });

      scheduleMonthlyFinanceDeltaInTrx(trx, {
        monthKey: getVietnamMonthString(expenseDate),
        importDelta: allocAmount,
        profitDelta: receipt.shop_out_expense_id ? 0 : -allocAmount,
        context: `allocation.externalImport:#${id}${code ? ` (${code})` : ""}`,
      });
    } else if (
      postExpense && (resolvedAllocType === ALLOCATION_TYPE.MONTHLY_EXPENSE ||
      resolvedAllocType === ALLOCATION_TYPE.EXPENSE ||
      resolvedAllocType === "MONTHLY_EXPENSE" ||
      resolvedAllocType === "EXPENSE" ||
      resolvedAllocType === "OPERATIONAL_EXPENSE")
    ) {
      const expenseDate = receipt.payment_date
        ? new Date(receipt.payment_date).toISOString().slice(0, 10)
        : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

      await trx(TABLES.STORE_PROFIT_EXPENSES).insert({
        amount: allocAmount,
        expense_type: "monthly_expense",
        expense_date: expenseDate,
        reason: note ? note.trim() : (receipt.note || `Chi phí từ Biên lai #${id}`),
        linked_order_code: code || null,
        payment_receipt_id: id,
        shop_bank_account_id: receipt.financial_account_id || null,
        status: "completed",
      });
    }

    await syncReceiptProfit(trx, id);
    if (!order) {
      scheduleMonthlyFinanceDeltaInTrx(trx, {
        unlistedAmountDelta: -allocAmount,
        unlistedCountDelta: newUnallocated <= 0 ? -1 : 0,
        forceNotify: true,
        context: `allocation.${resolvedAllocType}:#${id}${code ? ` (${code})` : ""}`,
      });
    }

    const updatedReceipt = {
      ...receipt,
      ...receiptUpdates,
    };
    await publishEventInTrx(trx, {
      eventName: EVENTS.PAYMENT_RECEIPT_MUTATED,
      aggregateType: "PAYMENT_RECEIPT",
      aggregateId: id,
      action: "ALLOCATE",
      beforeState: receipt,
      afterState: updatedReceipt,
      changedFields: receiptUpdates,
      source: "API",
      reason: note ? note.trim() : null,
      payload: {
        receiptId: id,
        allocationId: typeof allocId === "object" ? allocId.id : allocId,
        allocationType: resolvedAllocType,
        targetCode: code,
        amount: allocAmount,
        remainingBalance: newUnallocated,
        orderId: order?.id || null,
        ...(supplierOrder && {
          supplierId: supplierOrder[log.SUPPLY_ID],
          orderCode: supplierOrder[log.ID_ORDER],
        }),
      },
    });

    return {
      allocation_id: typeof allocId === "object" ? allocId.id : allocId,
      receipt_id: id,
      allocated_amount: allocAmount,
      unallocated_amount: newUnallocated,
      status: newStatus,
      orderUpdated: orderResult ? {
        id_order: orderResult.updatedOrder.id_order,
        newStatus: orderResult.updatedOrder.status,
        isRenewal: orderResult.isRenewal,
        newExpiredAt: orderResult.newExpiredAt,
      } : null,
    };
  });
}

// ────────────── getMatchableOrders ──────────────

/**
 * Lấy danh sách các đơn hàng ở trạng thái UNPAID hoặc RENEW_REQUIRED để phục vụ gợi ý gán biên lai
 */

module.exports = { allocateReceipt, allocateReceiptInTrx };
