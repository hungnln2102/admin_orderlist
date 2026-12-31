# Báo Cáo Nghiệm Thu Hàng Ngày — 2026-12-31

## 1. Bổ sung Ví Tiền Mặt (Tài sản cá nhân) & Luồng Rút Tiền Mặt tự động cộng ví

- **Phạm vi thực hiện**:
  - Cho phép tạo tài khoản **Tiền Mặt (`account_type = 'cash'`, `account_scope = 'PERSONAL'`)** ngay trong modal `+ TK Cá Nhân` (không bắt buộc STK/Chủ TK), hiển thị trong nhóm **Cá Nhân** với badge `Tiền Mặt` và cộng vào Tổng Tài Sản.
  - Hỗ trợ ghi log thu/chi thủ công (tip tiền mặt, chi tiêu tiền mặt) và thanh toán Chi phí cố định (như tiền nhà tháng mới) trực tiếp trừ vào **Ví Tiền Mặt** (kèm log `OUTFLOW` vào `personal_debit_transaction_logs` và hoàn tiền khi hủy thanh toán).
  - Bổ sung loại phân bổ **`Rút Tiền Mặt` (`CASH_WITHDRAWAL`)** cho biên lai tiền ra (trong `ReceiptsPage.tsx` và `AllocateReceiptModal.tsx` → `receiptAllocationService.js`): tự động cộng số dư Ví Tiền Mặt, tạo log `INFLOW` và loại trừ khỏi `shop_out_expense_id` trong `receiptProfitService.js` (không trừ oan Lợi nhuận ròng Shop).
  - Bổ sung thao tác **`→ Tiền Mặt`** trên dòng giao dịch chi (`OUTFLOW`) của thẻ cá nhân (`POST /api/finance/personal-debit-transactions/:id/transfer-to-cash`) để tự động cộng sang Ví Tiền Mặt và chống cộng trùng.
- **Các file đã chỉnh sửa**:
  - Backend: `backend/src/constants/receiptStatus.js`, `backend/src/domains/wallets/services/walletService.js`, `backend/src/domains/finance/services/financeHubService.js`, `backend/src/domains/finance/services/personalDebitTransactionService.js`, `backend/src/domains/finance/services/receiptProfitService.js`, `backend/src/domains/finance/services/fixedCostService.js`, `backend/src/domains/invoices/services/receiptAllocationService.js`, `backend/src/domains/finance/controllers/personalDebitTransactionController.js`, `backend/src/domains/finance/routes/financeHubRoutes.js`.
  - Frontend: `frontend/src/features/finance/types.ts`, `frontend/src/features/finance/components/PersonalBankAccountModal.tsx`, `frontend/src/features/finance/components/SavingsAndAssetsSection.tsx`, `frontend/src/features/finance/components/FixedCostPaymentModal.tsx`, `frontend/src/features/finance/components/PersonalDebitTransactionsSection.tsx`, `frontend/src/features/invoices/components/AllocateReceiptModal.tsx`, `frontend/src/pages/ReceiptsPage.tsx`.
- **Kết quả kiểm chứng**:
  - `node -c` toàn bộ 9 file backend: PASS.
  - `npm --prefix frontend run build` (`tsc && vite build`): PASS (0 lỗi TypeScript, build thành công).
  - `python scripts/scan_text_errors.py` trên 16 file đã sửa: PASS (UTF-8 sạch, không lỗi text).
  - Chưa chạy kiểm thử trực tiếp trên DB runtime/trình duyệt; cần khởi động lại backend để nạp routes mới và test thực tế trên UI.
