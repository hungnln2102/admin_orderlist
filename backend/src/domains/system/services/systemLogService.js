const { db, TABLES, COLS } = require("@/db");
const E = COLS.DOMAIN_EVENT_STORE;

function auditStatus(row) {
  if (["PROCESSED", "PUBLISHED"].includes(row[E.STATUS])) return "SUCCESS";
  if (row[E.STATUS] === "PENDING") return String(row[E.ERROR_MESSAGE] || "").trim() ? "RETRY" : "PENDING";
  if (["ERROR", "FAILED"].includes(row[E.STATUS])) return "ERROR";
  return "UNKNOWN";
}

function filterAuditStatus(query, status) {
  if (["SUCCESS", "PROCESSED", "PUBLISHED"].includes(status)) return query.whereIn(E.STATUS, ["PROCESSED", "PUBLISHED"]);
  if (["ERROR", "FAILED"].includes(status)) return query.whereIn(E.STATUS, ["ERROR", "FAILED"]);
  if (["PENDING", "RETRY"].includes(status)) {
    return query.where(E.STATUS, "PENDING").whereRaw(
      `NULLIF(BTRIM(COALESCE(??, '')), '') IS ${status === "RETRY" ? "NOT " : ""}NULL`, [E.ERROR_MESSAGE]
    );
  }
  return query.where(E.STATUS, status);
}

