## [08:23] Sổ Nợ Cá Nhân — Chuyển ô thứ 3 thẻ nợ có thời hạn sang Nợ Lũy Kế

- **Phạm vi**: Backend `profitObligationService.js`, Frontend `DebtsAndInstallmentsSection.tsx`, Unit Test `debtDailyProgress.test.js`.
- **Trạng thái nghiệm thu**: Đã hoàn thành (PASS unit test, `tsc && vite build`, và `scan_text_errors.py`).
- **Thay đổi kỹ thuật**:
  - [profitObligationService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/profitObligationService.js): Gỡ bỏ đoạn short-circuit `if (mode === "AUTO_DATED")` ép `expectedToDate = 0, dueToday = 0, aheadAmount = 0`, dùng chung công thức `expectedToDate = dailyTarget * elapsedDays` và `diff = expectedToDate - paidThisMonth` để xác định trả thiếu (`dueToday`) hoặc trả vượt (`aheadAmount`).
  - [DebtsAndInstallmentsSection.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/DebtsAndInstallmentsSection.tsx): Đổi cột 3 của thẻ `AUTO_DATED` từ `Số ngày còn lại` sang `Lũy kế ({elapsedDays} ngày)`, hiển thị `Vượt +{aheadAmount}` (xanh) hoặc số tiền còn thiếu `dueToday` (vàng/xanh).
  - [debtDailyProgress.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/unit/debtDailyProgress.test.js): Cập nhật assertion cho `AUTO_DATED` kiểm tra cả trường hợp thiếu lũy kế, vượt định mức và tất toán.
- **Kiểm tra đã chạy**:
  - `node --test backend/tests/unit/debtDailyProgress.test.js`: **5/5 PASS**.
  - `npm run build` (`tsc && vite build` trong `frontend/`): **PASS** (17.49s).
  - `python scripts/scan_text_errors.py` trên các file đã sửa: **PASS**.
