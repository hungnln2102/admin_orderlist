const { db, TABLES, COLS, withTransaction } = require("@/db");
const { EVENTS, publishEventInTrx } = require("@/events");
const { SUPPLIER_PAYMENT_STATUS } = require("@/constants/supplierStatus");
const { ALLOCATION_TYPE } = require("@/constants/receiptStatus");
const V_COLS = COLS.PACKAGE_TERM;
const VP_COLS = COLS.TERM_PRICE;
const SC_COLS = COLS.SUPPLIER_COST;
const S_COLS = COLS.SUPPLIER;
const P_COLS = COLS.PRODUCT;
const G = COLS.PRODUCT_PACKAGE;
const LOG_COLS = COLS.SUPPLIER_ORDER_COST_LOG;
const O_COLS = COLS.ORDER_LIST;
const PO_COLS = COLS.PURCHASE_ORDERS;
const ALLOC_COLS = COLS.PAYMENT_RECEIPT_ALLOCATIONS;

const getSuppliersForVariant = async (variantId) => {
  const parsedId = parseInt(variantId, 10);
  if (!parsedId || parsedId <= 0) return [];

  const query = `
    SELECT
      sc.${SC_COLS.ID} AS supplier_cost_id,
      sc.${SC_COLS.PACKAGE_TERM_ID},
      sc.${SC_COLS.SUPPLIER_ID},
      s.${S_COLS.SUPPLIER_NAME} AS ncc_name,
      s.${S_COLS.NUMBER_BANK},
      COALESCE(sc.${SC_COLS.PRICE}, 0) AS gia_nhap,
      sc.${SC_COLS.UPDATED_AT}
    FROM ${TABLES.SUPPLIER_COST} sc
    JOIN ${TABLES.SUPPLIER} s ON s.${S_COLS.ID} = sc.${SC_COLS.SUPPLIER_ID}
    WHERE sc.${SC_COLS.PACKAGE_TERM_ID} = ?
    ORDER BY sc.${SC_COLS.PRICE} ASC, s.${S_COLS.SUPPLIER_NAME} ASC;
  `;

  const result = await db.raw(query, [parsedId]);
  return (result.rows || []).map((r) => ({
    id: Number(r.supplier_cost_id),
    variant_id: Number(r[SC_COLS.PACKAGE_TERM_ID]),
    package_term_id: Number(r[SC_COLS.PACKAGE_TERM_ID]),
    supplier_id: Number(r[SC_COLS.SUPPLIER_ID]),
    supplier_name: r.ncc_name || "N/A",
    ncc_name: r.ncc_name || "N/A",
    number_bank: r[S_COLS.NUMBER_BANK] || "",
    price: parseFloat(r.gia_nhap || 0),
    gia_nhap: parseFloat(r.gia_nhap || 0),
    updated_at: r[SC_COLS.UPDATED_AT],
  }));
};

/**
 * Lấy danh mục tất cả Nhà Cung Cấp (Dropdown selection)
 */
const getAllSuppliersList = async () => {
  const query = `
    SELECT ${S_COLS.ID}, ${S_COLS.SUPPLIER_NAME} AS ncc_name, ${S_COLS.NUMBER_BANK}
    FROM ${TABLES.SUPPLIER}
    ORDER BY ${S_COLS.SUPPLIER_NAME} ASC;
  `;
  const result = await db.raw(query);
  return (result.rows || []).map((r) => ({
    id: Number(r[S_COLS.ID]),
    supplier_name: r.ncc_name || "N/A",
    ncc_name: r.ncc_name || "N/A",
    number_bank: r[S_COLS.NUMBER_BANK] || "",
  }));
};

/**
 * Khớp hoặc tạo Product chính trong bảng product.product theo product_id / product_name.
 */

const addSupplierCost = async (variantId, supplierId, price) => withTransaction(async (trx) => {
  await trx.raw("SELECT pg_advisory_xact_lock(?)", [720019]);
  const vId = parseInt(variantId, 10);
  const sId = parseInt(supplierId, 10);
  const costPrice = parseFloat(price || 0);

  const maxRes = await trx(TABLES.SUPPLIER_COST).max(`${SC_COLS.ID} as maxId`).first();
  const nextId = (parseInt(maxRes?.maxId || 0, 10)) + 1;

  const [inserted] = await trx(TABLES.SUPPLIER_COST)
    .insert({
      [SC_COLS.ID]: nextId,
      [SC_COLS.PACKAGE_TERM_ID]: vId,
      [SC_COLS.SUPPLIER_ID]: sId,
      [SC_COLS.PRICE]: costPrice,
      [SC_COLS.CREATED_AT]: trx.fn.now(),
      [SC_COLS.UPDATED_AT]: trx.fn.now(),
    })
    .returning("*");

  const supplier = await trx(TABLES.SUPPLIER).where({ [S_COLS.ID]: sId }).first();
  const formatMoney = (v) => new Intl.NumberFormat("vi-VN").format(v) + " ₫";

  const supplierCostPayload = {
    id: inserted[SC_COLS.ID],
    variant_id: vId,
    supplier_id: sId,
    supplier_name: supplier?.[S_COLS.SUPPLIER_NAME] || "",
    price: costPrice,
    summary: `Thêm nguồn NCC "${supplier?.[S_COLS.SUPPLIER_NAME] || sId}" với giá nhập ${formatMoney(costPrice)}`,
  };

  await publishEventInTrx(trx, { eventName: EVENTS.SUPPLIER_COST_ADDED, aggregateType: "PRODUCT", aggregateId: vId, source: "PRODUCT", payload: supplierCostPayload });
  await publishEventInTrx(trx, { eventName: EVENTS.PRODUCT_UPDATED, aggregateType: "PRODUCT", aggregateId: vId, source: "PRODUCT", payload: { id: vId, action: "ADD_SUPPLIER_COST", changed_fields: ["supplier_cost"], changes: { supplier_cost: { action: "ADD", supplier_id: sId, supplier_name: supplier?.[S_COLS.SUPPLIER_NAME] || "", price: costPrice } }, summary: supplierCostPayload.summary } });

  return inserted;
});

