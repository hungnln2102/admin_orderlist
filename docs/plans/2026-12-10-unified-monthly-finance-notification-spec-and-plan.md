# Đặc Tả & Kế Hoạch Triển Khai: Hợp Nhất Thông Báo Biến Động Tháng (Telegram)

- **Ngày lập**: `2026-12-10`
- **Trạng thái**: Đã hoàn thành & nghiệm thu (228/228 unit tests + integration tests PASS)
- **Phạm vi**: Backend (`notifications/telegram`, `finance`, `invoices`, `payments`, `wallets`, `scheduler`) & Unit/Integration Tests

---

## 1. Mục Tiêu & Các Quyết Định Đã Chốt

1. **Gộp về 1 form duy nhất (`BIẾN ĐỘNG THÁNG`)**:
   - Hợp nhất mẫu thông báo Webhook (`notifyWebhookTransfer` — form `🔴 BIẾN ĐỘNG TIỀN RA` / `🟢 ĐÃ NHẬN TIỀN` / `🟢 TIỀN VÀO CHƯA PHÂN BỔ`) vào chung form `📊 BIẾN ĐỘNG THÁNG`.
   - Áp dụng **Option 1 (gọn theo cặp)**: ghép các cặp chỉ số ngắn cùng 1 dòng bằng `|`; khi một chỉ số trong cặp có biến động (`delta !== 0`), tự động tách thành 1 dòng riêng để hiển thị rõ `before → after (±delta)`.
   - Dùng `parse_mode: "HTML"` với `<b>`, `<code>`, thanh phân cách `━━━━━━━━━━━━━━` (tránh lỗi xuống dòng từ chuỗi `______` cũ), và `escapeHtml(context)` cho dòng nguồn.
2. **Điều chỉnh các chỉ số Shop**:
   - **Bỏ hoàn toàn** dòng `Tiền thuế tháng`.
   - **Giữ đầy đủ** các chỉ số còn lại (kể cả khi `= 0`): `Doanh thu`, `LN ròng`, `LN hoạt động`, `Nhập`, `Hoàn`, `Vận hành`, `Ngoài luồng`, `Cố định`, `Nợ`.
   - **Nghĩa vụ hiển thị dạng `xxx / yyy`**:
     - `xxx` = Tổng số tiền đã trả trong tháng cho Chi phí cố định, Trả góp và Nợ cá nhân (`finance.debt_payment_logs`).
     - `yyy` = Tổng nghĩa vụ tháng (`breakEven.breakEvenTarget` = `activeFixedCostsTotal + monthlyDebtBurden`).
3. **Bổ sung Tài sản cá nhân & Quỹ cá nhân (kèm delta & trigger)**:
   - `💎 Tài sản cá nhân`: `personalCashBankTotal + personalSavingsTotal + personalInvestmentsTotal` (từ `financeSummary.netWorth.breakdown`, khớp với Tab *Quỹ Tích Lũy & Tài Sản* tại `SavingsAndAssetsSection.tsx`).
   - `🐷 Quỹ cá nhân`: `savingGoals.currentFund` (từ `financeSummary.savingGoals`, sổ cái `saving_fund_ledger`).
   - Chỉ hiển thị 1 dòng tổng gọn cho mỗi mục; tự động bắn thông báo kèm `before → after (±delta)` mỗi khi Quỹ cá nhân, Tài sản cá nhân hoặc Bank cá nhân thay đổi số dư.
4. **Bổ sung khối riêng ở cuối cho Biên lai chưa liệt kê**:
   - `📋 Tổng tiền chưa liệt kê`: Tổng `COALESCE(unallocated_amount, amount, 0)` của các biên lai khớp `applyUnlistedTabFilter` (`UNALLOCATED`, hoặc `PARTIALLY_ALLOCATED` còn `unallocated_amount > 0`).
   - `🧾 Số biên lai chờ gán`: Số lượng biên lai khớp `applyUnlistedTabFilter`.
   - **Không thêm cột mới vào Database**: Truy vấn trực tiếp trên `billing.payment_receipt` qua helper SSOT để luôn khớp 100% với Tab *Chưa được liệt kê* trên trang Biên Lai; delta `(±delta)` tính trực tiếp từ giao dịch vừa chạy.