const EVENT_NAME_VI_MAP = {
  // Đơn hàng
  ORDER_CREATED: "Tạo mới đơn hàng",
  ORDER_UPDATED: "Cập nhật đơn hàng",
  ORDER_DELETED: "Xóa đơn hàng",
  ORDER_PAID: "Xác nhận thanh toán đơn hàng",
  ORDER_RENEWED: "Gia hạn thời hạn đơn hàng",
  ORDER_CANCELED_REFUNDED: "Hủy và hoàn tiền đơn hàng",
  ORDER_PENDING_REFUND: "Đánh dấu chờ hoàn tiền đơn hàng",
  ORDER_EXPIRED: "Đơn hàng đã hết hạn",
  ORDER_IMPORT_CREATED: "Tạo phiếu nhập đơn hàng",
  ORDER_IMPORT_CANCELED: "Hủy phiếu nhập đơn hàng",

  // Sản phẩm, bảng giá & Website
  PRODUCT_CREATED: "Thêm mới sản phẩm",
  PRODUCT_UPDATED: "Cập nhật thông tin sản phẩm",
  PRODUCT_DELETED: "Xóa sản phẩm",
  PRODUCT_MERGED: "Gộp sản phẩm",
  PRODUCT_SPLIT: "Tách sản phẩm",
  PRODUCT_CATALOG_CONVERTED: "Chuyển đổi danh mục sản phẩm",
  PRODUCT_CATALOG_CHANGED: "Cập nhật danh mục sản phẩm",
  PRODUCT_PACKAGE_CHANGED: "Cập nhật gói sản phẩm",
  PRODUCT_PACKAGE_DELETED: "Xóa gói sản phẩm",
  VARIANT_DESCRIPTION_EDITORIAL_CHANGED: "Biên tập mô tả sản phẩm trên website",

  // Nhà cung cấp & Chi phí
  SUPPLIER_CREATED: "Thêm mới nhà cung cấp",
  SUPPLIER_UPDATED: "Cập nhật nhà cung cấp",
  SUPPLIER_DELETED: "Xóa nhà cung cấp",
  SUPPLIER_STATUS_TOGGLED: "Bật/tắt trạng thái nhà cung cấp",
  SUPPLIER_DEBT_PAID: "Thanh toán công nợ nhà cung cấp",
  SUPPLIER_COST_ADDED: "Thêm chi phí nhà cung cấp",
  SUPPLIER_COST_UPDATED: "Cập nhật chi phí nhà cung cấp",
  SUPPLIER_COST_DELETED: "Xóa chi phí nhà cung cấp",

  // Thanh toán theo lô & Biên lai
  BATCH_PAYMENT_COMPLETED: "Hoàn tất thanh toán theo lô",
  BATCH_PAYMENT_REQUEST_MUTATED: "Cập nhật yêu cầu thanh toán theo lô",
  PAYMENT_RECEIPT_MUTATED: "Cập nhật biên lai thanh toán",

  // Giao dịch Ngân hàng / SePay
  SEPAY_WEBHOOK_REVIEW: "Kiểm duyệt giao dịch ngân hàng SePay",
  SEPAY_WEBHOOK_EVIDENCE: "Ghi nhận chứng từ giao dịch SePay",
  WEBHOOK_MONEY_IN: "Nhận tiền chuyển khoản (SePay)",
  WEBHOOK_MONEY_OUT: "Biến động số dư trừ tiền (SePay)",

  // Hệ thống, Cron & API
  SYSTEM_CONFIG_UPDATED: "Thay đổi cấu hình hệ thống",
  CRON_JOB_MUTATED: "Cập nhật lịch tác vụ tự động",
  CRON_JOB_RUN_REQUESTED: "Thực thi tác vụ tự động (Cron)",
  EXTERNAL_API_CONFIG_MUTATED: "Cập nhật cấu hình API bên thứ 3",

  // Kho hàng
  WAREHOUSE_STOCK_CREATED: "Thêm tài khoản vào kho hàng",
  WAREHOUSE_STOCK_UPDATED: "Cập nhật tài khoản kho hàng",
  WAREHOUSE_STOCK_DELETED: "Xóa tài khoản kho hàng",
  WAREHOUSE_CATALOG_CREATED: "Thêm danh mục kho hàng",
  WAREHOUSE_CATALOG_UPDATED: "Cập nhật danh mục kho hàng",
  WAREHOUSE_CATALOG_DELETED: "Xóa danh mục kho hàng",

  // Gói dịch vụ
  PACKAGE_CATEGORY_CREATED: "Thêm danh mục gói dịch vụ",
  PACKAGE_CATEGORY_UPDATED: "Cập nhật danh mục gói dịch vụ",
  PACKAGE_CATEGORY_DELETED: "Xóa danh mục gói dịch vụ",
  PACKAGE_PRODUCT_CREATED: "Thêm sản phẩm gói dịch vụ",
  PACKAGE_PRODUCT_UPDATED: "Cập nhật sản phẩm gói dịch vụ",
  PACKAGE_PRODUCT_DELETED: "Xóa sản phẩm gói dịch vụ",
  PACKAGE_VARIANT_CONFIG_CHANGED: "Cập nhật cấu hình biến thể gói",

  // Tài chính, Tín dụng & Vận hành ngoài
  EXTERNAL_IMPORT_CREATED: "Nhập dữ liệu vận hành ngoài",
  EXTERNAL_IMPORT_UPDATED: "Cập nhật dữ liệu vận hành ngoài",
  EXTERNAL_IMPORT_DELETED: "Xóa dữ liệu vận hành ngoài",
  FINANCE_FIXED_COST_MUTATED: "Cập nhật chi phí cố định",
  FINANCE_INSTALLMENT_PAID: "Thanh toán kỳ trả góp",
  FINANCE_INSTALLMENT_MUTATED: "Cập nhật khoản trả góp",
  FINANCE_ASSET_MUTATED: "Cập nhật tài sản / sổ tiết kiệm",
  FINANCE_DEBT_PROFILE_MUTATED: "Cập nhật hồ sơ công nợ cá nhân",
  FINANCE_DEBT_LEDGER_MUTATED: "Cập nhật sổ công nợ cá nhân",
  VPBANK_DEBT_REPAYMENT_REQUESTED: "Đề nghị thanh toán dư nợ VPBank",
  FINANCE_PERSONAL_DEBIT_TRANSACTION_SYNCED: "Đồng bộ giao dịch tài khoản cá nhân",
  FINANCE_CARD_TRANSACTION_SYNCED: "Đồng bộ giao dịch thẻ tín dụng",
  FINANCE_SAVING_GOAL_MUTATED: "Cập nhật mục tiêu tiết kiệm",
  FINANCE_BALANCE_SNAPSHOT_MUTATED: "Cập nhật ảnh chụp số dư",
  FINANCIAL_ACCOUNT_MUTATED: "Cập nhật tài khoản tài chính",
  FINANCIAL_ACCOUNT_WITHDRAWN: "Rút tiền từ tài khoản tài chính",
  STORE_PROFIT_EXPENSE_MUTATED: "Cập nhật chi phí lợi nhuận cửa hàng",
};

