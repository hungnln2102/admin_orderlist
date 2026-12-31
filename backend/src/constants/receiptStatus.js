/**
 * receiptStatus.js (V2)
 * Bộ hằng số chuẩn hóa cho Biên lai (Receipt) - KHÔNG HARDCODE string trực tiếp trong code.
 * Mọi thay đổi trạng thái, loại phân bổ hay loại giao dịch chỉ chỉnh sửa tại file này.
 */

/**
 * Trạng thái của Biên lai thanh toán
 */
const RECEIPT_STATUS = Object.freeze({
  UNALLOCATED: "UNALLOCATED",               // Chưa phân bổ (mặc định khi tạo mới)
  PARTIALLY_ALLOCATED: "PARTIALLY_ALLOCATED", // Phân bổ một phần
  FULLY_ALLOCATED: "FULLY_ALLOCATED",        // Phân bổ toàn bộ
});

/**
 * Loại phân bổ (Allocation Type) - Biên lai được gán cho loại nghiệp vụ nào
 */
const ALLOCATION_TYPE = Object.freeze({
  ORDER: "ORDER",                     // Gán vào Đơn hàng
  SUPPLIER: "SUPPLIER",               // Gán vào thanh toán NCC
  SUPPLIER_ORDER: "SUPPLIER_ORDER",
  EXPENSE: "EXPENSE",                 // Gán vào chi phí vận hành
  MONTHLY_EXPENSE: "MONTHLY_EXPENSE", // Gán vào chi phí biến đổi tháng
  EXTERNAL_IMPORT: "EXTERNAL_IMPORT", // Gán vào nhập hàng ngoài luồng
  FIXED_COST: "FIXED_COST",           // Gán vào Chi phí cố định
  PERSONAL_DEBT: "PERSONAL_DEBT",     // Gán vào Khoản nợ cá nhân
  INSTALLMENT: "INSTALLMENT",         // Gán vào Khoản trả góp
  CREDIT: "CREDIT",                   // Gán vào ví credit hoàn tiền
  REFUND_CREDIT: "REFUND_CREDIT",     // Chi tất toán credit đã phát hành
  OPERATIONAL_EXPENSE: "OPERATIONAL_EXPENSE", // Chi phí đột xuất / tiêu ngoài (không trừ Lợi nhuận ròng Shop)
  CASH_WITHDRAWAL: "CASH_WITHDRAWAL", // Rút tiền mặt từ ngân hàng về Ví Tiền Mặt cá nhân (không trừ Lợi nhuận ròng Shop)
  OTHER_INCOME: "OTHER_INCOME",       // Thu nhập khác / Khách tip
  OTHER: "OTHER",                     // Khác
});

/**
 * Loại chuyển khoản của Biên lai
 */
const TRANSFER_TYPE = Object.freeze({
  IN: "in",   // Tiền vào
  OUT: "out", // Tiền ra
});

/**
 * Người tạo phân bổ (Created By) - Phân biệt tự động hay thủ công
 */
const ALLOCATION_CREATOR = Object.freeze({
  SYSTEM_WEBHOOK: "SYSTEM_WEBHOOK", // Tự động khớp từ Webhook
  AUTO_STK: "AUTO_STK",             // Tự động phân bổ theo lịch sử STK đối tác
  ADMIN: "ADMIN",                   // Admin phân bổ thủ công
});

module.exports = {
  RECEIPT_STATUS,
  ALLOCATION_TYPE,
  TRANSFER_TYPE,
  ALLOCATION_CREATOR,
};
