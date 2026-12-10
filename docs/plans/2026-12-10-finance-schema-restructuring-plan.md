# Đặc Tả & Kế Hoạch Tái Cấu Trúc Hệ Thống Bảng Tài Chính (`finance`)

- **Ngày lập**: `2026-12-10`
- **Trạng thái**: Đã hoàn thành toàn bộ 3 Pha (Pha 1, Pha 2, Pha 3) — đã chạy migration & kiểm thử unit + integration tests
- **Chiến lược**: Strangler Fig (cuốn chiếu 3 pha, bảo toàn 100% số liệu và API contract)

---

## 1. Bối Cảnh & Nguyên Nhân Gốc

Theo kiểm tra thực tế tại `backend/src/db/tables.js`, schema `finance` hiện có **25 bảng vật lý** với 3 điểm bất hợp lý chính:
1. **`finance.personal_assets` bị quá tải (God Table)**: Một bảng duy nhất đang gánh cả Tài sản/Tiết kiệm/Đầu tư (`profit_*`), Khoản nợ cá nhân (`debt_*`), lẫn thông tin thẻ (`card_last_digits`, `bank_name`), và có alias trùng `PERSONAL_SAVINGS`.
2. **Nghĩa vụ tài chính bị phân mảnh**: `fixed_costs`, `installments`, và nợ cá nhân trong `personal_assets` nằm ở 3 bảng khác nhau dù cùng là nghĩa vụ định kỳ, nối đa hình qua `debt_payment_logs`.
3. **Sổ cái & chi phí phân tán**: `financial_account_ledger`, `store_profit_expenses`, `personal_debit_transaction_logs` tách rời khiến việc đối chiếu P&L và số dư phải query chéo nhiều bảng.

---

## 2. Lộ Trình 3 Pha

### Pha 1: Tách `finance.personal_debts` khỏi `finance.personal_assets`
- Tạo bảng `finance.personal_debts` chuyên biệt cho nợ cá nhân (`DEBT_PAYABLE` / thẻ tín dụng / thấu chi / vay cá nhân).
- Backfill toàn bộ bản ghi `type = 'DEBT_PAYABLE'` từ `personal_assets` sang `personal_debts` (giữ `legacy_personal_asset_id` để đối chiếu).
- Bổ sung `personal_debt_id` trên `finance.credit_accounts` (giữ `personal_asset_id` tương thích ngược trong giai đoạn chuyển tiếp).
- Cập nhật `TABLES.PERSONAL_DEBTS` & `COLS.PERSONAL_DEBTS` trong `tables.js`, chuyển luồng đọc/ghi nợ tại `personalAssetService`, `financeHubService`, `creditLedgerService`, `vpbank*`, `profitObligationService`, `creditSavingsProfitTask`.

### Pha 2: Chuẩn hóa Nghĩa vụ định kỳ (`financial_obligations`)
- Hợp nhất mô hình `fixed_costs`, `installments`, và lịch trả của `personal_debts` về 1 cấu trúc nghĩa vụ thống nhất kết nối `debt_payment_logs`.
- Giữ nguyên response của `financeHubService.getFinanceSummary` để UI không thay đổi contract.

### Pha 3: Chuẩn hóa Sổ cái & Chi phí (`Ledger` & `Expenses`)
- Chuẩn hóa liên kết 1-1 giữa `financial_account_ledger`, `store_profit_expenses`, và `personal_debit_transaction_logs`.
- Bảo đảm mọi biến động tiền ra/vào đều truy vết qua sổ cái chuẩn theo nguyên tắc ACID.

---

## 3. Tiêu Chí Nghiệm Thu (Gherkin)

```gherkin
Scenario: Pha 1 - Tách Nợ cá nhân khỏi personal_assets bảo toàn 100% dữ liệu
  Given hệ thống đang có bản ghi tài sản và bản ghi nợ (DEBT_PAYABLE) trong finance.personal_assets
  When chạy migration Pha 1 (tạo finance.personal_debts + backfill + cập nhật mapping credit_accounts)
  Then tổng số dư tài sản và tổng dư nợ cá nhân khớp 100% trước và sau migration
  And các API và dịch vụ nợ cá nhân hoạt động bình thường với finance.personal_debts

Scenario: Pha 2 - Thống nhất nghĩa vụ tháng không làm sai lệch Break-Even & Debt Payment Logs
  Given các khoản fixed_costs, installments và personal_debts đang hoạt động trong tháng
  When financeHubService.getFinanceSummary tính toán nghĩa vụ tháng
  Then activeFixedCostsTotal, monthlyDebtBurden, breakEvenTarget và debt_payment_logs khớp 100%

Scenario: Pha 3 - Đồng bộ sổ cái dòng tiền không phát sinh trùng bút toán
  Given một giao dịch chi phí Shop hoặc debit cá nhân từ Webhook/UI
  When transaction commit thành công
  Then số dư financial_accounts và bản ghi ledger/expense tương ứng khớp 1-1 theo chuẩn ACID
```

---

## 4. Checklist Thực Thi Pha 1

- [x] Khảo sát toàn bộ tham chiếu `DEBT_PAYABLE`, `PERSONAL_ASSETS`, `credit_accounts.personal_asset_id` trong `backend/src`.
- [x] Viết Knex migration tạo `finance.personal_debts`, thêm `personal_debt_id` cho `finance.credit_accounts`, backfill dữ liệu an toàn trong transaction.
- [x] Cập nhật `backend/src/db/tables.js` (`TABLES.PERSONAL_DEBTS`, `COLS.PERSONAL_DEBTS`, `COLS.CREDIT_ACCOUNTS.PERSONAL_DEBT_ID`).
- [x] Cập nhật services đọc/ghi nợ cá nhân sang `personal_debts` (vẫn giữ tương thích ngược an toàn).
- [x] Chạy unit tests + `python scripts/scan_text_errors.py` cho các file vừa sửa + ghi nhận vào `report/2026-12-10-daily-review.md`.
- [x] Chạy `knex migrate:latest` và `npm run test:integration` trên môi trường PostgreSQL thực tế trước khi chuyển sang Pha 2.

---

## 5. Checklist Thực Thi Pha 2 & Pha 3 (Đã Hoàn Thành)

- [x] Pha 2: Tạo bảng `finance.financial_obligations` (`FIXED_COST`, `INSTALLMENT`, `PERSONAL_DEBT`), thêm FK `obligation_id` cho `debt_payment_logs` và `profit_obligation_snapshots`, đồng bộ CRUD và `profitObligationService`.
- [x] Pha 3: Thêm cột FK `financial_account_ledger_id` cho `finance.store_profit_expenses`, backfill từ `payment_receipt_id`, cập nhật `storeProfitExpenseService` và `receiptProfitService`.
- [x] Chạy `knex migrate:latest` trên DB development & test, chạy 228/228 unit tests và các integration tests tài chính/VPBank/biên lai.
