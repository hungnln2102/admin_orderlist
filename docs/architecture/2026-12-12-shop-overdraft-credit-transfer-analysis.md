# Phân Tích Kiến Trúc Backend, Logic Nghiệp Vụ & Database/Hạch Toán: Luồng Chuyển Tiền Từ Tài Khoản Shop / Thấu Chi Vào Thấu Chi / Tín Dụng

- **Ngày lập tài liệu:** 2026-12-12
- **Phạm vi:** Backend, Logic nghiệp vụ, Schema PostgreSQL, Knex Transaction, Hạch toán/P&L và Event Outbox (`admin_orderlist`)
- **Mục tiêu:** Làm rõ hiện trạng mã nguồn cho cả 4 cặp dịch chuyển dòng tiền giữa **Tài khoản Shop** (`Shop Account`), **Tài khoản Thấu chi** (`Overdraft`) và **Tài khoản Tín dụng** (`Credit Card`), làm cơ sở kỹ thuật chuẩn xác trước khi chỉnh sửa hoặc mở rộng tính năng.

---

## Mục Lục

1. [Tổng Quan Kiến Trúc Thực Thể Tài Khoản & Bản Đồ Điểm Tiếp Nhận Backend](#1-tổng-quan-kiến-trúc-thực-thể-tài-khoản--bản-đồ-điểm-tiếp-nhận-backend)
2. [Ma Trận & Phân Tích Chi Tiết 4 Cặp Chuyển Tiền](#2-ma-trận--phân-tích-chi-tiết-4-cặp-chuyển-tiền)
3. [Cấu Trúc Database, Phạm Vi Knex Transaction & Thứ Tự Khóa `FOR UPDATE`](#3-cấu-trúc-database-phạm-vi-knex-transaction--thứ-tự-khóa-for-update)
4. [Cơ Chế Hạch Toán, Biến Động Số Dư, P&L & Event Outbox](#4-cơ-chế-hạch-toán-biến-động-số-dư-pl--event-outbox)
5. [Lỗi/Rủi Ro Hiện Hữu, Điểm Neo (Anchor Points) & Lộ Trình Kỹ Thuật Mở Rộng](#5-lỗirủi-ro-hiện-hữu-điểm-neo-anchor-points--lộ-trình-kỹ-thuật-mở-rộng)

---

## 1. Tổng Quan Kiến Trúc Thực Thể Tài Khoản & Bản Đồ Điểm Tiếp Nhận Backend

### 1.1. Mô hình thực thể tài khoản: Tách biệt hoàn toàn giữa Tài khoản Thanh khoản và Hồ sơ Nợ/Tín dụng

Hệ thống không lưu Tài khoản Shop, Tài khoản Thấu chi và Thẻ Tín dụng chung một bảng tài khoản. Dựa trên SSOT tại `backend/src/db/tables.js` và các migration liên quan, dữ liệu được tách làm hai nhóm thực thể độc lập:

1. **Tài khoản Shop (`Shop Account` — Thanh khoản / Liquid Assets):**
   - Lưu tại bảng `finance.financial_accounts` (`TABLES.FINANCIAL_ACCOUNTS`, alias `TABLES.SHOP_BANK_ACCOUNTS` và `TABLES.USDT_WALLETS`).
   - Phân biệt loại hình qua `COLS.FINANCIAL_ACCOUNTS.ACCOUNT_TYPE` (`'bank'` hoặc `'usdt'`) và phạm vi sở hữu qua `COLS.FINANCIAL_ACCOUNTS.ACCOUNT_SCOPE` (`'SHOP'` hoặc `'PERSONAL'`). Lưu ý rằng bảng này lưu **cả** tài khoản ngân hàng Shop (`account_scope = 'SHOP'`) lẫn tài khoản ngân hàng cá nhân (`account_scope = 'PERSONAL'`).
   - Sổ cái biến động dòng tiền gắn liền là `finance.financial_account_ledger` (`TABLES.FINANCIAL_ACCOUNT_LEDGER`, alias `TABLES.SHOP_BANK_ACCOUNT_LEDGER` và `TABLES.USDT_WALLET_LEDGER`).

2. **Tài khoản Thấu chi (`Overdraft`) & Tài khoản Tín dụng (`Credit Card`):**
   - **Không** tồn tại trong `finance.financial_accounts`.
   - Được mô hình hóa là **hồ sơ nợ (`DEBT_PAYABLE`)** tại bảng `finance.personal_debts` (`TABLES.PERSONAL_DEBTS` — được tách ra từ `finance.personal_assets` theo migration `backend/src/db/migrations/20261210000001_split_personal_debts_from_personal_assets.js`).
   - Phân loại cụ thể bằng cột `COLS.PERSONAL_DEBTS.DEBT_KIND` với ràng buộc `CHECK (debt_kind IN ('PERSONAL_EXTERNAL', 'CREDIT_CARD', 'OVERDRAFT'))`.
   - Khi kích hoạt sổ cái tín dụng bất biến (`Credit Ledger`), mỗi hồ sơ nợ `CREDIT_CARD` hoặc `OVERDRAFT` có một bản ghi liên kết 1-1 tại `finance.credit_accounts` (`TABLES.CREDIT_ACCOUNTS`), với `product_kind IN ('CREDIT_CARD', 'OVERDRAFT')`, trỏ về `personal_debts.id` qua `personal_debt_id` (và giữ cột tương thích ngược `personal_asset_id`).

3. **Ràng buộc phân tách ở tầng ánh xạ ngân hàng (`bank_instrument_mappings`):**
   - Bảng `finance.bank_instrument_mappings` (`TABLES.BANK_INSTRUMENT_MAPPINGS`) dùng để ánh xạ thông báo App / Email VPBank về đúng thực thể trong hệ thống.
   - Ràng buộc `chk_bank_instrument_target` (được cập nhật tại `backend/src/db/migrations/20261106000003_add_unified_debt_profiles_and_bank_account_mapping.js:39-46`) quy định:
     - `CREDIT_CARD`: bắt buộc `linked_credit_account_id IS NOT NULL AND linked_financial_account_id IS NULL`.
     - `DEBIT_CARD`: bắt buộc `linked_financial_account_id IS NOT NULL AND linked_credit_account_id IS NULL`.
     - `BANK_ACCOUNT`: chỉ được liên kết **HOẶC** `linked_credit_account_id` (cho thấu chi VPBank) **HOẶC** `linked_financial_account_id` (cho tài khoản thanh toán), nghiêm cấm liên kết đồng thời cả hai.

4. **Phân tách domain `/api/credits`:**
   - Router `backend/src/domains/credits/routes/index.js` (mount tại `/api/credits` trong `backend/src/server.js:177`) chỉ xử lý **phiếu credit hoàn tiền khách hàng** (`TABLES.REFUND_CREDIT_NOTES`, `TABLES.REFUND_CREDIT_APPLICATIONS`), hoàn toàn **không** liên quan đến thẻ tín dụng hoặc hạn mức thấu chi (`finance.credit_accounts`).

---

### 1.2. Hiện trạng không tồn tại API "Chuyển tiền nội bộ" (`Internal Transfer`)

Qua rà soát toàn bộ router Backend (`financeHubRoutes.js`, `wallets/routes/index.js`, `invoices/routes.js`, `storeProfitExpenseRoutes.js`), **không tồn tại bất kỳ endpoint hay service chuyên biệt nào cho thao tác chuyển tiền nội bộ** (như `/transfer`, `/internal-transfer`, hay `transferBetweenAccounts`).

Mọi thao tác đưa tiền từ bên ngoài hoặc từ tài khoản ngân hàng vào **Tài khoản Thấu chi** / **Tài khoản Tín dụng** đều được hệ thống mô hình hóa thành **nghiệp vụ Trả nợ (`Pay Personal Debt` / `Record Credit Payment`)** hoặc **Phân bổ biên lai tiền ra (`Allocate Outbound Receipt`)**.

---

### 1.3. Chuỗi Middleware & Bản đồ điểm tiếp nhận Backend

#### Chuỗi mount route trong `backend/src/server.js`

- **Public Webhooks (không qua session admin, xác thực bằng API key riêng):**
  - Line 140: `app.use(require("@/domains/webhooks/routes"))` -> mount trong `backend/src/domains/webhooks/routes.js`:
    - `POST ["/api/webhooks/sepay", "/api/webhooks", "/api/payment/notify", "/webhook"]` (`requireSepayApiKey` -> `webhookController.handleSePayWebhook`).
    - `POST /api/webhooks/vpbank-notifications` (`requireVpbankMobileIngestKey` -> `webhookController.handleVpbankAppNotificationWebhook`).
- **Protected Admin APIs (line 167-184):**
  - Toàn bộ route dưới `/api` (trừ auth/public/webhooks ở trên) bắt buộc qua:
    1. `requireAuthenticatedUser` (`backend/src/domains/auth/middleware/requireAuthenticatedUser`)
    2. `requireAdmin` (`backend/src/domains/auth/middleware/requireAdmin`)
    3. `requireTrustedMutationOrigin` (`backend/src/server.js:43-48`, chặn request mutation nếu thiếu hoặc sai `Origin` hợp lệ).
  - Các router domain liên quan:
    - `/api/invoices` -> `backend/src/domains/invoices/routes.js` (line 176)
    - `/api/wallets` -> `backend/src/domains/wallets/routes/index.js` (line 178)
    - `/api/finance` -> `backend/src/domains/finance/routes/financeHubRoutes.js` (line 182)
    - `/api/store-profit-expenses` -> `backend/src/domains/finance/routes/storeProfitExpenseRoutes.js` (line 183)

#### Bảng tổng hợp điểm tiếp nhận Backend (HTTP Routes, Webhooks, Workers & Cron Jobs)

| Điểm tiếp nhận / Kênh | Route / Trigger | Chuỗi xử lý Controller -> Service | Vai trò đối với dòng tiền Shop / Thấu chi / Tín dụng |
|---|---|---|---|
| **Trả nợ trực tiếp từ TK thanh khoản** | `POST /api/finance/personal-assets/:id/pay` | `financeHubController.payPersonalAsset` -> `financeHubService.payPersonalAsset` -> `personalAssetService.payPersonalAsset` -> `personalAssetService.payPersonalAssetInTrx` | **Kênh chính (Luồng 1A / 2A):** Trừ `financial_accounts` (khi truyền `financialAccountId`) và giảm dư nợ trên `credit_account_ledger` + `personal_debts` (hoặc phân bổ biên lai nếu truyền `receiptId`). |
| **Ghi nhận phát sinh nợ / rút vốn** | `POST /api/finance/personal-assets/:id/borrow` | `financeHubController.borrowPersonalAsset` -> `financeHubService.borrowPersonalAsset` -> `personalAssetService.borrowPersonalAsset` -> `personalAssetService.borrowPersonalAssetInTrx` | Tăng dư nợ `personal_debts` / `credit_account_ledger` (`OVERDRAFT_DRAW` hoặc `CARD_SPEND`). Nếu truyền `financialAccountId` (không `directExpense`), cố gắng gọi `creditFinancialAccount` nhưng **đang lỗi `ReferenceError`** (`personalAssetService.js:649`). |
| **Đối soát quẹt thẻ nhanh** | `POST /api/finance/personal-assets/auto-match-card` | `financeHubController.autoMatchCardTransaction` -> `personalAssetService.autoMatchCardTransaction` -> `borrowPersonalAsset(..., { directExpense: true })` | Tìm thẻ theo `card_last_digits` (+ `bank_name`) trong `personal_debts`, ghi tăng dư nợ kiểu chi trực tiếp (`directExpense: true`), không liên quan `financial_accounts`. |
| **Ghi nhận thanh toán trực tiếp lên Credit Ledger** | `POST /api/finance/credit-accounts/:id/payments` | `creditLedgerController.recordPayment` -> `creditLedgerService.recordPaymentInTrx` | Cập nhật `credit_account_ledger` (`PAYMENT`), `credit_payment_allocations`, và đồng bộ `personal_debts.amount`. **Lưu ý:** **Không** trừ `financial_accounts` và **không** ghi `debt_payment_logs`. |
| **Ghi nhận rút gốc / chi tiêu lên Credit Ledger** | `POST /api/finance/credit-accounts/:id/principal-events` | `creditLedgerController.recordPrincipal` -> `creditLedgerService.recordPrincipalInTrx` | Ghi `OVERDRAFT_DRAW` hoặc `CARD_SPEND` vào `credit_account_ledger` và đồng bộ `personal_debts.amount`. Chỉ thao tác trên một `creditAccount` đơn lẻ. |
| **Thu lãi thấu chi theo kỳ sao kê** | `POST /api/finance/credit-statements/:id/overdraft-interest-collections` | `creditLedgerController.recordOverdraftInterestCollection` -> `creditLedgerService.recordOverdraftInterestCollectionInTrx` | Ghi `INTEREST_COLLECTION` giảm `interest_delta`, cập nhật `credit_statements.status` (`INTEREST_COLLECTED` / `INTEREST_COLLECTION_PARTIAL`) và `credit_reconciliation_records`. Không trừ `financial_accounts`. |
| **Phân bổ biên lai tiền ra** | `POST /api/invoices/:id/allocate` | `invoices/routes.js:62` -> `invoiceService.allocateReceipt` -> `receiptAllocationService.allocateReceipt` | **Kênh chính (Luồng 1B / 2B):** Khi `allocation_type = "PERSONAL_DEBT"` hoặc `target_code` bắt đầu bằng `"PERSONAL_DEBT_"`, chuyển tiếp vào `personalAssetService.payPersonalAssetInTrx` rồi `receiptAllocationService.allocateReceiptInTrx`. |
| **Tạo biên lai thủ công** | `POST /api/invoices` | `invoices/routes.js:32` -> `invoiceService.createInvoice` | Có thể tạo biên lai `transfer_type = "out"` gắn `financial_account_id` (nếu không phải tài khoản VPBank thì trừ `balance` & ghi `financial_account_ledger`). Sau đó dùng `POST /api/invoices/:id/allocate` để gán vào nợ. |
| **Rút tiền ví Shop thủ công** | `POST /api/wallets/shop-bank-accounts/:id/withdraw`<br>`POST /api/wallets/usdt-wallets/:id/withdraw` | `walletController.recordBankWithdrawal` / `recordUsdtWithdrawal` -> `walletService.recordBankWithdrawal` / `recordUsdtWithdrawal` | Chỉ trừ `financial_accounts.balance` và ghi `financial_account_ledger` (`entry_type = 'withdraw'`). Không liên kết tới `personal_debts` hay `credit_accounts`. (Tài khoản VPBank bị chặn rút tay tại `walletService.js:343-345`). |
| **SePay Webhook (tiền ra)** | `POST /api/webhooks/sepay` (và các alias legacy) | `webhookController.handleSePayWebhook` -> `webhookService.handleIncomingWebhook` -> `webhookPaymentService.processPaymentWebhook` -> `webhookOutboundReceiptService.processOutboundReceiptInTrx` | Tạo `payment_receipt` (`transfer_type = 'out'`), gọi `debitFinancialAccount` trừ TK Shop (trừ TK VPBank), tạo `store_profit_expenses` tạm qua `startReceiptProfit` (nếu không tự khớp duy nhất 1 NCC). Tạo đầu vào cho Luồng 1B/2B. |
| **VPBank App Notification Webhook** | `POST /api/webhooks/vpbank-notifications` | `webhookController.handleVpbankAppNotificationWebhook` -> `vpbankAppNotificationService.processVpbankAppNotification` | Nếu target là TK Shop VPBank: `applyShopAccountNotificationInTrx` cập nhật `balance` và gọi `vpbankNotificationReceiptService.recordVpbankNotificationReceiptInTrx` tạo `payment_receipt` (`UNALLOCATED`, chưa có `shop_out_expense_id`). Nếu target là `CREDIT_CARD` / `OVERDRAFT`: gọi `recordVpbankCreditObservationInTrx` chỉ ghi `credit_reconciliation_records` (không sửa số dư sổ cái). |
| **Binance Provider Worker** | Background worker (`binanceProviderWorker.js`) | `binanceDepositIngestionService.syncBinanceMovements` -> `recordBinanceWithdrawInTrx` | Trừ ví USDT Shop (`account_type = 'usdt'`) qua `debitFinancialAccount` và tạo `payment_receipt` (`transfer_type = 'out'`, `status = 'UNALLOCATED'`, chưa có `shop_out_expense_id`). Tạo đầu vào cho Luồng 1B/2B. |
| **VPBank Email Ingestion Worker** | Background worker (`vpbankImapWorker.js`) | `vpbankEmailIngestionService.processEmailMessageInTrx` | Phân nhánh theo loại email & mapping: có thể gọi `recordVpbankOverdraftEmail` (thu lãi thấu chi), `recordVpbankCreditEmail` (chặn ghi observation thẻ VPBank), `recordPaymentInTrx`/`recordPrincipalInTrx` (thẻ tín dụng fallthrough), hoặc `applyVpbankBankMovementInTrx` (biến động TK ngân hàng). |
| **Cron Jobs Sổ cái Tín dụng/Thấu chi** | `backend/src/scheduler/index.js` + `creditLedgerTask.js` | `accrueCreditOverdraftInterestTask`, `closeCreditOverdraftStatementsTask`, `evaluateCreditCardDueStatementsTask` | Tự động chạy nền để tạo bút toán `INTEREST_ACCRUAL` (`ACCRUED_INTEREST`), chốt kỳ thấu chi (`INTEREST_POSTED` / `POSTED_INTEREST` + status `INTEREST_PENDING_COLLECTION`), và đánh giá kỳ thẻ tín dụng (`PAID_IN_FULL` / `MINIMUM_PAID` / `PAST_DUE`) để `recordPaymentInTrx` phân bổ vào. |

---

## 2. Ma Trận & Phân Tích Chi Tiết 4 Cặp Chuyển Tiền

### 2.1. Ma trận trạng thái hỗ trợ của 4 cặp nguồn -> đích

| Cặp nguồn -> đích | Trạng thái hỗ trợ | Điểm tiếp nhận & Luồng thực thi Backend | Giới hạn / Đặc thù kỹ thuật |
|---|---|---|---|
| **1. Tài khoản Shop -> Tài khoản Thấu chi** | **Đã triển khai** (dưới danh nghĩa **Trả nợ** `DEBT_PAYABLE` / `OVERDRAFT`) | **Luồng 1A (Trực tiếp):** `POST /api/finance/personal-assets/:id/pay` -> `payPersonalAssetInTrx` (truyền `financialAccountId`).<br>**Luồng 1B (Qua biên lai tiền ra):** Tạo biên lai `out` (`processOutboundReceiptInTrx` / `recordBinanceWithdrawInTrx` / `recordVpbankNotificationReceiptInTrx` / `createInvoice`) -> `POST /api/invoices/:id/allocate` (`PERSONAL_DEBT_<id>`) -> `allocateReceipt` -> `payPersonalAssetInTrx` + `allocateReceiptInTrx`. | - Không cho phép trả dư vượt nợ.<br>- Nếu TK Shop là VPBank (`usesVpbankNotificationBalance`), `debitFinancialAccount` bỏ qua trừ `balance` & bỏ qua ghi `financial_account_ledger`.<br>- `payPersonalAssetInTrx` không ép kiểm tra `account_scope === 'SHOP'`. |
| **2. Tài khoản Shop -> Tài khoản Tín dụng** | **Đã triển khai** (cùng cơ chế Luồng 1A & 1B, đích là `CREDIT_CARD`) | **Luồng 2A (Trực tiếp):** `POST /api/finance/personal-assets/:id/pay` -> `payPersonalAssetInTrx`.<br>**Luồng 2B (Qua biên lai tiền ra):** `POST /api/invoices/:id/allocate` (`PERSONAL_DEBT_<id>`). | - Phân bổ thanh toán vào `credit_payment_allocations` theo thứ tự `PAYMENT_BUCKETS`.<br>- Kênh Email VPBank đối với email `CARD_PAYMENT` của thẻ VPBank bị chặn tại `recordVpbankCreditEmail` (chỉ lưu observation, không ghi `credit_account_ledger`, không trừ TK Shop nguồn). |
| **3. Tài khoản Thấu chi -> Tài khoản Thấu chi** | **Chưa hỗ trợ / Bị chặn ở mọi tầng** | Không có route, controller hay service nhận nguồn tiền từ `personal_debts` / `credit_accounts` (`OVERDRAFT`) để chuyển sang một `OVERDRAFT` khác. | - `payPersonalAssetInTrx` chỉ chấp nhận `financialAccountId` (`financial_accounts`) hoặc `receiptId` (`payment_receipt`).<br>- Nguy cơ fallback sai tài khoản tại `resolveFinancialAccount` (`walletService.js:680-696`).<br>- Luồng tách 2 bước `borrowPersonalAsset` -> `payPersonalAsset` qua `financialAccountId` bị gãy tại `personalAssetService.js:649` (`ReferenceError`). |
| **4. Tài khoản Thấu chi -> Tài khoản Tín dụng** | **Chưa hỗ trợ / Bị chặn ở mọi tầng** | Không có route/service thực hiện nguyên tử cặp bút toán `OVERDRAFT_DRAW` (nguồn) + `PAYMENT` (đích) trong cùng một `withTransaction`. | - `recordPrincipalInTrx` và `recordPaymentInTrx` là 2 API đơn tài khoản tách biệt (`financeHubRoutes.js:39, 42`).<br>- Bị chặn bởi cùng các rào cản cấu trúc và bug `ReferenceError` như Cặp 3. |

---

### 2.2. Phân tích chi tiết Cặp 1: Tài khoản Shop -> Tài khoản Thấu chi

#### Luồng 1A: Trả nợ trực tiếp (`POST /api/finance/personal-assets/:id/pay`)

1. **Tiếp nhận & Điều phối:**
   - `financeHubRoutes.js:65` -> `financeHubController.payPersonalAsset` (`financeHubController.js:166-174`) -> `financeHubService.payPersonalAsset` -> `personalAssetService.payPersonalAsset` (`personalAssetService.js:489-494`) mở `withTransaction` và gọi `payPersonalAssetInTrx(trx, id, payload)`.
2. **Kiểm tra đầu vào & Nguồn tiền (`personalAssetService.js:496-512`):**
   - `numAmount = toNumber(amount)`: bắt buộc `numAmount > 0` (`"Số tiền trả nợ phải lớn hơn 0"`).
   - Bắt buộc có `financialAccountId || receiptId` (`"Vui lòng chọn tài khoản thanh khoản hoặc biên lai ngân hàng để trả nợ"`). Với Luồng 1A, client truyền `financialAccountId` của TK Shop trong `finance.financial_accounts` (hệ thống **không** kiểm tra `account_scope === 'SHOP'`, nên tài khoản `PERSONAL` cũng đi được cùng luồng).
3. **Khóa hồ sơ nợ & Kiểm tra Credit Account (`personalAssetService.js:513-523`):**
   - Truy vấn `TABLES.PERSONAL_DEBTS` với `.where("id", id).forUpdate().first()`. Nếu không có, kiểm tra `TABLES.PERSONAL_ASSETS`: nếu tìm thấy bản ghi có `type !== "DEBT_PAYABLE"` thì ném lỗi `"Invalid debt target"`, ngược lại `"Không tìm thấy mục nợ"`.
   - Gọi `creditLedgerService.getAccountForPersonalAssetInTrx(trx, id, true)` (`creditLedgerService.js:92-99`) để tìm và khóa `FOR UPDATE` bản ghi tương ứng trong `TABLES.CREDIT_ACCOUNTS` (so khớp `personal_debt_id` hoặc `personal_asset_id`).
   - Nếu có `creditAccount` (`OVERDRAFT`), bắt buộc phải có `paymentKey = String(idempotencyKey || referenceCode || "").trim()` (`"Credit account payment cần idempotencyKey hoặc referenceCode"`).
4. **Chống ghi trùng (`Idempotency`, `personalAssetService.js:524-563`):**
   - Nếu có `paymentKey`, tính `dedupeReference = "manual-pay:" + sha256("${id}:${paymentKey}")`.
   - Kiểm tra `TABLES.DEBT_PAYMENT_LOGS` theo `reference_code = dedupeReference`: nếu đã tồn tại, đối chiếu nguồn (`financial_account_id`) và `amount`. Khớp hoàn toàn thì trả `{ success: true, alreadyProcessed: true, ... }`; sai khác thì ném `"Khóa chống ghi trùng đã dùng cho giao dịch trả nợ khác"`.
   - Nếu có `creditAccount`, kiểm tra thêm `TABLES.CREDIT_ACCOUNT_LEDGER` theo `(account_id, idempotency_key = paymentKey)`. Nếu đã có: khi gọi qua `allocationOptions.type` ném `"Khóa chống ghi trùng đã được sử dụng"`, còn gọi trực tiếp trả `{ success: true, alreadyProcessed: true, ... }`.
5. **Chặn trả vượt dư nợ (`personalAssetService.js:565-567`):**
   - Kiểm tra `numAmount > toNumber(asset.amount)` -> ném lỗi `"Debt payment exceeds outstanding balance"`.
6. **Ghi snapshot nghĩa vụ & Trừ tiền TK Shop (`personalAssetService.js:578-587`):**
   - Gọi `snapshotObligation(trx, ALLOCATION_TYPE.PERSONAL_DEBT, asset, receiptMonth({ payment_date: new Date() }))` (`profitObligationService.js:120-131`) để đồng bộ `financial_obligations` và khóa/tạo `profit_obligation_snapshots` của tháng hiện tại.
   - Gọi `debitFinancialAccount(trx, { accountId: Number(financialAccountId), amount: numAmount, sourceKind: "personal_debt_repayment", sourceId: dedupeReference || "${id}_${Date.now()}", note })` (`walletService.js:815-923`):
     - Gọi `resolveFinancialAccount(trx, { accountId })` (`walletService.js:614-696`).
     - Khóa row `financial_accounts` bằng `.forUpdate()`.
     - **Ngoại lệ VPBank (`walletService.js:843-845`):** Nếu `await usesVpbankNotificationBalance(trx, lockedAccount)` là `true` (`vpbankBalanceSource.js:15-23`), hàm **trả về sớm** `{ success: true, accountId, balanceAfter, awaitingBankNotification: true }` mà **không trừ `balance` và không ghi `financial_account_ledger`** (vì số dư VPBank chờ webhook notification từ App/Email VPBank đồng bộ).
     - Với ngân hàng/ví không phải VPBank: kiểm tra idempotency trên `financial_account_ledger` (`reference_type, reference_id`), kiểm tra `newBalance < 0 && !allowNegativeBalance` (với `allowNegativeBalance = false` mặc định -> chặn âm số dư), cập nhật `balance` và `total_withdrawn`, chèn `financial_account_ledger` với `entry_type = "receipt_out"`.
7. **Ghi sổ cái Credit & Đồng bộ dư nợ (`personalAssetService.js:589-603`):**
   - Nếu có `creditAccount`: gọi `creditLedgerService.recordPaymentInTrx(trx, creditAccount.id, ...)` (`creditLedgerService.js:279-339`):
     - Khóa `credit_accounts` bằng `forUpdate()`.
     - Lấy danh sách dòng nợ còn dư qua `listAllocatableLinesInTrx(trx, account.id)` (`creditLedgerService.js:259-277`) và phân bổ lần lượt theo thứ tự ưu tiên cố định:
       `PAYMENT_BUCKETS = ["FEE", "POSTED_INTEREST", "REVOLVING_PRINCIPAL", "GRACE_PRINCIPAL"]` (`creditLedgerService.js:6`).
     - Lưu ý: đối với `OVERDRAFT`, lãi chưa chốt kỳ nằm ở bucket `ACCRUED_INTEREST` (không nằm trong `PAYMENT_BUCKETS`), nên thanh toán chỉ trừ vào `FEE`, `POSTED_INTEREST` (lãi đã chốt sang kỳ thu), và `REVOLVING_PRINCIPAL` (nợ gốc thấu chi).
     - Ghi bút toán `event_type = "PAYMENT"`, `bucket = "PAYMENT_UNALLOCATED"` với `principal_delta = -principalPaid`, `interest_delta = -interestPaid`, `fee_delta = -feePaid` vào `credit_account_ledger`, chèn chi tiết phân bổ vào `credit_payment_allocations`, và gọi `syncPersonalAssetDebtBalanceInTrx` cập nhật `personal_debts.amount = Math.max(0, balances.total)`.
     - Trở lại `payPersonalAssetInTrx`: nếu `creditResult.unallocatedAmount > 0` -> ném lỗi `"Debt payment exceeds outstanding credit ledger balance"` (rollback toàn bộ transaction, kể cả lệnh trừ TK Shop).
   - Nếu chưa kích hoạt `creditAccount` (chỉ có bản ghi `personal_debts`): trừ trực tiếp `personal_debts.amount = newAmount`.
8. **Ghi nhật ký trả nợ (`personalAssetService.js:605-628`):**
   - Resolve `obligationId` từ `financial_obligations` và insert bản ghi vào `TABLES.DEBT_PAYMENT_LOGS` với `target_type = "PERSONAL_DEBT"`, `target_id = id`, `financial_account_id`, `period_month = NULL`, `reference_code = dedupeReference`.
   - Nếu `!creditAccount`, gọi `publishPersonalDebtLedgerMutationInTrx` phát event `FINANCE_DEBT_LEDGER_MUTATED` (nếu có `creditAccount` thì `insertLedgerInTrx` đã phát event này rồi).

#### Luồng 1B: Trả nợ qua Biên lai tiền ra (`POST /api/invoices/:id/allocate`)

1. **Các điểm sinh Biên lai tiền ra (`payment_receipt`, `transfer_type = 'out'`):**
   - **Kênh SePay Outbound Webhook (`webhookOutboundReceiptService.processOutboundReceiptInTrx`, lines 11-98):**
     - Định danh tài khoản Shop qua `resolveWebhookAccount(trx, payload.accountNumber, gateway)` (`receiptProfitService.js:7-17`, yêu cầu khớp duy nhất 1 tài khoản `bank`, `is_deleted = false`).
     - Gọi `debitFinancialAccount` với `accountScope: "SHOP"`, `allowNegativeBalance: true`, `receiptId` (nếu không phải TK VPBank thì trừ `balance` ngay).
     - Gán `payment_receipt.financial_account_id = outgoingAccount.id`.
     - Kiểm tra khớp tự động duy nhất 1 NCC theo công thức nợ; nếu **không** khớp 1 NCC, gọi `startReceiptProfit(trx, receipt, outgoingAccount)` (`receiptProfitService.js:19-38`) để tạo trước 1 khoản chi tạm `store_profit_expenses` (`expense_type = 'monthly_expense'`, `expense_meta = { source: 'shop_out' }`) và gán `payment_receipt.shop_out_expense_id`.
   - **Kênh Binance Withdraw (`binanceDepositIngestionService.recordBinanceWithdrawInTrx`, lines 252-366):**
     - Chạy khi worker `binanceProviderWorker` đồng bộ lệnh rút USDT thành công (`status = 6`).
     - Gọi `resolveUsdtWalletInTrx` tìm ví `account_type = 'usdt'`, tạo `payment_receipt` với `transfer_type = 'out'`, `status = 'UNALLOCATED'`, `gateway = 'BINANCE_PROVIDER'`, `amount = vndEquivalent`, rồi gọi `debitFinancialAccount(..., { allowNegativeBalance: true, amount: totalOutUsdt, receiptId })`. **Lưu ý:** Luồng này **không** gọi `startReceiptProfit` (`shop_out_expense_id` là `NULL`).
   - **Kênh VPBank App Notification (`vpbankNotificationReceiptService.recordVpbankNotificationReceiptInTrx`, lines 21-96):**
     - Được gọi từ `vpbankAppNotificationService.applyShopAccountNotificationInTrx` (`vpbankAppNotificationService.js:289-291`) khi có biến động `OUTFLOW` trên tài khoản Shop VPBank.
     - Tạo `payment_receipt` với `transfer_type = 'out'`, `status = 'UNALLOCATED'`, `gateway = 'VPBank'`, `financial_account_id = account.id`. **Lưu ý:** Cũng **không** gọi `startReceiptProfit` (`shop_out_expense_id` là `NULL`).
   - **Kênh Tạo thủ công (`POST /api/invoices` -> `invoiceService.createInvoice`, lines 334-479):**
     - Tạo `payment_receipt` với `transfer_type = 'out'`; nếu truyền `financial_account_id` (và không phải tài khoản VPBank) sẽ trừ `balance` và ghi `financial_account_ledger` (`entry_type = 'EXPENSE'`), nhưng **không** gán `payment_receipt.financial_account_id` và **không** tạo `shop_out_expense_id`.
2. **Phân bổ biên lai vào Thấu chi (`receiptAllocationService.allocateReceipt`, lines 83-124):**
   - Route `POST /api/invoices/:id/allocate` -> `invoiceService.allocateReceipt` -> `receiptAllocationService.allocateReceipt`.
   - Khóa `payment_receipt` với `.forUpdate()`, kiểm tra nếu `resolvedAllocType === ALLOCATION_TYPE.PERSONAL_DEBT || code?.startsWith("PERSONAL_DEBT_")`:
     - Tách `debtId = Number(String(code).replace("PERSONAL_DEBT_", ""))`.
     - Gọi `payPersonalAssetInTrx(trx, debtId, { receiptId: id, amount: allocAmount, ... }, { type: resolvedAllocType, targetCode: code, createdBy, lockedReceipt: receipt })`.
   - Bên trong `payPersonalAssetInTrx` (nhánh `if (receiptId)`, lines 569-577):
     - Kiểm tra `paymentReceipt.transfer_type === TRANSFER_TYPE.OUT` (`"Debt payment requires an outgoing receipt"`).
     - Nếu `paymentReceipt.sepay_transaction_id` có giá trị và được gọi qua `/api/invoices/:id/allocate` (`allocationOptions.type` có giá trị), kiểm tra `paymentReceipt.financial_account_id` phải resolve được tài khoản tồn tại (`"Webhook receipt account must be resolved before allocation"`, line 507-512).
     - **Phân biệt với trường hợp gọi trực tiếp `POST /api/finance/personal-assets/:id/pay` truyền `{ receiptId }`:** Khi gọi trực tiếp endpoint `/pay` kèm `receiptId`, `allocationOptions` là `{}` (rỗng), dẫn tới 4 sai khác hành vi trong `personalAssetService.js:496-618`: (a) `allocateReceiptInTrx` nhận `allocType = "OPERATIONAL_EXPENSE"` và `targetCode = "PERSONAL_DEBT_PAY_${id}"` (lines 572-573) dù `obligation.type` vẫn là `ALLOCATION_TYPE.PERSONAL_DEBT` (line 575); (b) bỏ qua guard kiểm tra tài khoản webhook chưa resolve tại line 507 (`if (allocationOptions.type && paymentReceipt?.sepay_transaction_id)`); (c) khi trùng `CREDIT_ACCOUNT_LEDGER.idempotency_key` sẽ trả `{ success: true, alreadyProcessed: true }` thay vì ném lỗi `"Khóa chống ghi trùng đã được sử dụng"` (line 560); và (d) ghi `debt_payment_logs.payment_date` theo UTC `Date.now()` thay vì `paymentReceipt.payment_date` (line 615).
     - Gọi `allocateReceiptInTrx` (`receiptAllocationService.js:17-81`):
       - Khóa lại `payment_receipt`, kiểm tra `allocAmount <= currentUnallocated`.
       - Chèn `payment_receipt_allocations` (`allocation_type = 'PERSONAL_DEBT'`, `target_code = 'PERSONAL_DEBT_<id>'`).
       - Gọi `coverReceiptObligation` (`receiptProfitService.js:63-84`) để cập nhật `profit_snapshot_id` & `profit_covered_amount`.
       - Cập nhật `unallocated_amount` và `status` (`PARTIALLY_ALLOCATED` hoặc `FULLY_ALLOCATED`) của `payment_receipt`.
       - Gọi `syncReceiptProfit(trx, receipt.id)` (`receiptProfitService.js:44-61`) để điều chỉnh giảm `store_profit_expenses.amount` (nếu có `shop_out_expense_id`).
       - Phát event `PAYMENT_RECEIPT_MUTATED` (`action: "ALLOCATE"`) và gọi `scheduleMonthlyFinanceDeltaInTrx`.
     - Sau đó `payPersonalAssetInTrx` tiếp tục ghi `creditLedgerService.recordPaymentInTrx` và `debt_payment_logs` tương tự Luồng 1A.

---

### 2.3. Phân tích chi tiết Cặp 2: Tài khoản Shop -> Tài khoản Tín dụng

1. **Luồng chính qua API Admin (Luồng 2A & 2B):**
   - Hoạt động hoàn toàn tương đồng với Luồng 1A và 1B ở trên, với đối tượng đích trong `personal_debts` có `debt_kind = 'CREDIT_CARD'` và bản ghi `credit_accounts` có `product_kind = 'CREDIT_CARD'`.
   - Thứ tự trừ nợ trên `credit_account_ledger` vẫn theo `PAYMENT_BUCKETS = ["FEE", "POSTED_INTEREST", "REVOLVING_PRINCIPAL", "GRACE_PRINCIPAL"]`.
   - Với thẻ tín dụng đã chốt sao kê (`importCreditCardStatement`, `creditLedgerService.js:469-524`), các khoản sao kê tạo ra dòng `FEE` (`FEE_POSTED`), `POSTED_INTEREST` (`INTEREST_POSTED`), và `REVOLVING_PRINCIPAL` (`STATEMENT_PRINCIPAL_DUE` dùng `metadata.allocationBasis`), còn các giao dịch chi tiêu mới (`CARD_SPEND`) nằm ở bucket `GRACE_PRINCIPAL`. Nhờ `PAYMENT_BUCKETS`, tiền từ TK Shop trả vào thẻ sẽ ưu tiên tất toán phí, lãi đã chốt và dư nợ kỳ sao kê trước khi trừ vào chi tiêu trong kỳ ân hạn.

2. **Kênh ghi nhận thanh toán trực tiếp lên Credit Ledger (`POST /api/finance/credit-accounts/:id/payments`):**
   - Controller `creditLedgerController.recordPayment` (`creditLedgerController.js:30-33`) mở `withTransaction` và gọi thẳng `creditLedgerService.recordPaymentInTrx(trx, accountId, req.body)`.
   - **Hệ quả quan trọng:** Thao tác này cập nhật `credit_account_ledger`, `credit_payment_allocations` và đồng bộ `personal_debts.amount`, **nhưng hoàn toàn KHÔNG trừ tiền bất kỳ bản ghi `financial_accounts` nào và KHÔNG ghi `debt_payment_logs`**. Do đó nếu gọi trực tiếp endpoint này để ghi nhận trả thẻ từ TK Shop, số dư TK Shop sẽ không giảm và báo cáo `debtPaymentLogs` / `paidMonthlyObligationsTotal` sẽ bị thiếu.

3. **Kênh Email / App VPBank (Hành vi chặn tại `vpbankCreditProvider.recordVpbankCreditEmail`):**
   - Trong `vpbankEmailIngestionService.js:268-326`, khi Worker đọc email từ VPBank:
     - Luôn gọi `recordVpbankCreditEmail(trx, ...)` (`vpbankCreditProvider.js:29-93`) trước khi rẽ nhánh `mapping?.linked_credit_account_id`.
     - **Điều kiện chặn của `recordVpbankCreditEmail` (`vpbankCreditProvider.js:29-43`):**
       1. Email phải là `CREDIT_CARD_STATEMENT` hoặc `CREDIT_CARD_TRANSACTION` và `parsed.senderValid === true` (DKIM hợp lệ).
       2. Phải có `linkedPersonalAssetId` (từ `configured.creditAccount` đã mapping) **HOẶC** `parsed.maskedSuffix === "2340"` (hoặc tiêu đề statement khớp `\bVISA Super Shopee Platinum Credit\b`).
       3. Tìm thấy đúng 1 bản ghi trong `finance.personal_debts` (với `bank_name ILIKE 'VPBank'`) thỏa mãn `isVpbankCreditAsset(asset)`: `debt_kind === "CREDIT_CARD"`, `bank_name` khớp `/^vpbank$/i`, và `debt_initial_limit > 0`.
     - Khi thỏa mãn điều kiện trên: `recordVpbankCreditEmail` trả về object `{ businessKey, metadata, amount }`, khiến `vpbankEmailIngestionService.js:277-326` **kết thúc sớm**:
       - Chỉ cập nhật `email_ingestion_receipts` (`status = 'APPLIED'` hoặc `'MANUAL_REVIEW'`, lưu `financeProvider: "VPBANK_CREDIT"` trong `metadata`).
       - Chỉ ghi thêm vào `credit_reconciliation_records` (gọi `recordVpbankCreditObservationInTrx`) **khi** `!failureCode && configured.creditAccount && creditMask && parsed.documentKind === "CREDIT_CARD_TRANSACTION" && Number.isSafeInteger(parsed.availableLimitObserved)` (`vpbankEmailIngestionService.js:281-299`).
       - **Không** gọi `recordPaymentInTrx`, **không** trừ `financial_accounts` nguồn và **không** chèn `debt_payment_logs`.
     - **Trường hợp fallback (`vpbankCredit === null`):** Chỉ khi email không bị `recordVpbankCreditEmail` chặn (ví dụ thẻ không phải VPBank hoặc `debt_initial_limit` chưa cấu hình), `vpbankEmailIngestionService.js:506-524` mới rơi xuống nhánh `mapping?.linked_credit_account_id` và gọi `creditLedgerService.recordPaymentInTrx` khi `parsed.transactionKind === "CARD_PAYMENT"` — nhưng ngay cả ở nhánh fallback này, hệ thống cũng **không trừ `financial_accounts` và không chèn `debt_payment_logs`** (vì trong `resolveInstrumentMappingInTrx` dòng 75-76 cố tình bỏ qua `sourceAccountNumber` khi xử lý `CREDIT_CARD` có `parsedCard`).
   - Tương tự, Webhook App VPBank (`vpbankAppNotificationService.js:515-526`) khi nhận biến động của `CREDIT_CARD` / `OVERDRAFT` chỉ gọi `recordVpbankCreditObservationInTrx` để lưu observation vào `credit_reconciliation_records`, không tự động hạch toán bút toán trả nợ hay liên kết trừ TK Shop.

---

### 2.4. Phân tích chi tiết Cặp 3: Tài khoản Thấu chi -> Tài khoản Thấu chi

- **Trạng thái:** **Chưa hỗ trợ / Bị chặn ở mọi tầng.**
- **Các rào cản kỹ thuật đã xác minh trong mã nguồn:**
  1. **Không có API / Service nguồn-đích cho tài khoản nợ:**
     - `financeHubRoutes.js` không có route chuyển khoản giữa hai `personal_debts` hoặc hai `credit_accounts`.
     - `payPersonalAssetInTrx` (`personalAssetService.js:497-500`) bắt buộc phải có `financialAccountId` (truy vấn vào `TABLES.FINANCIAL_ACCOUNTS`) hoặc `receiptId` (truy vấn vào `TABLES.PAYMENT_RECEIPT`). Không có tham số `sourceDebtId` hay `sourceCreditAccountId`.
  2. **Ràng buộc dữ liệu phân tách tuyệt đối ở Mapping:**
     - `chk_bank_instrument_target` (`bank_instrument_mappings`) cấm một instrument mapping gắn đồng thời `linked_credit_account_id` và `linked_financial_account_id`. Do đó, tài khoản thấu chi (`linked_credit_account_id`) không thể đóng vai trò một `financial_account` trong `debitFinancialAccount`.
  3. **Nguy cơ ẩn nghiêm trọng nếu truyền nhầm ID thấu chi vào `financialAccountId`:**
     - Hàm `resolveFinancialAccount(trxContext, { accountId })` (`walletService.js:614-696`) tìm trong `BANK_TABLE` (`finance.financial_accounts`) theo `id = Number(accountId)` với điều kiện `is_deleted: false` (lines 622-627) — lưu ý: nếu `accountId` khớp một bản ghi có `is_active = false` và `is_deleted = false`, hàm **vẫn trả về và cho phép trừ tiền** tài khoản đang tạm ngưng hoạt động đó.
     - Nếu không tìm thấy bản ghi khớp `accountId` (ví dụ truyền nhầm `personal_debts.id` hoặc `credit_accounts.id` của thấu chi không trùng với một ID trong `financial_accounts`), hàm **không báo lỗi** mà rơi xuống các tầng fallback (lines 680-695) **không lọc `account_type = 'bank'` hay `account_scope = 'SHOP'`**:
       - Fallback 1 (`lines 681-684`): Bất kỳ bản ghi `financial_accounts` nào thỏa `{ is_default: true, is_active: true, is_deleted: false }` (có thể là `bank` hoặc `usdt`, `SHOP` hoặc `PERSONAL`).
       - Fallback 2 (`lines 687-690`): Bất kỳ bản ghi `financial_accounts` nào thỏa `{ is_active: true, is_deleted: false }`.
       - Fallback 3 (`lines 693-695`): Bất kỳ bản ghi `financial_accounts` nào thỏa `{ is_deleted: false }`.
     - Hậu quả: hệ thống có thể **âm thầm trừ tiền từ tài khoản mặc định của Shop (hoặc ví USDT / tài khoản cá nhân)** thay vì báo lỗi không tìm thấy tài khoản nguồn! (Còn nếu ID thấu chi vô tình trùng số với một `financial_accounts.id`, nó sẽ trừ nhầm vào tài khoản thanh khoản có ID đó).
  4. **Luồng ghép thủ công 2 bước (`borrowPersonalAsset` + `payPersonalAsset` qua TK trung gian) cũng đang gãy:**
     - Nếu người dùng định rút thấu chi A vào TK Shop trung gian qua `POST /api/finance/personal-assets/:id/borrow` (`borrowPersonalAssetInTrx`, `personalAssetService.js:632-685`) rồi dùng `pay` sang thấu chi B: tại `personalAssetService.js:649`, nhánh `else if (financialAccountId && !isDirect)` gọi `await creditFinancialAccount(trx, ...)` nhưng ở đầu file `personalAssetService.js:4` **chỉ import `debitFinancialAccount`**, hoàn toàn **không import `creditFinancialAccount`** -> chắc chắn văng `ReferenceError: creditFinancialAccount is not defined` khi thực thi!

---

### 2.5. Phân tích chi tiết Cặp 4: Tài khoản Thấu chi -> Tài khoản Tín dụng

- **Trạng thái:** **Chưa hỗ trợ / Bị chặn ở mọi tầng.**
- **Các rào cản kỹ thuật đã xác minh:**
  1. **Thiếu giao dịch kép nguyên tử (`Dual-Leg Atomicity`):**
     - `creditLedgerService.recordPrincipalInTrx` (`creditLedgerService.js:235-257`) chỉ ghi `OVERDRAFT_DRAW` cho một `accountId` nguồn.
     - `creditLedgerService.recordPaymentInTrx` (`creditLedgerService.js:279-339`) chỉ ghi `PAYMENT` cho một `accountId` đích.
     - Hai thao tác này nằm trên 2 endpoint tách biệt (`/credit-accounts/:id/principal-events` và `/credit-accounts/:id/payments`), không có orchestrator nào bọc chung trong 1 `withTransaction` để đảm bảo nguyên tắc "hoặc cả hai cùng ghi nhận, hoặc cả hai cùng rollback".
  2. **Thiếu khóa chống deadlock cho 2 tài khoản cùng bảng:**
     - Không có cơ chế khóa hai bản ghi `credit_accounts` / `personal_debts` theo thứ tự ID tăng dần.
  3. **Thiếu nguồn liên kết trong `debt_payment_logs`:**
     - Bảng `finance.debt_payment_logs` chỉ có cột `financial_account_id` (FK -> `finance.financial_accounts`) và `receipt_allocation_id` (FK -> `billing.payment_receipt_allocations`), không có cột `source_debt_id` / `source_credit_account_id` để truy vết dòng tiền trả thẻ có nguồn từ tài khoản thấu chi.
  4. **Kế thừa toàn bộ các rào cản của Cặp 3:** Không hỗ trợ nguồn nợ tại `payPersonalAssetInTrx`, nguy cơ fallback của `resolveFinancialAccount`, và lỗi `ReferenceError: creditFinancialAccount is not defined` tại `personalAssetService.js:649` nếu cố đi vòng qua `borrowPersonalAsset` với `financialAccountId`.

---

## 3. Cấu Trúc Database, Phạm Vi Knex Transaction & Thứ Tự Khóa `FOR UPDATE`

### 3.1. Bảng, Cột (`TABLES.*`, `COLS.*`), Khóa Ngoại, Constraints & Indexes

| Bảng (`TABLES.*` / Schema.Table) | Vai trò trong luồng | Cột trọng yếu (`COLS.*`) | Khóa ngoại, Constraints & Indexes đã xác minh |
|---|---|---|---|
| `TABLES.FINANCIAL_ACCOUNTS` (`finance.financial_accounts`) | Lưu TK ngân hàng Shop/Cá nhân & ví USDT | `id`, `account_type` (`'bank'` \| `'usdt'`), `account_scope` (`'SHOP'` \| `'PERSONAL'`), `account_number`, `bank_short_code`, `bank_bin`, `balance`, `total_received`, `total_withdrawn`, `is_default`, `is_active`, `is_deleted`, `card_last_digits` | PK `id`; Index `idx_financial_accounts_active(is_active, is_deleted)`, `idx_financial_accounts_type(account_type)`. (`20261018000001_v2_complete_schema.js`, `20261106000001`) |
| `TABLES.FINANCIAL_ACCOUNT_LEDGER` (`finance.financial_account_ledger`) | Sổ cái biến động số dư của `financial_accounts` | `id`, `financial_account_id`, `receipt_id`, `entry_type` (`'receipt_out'`, `'receipt_in'`, `'vpbank_app_out'`, `'withdraw'`, `'EXPENSE'`), `amount`, `balance_after`, `reference_type`, `reference_id`, `metadata` | FK `financial_account_id -> financial_accounts(id) ON DELETE CASCADE`; FK `receipt_id -> billing.payment_receipt(id) ON DELETE SET NULL`; **UNIQUE** `financial_account_ledger_receipt_id_unique(receipt_id)` (`20261128000001`). |
| `TABLES.PERSONAL_DEBTS` (`finance.personal_debts`) | Hồ sơ nợ (`PERSONAL_EXTERNAL`, `CREDIT_CARD`, `OVERDRAFT`) | `id`, `legacy_personal_asset_id`, `name`, `debt_kind`, `amount`, `debt_initial_limit`, `debt_account_number`, `card_last_digits`, `bank_name`, `debt_interest_enabled`, `debt_interest_frequency`, `debt_annual_interest_rate`, `debt_due_day`, `debt_end_date`, `debt_repayment_frequency` | `CHECK (debt_kind IN ('PERSONAL_EXTERNAL', 'CREDIT_CARD', 'OVERDRAFT'))`; `CHECK (debt_initial_limit IS NULL OR debt_initial_limit >= 0)`; Partial UNIQUE `uq_personal_debts_account_number(debt_account_number) WHERE debt_account_number IS NOT NULL` (`20261210000001`). |
| `TABLES.CREDIT_ACCOUNTS` (`finance.credit_accounts`) | Tài khoản sổ cái bất biến cho Thẻ tín dụng & Thấu chi | `id`, `personal_debt_id`, `personal_asset_id`, `product_kind`, `bank_name`, `display_name`, `timezone`, `status`, `current_rule_version` | `personal_debt_id` **UNIQUE** FK -> `personal_debts(id) ON DELETE RESTRICT` (`20261210000001`); `personal_asset_id` **UNIQUE** FK -> `personal_assets(id) ON DELETE RESTRICT`; `CHECK (product_kind IN ('CREDIT_CARD', 'OVERDRAFT'))`; `CHECK (status IN ('ACTIVE', 'CLOSED'))` (`20261103000003`). |
| `TABLES.CREDIT_ACCOUNT_RULE_VERSIONS` (`finance.credit_account_rule_versions`) | Lịch sử cấu hình lãi/chu kỳ sao kê | `id`, `account_id`, `version`, `effective_at`, `config` (JSONB), `evidence_reference` | FK `account_id -> credit_accounts(id) ON DELETE CASCADE`; `UNIQUE (account_id, version)` (`20261103000003`). |
| `TABLES.CREDIT_STATEMENTS` (`finance.credit_statements`) | Kỳ sao kê thẻ / kỳ thu lãi thấu chi | `id`, `account_id`, `cycle_start_at`, `cycle_close_at`, `due_at`, `opening_principal`, `closing_principal`, `interest_due`, `fee_due`, `minimum_due`, `total_due`, `status`, `expected_interest_collection_at` | FK `account_id -> credit_accounts(id) ON DELETE RESTRICT`; `UNIQUE (account_id, cycle_close_at)`; Index `idx_credit_statements_account_cycle(account_id, cycle_close_at DESC)` (`20261103000003`). |
| `TABLES.CREDIT_ACCOUNT_LEDGER` (`finance.credit_account_ledger`) | Sổ cái bất biến (append-only) gốc/lãi/phí/thanh toán | `id`, `account_id`, `statement_id`, `event_type`, `bucket`, `principal_delta`, `interest_delta`, `fee_delta`, `effective_at`, `source_reference`, `idempotency_key`, `metadata` | FK `account_id -> credit_accounts(id)`; FK `statement_id -> credit_statements(id)`; **UNIQUE** `(account_id, idempotency_key)`; Index `idx_credit_ledger_account_effective(account_id, effective_at, id)` (`20261103000003`). |
| `TABLES.CREDIT_PAYMENT_ALLOCATIONS` (`finance.credit_payment_allocations`) | Chi tiết phân bổ một bút `PAYMENT` / `INTEREST_COLLECTION` vào các dòng nợ | `id`, `payment_ledger_id`, `target_ledger_id`, `statement_id`, `bucket`, `amount` | FK `payment_ledger_id`, `target_ledger_id -> credit_account_ledger(id)`; FK `statement_id -> credit_statements(id)`; `CHECK (amount > 0)` (`20261103000003`). |
| `TABLES.CREDIT_INTEREST_ACCRUALS` (`finance.credit_interest_accruals`) | Lãi thấu chi tích lũy từng ngày | `id`, `account_id`, `statement_id`, `business_date`, `rule_version`, `basis_amount`, `rate_snapshot`, `interest_amount`, `ledger_id` | `UNIQUE (account_id, business_date, rule_version)`; FK `ledger_id -> credit_account_ledger(id)` (`20261103000003`). |
| `TABLES.CREDIT_RECONCILIATION_RECORDS` (`finance.credit_reconciliation_records`) | Lưu observation đối soát từ App/Email VPBank và thu lãi thấu chi | `id`, `account_id`, `statement_id`, `source_kind`, `source_reference`, `expected_amount`, `observed_amount`, `status`, `evidence` | FK `account_id -> credit_accounts(id)`, `statement_id -> credit_statements(id)` (`20261103000003`). |
| `TABLES.DEBT_PAYMENT_LOGS` (`finance.debt_payment_logs`) | Nhật ký trả nợ / vay thêm / trả cố định / trả góp | `id`, `obligation_id`, `receipt_allocation_id`, `target_type` (`'PERSONAL_DEBT'`, `'PERSONAL_DEBT_BORROW'`, ...), `target_id`, `period_month`, `financial_account_id`, `amount`, `payment_date`, `reference_code`, `merchant_name` | FK `financial_account_id -> financial_accounts(id) ON DELETE SET NULL`; FK `receipt_allocation_id -> payment_receipt_allocations(id)` (`20261107000002`); FK `obligation_id -> financial_obligations(id) ON DELETE SET NULL` (`20261210000002`); **UNIQUE `(target_type, target_id, period_month)`** (`20261018000001`). **Lưu ý:** Khi trả `PERSONAL_DEBT`, `period_month` là `NULL`, nên PostgreSQL cho phép ghi nhiều giao dịch trả nợ trong cùng 1 tháng (khác `FIXED_COST`/`INSTALLMENT`). |
| `TABLES.FINANCIAL_OBLIGATIONS` (`finance.financial_obligations`) | Bảng chuẩn hóa các nghĩa vụ tài chính hàng tháng | `id`, `obligation_type` (`'FIXED_COST'`, `'INSTALLMENT'`, `'PERSONAL_DEBT'`), `legacy_target_id`, `name`, `amount`, `due_day`, `end_date`, `repayment_frequency`, `debt_interest_enabled`, `debt_annual_interest_rate` | `UNIQUE (obligation_type, legacy_target_id)` (`20261210000002`). |
| `TABLES.PROFIT_OBLIGATION_SNAPSHOTS` (`finance.profit_obligation_snapshots`) | Chụp mức nghĩa vụ tháng tại thời điểm trả nợ/phân bổ | `id`, `obligation_id`, `target_type`, `target_id`, `period_month`, `amount` | FK `obligation_id -> financial_obligations(id) ON DELETE SET NULL`; `CHECK (amount >= 0)`; `UNIQUE (target_type, target_id, period_month)` (`20261107000002`, `20261210000002`). |
| `TABLES.PAYMENT_RECEIPT` (`billing.payment_receipt`) | Biên lai tiền vào/ra (SePay, Binance, VPBank App, Thủ công) | `id`, `financial_account_id`, `shop_out_expense_id`, `transfer_type` (`'in'` \| `'out'`), `amount`, `unallocated_amount`, `status`, `gateway`, `reference_code`, `sepay_transaction_id`, `payment_date` | FK `financial_account_id -> finance.financial_accounts(id)`; **UNIQUE** FK `shop_out_expense_id -> finance.store_profit_expenses(id)` (`20261107000002`). |
| `TABLES.PAYMENT_RECEIPT_ALLOCATIONS` (`billing.payment_receipt_allocations`) | Chi tiết phân bổ biên lai vào đơn/NCC/chi phí/nợ | `id`, `receipt_id`, `allocation_type`, `target_code`, `amount`, `remaining_balance`, `profit_covered_amount`, `profit_snapshot_id` | FK `profit_snapshot_id -> finance.profit_obligation_snapshots(id)`; `CHECK (profit_covered_amount >= 0 AND profit_covered_amount <= amount)` (`20261107000002`). |
| `TABLES.STORE_PROFIT_EXPENSES` (`finance.store_profit_expenses`) | Chi phí ảnh hưởng P&L tháng của Shop | `id`, `amount`, `expense_type`, `expense_date`, `payment_receipt_id`, `shop_bank_account_id`, `financial_account_ledger_id`, `expense_meta`, `status` | Partial UNIQUE `uq_shop_out_profit_receipt(payment_receipt_id) WHERE expense_meta->>'source' = 'shop_out'` (`20261107000002`); FK `financial_account_ledger_id -> financial_account_ledger(id) ON DELETE SET NULL` + partial index `idx_store_profit_expenses_ledger_id` (`20261210000003`). |
| `TABLES.BANK_INSTRUMENT_MAPPINGS` (`finance.bank_instrument_mappings`) | Ánh xạ thẻ/tài khoản ngân hàng (VPBank) tới TK tài chính hoặc Credit Account | `id`, `provider`, `instrument_kind`, `masked_suffix`, `account_number`, `linked_credit_account_id`, `linked_financial_account_id`, `status` | FK `linked_credit_account_id -> credit_accounts(id)`; FK `linked_financial_account_id -> financial_accounts(id)`; `chk_bank_instrument_target` (cấm trỏ đồng thời cả 2 target); Partial UNIQUE `uq_active_bank_instrument_mapping`, `uq_active_bank_instrument_account_number` (`20261104000003`, `20261106000003`). |
| `TABLES.EMAIL_INGESTION_RECEIPTS` (`finance.email_ingestion_receipts`) | Biên lai xử lý email ngân hàng (IMAP VPBank) | `id`, `provider`, `mailbox_alias`, `folder_name`, `uid_validity`, `email_uid`, `document_kind`, `instrument_kind`, `business_key`, `transaction_kind`, `status`, `ledger_id`, `personal_debt_payment_log_id`, `metadata` | `UNIQUE uq_email_receipt_identity(provider, mailbox_alias, folder_name, uid_validity, email_uid)`; Index `idx_email_receipts_business_key(business_key)` (`20261104000003`). |
| `TABLES.DOMAIN_EVENT_STORE` (`system_automation.domain_event_store`) | Bảng Transactional Outbox & Audit Event | `id`, `event_name`, `aggregate_type`, `aggregate_id`, `payload`, `action`, `before_state`, `after_state`, `changed_fields`, `source`, `idempotency_key`, `status` (`'PENDING'` -> `'PUBLISHED'`), `attempts` | Index `idx_domain_event_store_outbox(status, created_at ASC)`; Partial UNIQUE `uq_domain_event_store_idempotency(event_name, idempotency_key) WHERE idempotency_key IS NOT NULL` (`20261105000002`). |

---

### 3.2. Phạm vi Knex Transaction (`withTransaction`) & Cơ chế `afterCommit`

Hàm `withTransaction(handler)` trong `backend/src/db/index.js:47-68` là ranh giới ACID chuẩn cho mọi luồng tài chính:
- Tạo Knex transaction từ pool (`timezone = 'Asia/Ho_Chi_Minh'`, line 40).
- Đính kèm mảng `afterCommitCallbacks` và phương thức `trx.afterCommit(callback)`.
- Nếu `handler(trx)` thành công: gọi `await trx.commit()`, đánh dấu `committed = true`, rồi tuần tự chạy toàn bộ `afterCommitCallbacks` (lỗi trong callback được bắt và ghi log, không làm rollback transaction đã commit).
- Nếu có bất kỳ ngoại lệ nào trước `trx.commit()`: gọi `await trx.rollback()` và ném lỗi ra ngoài.

---

### 3.3. Thứ tự khóa `FOR UPDATE` trong từng luồng & Nguy cơ Deadlock

1. **Luồng A (`payPersonalAsset` -> `payPersonalAssetInTrx` với `financialAccountId`):**
   1. Khóa `finance.personal_debts` theo `id` (`personalAssetService.js:513`: `.forUpdate()`).
   2. Khóa `finance.credit_accounts` theo `personal_debt_id` / `personal_asset_id` (`creditLedgerService.js:97`: `.forUpdate()`).
   3. Upsert `finance.financial_obligations` -> insert-ignore & khóa `finance.profit_obligation_snapshots` theo `(target_type, target_id, period_month)` (`profitObligationService.js:130`: `.forUpdate()`).
   4. Khóa `finance.financial_accounts` theo `account.id` (`walletService.js:840`: `.forUpdate()`).
   5. Khóa lại `finance.credit_accounts` trong `recordPaymentInTrx` (`creditLedgerService.js:280`: `getAccountInTrx(trx, accountId, true)`).

2. **Luồng B (`allocateReceipt` -> `payPersonalAssetInTrx` + `allocateReceiptInTrx` với `receiptId`):**
   1. Khóa `billing.payment_receipt` theo `id` (`receiptAllocationService.js:99`: `.forUpdate()`).
   2. Khóa `finance.personal_debts` theo `id` (`personalAssetService.js:513`: `.forUpdate()`).
   3. Khóa `finance.credit_accounts` (`creditLedgerService.js:97`: `.forUpdate()`).
   4. Trong `allocateReceiptInTrx`: khóa lại `billing.payment_receipt` (`receiptAllocationService.js:24`), gọi `coverReceiptObligation` -> khóa `profit_obligation_snapshots` (`profitObligationService.js:130`), rồi gọi `syncReceiptProfit` -> khóa lại `billing.payment_receipt` (`receiptProfitService.js:45`).
   5. Trong `recordPaymentInTrx`: khóa lại `finance.credit_accounts`.

3. **Luồng Webhook Outbound (`processPaymentWebhook` -> `processOutboundReceiptInTrx`):**
   1. Nếu TK VPBank khớp sẵn: khóa `financial_accounts` (`webhookPaymentService.js:159`), chèn/cập nhật `payment_receipt`.
   2. Trong `processOutboundReceiptInTrx`: gọi `debitFinancialAccount` -> khóa `financial_accounts` (`walletService.js:840`). Không đụng tới `personal_debts` hay `credit_accounts`.

4. **Nguy cơ Deadlock cần lưu ý khi mở rộng (Cặp 3 & Cặp 4):**
   - Hiện tại Luồng A/B chỉ khóa 1 `personal_debts` + 1 `credit_accounts` + (tùy chọn) 1 `financial_accounts`, và chưa có luồng nào khóa `financial_accounts` trước rồi mới khóa `personal_debts` (Luồng `createInvoice` khóa `order_list` rồi `financial_accounts`; Luồng `processOutboundReceiptInTrx` chỉ khóa `payment_receipt` và `financial_accounts`).
   - Tuy nhiên, nếu triển khai **Cặp 3 (Thấu chi -> Thấu chi)** hoặc **Cặp 4 (Thấu chi -> Tín dụng)** mà hai request chạy đồng thời theo 2 chiều ngược nhau (`A -> B` và `B -> A`) và code khóa nguồn trước, đích sau thay vì **khóa theo thứ tự ID tăng dần (`min(sourceId, destId)` trước, `max(sourceId, destId)` sau)** trên `personal_debts` và `credit_accounts`, PostgreSQL sẽ xảy ra **deadlock (`40P01`)**.

---

## 4. Cơ Chế Hạch Toán, Biến Động Số Dư, P&L & Event Outbox

### 4.1. So sánh biến động số dư và bút toán kế toán theo hai cơ chế trả nợ

| Thành phần hạch toán | Luồng trực tiếp (`payPersonalAssetInTrx` dùng `financialAccountId`) | Luồng qua Biên lai tiền ra (`processOutboundReceiptInTrx` -> `allocateReceipt`) |
|---|---|---|
| **TK Shop (`financial_accounts`)** | - **TK thường / USDT:** Giảm `balance`, tăng `total_withdrawn`.<br>- **TK VPBank (`usesVpbankNotificationBalance`):** **Bỏ qua** cập nhật `balance` (chờ App/Email VPBank). | - **Bước 1 (Webhook/Worker OUT):** SePay giảm `balance` (trừ TK VPBank), Binance giảm ví USDT, VPBank App Notification ghi nhận số dư quan sát.<br>- **Bước 2 (`allocateReceipt`):** Không trừ lại `financial_accounts`. |
| **Sổ cái TK (`financial_account_ledger`)** | - **TK thường:** Chèn dòng `entry_type = 'receipt_out'`, `reference_type = 'personal_debt_repayment'`.<br>- **TK VPBank:** Không ghi. | - **Bước 1:** SePay/Binance ghi `entry_type = 'receipt_out'`, `receipt_id = receipt.id`; VPBank App ghi `entry_type = 'vpbank_app_out'`, `receipt_id = receipt.id`. |
| **Sổ cái Tín dụng (`credit_account_ledger` & `credit_payment_allocations`)** | Nếu có `creditAccount`: ghi bút `PAYMENT` với `principal_delta`, `interest_delta`, `fee_delta` âm theo `PAYMENT_BUCKETS` và chèn `credit_payment_allocations`. | Giống hệt luồng trực tiếp (gọi cùng `creditLedgerService.recordPaymentInTrx`). |
| **Hồ sơ nợ (`personal_debts.amount`)** | Giảm tương ứng `numAmount` (đồng bộ từ `balances.total` nếu có `creditAccount`). | Giảm tương ứng `allocAmount`. |
| **Nhật ký trả nợ (`debt_payment_logs`)** | Ghi 1 dòng `target_type = 'PERSONAL_DEBT'`, `financial_account_id = financialAccountId`, `receipt_allocation_id = NULL`, `period_month = NULL`. | Ghi 1 dòng `target_type = 'PERSONAL_DEBT'`, `financial_account_id = receipt.financial_account_id`, `receipt_allocation_id = allocationId`, `period_month = NULL`. |
| **Nghĩa vụ tháng (`profit_obligation_snapshots`)** | Gọi `snapshotObligation` chốt mức nghĩa vụ tháng của `PERSONAL_DEBT` theo công thức `calculatePersonalDebtMonthlyPayment` (`profitObligationService.js:5-25`). | Gọi `snapshotObligation` trong `coverReceiptObligation` (`receiptProfitService.js:68`). |
| **Chi phí P&L Shop (`store_profit_expenses`)** | **KHÔNG ghi bất kỳ dòng nào.** | - **Nếu biên lai có `shop_out_expense_id` (SePay Outbound):** Bước 1 tạo `monthly_expense` tạm bằng toàn bộ `receipt.amount`. Bước 2 `coverReceiptObligation` + `syncReceiptProfit` **giảm trừ** phần `profit_covered_amount`.<br>- **Nếu biên lai không có `shop_out_expense_id` (Binance/VPBank App/Thủ công):** Không tạo và không điều chỉnh `store_profit_expenses`. |

### 4.2. Cơ chế bù trừ P&L (`coverReceiptObligation` & `syncReceiptProfit`) và điểm tinh tế cần lưu ý

Khi một khoản chi từ tài khoản ngân hàng Shop đi qua **SePay Outbound Webhook** (`webhookOutboundReceiptService.js:81`):
1. `startReceiptProfit` (`receiptProfitService.js:19-38`) lập tức ghi nhận toàn bộ số tiền chi ra vào `finance.store_profit_expenses` (`expense_type = 'monthly_expense'`, `expense_meta = '{"source":"shop_out"}'`), đồng thời gán `payment_receipt.shop_out_expense_id`. Khi đó, `financeHubService.getFinanceSummary` (`financeHubService.js:245-267`) tính khoản này vào `totalPostedOperationalExpenses` -> làm **giảm `shopGrossProfit` và `netProfit`**.
2. Sau đó, khi Admin phân bổ biên lai đó để trả nợ Thấu chi hoặc Thẻ tín dụng (`POST /api/invoices/:id/allocate`), `payPersonalAssetInTrx` (`personalAssetService.js:575`) truyền `obligation = { type: ALLOCATION_TYPE.PERSONAL_DEBT, target: asset }` (không truyền `periodMonth`) vào `allocateReceiptInTrx` -> `coverReceiptObligation` (`receiptProfitService.js:63-84`):
   - `coverReceiptObligation` tính `month = periodMonth || receiptMonth(receipt)` (line 64). Vì `periodMonth` bị bỏ trống với `PERSONAL_DEBT`, kiểm tra `if (periodMonth && periodMonth !== receiptMonth(receipt) && receipt.shop_out_expense_id)` (`"Receipt and obligation must belong to the same month"`, lines 65-67) **không kích hoạt** cho `PERSONAL_DEBT` (chỉ áp dụng khi truyền `periodMonth`, tức các loại nghĩa vụ theo kỳ tháng như `FIXED_COST` / `INSTALLMENT`).
   - Tính phần nghĩa vụ tháng của `receiptMonth(receipt)` còn lại chưa được bù trừ trong `profit_obligation_snapshots`:
     $$\text{covered} = \min\Big(\text{allocation.amount},\ \max\big(0,\ \text{snapshot.amount} - \max(\text{used.total},\ \text{priorPayments.total})\big)\Big)$$
   - Cập nhật `payment_receipt_allocations.profit_covered_amount = covered` và `profit_snapshot_id = snapshot.id`.
3. Hàm `syncReceiptProfit` (`receiptProfitService.js:44-61`) trừ tổng `covered` ra khỏi bản ghi tạm `store_profit_expenses` (`shop_out_expense_id`), tránh việc trả nợ định kỳ bị tính trùng vào chi phí vận hành (vì nghĩa vụ nợ tháng `monthlyDebtBurden` đã nằm trong `breakEvenTarget`).

> **Hệ quả kế toán quan trọng:**
> - Nếu trả nợ từ TK Shop bằng **Luồng trực tiếp (1A/2A)**, không bao giờ phát sinh `store_profit_expenses`, nên `shopGrossProfit` không thay đổi (chỉ giảm `shopBalanceTotal` và `personalDebtPayableTotal`, và chốt `profit_obligation_snapshots` ảnh hưởng `breakEvenTarget`).
> - Nếu trả nợ qua **SePay Outbound + Phân bổ (1B/2B)** với số tiền **lớn hơn** mức `profit_obligation_snapshots.amount` của tháng (hoặc trả lần 2 sau khi đã dùng hết hạn mức nghĩa vụ tháng trong snapshot), phần tiền vượt chỉ có `profit_covered_amount = 0` và **sẽ nằm lại vĩnh viễn trong `store_profit_expenses` dưới dạng `monthly_expense`, làm giảm `shopGrossProfit` của Shop**.

---

### 4.3. Event Outbox (`system_automation.domain_event_store`) & Đồng bộ Thông báo

1. **Cơ chế lưu & phát Outbox (`backend/src/events/eventStoreService.js`):**
   - Mọi service gọi `publishEventInTrx(trx, ...)` (`eventStoreService.js:128-139`):
     - Chèn 1 dòng vào `system_automation.domain_event_store` với `status = 'PENDING'` (dữ liệu nhạy cảm như `account_number`, `password`, `token`, `sender`, `receiver` bị redact tự động qua `redact()` tại dòng 5-18).
     - Đăng ký `trx.afterCommit(() => dispatchStoredEvent(storedEvent))`: sau khi PostgreSQL commit thành công, `dispatchStoredEvent` (`eventStoreService.js:103-126`) khóa dòng bằng `.forUpdate().skipLocked()`, gọi `eventBus.emitAsync(eventName, payload)` và chuyển trạng thái sang `'PUBLISHED'`. Nếu lỗi, `replayPendingEvents` chạy lại mỗi 60 giây (`backend/src/events/index.js:10, 46`).

2. **Các Event phát ra trong luồng trả nợ & quy tắc chống phát trùng:**
   - **Khi có `creditAccount` (`CREDIT_CARD` hoặc `OVERDRAFT`):**
     - `creditLedgerService.insertLedgerInTrx` (`creditLedgerService.js:143-160`) phát `EVENTS.FINANCE_DEBT_LEDGER_MUTATED` (`aggregateType: "CREDIT_ACCOUNT"`, `action: "PAYMENT"`, `source: "CREDIT_LEDGER"`).
     - `personalAssetService.payPersonalAssetInTrx` (`personalAssetService.js:620-627`) **chỉ phát** `EVENTS.FINANCE_DEBT_LEDGER_MUTATED` (`aggregateType: "PERSONAL_DEBT"`, `source: "FINANCE_HUB"`) khi `!creditAccount` để tránh phát trùng 2 event cho 1 lần trả nợ.
   - **Khi phân bổ biên lai (`allocateReceiptInTrx`):**
     - `receiptAllocationService.js:65-78` phát `EVENTS.PAYMENT_RECEIPT_MUTATED` (`aggregateType: "PAYMENT_RECEIPT"`, `action: "ALLOCATE"`).
   - **Khi nhận Webhook / Biến động App / Binance:**
     - `webhookPaymentService.js:190-231`: phát `PAYMENT_RECEIPT_MUTATED` (`action: "WEBHOOK_RECEIVED"`) và `WEBHOOK_MONEY_OUT`.
     - `vpbankNotificationReceiptService.js:42-93`: phát `PAYMENT_RECEIPT_MUTATED` (`action: "VPBANK_NOTIFICATION_RECEIVED"`) và `WEBHOOK_MONEY_OUT`.
     - `vpbankAppNotificationService.js:325-341`: phát `FINANCIAL_ACCOUNT_MUTATED` (`action: "VPBANK_APP_SYNC"`).
     - `binanceDepositIngestionService.js:316-357`: phát `PAYMENT_RECEIPT_MUTATED` và `WEBHOOK_MONEY_OUT`.

3. **Subscribers & Thông báo Telegram (`telegramSubscriber.js`, `realtimeSubscriber.js`, `financeNotifier.js`):**
   - `realtimeSubscriber` (`backend/src/domains/realtime/subscribers/realtimeSubscriber.js:8-84`) lắng nghe toàn bộ các event trên (`FINANCE_DEBT_LEDGER_MUTATED`, `FINANCE_DEBT_PROFILE_MUTATED`, `FINANCIAL_ACCOUNT_MUTATED`, `PAYMENT_RECEIPT_MUTATED`, `WEBHOOK_MONEY_OUT`) và broadcast qua SSE xuống Admin UI.
   - `telegramSubscriber` (`backend/src/events/subscribers/telegramSubscriber.js:21-29`) lắng nghe `WEBHOOK_MONEY_IN` và `WEBHOOK_MONEY_OUT` -> gọi `financeNotifier.notifyWebhookTransfer`:
     - Với SePay Outbound chưa khớp NCC: gửi thông báo tăng `operationalExpensesDelta`, giảm `profitDelta`, giảm `bankBalanceDelta`, tăng `unlistedAmountDelta`/`unlistedCountDelta` (`webhookOutboundReceiptService.js:89-96`).
     - Với `allocateReceiptInTrx`: gọi `scheduleMonthlyFinanceDeltaInTrx(trx, { unlistedAmountDelta: -allocAmount, unlistedCountDelta: newUnallocated <= 0 ? -1 : 0, forceNotify: true })` (`receiptAllocationService.js:58-63`), gộp thông báo Telegram ở `trx.afterCommit`.
     - **Lưu ý đối với `debitFinancialAccount` (`walletService.js:901-907`):** Hàm này **chỉ** gọi `scheduleMonthlyFinanceDeltaInTrx` (`personalAssetsDelta: -numAmount`) khi `lockedAccount.account_type === "bank" && lockedAccount.account_scope === "PERSONAL"`. Khi trả nợ trực tiếp từ tài khoản `SHOP` qua `payPersonalAssetInTrx` (Luồng 1A/2A), hệ thống **không** bắn thông báo Telegram `bankBalanceDelta` (khác với khi trả qua SePay Outbound Webhook hoặc `storeProfitExpenseService`).

---

## 5. Lỗi/Rủi Ro Hiện Hữu, Điểm Neo (Anchor Points) & Lộ Trình Kỹ Thuật Mở Rộng

### 5.1. Danh sách lỗi và rủi ro kỹ thuật đã xác minh

1. **Rủi ro Fallback ngầm tại `resolveFinancialAccount` (`backend/src/domains/wallets/services/walletService.js:614-696`):**
   - Khi truyền `accountId` không tồn tại (hoặc `is_deleted = true`), hàm không ném lỗi mà tiếp tục chạy xuống Fallback 1/2/3 (lines 680-695) và trả về tài khoản mặc định (`is_default = true`) hoặc tài khoản active bất kỳ để trừ tiền.
   - Rủi ro cực cao nếu mở rộng chuyển tiền hoặc client truyền nhầm `personal_debts.id` / `credit_accounts.id` vào `financialAccountId`.

2. **Lỗi `ReferenceError: creditFinancialAccount is not defined` (`backend/src/domains/finance/services/personalAssetService.js:4, 649`):**
   - Trong `borrowPersonalAssetInTrx` (dòng 649), nhánh `else if (financialAccountId && !isDirect)` gọi `await creditFinancialAccount(trx, ...)` để cộng tiền vào TK thanh khoản khi vay/rút thêm nợ. Tuy nhiên dòng 4 của file chỉ import `{ debitFinancialAccount }`. Mọi yêu cầu `/api/finance/personal-assets/:id/borrow` có truyền `financialAccountId` (không `directExpense`) đều sẽ lỗi runtime `ReferenceError` và rollback transaction.

3. **Thiếu kiểm tra `account_scope` trong `payPersonalAssetInTrx` (`personalAssetService.js:496-588`):**
   - `payPersonalAssetInTrx` chấp nhận mọi `financialAccountId` tồn tại trong `financial_accounts` (cả `SHOP` bank, `SHOP` usdt, lẫn `PERSONAL` bank), không có guard hoặc chính sách phân tách nguồn Shop vs Cá nhân. Đáng chú ý, nếu trả nợ bằng ví USDT (`account_type = 'usdt'`), `payPersonalAssetInTrx` sẽ trừ trực tiếp số `amount` (VND) lên cột `balance` đang lưu theo đơn vị **USDT** vì không có bước quy đổi tỷ giá!

4. **Bất đồng bộ thời điểm số dư với tài khoản VPBank (`usesVpbankNotificationBalance`, `walletService.js:843-845`):**
   - Khi trả nợ trực tiếp bằng TK Shop VPBank, `debitFinancialAccount` trả về `{ awaitingBankNotification: true }` mà không trừ `balance` và không ghi `financial_account_ledger`, trong khi `credit_account_ledger` và `personal_debts.amount` lại bị trừ ngay lập tức. Nếu thông báo VPBank App không về hoặc về muộn (hoặc về qua `recordVpbankNotificationReceiptInTrx` dưới dạng biên lai `UNALLOCATED` mới), số dư TK Shop trên hệ thống và trạng thái biên lai dễ bị lệch/trùng nếu Admin phân bổ tiếp biên lai đó.

5. **Độ vênh giữa Email/App Ingestion thẻ tín dụng và `financial_accounts` (`vpbankCreditProvider.js:29-93`, `vpbankEmailIngestionService.js:268-326, 506-524`):**
   - Email `CARD_PAYMENT` của thẻ tín dụng VPBank bị `recordVpbankCreditEmail` chặn trước (chỉ ghi `email_ingestion_receipts` và observation hạn mức khả dụng). Ngay cả trường hợp không bị chặn (fallthrough tới `recordPaymentInTrx` ở dòng 508), hoặc khi gọi thẳng `POST /api/finance/credit-accounts/:id/payments`, hệ thống chỉ giảm nợ trên `credit_account_ledger`/`personal_debts` mà không gắn được với lệnh chi từ TK Shop / Thấu chi và không tạo `debt_payment_logs`.

6. **Thiếu kiểm tra hạn mức thấu chi & Tác động `profit_obligation_snapshots` khi đảo nợ:**
   - `creditLedgerService.recordPrincipalInTrx` (`creditLedgerService.js:235-257`) chưa kiểm tra `balances.principal + amount <= personal_debts.debt_initial_limit` khi ghi `OVERDRAFT_DRAW`.
   - Khi triển khai Cặp 3/4 (rút thấu chi A để trả thấu chi B hoặc thẻ tín dụng C), tổng nợ thực tế không giảm (chỉ chuyển dịch chủ nợ/hạn mức). Nếu tiếp tục gọi `snapshotObligation` và chèn `debt_payment_logs` (`target_type = 'PERSONAL_DEBT'`) như luồng trả nợ từ TK Shop, các chỉ số `paidMonthlyObligationsTotal` và `monthlyDebtBurden` trong `getFinanceSummary` sẽ bị sai lệch bản chất (hiểu nhầm là đã dùng tiền mặt trả bớt nghĩa vụ tháng).

7. **Bất nhất quán biên lai thủ công, lệch múi giờ ngày trả nợ & lỗi runtime ở API rút tiền ví:**
   - **Tạo biên lai chi thủ công (`invoiceService.createInvoice`, `invoiceService.js:424-466`):** Khi tạo biên lai `transfer_type = "out"` kèm `financial_account_id`, hàm không kiểm tra số dư âm, ghi `financial_account_ledger` với `amount: -numAmount` và `receipt_id = NULL` (`entry_type = "EXPENSE"`, `reference_type = "PAYMENT_RECEIPT"`), đồng thời **không lưu `financial_account_id` vào `billing.payment_receipt`** (`payment_receipt.financial_account_id = NULL`). Do đó, khi phân bổ biên lai này vào `PERSONAL_DEBT`, `debt_payment_logs.financial_account_id` sẽ bị ghi là `NULL`.
   - **Lệch múi giờ giữa `snapshotObligation` và `debt_payment_logs.payment_date` (`personalAssetService.js:579` vs `615`):** Trong `payPersonalAssetInTrx` với `financialAccountId`, `snapshotObligation` xác định tháng qua `receiptMonth({ payment_date: new Date() })` theo múi giờ `Asia/Ho_Chi_Minh`, trong khi `debt_payment_logs.payment_date` mặc định lấy chuỗi ngày UTC (`new Date(...).toISOString().slice(0, 10)`). Trong khung giờ `00:00–06:59` VN ngày mùng 1 đầu tháng (`17:00–23:59` UTC ngày cuối tháng trước), `snapshotObligation` ghi nhận cho tháng mới nhưng `payment_date` lại ghi ngày của tháng cũ.
   - **Hàm rút tiền ví (`walletService.recordBankWithdrawal`, `walletService.js:356-364` & `recordUsdtWithdrawal`, `walletService.js:531-550`) đang lỗi runtime:** Cả hai hàm đều insert các cột không tồn tại trong `finance.financial_account_ledger` (`signed_amount`, `source_kind`, `note` thay vì `amount`, `reference_type`, `description`), và `recordUsdtWithdrawal` còn tham chiếu biến `account` chưa khai báo tại dòng 549 (`ReferenceError`). Vì vậy, các endpoint rút tiền ví này không thể dùng làm primitive thanh toán/chuyển tiền nếu chưa được sửa lại.

---

### 5.2. Điểm neo (Anchor Points) & Lộ trình kỹ thuật khi chỉnh sửa / mở rộng tính năng

#### Bản đồ Anchor Points

| Mục tiêu thay đổi / mở rộng | File & Symbol neo cần chỉnh sửa | Ghi chú tích hợp |
|---|---|---|
| Chặn fallback ngầm & kiểm tra trạng thái khi định danh TK nguồn | `backend/src/domains/wallets/services/walletService.js` (`resolveFinancialAccount`, `debitFinancialAccount`) | Thêm cờ `strictAccountId = true` (ném lỗi ngay ở lines 622-627 khi `accountId` không tồn tại hoặc `is_active = false`, không rơi xuống Fallbacks 1/2/3 vốn không lọc `account_type`/`account_scope`), áp dụng bắt buộc cho các lệnh chi/trả nợ có chỉ định ID. |
| Sửa lỗi `borrowPersonalAssetInTrx` dùng `financialAccountId` | `backend/src/domains/finance/services/personalAssetService.js` (line 4 & line 649) | Import thêm `creditFinancialAccount` từ `@/domains/wallets/services/walletService` và kiểm tra đơn vị tiền tệ (`account_type !== 'usdt'` hoặc quy đổi tỷ giá). |
| Ràng buộc `account_scope` / `account_type` khi trả nợ từ TK Shop | `backend/src/domains/finance/services/personalAssetService.js` (`payPersonalAssetInTrx`, lines 579-587) | Kiểm tra tường minh `account_type = 'bank'` (hoặc xử lý quy đổi nếu hỗ trợ USDT), kiểm tra `account_scope`, và xử lý trạng thái chờ đối soát nếu `awaitingBankNotification === true`. |
| Mở endpoint & service chuyển tiền hỗ trợ Cặp 3 & Cặp 4 (`Overdraft -> Overdraft / Credit Card`) | - `backend/src/domains/finance/routes/financeHubRoutes.js`<br>- `backend/src/domains/finance/controllers/financeHubController.js`<br>- `backend/src/domains/finance/services/personalAssetService.js` (hoặc service mới `debtTransferService.js`)<br>- `backend/src/domains/finance/credit/creditLedgerService.js` | Thiết kế thao tác hợp nhất (xem lộ trình bên dưới). |
| Lưu vết nguồn là Thấu chi trong nhật ký trả nợ & sổ cái | - `backend/src/db/tables.js` (`COLS.DEBT_PAYMENT_LOGS`)<br>- Migration mới cho `finance.debt_payment_logs`<br>- `backend/src/events/eventTypes.js` | Cân nhắc thêm `source_debt_id` / `transfer_group_id` trên `debt_payment_logs` (hoặc bảng liên kết giao dịch chuyển nợ nội bộ) và kiểm tra tác động lên `getDebtPaymentLogs` / `getFinanceSummary`. |

#### Lộ trình kỹ thuật khuyến nghị để triển khai an toàn Cặp 3 & Cặp 4 (và chuẩn hóa Cặp 1 & Cặp 2)

1. **Bước 1 — Gia cố an toàn nền tảng (Pre-requisite Hardening):**
   - Thêm tham số `strictAccountId` trong `resolveFinancialAccount` (`walletService.js`) và bật `strictAccountId: true` tại `debitFinancialAccount` / `creditFinancialAccount` khi gọi từ nghiệp vụ có truyền `accountId` tường minh.
   - Bổ sung import `creditFinancialAccount` trong `personalAssetService.js` để sửa lỗi `ReferenceError` tại dòng 649.
   - Bổ sung kiểm tra `account_type === 'bank'` (hoặc quy đổi tỷ giá rõ ràng) trong `payPersonalAssetInTrx` để chặn trừ nhầm số VND trực tiếp vào số dư ví USDT.

2. **Bước 2 — Thiết kế hợp đồng chuyển tiền hợp nhất (Unified Transfer Service):**
   - Tạo endpoint mới (ví dụ `POST /api/finance/transfers` hoặc `POST /api/finance/personal-assets/:id/pay` mở rộng với `sourceType: 'FINANCIAL_ACCOUNT' | 'PERSONAL_DEBT'`, `sourceId`) gọi vào một hàm giao dịch thống nhất (ví dụ `executeDebtOrCreditTransferInTrx`) chạy bên trong `withTransaction`.
   - **Kiểm tra hợp lệ (Validation):**
     - Nguồn hợp lệ: `FINANCIAL_ACCOUNT` (`account_type = 'bank'`, hoạt động, chưa xóa) hoặc `PERSONAL_DEBT` có `debt_kind = 'OVERDRAFT'` và đã kích hoạt `credit_accounts` (`product_kind = 'OVERDRAFT'`, `status = 'ACTIVE'`). Không cho phép chuyển từ `CREDIT_CARD` nếu nghiệp vụ chưa hỗ trợ rút tiền mặt thẻ, và **chặn `sourceId === destinationDebtId`**.
     - Đích hợp lệ: `PERSONAL_DEBT` với `debt_kind IN ('OVERDRAFT', 'CREDIT_CARD')` (hoặc `PERSONAL_EXTERNAL`).
     - Kiểm tra số tiền `amount > 0`, không vượt dư nợ đích (`currentAmount` / `allocatableLines`), và nếu nguồn là `OVERDRAFT` thì kiểm tra không vượt hạn mức khả dụng (`debt_initial_limit - currentSourceDebt >= amount`) khi `debt_initial_limit > 0`.

3. **Bước 3 — Chiến lược khóa `FOR UPDATE` chống Deadlock tuyệt đối:**
   - Khi cả nguồn và đích đều thuộc `personal_debts` / `credit_accounts` (Cặp 3 & Cặp 4): **luôn sắp xếp `[firstId, secondId] = [Math.min(sourceDebtId, destDebtId), Math.max(sourceDebtId, destDebtId)]`** và khóa tuần tự trên `personal_debts`, rồi theo cùng thứ tự ID khóa trên `credit_accounts`.
   - Khi nguồn là `financial_accounts` và đích là `personal_debts`: giữ thứ tự cố định khóa `personal_debts` -> `credit_accounts` -> `financial_accounts` (hoặc thống nhất thứ tự toàn hệ thống) để không tạo chu trình chờ khóa.

4. **Bước 4 — Ghi bút toán kép nguyên tử & Đối soát P&L / Outbox:**
   - Trong cùng 1 `trx`:
     - **Chân nguồn (`OVERDRAFT`):** gọi `creditLedgerService.recordPrincipalInTrx(trx, sourceCreditAccount.id, { amount, eventType: "OVERDRAFT_DRAW", effectiveAt, idempotencyKey: "transfer-out:" + transferKey, sourceReference: "transfer:" + transferKey, metadata: { transferToDebtId, transferToCreditAccountId } })`.
     - **Chân đích (`OVERDRAFT` hoặc `CREDIT_CARD`):** gọi `creditLedgerService.recordPaymentInTrx(trx, destCreditAccount.id, { amount, effectiveAt, idempotencyKey: "transfer-in:" + transferKey, sourceReference: "transfer:" + transferKey, note })` (nếu `unallocatedAmount > 0` thì throw để rollback cả chân nguồn!).
   - **Tách bạch P&L & Nghĩa vụ tháng:** Không tạo `store_profit_expenses` cho giao dịch đảo nợ Cặp 3/4, và cân nhắc gắn `target_type` riêng (ví dụ `DEBT_REFINANCE` / `INTERNAL_DEBT_TRANSFER`) hoặc lọc loại trừ khi tính `paidMonthlyObligationsTotal` trong `financeHubService.getFinanceSummary` (`financeHubService.js:601-606`) để phản ánh đúng dòng tiền thực.
   - **Domain Events:** Mỗi chân `credit_account_ledger` tự phát `FINANCE_DEBT_LEDGER_MUTATED` qua `insertLedgerInTrx` kèm `correlationId` / `metadata` chung của giao dịch chuyển tiền để `realtimeSubscriber` và audit log truy vết được hai chiều.