const AGGREGATE_TYPE_VI_MAP = {
  ORDER: "Đơn hàng",
  PRODUCT: "Sản phẩm & Bảng giá",
  PRODUCT_CATALOG: "Danh mục sản phẩm",
  PRODUCT_PACKAGE: "Gói sản phẩm",
  SUPPLIER: "Nhà cung cấp",
  SUPPLIER_COST: "Chi phí nhà cung cấp",
  BATCH_PAYMENT: "Thanh toán theo lô",
  BATCH_PAYMENT_REQUEST: "Yêu cầu thanh toán theo lô",
  PAYMENT_RECEIPT: "Biên lai thanh toán",
  WEBHOOK: "Giao dịch SePay",
  SEPAY_WEBHOOK: "Giao dịch SePay",
  SYSTEM: "Cấu hình hệ thống",
  SYSTEM_CONFIG: "Cấu hình hệ thống",
  CRON_JOB: "Tác vụ tự động (Lịch trình)",
  WAREHOUSE: "Kho hàng",
  WAREHOUSE_STOCK: "Tài khoản kho hàng",
  WAREHOUSE_CATALOG: "Danh mục kho hàng",
  PACKAGE: "Gói dịch vụ",
  PACKAGE_CATEGORY: "Danh mục gói dịch vụ",
  PACKAGE_PRODUCT: "Sản phẩm gói dịch vụ",
  PACKAGE_VARIANT_CONFIG: "Cấu hình gói dịch vụ",
  FINANCE: "Tài chính & Dòng tiền",
  FINANCIAL_ACCOUNT: "Tài khoản tài chính",
  FIXED_COST: "Chi phí cố định",
  CREDIT_ACCOUNT: "Tín dụng & Thẻ",
  PERSONAL_DEBT: "Công nợ cá nhân",
  PERSONAL_DEBT_PROFILE: "Hồ sơ công nợ cá nhân",
  FINANCE_PERSONAL_DEBIT: "Giao dịch cá nhân",
  EXTERNAL_IMPORT: "Dữ liệu vận hành ngoài",
};

async function getAuditLogs({ page = 1, limit = 20, aggregate_type, event_name, status, search, from_date, to_date }) {
  const p = Math.max(1, parseInt(page, 10) || 1);
  const l = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const offset = (p - 1) * l;

  let query = db(TABLES.DOMAIN_EVENT_STORE);

  if (aggregate_type) {
    query = query.where("aggregate_type", aggregate_type);
  }
  if (event_name) {
    query = query.where("event_name", event_name);
  }
  if (status) {
    query = filterAuditStatus(query, status);
  }
  if (from_date) {
    query = query.where("created_at", ">=", from_date);
  }
  if (to_date) {
    query = query.where("created_at", "<=", to_date);
  }
  if (search) {
    query = query.where((builder) => {
      builder
        .where("aggregate_id", "ilike", `%${search}%`)
        .orWhere("event_name", "ilike", `%${search}%`)
        .orWhere("error_message", "ilike", `%${search}%`);
    });
  }

  const countQuery = query.clone();
  const [{ count }] = await countQuery.count("* as count");
  const total = parseInt(count, 10) || 0;

  const rows = await query
    .orderBy("created_at", "desc")
    .limit(l)
    .offset(offset);

  const items = rows.map((row) => ({
    ...row,
    status_category: auditStatus(row),
    event_name_vi: EVENT_NAME_VI_MAP[row.event_name] || row.event_name,
    aggregate_type_vi: AGGREGATE_TYPE_VI_MAP[row.aggregate_type] || row.aggregate_type,
  }));

  return {
    data: items,
    pagination: {
      page: p,
      limit: l,
      total,
      totalPages: Math.ceil(total / l),
    },
  };
}

async function getAuditLogStats() {
  const [{ total }] = await db(TABLES.DOMAIN_EVENT_STORE).count("* as total");
  const [{ success }] = await filterAuditStatus(db(TABLES.DOMAIN_EVENT_STORE), "SUCCESS").count("* as success");
  const [{ errors }] = await filterAuditStatus(db(TABLES.DOMAIN_EVENT_STORE), "ERROR").count("* as errors");

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const [{ today_total }] = await db(TABLES.DOMAIN_EVENT_STORE).where("created_at", ">=", todayStart).count("* as today_total");

  const totalNum = parseInt(total, 10) || 0;
  const successNum = parseInt(success, 10) || 0;
  const successRate = totalNum > 0 ? ((successNum / totalNum) * 100).toFixed(1) : 100;

  return {
    total: totalNum,
    success: successNum,
    errors: parseInt(errors, 10) || 0,
    todayTotal: parseInt(today_total, 10) || 0,
    successRate: parseFloat(successRate),
  };
}

async function getAuditLogById(id) {
  const row = await db(TABLES.DOMAIN_EVENT_STORE).where("id", id).first();
  if (!row) return null;
  return {
    ...row,
    status_category: auditStatus(row),
    event_name_vi: EVENT_NAME_VI_MAP[row.event_name] || row.event_name,
    aggregate_type_vi: AGGREGATE_TYPE_VI_MAP[row.aggregate_type] || row.aggregate_type,
  };
}

module.exports = {
  getAuditLogs,
  getAuditLogStats,
  getAuditLogById,
  EVENT_NAME_VI_MAP,
  AGGREGATE_TYPE_VI_MAP,
};