5. **Dòng `📌 Nguồn:`**:
   - Giữ gọn **1 dòng duy nhất** ở cuối (chưa mở rộng thành nhiều dòng chi tiết; sẽ thiết kế thêm sau nếu cần).

### Giải thích nghiệp vụ: "Chi phí vận hành tháng" (`totalOperationalExpenses`)

Theo `backend/src/domains/finance/services/financeHubService.js`, `totalOperationalExpenses = totalPostedOperationalExpenses + totalSlotVacantCost`, gồm:
1. **`totalSlotVacantCost`** (`daily_revenue_summary.slot_vacant_cost`): Chi phí slot trống Kho Gói phát sinh mỗi ngày trong tháng.
2. **`totalPostedOperationalExpenses`** (`store_profit_expenses`, `status = 'completed'` thuộc tài khoản `SHOP` hoặc không gắn tài khoản nhưng không phải `external_import`/`mavn_import`):
   - Chi phí phát sinh tháng (`monthly_expense`), rút lợi nhuận (`withdraw_profit`).
   - Tiền ra SePay từ tài khoản `SHOP` chưa gán vào đơn hàng/NCC (tự tạo `monthly_expense` qua `startReceiptProfit` trong `receiptProfitService.js`).
   - Các khoản nhập ngoài luồng từ tài khoản `SHOP` (`external_import`, `mavn_import`).

---

## 2. Mẫu Tin Nhắn Telegram Chuẩn (Preview)

### Trường hợp có biến động Shop / Webhook tiền ra chờ gán

```html
<b>📊 BIẾN ĐỘNG THÁNG 2026-12</b>
━━━━━━━━━━━━━━
📊 Doanh thu: <b>0</b>
💰 LN ròng: -13.479.984 → <b>-13.669.984</b> (<code>-190.000</code>)
📈 LN hoạt động: -910.264 → <b>-1.100.264</b> (<code>-190.000</code>)
📦 Nhập: <b>880.000</b> | 🔄 Hoàn: <b>0</b>
🧾 Vận hành: 35.153 → <b>225.153</b> (<code>+190.000</code>) | 💵 Ngoài luồng: <b>0</b>
🎯 Nghĩa vụ: <b>0 / 12.569.720</b> (Cố định 8.411.000 + Nợ 4.158.720)
━━━━━━━━━━━━━━
🏦 Bank shop: 12.364.723 → <b>12.174.723</b> (<code>-190.000</code>)
💎 Tài sản cá nhân: <b>50.000.000</b>
🐷 Quỹ cá nhân: <b>10.000.000</b>
━━━━━━━━━━━━━━
📋 Tổng tiền chưa liệt kê: 0 → <b>190.000</b> (<code>+190.000</code>)
🧾 Số biên lai chờ gán: 0 → <b>1</b> (<code>+1</code>)
━━━━━━━━━━━━━━
📌 Nguồn: Webhook tiền ra #227 (MBBank · 0378304963)
```

> Lưu ý tách dòng tự động: Khi cả 2 chỉ số trong cặp đều có `delta === 0`, chúng nằm trên cùng 1 dòng (`📦 Nhập: 880.000 | 🔄 Hoàn: 0`). Chỉ số nào có `delta !== 0` tự tách thành 1 dòng riêng để hiển thị `before → after (±delta)`.

---

## 3. Kiến Trúc & Ma Trận Luồng Kích Hoạt (Chống Bắn Trùng)

### 3.1. Helper gom delta theo Transaction (`scheduleMonthlyFinanceDeltaInTrx`)

