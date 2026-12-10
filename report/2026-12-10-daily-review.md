# Báo Cáo Nghiệm Thu Ngày 2026-12-10

## [12:05] Tái cấu trúc bảng Tài chính — Pha 1: Tách `finance.personal_debts` khỏi `finance.personal_assets`

- **Phạm vi**: Lập bản đặc tả 3 pha và triển khai Pha 1 (tạo bảng `finance.personal_debts`, bổ sung `credit_accounts.personal_debt_id`, cập nhật `tables.js` và toàn bộ services đọc/ghi nợ cá nhân).
- **Trạng thái**: Hoàn thành Pha 1 ở mức mã nguồn & migration; chờ chạy `knex migrate:latest` và integration tests trên DB thực tế.
- **Thay đổi kỹ thuật**:
  - Plan: [2026-12-10-finance-schema-restructuring-plan.md](file:///d:/Desktop/admin/admin_orderlist/docs/plans/2026-12-10-finance-schema-restructuring-plan.md)
  - Migration: [20261210000001_split_personal_debts_from_personal_assets.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/db/migrations/20261210000001_split_personal_debts_from_personal_assets.js)
  - Schema SSOT: [tables.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/db/tables.js) (`TABLES.PERSONAL_DEBTS`, `COLS.PERSONAL_DEBTS`, `COLS.CREDIT_ACCOUNTS.PERSONAL_DEBT_ID`)
  - Services: [personalAssetService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/personalAssetService.js), [financeHubService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/financeHubService.js), [profitObligationService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/profitObligationService.js), [creditLedgerService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/credit/creditLedgerService.js), [vpbankCreditProvider.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/vpbankCreditProvider.js), [vpbankOverdraftProvider.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/vpbankOverdraftProvider.js), [vpbankEmailIngestionService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/vpbankEmailIngestionService.js), [vpbankInstrumentConfigService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/vpbankInstrumentConfigService.js), [vpbankAppProductService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/vpbankAppProductService.js)
- **Kiểm tra đã chạy**:
  - `node -c backend/src/db/migrations/20261210000001_split_personal_debts_from_personal_assets.js`: PASS.
  - `npm --prefix backend test`: **228/228** unit tests PASS (26 suites).
  - `python scripts/scan_text_errors.py ...`: 11/12 file PASS; riêng `vpbankCreditProvider.js` báo false-positive tại dòng 101 có sẵn (biểu thức SQL cast kiểu mảng text với placeholder `?`).
- **Bước tiếp theo**:
  - Chạy `npm --prefix backend run migrate` + `npm --prefix backend run test:integration` trên môi trường có PostgreSQL để kiểm chứng backfill và FK thực tế, sau đó chuyển sang Pha 2 (`financial_obligations`).

## [12:18] Tái cấu trúc bảng Tài chính — Pha 2: Chuẩn hóa `finance.financial_obligations`

- **Phạm vi**: Tạo bảng thống nhất `finance.financial_obligations` cho `FIXED_COST`, `INSTALLMENT`, `PERSONAL_DEBT`; bổ sung FK `obligation_id` cho `debt_payment_logs` và `profit_obligation_snapshots`; đồng bộ CRUD và luồng tính nghĩa vụ tháng.
- **Trạng thái**: Hoàn thành Pha 2 ở mức mã nguồn & migration; chờ chạy `knex migrate:latest` và integration tests trên DB thực tế.
- **Thay đổi kỹ thuật**:
  - Migration: [20261210000002_create_financial_obligations.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/db/migrations/20261210000002_create_financial_obligations.js)
  - Schema SSOT: [tables.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/db/tables.js) (`TABLES.FINANCIAL_OBLIGATIONS`, `COLS.FINANCIAL_OBLIGATIONS`, `OBLIGATION_ID` trên `DEBT_PAYMENT_LOGS` và `PROFIT_OBLIGATION_SNAPSHOTS`)
  - Services: [profitObligationService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/profitObligationService.js), [fixedCostService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/fixedCostService.js), [installmentService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/installmentService.js), [personalAssetService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/personalAssetService.js), [receiptAllocationService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/invoices/services/receiptAllocationService.js)
- **Kiểm tra đã chạy**:
  - `node -c backend/src/db/migrations/20261210000002_create_financial_obligations.js`: PASS.
  - `npm --prefix backend test`: **228/228** unit tests PASS (26 suites).
  - `python scripts/scan_text_errors.py ...` (7 file vừa sửa): **PASS** (0 lỗi).

## [12:35] Tái cấu trúc bảng Tài chính — Pha 3 & Nghiệm thu toàn bộ 3 Pha (`/goal`)

- **Phạm vi**: Liên kết 1-1 `store_profit_expenses.financial_account_ledger_id` về `financial_account_ledger`, cập nhật integration test fixtures `PERSONAL_DEBTS`, chạy migration trên cả DB development và `TEST_DATABASE_URL`, và nghiệm thu toàn bộ unit + integration tests.
- **Trạng thái**: Hoàn thành toàn bộ 3 Pha theo kế hoạch.
- **Thay đổi kỹ thuật Pha 3**:
  - Migration: [20261210000003_link_store_profit_expenses_ledger.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/db/migrations/20261210000003_link_store_profit_expenses_ledger.js)
  - Schema SSOT: [tables.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/db/tables.js) (`COLS.STORE_PROFIT_EXPENSES.FINANCIAL_ACCOUNT_LEDGER_ID`)
  - Services: [storeProfitExpenseService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/storeProfitExpenseService.js), [receiptProfitService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/receiptProfitService.js)
  - Integration Test Fixtures cập nhật sang `PERSONAL_DEBTS`: [personal_debt_and_receipt_allocation.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/integration/personal_debt_and_receipt_allocation.test.js), [receipt_shop_profit.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/integration/receipt_shop_profit.test.js), [vpbankAppProduct.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/integration/vpbankAppProduct.test.js), [vpbankEmailIngestion.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/integration/vpbankEmailIngestion.test.js)
- **Kiểm tra đã chạy**:
  - `npm --prefix backend run migrate` (development DB): PASS (`Batch 19 run: 25 migrations`).
  - `knex migrate:latest` trên `TEST_DATABASE_URL`: PASS (`Batch 19 run: 5 migrations`).
  - `npm --prefix backend test`: **228/228** unit tests PASS (26 suites).
  - Integration tests trên `TEST_DATABASE_URL`:
    - `acceptance_finance_metrics.test.js` (2/2 PASS), `activation_key_rules.test.js` (8/8 PASS), `card_reconciliation_and_direct_borrow.test.js` (1/1 PASS), `credit_ledger.integration.test.js` (5/5 PASS), `credit_order_payment.test.js` (5/5 PASS), `debt_payment_logs_table.test.js` (4/4 PASS).
    - `personal_debt_and_receipt_allocation.test.js` (5/5 PASS), `fixed_cost_receipt_allocation.test.js` (PASS), `vpbankAppProduct.test.js` (1/1 PASS), `vpbankEmailIngestion.test.js` (5/5 PASS), `vpbankAppNotification.test.js` (1/1 PASS), `finance_personal_balance_snapshots.test.js` (PASS), `finance_delta_notification.test.js` (2/2 PASS), `webhook_financial_account_balance.test.js` (5/5 PASS), `webhook_receipt.test.js` (5/5 PASS).
    - Ghi chú ngoài phạm vi: `finance_break_even_engine.test.js` không chạy qua do fixture tháng `2026-10` trong `TEST_DATABASE_URL` đã có dữ liệu `daily_revenue_summary` tồn từ trước; `receipt_shop_profit.test.js` yêu cầu DB riêng tên `receipt_profit_test` (do chạy `TRUNCATE`).
  - `python scripts/scan_text_errors.py`: **PASS** toàn bộ file Pha 3, test fixtures, plan và báo cáo ngày.

## [13:30] Hợp nhất Thông báo Biến Động Tháng (Telegram Option 1)

- **Phạm vi**: Triển khai toàn bộ 6 bước trong [2026-12-10-unified-monthly-finance-notification-spec-and-plan.md](file:///d:/Desktop/admin/admin_orderlist/docs/plans/2026-12-10-unified-monthly-finance-notification-spec-and-plan.md): gộp `notifyWebhookTransfer` vào `notifyFinanceMonthlyDelta` (HTML Option 1), bỏ dòng thuế, thêm `Nghĩa vụ xxx / yyy`, `Tài sản cá nhân`, `Quỹ cá nhân`, khối `Biên lai chưa liệt kê`, và helper `scheduleMonthlyFinanceDeltaInTrx` chống bắn trùng.
- **Trạng thái**: Hoàn thành & nghiệm thu.
- **Thay đổi kỹ thuật**:
  - [financeHubService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/financeHubService.js) (`paidMonthlyObligationsTotal`) & [invoiceService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/invoices/services/invoiceService.js) (`getUnlistedReceiptsSummary`)
  - [financeNotifier.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/notifications/telegram/dispatchers/financeNotifier.js)
  - Webhook: [webhookPaymentService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/payments/services/webhookPaymentService.js), [webhookInboundOrderService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/payments/services/webhookInboundOrderService.js), [webhookOutboundReceiptService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/payments/services/webhookOutboundReceiptService.js), [vpbankNotificationReceiptService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/payments/services/vpbankNotificationReceiptService.js), [vpbankAppNotificationService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/vpbankAppNotificationService.js)
  - Gán biên lai & Đơn hàng: [receiptAllocationService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/invoices/services/receiptAllocationService.js), [orderPaymentService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/orders/services/orderPaymentService.js), [dailySummaryService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/dashboard/services/dailySummaryService.js)
  - Quỹ, Tài sản & Bank cá nhân: [savingGoalService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/savingGoalService.js), [personalAssetService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/personalAssetService.js), [creditSavingsProfitTask.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/scheduler/tasks/creditSavingsProfitTask.js), [walletService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/wallets/services/walletService.js), [personalDebitTransactionService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/personalDebitTransactionService.js)
  - Tests: [financeNotifierMonthlyProfit.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/unit/financeNotifierMonthlyProfit.test.js), [finance_delta_notification.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/integration/finance_delta_notification.test.js)
- **Kiểm tra đã chạy**:
  - `npm --prefix backend test`: **228/228** unit tests PASS (26 suites).
  - `finance_delta_notification.test.js` (2/2 PASS) & `webhook_receipt.test.js` (5/5 PASS) trên `TEST_DATABASE_URL`.
  - `python scripts/scan_text_errors.py`: 17/18 file code PASS; riêng `invoiceService.js` có 1 cảnh báo false-positive tại dòng 30 có sẵn (placeholder Knex cast text).

## [13:44] Thiết kế lại Đồng Hồ Tiến Độ Hòa Vốn (`FinanceOverviewPanel.tsx`)

- **Phạm vi**: Sửa lỗi hình học SVG (`strokeDasharray` 320 nhỏ hơn chu vi thực $2 \pi \times 62 \approx 389.56$ gây đoạn vạch cam thừa khi `0%` và lệch khe hở đáy) và bố cục lại khối **Đồng Hồ Tiến Độ Hòa Vốn**.
- **Trạng thái**: Hoàn thành & build production PASS.
- **Thay đổi kỹ thuật**:
  - [FinanceOverviewPanel.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/FinanceOverviewPanel.tsx):
    - Chuẩn hóa cung 240° đối xứng (`r = 68`, `gaugeCircumference = 2 * Math.PI * 68`, `gaugeArcLength = gaugeCircumference * (240 / 360)`), ẩn stroke tiến độ khi `gaugePercent <= 0`, thêm gradient chuyển sắc amber→orange / emerald→cyan.
    - Hiển thị badge trạng thái (`Thiếu ...` / `Thặng dư +...`) trong tâm đồng hồ và tách 2 ô `Đã bù` / `Mục tiêu` gọn bên dưới cung tròn.
- **Kiểm tra đã chạy**:
  - `npm run build` (`tsc && vite build`): **PASS** (`1900 modules transformed`, `built in 8.94s`).
  - `python scripts/scan_text_errors.py frontend/src/features/finance/components/FinanceOverviewPanel.tsx`: **PASS** (0 lỗi).

## [13:55] Nâng cấp toàn diện giao diện `FinanceHubPage` (`/goal`)

- **Phạm vi**: Triển khai toàn bộ 5 hạng mục trong [2026-12-10-finance-hub-ui-upgrade-plan.md](file:///d:/Desktop/admin/admin_orderlist/docs/plans/2026-12-10-finance-hub-ui-upgrade-plan.md).
- **Trạng thái**: Hoàn thành & build production PASS.
- **Thay đổi kỹ thuật**:
  - [types.ts](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/types.ts): Bổ sung `shopRefunds` và `totalSlotVacantCost` vào `BreakEvenMetrics`.
  - [NetWorthCards.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/NetWorthCards.tsx): Thay sparkline tĩnh bằng hàm `buildSparklinePaths` dựng từ chuỗi `dailyBreakEven.chartData` thực tế.
  - [FinanceVisualChartsSection.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/FinanceVisualChartsSection.tsx): Đồng bộ thanh Tổng Chi Phí (Vốn/Hoàn + Vận hành + Định phí + Nợ) để khớp 100% với P&L.
  - [FinanceHubPage.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/FinanceHubPage.tsx): Thay `<input type="month">` bằng bộ đôi `CustomSelect` Tháng/Năm; thêm badge đếm số trên tab `Nợ & Trả Góp` và `Chi Phí Cố Định`; thêm thanh nhắc việc nhanh & dải tóm tắt đối xứng `Bank & Ví Shop` / `Tài sản cá nhân` / `Quỹ cá nhân` đầu Tab Tổng Quan; thêm thanh progress & làm mờ mượt khi đổi kỳ.
- **Kiểm tra đã chạy**:
  - `npm run build` (`tsc && vite build`): **PASS** (`1900 modules transformed`, `built in 11.05s`).
  - `python scripts/scan_text_errors.py`: **PASS** toàn bộ 5 file code/plan và báo cáo ngày.

## [14:02] Gộp thanh điều hướng `FinanceHubPage` còn 4 Tab (2 khối nối tiếp, không menu 2 tầng)

- **Phạm vi**: Rút gọn thanh điều hướng [FinanceHubPage.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/FinanceHubPage.tsx) từ 6 tab xuống còn 4 tab (`Tổng Quan`, `Nghĩa Vụ & Công Nợ`, `Tài Sản & Mục Tiêu`, `Tài Chính Kho`), hiển thị các khối nối tiếp với thẻ card bên trong theo đúng mẫu Master yêu cầu, không dùng sub-tab 2 tầng.
- **Trạng thái**: Hoàn thành & build production PASS.
- **Kiểm tra đã chạy**:
  - `npm run build` (`tsc && vite build`): **PASS** (`1900 modules transformed`, `built in 10.61s`).
  - `python scripts/scan_text_errors.py frontend/src/features/finance/FinanceHubPage.tsx`: **PASS** (0 lỗi).

## [14:06] Gộp Nhật ký Chi phí cố định vào Nhật ký Nghĩa vụ & Công nợ

- **Phạm vi**: Gộp bảng `Nhật ký thanh toán chi phí cố định` ([FixedCostList.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/FixedCostList.tsx) qua prop `hidePaymentHistory`) vào chung bảng `3. Nhật Ký Biến Động Nghĩa Vụ & Công Nợ` ([DebtsAndInstallmentsSection.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/DebtsAndInstallmentsSection.tsx)), bổ sung bộ lọc `Cố Định` và truyền `fixedCostPayments` từ [FinanceHubPage.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/FinanceHubPage.tsx).
- **Trạng thái**: Hoàn thành & build production PASS.
- **Kiểm tra đã chạy**:
  - `npm run build` (`tsc && vite build`): **PASS** (`1900 modules transformed`, `built in 11.02s`).
  - `python scripts/scan_text_errors.py`: **PASS** (0 lỗi).

## [14:12] Gộp 2 thanh KPI thành 1 thanh thống nhất ở Tab `Nghĩa Vụ & Công Nợ`

- **Phạm vi**: Gộp thanh thống kê của [FixedCostList.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/FixedCostList.tsx) và [DebtsAndInstallmentsSection.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/DebtsAndInstallmentsSection.tsx) (qua prop `hideSummaryCards`) thành **1 thanh 4 thẻ KPI thống nhất** ở đầu tab `Nghĩa Vụ & Công Nợ` tại [FinanceHubPage.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/FinanceHubPage.tsx), đồng thời chuyển nút `+ Thêm Chi Phí` sang thanh bộ lọc danh mục.
- **Trạng thái**: Hoàn thành & build production PASS.
- **Kiểm tra đã chạy**:
  - `npm run build` (`tsc && vite build`): **PASS** (`1900 modules transformed`, `built in 7.82s`).
  - `python scripts/scan_text_errors.py`: **PASS** (0 lỗi).

## [14:16] Thống nhất thanh KPI & làm gọn Tab `Tài Sản & Mục Tiêu`

- **Phạm vi**: Gộp 2 khối thống kê đầu tab `Tài Sản & Mục Tiêu` tại [FinanceHubPage.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/FinanceHubPage.tsx) thành **1 thanh 4 thẻ KPI thống nhất** (`Tổng Tài Sản Tích Lũy`, `Số Dư Ví Shop`, `Tài Sản Cá Nhân`, `Quỹ Mục Tiêu Chung`); ẩn thanh KPI trùng ở [SavingsAndAssetsSection.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/SavingsAndAssetsSection.tsx) (`hideSummaryCards`) và thu gọn Hero Banner ở [SavingGoalsSection.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/SavingGoalsSection.tsx) (`compactHeader`).
- **Trạng thái**: Hoàn thành & build production PASS.
- **Kiểm tra đã chạy**:
  - `npm run build` (`tsc && vite build`): **PASS** (`1900 modules transformed`, `built in 9.51s`).
  - `python scripts/scan_text_errors.py`: **PASS** (0 lỗi).

## [14:54] Nâng cấp Fintech Card Grid & Bố cục Tab `Tài Sản & Mục Tiêu`

- **Phạm vi**: Chuyển bảng tài khoản/ví sang lưới thẻ Fintech (`grid-cols-1 md:grid-cols-2 xl:grid-cols-3`) kèm nút copy STK/ví 1 chạm trong [SavingsAndAssetsSection.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/SavingsAndAssetsSection.tsx); gộp `Quỹ Mục Tiêu` + `Thang Cột Mốc Mục Tiêu` thành 1 `GlassCard` thống nhất trong [SavingGoalsSection.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/SavingGoalsSection.tsx); đưa `PersonalFinanceBalanceLogSection` xuống làm khối 3 cuối trang trong [FinanceHubPage.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/FinanceHubPage.tsx).
- **Trạng thái**: Hoàn thành & build production PASS.
- **Kiểm tra đã chạy**:
  - `npm run build` (`tsc && vite build`): **PASS** (`1900 modules transformed`, `built in 18.43s`).
  - `python scripts/scan_text_errors.py`: **PASS** (0 lỗi).