const syncUnpaidSupplierCostLogsInTrx = async (trx, variantId, supplierId, costPrice) => {
  if (!variantId || !supplierId || !Number.isFinite(costPrice) || costPrice <= 0) return 0;
  const variantIdStr = String(variantId);
  const variantIdNum = Number(variantId);

  const unpaidLogs = await trx(`${TABLES.SUPPLIER_ORDER_COST_LOG} as l`)
    .where(`l.${LOG_COLS.SUPPLY_ID}`, supplierId)
    .where(`l.${LOG_COLS.NCC_PAYMENT_STATUS}`, SUPPLIER_PAYMENT_STATUS.UNPAID)
    .where(`l.${LOG_COLS.IMPORT_COST}`, ">", 0)
    .whereNotExists(function () {
      this.select(trx.raw("1"))
        .from(`${TABLES.PAYMENT_RECEIPT_ALLOCATIONS} as a`)
        .where(`a.${ALLOC_COLS.ALLOCATION_TYPE}`, ALLOCATION_TYPE.SUPPLIER_ORDER)
        .whereRaw("?? = ??::text", [`a.${ALLOC_COLS.TARGET_CODE}`, `l.${LOG_COLS.ID}`]);
    })
    .where((qb) => {
      qb.whereExists(function () {
        this.select(trx.raw("1"))
          .from(`${TABLES.ORDER_LIST} as o`)
          .whereRaw("?? = ??", [`o.${O_COLS.ID}`, `l.${LOG_COLS.ORDER_LIST_ID}`])
          .where(`o.${O_COLS.ID_PRODUCT}`, variantIdStr);
      }).orWhereExists(function () {
        this.select(trx.raw("1"))
          .from(`${TABLES.PURCHASE_ORDERS} as po`)
          .whereRaw("?? = ??", [`po.${PO_COLS.ID}`, `l.${LOG_COLS.PURCHASE_ORDER_ID}`])
          .where(`po.${PO_COLS.PRODUCT_ID}`, variantIdNum);
      });
    })
    .forUpdate()
    .select(`l.${LOG_COLS.ID}`, `l.${LOG_COLS.ORDER_LIST_ID}`, `l.${LOG_COLS.PURCHASE_ORDER_ID}`);

  if (unpaidLogs.length === 0) return 0;

  const logIds = unpaidLogs.map((item) => item[LOG_COLS.ID]);
  await trx(TABLES.SUPPLIER_ORDER_COST_LOG)
    .whereIn(LOG_COLS.ID, logIds)
    .update({ [LOG_COLS.IMPORT_COST]: costPrice });

  const salesOrderIds = [...new Set(unpaidLogs.map((item) => item[LOG_COLS.ORDER_LIST_ID]).filter(Boolean))];
  if (salesOrderIds.length > 0) {
    await trx(TABLES.ORDER_LIST)
      .whereIn(O_COLS.ID, salesOrderIds)
      .update({ [O_COLS.COST]: costPrice });
  }

  const purchaseOrderIds = [...new Set(unpaidLogs.map((item) => item[LOG_COLS.PURCHASE_ORDER_ID]).filter(Boolean))];
  if (purchaseOrderIds.length > 0) {
    await trx(TABLES.PURCHASE_ORDERS)
      .whereIn(PO_COLS.ID, purchaseOrderIds)
      .update({ [PO_COLS.PURCHASE_COST]: costPrice });
  }

  return unpaidLogs.length;
};

/**
 * Cập nhật giá nhập của Nhà Cung Cấp (NCC) (Event: SUPPLIER_COST_UPDATED)
 */