Đặt tại `financeNotifier.js`:
- Gắn state tích lũy trực tiếp lên object `trx` (VD: `trx._monthlyFinanceDeltaState`), chỉ đăng ký `trx.afterCommit(...)` **1 lần duy nhất** cho mỗi transaction.
- Cộng dồn các delta phát sinh trong cùng 1 transaction:
  - `revenueDelta`, `profitDelta`, `importDelta`, `refundDelta`, `offFlowDelta`
  - `operationalExpensesDelta`, `bankBalanceDelta`
  - `personalAssetsDelta`, `personalFundDelta`
  - `unlistedAmountDelta`, `unlistedCountDelta`
  - `forceNotify` (cho trường hợp gán biên lai `OTHER` / `SUPPLIER_ORDER` có thể làm thay đổi chi tiết mà delta tiền = 0 hoặc chỉ giảm `unlisted`)
- Khi `trx.afterCommit` chạy: nếu có ít nhất 1 delta khác `0` hoặc `forceNotify === true`, gọi `notifyFinanceMonthlyDelta(...)` đúng **1 lần**. Nếu chuyển tiền/đổi tài khoản nội bộ cùng scope làm delta ròng = `0` (và `!forceNotify`), tự động bỏ qua.
- Bọc `try/catch` để lỗi Telegram không bao giờ làm hỏng giao dịch DB; kiểm tra `typeof trx?.afterCommit === "function"` để tương thích các unit test mock `trx`.

### 3.2. Bảng ánh xạ toàn bộ điểm kích hoạt

| Nhóm nghiệp vụ | Nguồn phát sinh | Cách kích hoạt & Delta truyền vào | Ghi chú chống trùng |
| --- | --- | --- | --- |
| **Đơn hàng & Hoàn tiền (thủ công)** | `dailySummaryService.js` (`ORDER_PAID`, `ORDER_CANCELED_REFUNDED`, `ORDER_IMPORT_CREATED`, `ORDER_IMPORT_CANCELED`) | Giữ nguyên `notifyFinanceMonthlyDelta` hiện có | `ORDER_PAID` với `action === "WEBHOOK_PAYMENT_MATCH"` vẫn skip tại đây vì `WEBHOOK_MONEY_IN` xử lý tập trung |
| **Công nợ NCC (thủ công)** | `dailySummaryService.js` (`SUPPLIER_DEBT_PAID`) | Giữ nguyên `notifyFinanceMonthlyDelta` (`bankBalanceDelta: -amount`) | Khi `hasBankTransferNotification === true` skip tại đây vì `WEBHOOK_MONEY_OUT` xử lý |
| **Slot trống Kho Gói & Chi phí ngoài luồng** | `slotCostFinanceSyncService.js`, `storeProfitExpenseService.js` | Giữ nguyên `notifyFinanceMonthlyDelta` | Chi phí từ TK `PERSONAL` đi qua `walletService` sẽ tính `personalAssetsDelta` |
| **Webhook Tiền Vào (SePay / VPBank Shop)** | `webhookPaymentService.js`, `webhookInboundOrderService.js`, `vpbankNotificationReceiptService.js` -> `WEBHOOK_MONEY_IN` -> `notifyWebhookTransfer` | Gộp về `notifyFinanceMonthlyDelta`:<br>• Khớp đơn/batch: `revenueDelta`, `importDelta`, `profitDelta`, `bankBalanceDelta`<br>• Chưa khớp (chờ gán): `bankBalanceDelta`, `unlistedAmountDelta: +amount`, `unlistedCountDelta: +1` | Không gọi song song `notifyFinanceMonthlyDelta` từ `ORDER_PAID` khi `WEBHOOK_PAYMENT_MATCH`; kiểm tra `awaitingBankNotification` để không cộng `bankBalanceDelta` 2 lần với VPBank |
| **Webhook Tiền Ra (SePay / VPBank Shop)** | `webhookPaymentService.js`, `webhookOutboundReceiptService.js`, `vpbankNotificationReceiptService.js` -> `WEBHOOK_MONEY_OUT` -> `notifyWebhookTransfer` | Gộp về `notifyFinanceMonthlyDelta`:<br>• Khớp NCC: `bankBalanceDelta: -amount`<br>• Chờ gán (`startReceiptProfit`): `bankBalanceDelta: -amount`, `operationalExpensesDelta: +amount`, `profitDelta: -amount`, `unlistedAmountDelta: +amount`, `unlistedCountDelta: +1`<br>• VPBank chờ gán: `bankBalanceDelta: -amount` (nếu không `lateAlreadyCovered`), `unlistedAmountDelta: +amount`, `unlistedCountDelta: +1` | Không gửi form cũ `notifyWebhookTransfer`; giữ `idempotencyKey: webhook-transfer:${eventType}:${identity}` |
| **Gán biên lai** | `receiptAllocationService.js` (`allocateReceipt`, `allocateReceiptInTrx`) | Mỗi lần gán biên lai xong (mọi `allocation_type`), dùng `scheduleMonthlyFinanceDeltaInTrx` với:<br>• `unlistedAmountDelta: -allocAmount`<br>• `unlistedCountDelta: newUnallocated <= 0 ? -1 : 0`<br>• Kèm `importDelta`/`profitDelta` nếu `EXTERNAL_IMPORT` (`postExpense`), `forceNotify: true` | Bỏ qua nhánh `ORDER` trong `allocateReceipt` nếu `ORDER_PAID` đã bắn từ `dailySummaryService` — hoặc gắn `unlistedAmountDelta`/`unlistedCountDelta` vào luồng `ORDER_PAID` khi `receiptId` được gán |
| **Quỹ cá nhân** | `savingGoalService.js` (`depositSavingFund`, `withdrawSavingFund`, `executeSavingGoal`) | `scheduleMonthlyFinanceDeltaInTrx(trx, { personalFundDelta: ±amount })` | `executeSavingGoal` chỉ bắn khi `deductFund === true` |
| **Tài sản cá nhân** | `personalAssetService.js` (`create/update/deletePersonalAsset`), `creditSavingsProfitTask.js` | Chỉ tính các loại `SAVINGS`, `CASH_BANK`, `GOLD_INVESTMENT`:<br>• Tạo/Sửa/Xóa: `personalAssetsDelta = afterAmt - beforeAmt`<br>• Tự động cộng lãi `REINVEST`: `personalAssetsDelta: +roundedProfit` | Nếu sửa khoản nợ `DEBT_PAYABLE` thì không tính vào `personalAssetsDelta` |
| **Bank cá nhân** | `walletService.js` (`create/update/deleteBankAccount`, `recordBankWithdrawal`, `creditFinancialAccount`, `debitFinancialAccount`), `personalDebitTransactionService.js` (`recordPersonalDebitTransactionInTrx`) | Khi tài khoản là `account_type === "bank"`, `account_scope === "PERSONAL"`, `is_active !== false`, `!is_deleted`: truyền `personalAssetsDelta: ±amount` vào `scheduleMonthlyFinanceDeltaInTrx` | `creditFinancialAccount` / `debitFinancialAccount` bỏ qua nếu `skipped` hoặc `awaitingBankNotification`; `recordPersonalDebitTransactionInTrx` bỏ qua nếu `skipAccountBalanceUpdate` |

> **Lưu ý đặc biệt cho trường hợp gán biên lai loại `ORDER`**:
> Khi admin gán tay 1 biên lai vào đơn hàng (`allocateReceipt` với `ALLOCATION_TYPE.ORDER`), `processOrderPayment` phát sự kiện `ORDER_PAID` (`action: "ADMIN_MANUAL_ALLOCATE"`). Để `ORDER_PAID` không bắn thiếu delta `unlistedAmountDelta` / `unlistedCountDelta`, cần truyền thêm `unlistedAmountDelta: -allocAmount` và `unlistedCountDelta: newUnallocated <= 0 ? -1 : 0` trong payload `ORDER_PAID` (hoặc điều phối qua `dailySummaryService.js`) để không bị bắn 2 tin nhắn mà vẫn hiển thị đúng `Tổng tiền chưa liệt kê` giảm đi!

---