const updateSupplierCost = async (supplierCostId, price) => withTransaction(async (trx) => {
  const scId = parseInt(supplierCostId, 10);
  const costPrice = parseFloat(price || 0);

  const row = await trx(TABLES.SUPPLIER_COST).where({ [SC_COLS.ID]: scId }).first();
  if (!row) throw new Error("Bản ghi giá NCC không tồn tại");

  const oldPrice = parseFloat(row[SC_COLS.PRICE] || 0);

  await trx(TABLES.SUPPLIER_COST)
    .where({ [SC_COLS.ID]: scId })
    .update({ [SC_COLS.PRICE]: costPrice, [SC_COLS.UPDATED_AT]: trx.fn.now() });

  const syncedUnpaidLogsCount = await syncUnpaidSupplierCostLogsInTrx(
    trx,
    row[SC_COLS.PACKAGE_TERM_ID],
    row[SC_COLS.SUPPLIER_ID],
    costPrice
  );

  const supplier = await trx(TABLES.SUPPLIER).where({ [S_COLS.ID]: row[SC_COLS.SUPPLIER_ID] }).first();
  const formatMoney = (v) => new Intl.NumberFormat("vi-VN").format(v) + " ₫";

  const supplierCostPayload = {
    id: scId,
    variant_id: row[SC_COLS.PACKAGE_TERM_ID],
    supplier_id: row[SC_COLS.SUPPLIER_ID],
    supplier_name: supplier?.[S_COLS.SUPPLIER_NAME] || "",
    old_price: oldPrice,
    price: costPrice,
    synced_unpaid_logs_count: syncedUnpaidLogsCount,
    summary: `Cập nhật giá nhập NCC "${supplier?.[S_COLS.SUPPLIER_NAME] || row[SC_COLS.SUPPLIER_ID]}": ${formatMoney(oldPrice)} ➔ ${formatMoney(costPrice)}${syncedUnpaidLogsCount > 0 ? ` (đã đồng bộ ${syncedUnpaidLogsCount} công nợ NCC chưa thanh toán)` : ""}`,
  };

  await publishEventInTrx(trx, { eventName: EVENTS.SUPPLIER_COST_UPDATED, aggregateType: "PRODUCT", aggregateId: row[SC_COLS.PACKAGE_TERM_ID], source: "PRODUCT", payload: supplierCostPayload });
  await publishEventInTrx(trx, { eventName: EVENTS.PRODUCT_UPDATED, aggregateType: "PRODUCT", aggregateId: row[SC_COLS.PACKAGE_TERM_ID], source: "PRODUCT", payload: { id: row[SC_COLS.PACKAGE_TERM_ID], action: "UPDATE_SUPPLIER_COST", changed_fields: ["supplier_cost"], changes: { supplier_cost: { action: "UPDATE", supplier_cost_id: scId, old_price: oldPrice, price: costPrice, synced_unpaid_logs_count: syncedUnpaidLogsCount } }, summary: supplierCostPayload.summary } });

  return { ...row, [SC_COLS.PRICE]: costPrice, synced_unpaid_logs_count: syncedUnpaidLogsCount };
});

/**
 * Xóa giá nhập của Nhà Cung Cấp (NCC) (Event: SUPPLIER_COST_DELETED)
 */
const deleteSupplierCost = async (supplierCostId) => withTransaction(async (trx) => {
  const scId = parseInt(supplierCostId, 10);

  const row = await trx(TABLES.SUPPLIER_COST).where({ [SC_COLS.ID]: scId }).first();
  if (!row) throw new Error("Bản ghi giá NCC không tồn tại");

  await trx(TABLES.SUPPLIER_COST).where({ [SC_COLS.ID]: scId }).del();

  const supplier = await trx(TABLES.SUPPLIER).where({ [S_COLS.ID]: row[SC_COLS.SUPPLIER_ID] }).first();
  const formatMoney = (v) => new Intl.NumberFormat("vi-VN").format(v) + " ₫";

  const supplierCostPayload = {
    id: scId,
    variant_id: row[SC_COLS.PACKAGE_TERM_ID],
    supplier_id: row[SC_COLS.SUPPLIER_ID],
    supplier_name: supplier?.[S_COLS.SUPPLIER_NAME] || "",
    price: parseFloat(row[SC_COLS.PRICE] || 0),
    summary: `Xóa nguồn NCC "${supplier?.[S_COLS.SUPPLIER_NAME] || row[SC_COLS.SUPPLIER_ID]}" (${formatMoney(row[SC_COLS.PRICE])}) khỏi sản phẩm`,
  };

  await publishEventInTrx(trx, { eventName: EVENTS.SUPPLIER_COST_DELETED, aggregateType: "PRODUCT", aggregateId: row[SC_COLS.PACKAGE_TERM_ID], source: "PRODUCT", payload: supplierCostPayload });
  await publishEventInTrx(trx, { eventName: EVENTS.PRODUCT_UPDATED, aggregateType: "PRODUCT", aggregateId: row[SC_COLS.PACKAGE_TERM_ID], source: "PRODUCT", payload: { id: row[SC_COLS.PACKAGE_TERM_ID], action: "DELETE_SUPPLIER_COST", changed_fields: ["supplier_cost"], changes: { supplier_cost: { action: "DELETE", supplier_cost_id: scId } }, summary: supplierCostPayload.summary } });

  return row;
});



module.exports = { getSuppliersForVariant, getAllSuppliersList, addSupplierCost, updateSupplierCost, deleteSupplierCost };