## 4. Danh Sách File Dự Kiến Tác Động

| STT | File | Nội dung thay đổi chính |
| --- | --- | --- |
| 1 | `backend/src/domains/finance/services/financeHubService.js` | Query `DEBT_PAYMENT_LOGS` (`FIXED_COST`, `INSTALLMENT`, `PERSONAL_DEBT`) theo `COALESCE(period_month, TO_CHAR(payment_date, 'YYYY-MM')) = currentMonthStr`, trả về `breakEven.paidMonthlyObligationsTotal`. |
| 2 | `backend/src/domains/invoices/services/invoiceService.js` | Export `getUnlistedReceiptsSummary(connection = db)` tái sử dụng `applyUnlistedTabFilter`, trả về `{ totalAmount, count }`. |
| 3 | `backend/src/domains/notifications/telegram/dispatchers/financeNotifier.js` | Thiết kế lại form Option 1 thống nhất; gộp `notifyWebhookTransfer` vào `notifyFinanceMonthlyDelta`; thêm `scheduleMonthlyFinanceDeltaInTrx`; thêm `operationalExpensesDelta`, `personalAssetsDelta`, `personalFundDelta`, `unlistedAmountDelta`, `unlistedCountDelta`. |
| 4 | `backend/src/domains/payments/services/webhookPaymentService.js`<br>`backend/src/domains/payments/services/webhookInboundOrderService.js`<br>`backend/src/domains/payments/services/webhookOutboundReceiptService.js`<br>`backend/src/domains/payments/services/vpbankNotificationReceiptService.js` | Đính kèm `financeDelta` vào `paymentResult` / webhook payload để `notifyWebhookTransfer` dựng đủ `before → after (±delta)`. |
| 5 | `backend/src/domains/invoices/services/receiptAllocationService.js` | Gọi `scheduleMonthlyFinanceDeltaInTrx` khi gán xong biên lai (và truyền `unlistedAmountDelta`, `unlistedCountDelta` cho nhánh `ORDER` nếu đi qua `ORDER_PAID`). |
| 6 | `backend/src/domains/dashboard/services/dailySummaryService.js` | Chuyển tiếp `unlistedAmountDelta`, `unlistedCountDelta` từ event `ORDER_PAID` (khi gán biên lai tay) sang `notifyFinanceMonthlyDelta`. |
| 7 | `backend/src/domains/finance/services/savingGoalService.js` | Gắn `scheduleMonthlyFinanceDeltaInTrx` cho `depositSavingFund`, `withdrawSavingFund`, `executeSavingGoal`. |
| 8 | `backend/src/domains/finance/services/personalAssetService.js` | Gắn `scheduleMonthlyFinanceDeltaInTrx` cho `createPersonalAsset`, `updatePersonalAsset`, `deletePersonalAsset`. |
| 9 | `backend/src/scheduler/tasks/creditSavingsProfitTask.js` | Gắn `scheduleMonthlyFinanceDeltaInTrx` cho nhánh `REINVEST` (nhánh `CASH_BANK` đi qua `creditFinancialAccount`). |
| 10 | `backend/src/domains/wallets/services/walletService.js` | Gắn `scheduleMonthlyFinanceDeltaInTrx` cho CRUD/withdraw bank `PERSONAL` và `creditFinancialAccount`/`debitFinancialAccount` khi tài khoản thuộc scope `PERSONAL`. |
| 11 | `backend/src/domains/finance/services/personalDebitTransactionService.js` | Gắn `scheduleMonthlyFinanceDeltaInTrx` trong `recordPersonalDebitTransactionInTrx` khi số dư bank cá nhân thay đổi. |
| 12 | `backend/tests/unit/financeNotifierMonthlyProfit.test.js` | Cập nhật test cho form thống nhất mới, test `Nghĩa vụ xxx / yyy`, `Tài sản cá nhân`, `Quỹ cá nhân`, `Tổng tiền chưa liệt kê`, `Số biên lai chờ gán`, và gộp `notifyWebhookTransfer`. |

---

## 5. Tiêu Chí Nghiệm Thu (Gherkin) & Kiểm Thử

```gherkin
Scenario: Form thống nhất hiển thị Option 1, bỏ thuế, Nghĩa vụ xxx/yyy, Tài sản & Quỹ cá nhân, và khối Chưa liệt kê ở cuối
  Given hệ thống có dữ liệu tháng 2026-12 với Nghĩa vụ đã trả 4.000.000 / 12.569.720, Tài sản cá nhân 50.000.000, Quỹ cá nhân 10.000.000, và 2 biên lai chờ gán tổng 500.000
  When notifyFinanceMonthlyDelta được gọi
  Then tin nhắn không chứa "Tiền thuế"
  And dòng Nghĩa vụ hiển thị "4.000.000 / 12.569.720"
  And hiển thị đủ Doanh thu, LN ròng, LN hoạt động, Nhập, Hoàn, Vận hành, Ngoài luồng, Bank shop, Tài sản cá nhân, Quỹ cá nhân
  And khối cuối cùng trước Nguồn hiển thị "Tổng tiền chưa liệt kê" và "Số biên lai chờ gán"

Scenario: Webhook tiền vào/ra gộp chung 1 form và không bắn trùng
  Given một webhook tiền ra 190.000 đ chưa khớp NCC (tạo biên lai chờ gán)
  When processPaymentWebhook xử lý và commit thành công
  Then hệ thống chỉ gửi 1 tin nhắn theo form BIẾN ĐỘNG THÁNG
  And LN ròng giảm 190.000, Vận hành tăng 190.000, Bank shop giảm 190.000
  And Tổng tiền chưa liệt kê tăng +190.000 và Số biên lai chờ gán tăng +1

Scenario: Gán xong biên lai và biến động Quỹ/Tài sản/Bank cá nhân tự động bắn thông báo kèm delta
  Given một biên lai chờ gán được phân bổ hết hoặc người dùng nạp/rút Quỹ cá nhân hoặc thay đổi Tài sản/Bank cá nhân
  When transaction commit thành công
  Then hệ thống gửi 1 thông báo BIẾN ĐỘNG THÁNG cập nhật delta tương ứng
```

### Lệnh kiểm thử dự kiến sau khi triển khai

```powershell
node --test backend/tests/unit/financeNotifierMonthlyProfit.test.js backend/tests/unit/slotCostFinanceSync.test.js backend/tests/unit/supplierDebtPaymentAccounting.test.js backend/tests/unit/creditSavingsProfitTask.test.js backend/tests/unit/finance_hub_service.test.js
```

Và quét lỗi text cho các file vừa sửa:

```powershell
python scripts/scan_text_errors.py <danh_sách_file_vừa_sửa>
```

---

## 6. Checklist Thực Thi (Ngày Mai)

- [x] Bước 1: Cập nhật `financeHubService.js` (`paidMonthlyObligationsTotal`) và `invoiceService.js` (`getUnlistedReceiptsSummary`).
- [x] Bước 2: Cập nhật `financeNotifier.js` (template Option 1, gộp `notifyWebhookTransfer`, thêm `scheduleMonthlyFinanceDeltaInTrx`).
- [x] Bước 3: Gắn `financeDelta` vào luồng Webhook (`webhookPaymentService`, `webhookInboundOrderService`, `webhookOutboundReceiptService`, `vpbankNotificationReceiptService`, `vpbankAppNotificationService`).
- [x] Bước 4: Gắn trigger cho Gán biên lai (`receiptAllocationService`, `orderPaymentService`, `dailySummaryService`).
- [x] Bước 5: Gắn trigger cho Quỹ cá nhân & Tài sản/Bank cá nhân (`savingGoalService`, `personalAssetService`, `creditSavingsProfitTask`, `walletService`, `personalDebitTransactionService`).
- [x] Bước 6: Cập nhật unit/integration tests, chạy bộ test liên quan + `scan_text_errors.py`, ghi nhận vào `report/2026-12-10-daily-review.md`.
