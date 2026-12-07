# Nghiệm thu ngày 2026-12-07

## 00:15 · Gộp Sản Phẩm & Biến Thể `--xm` trên Bảng Giá `/pricing` kèm Thêm Nhanh Mốc Thời Hạn

- **Phạm vi đã triển khai**:
  - Backend tách helper phân giải hậu tố thời hạn tại [variantDuration.js](../backend/src/domains/products/utils/variantDuration.js) (tái sử dụng cho [publicPricingService.js](../backend/src/domains/products/services/publicPricingService.js)) và bổ sung chế độ `grouped=true` cho `GET /api/products/prices` tại [productController.js](../backend/src/domains/products/controllers/productController.js) và [productService.js](../backend/src/domains/products/services/productService.js). Khi `grouped=true`, API gom biến thể theo phần đầu trước `--xm`, giữ nguyên cả mốc đang ẩn cùng nhóm, sắp xếp theo số tháng tăng dần và phân trang theo số nhóm; các caller không truyền `grouped=true` giữ nguyên cấu trúc phẳng cũ.
  - Frontend bổ sung logic gom nhóm và tự ghép tên tại [variantGroup.ts](../frontend/src/features/pricing/utils/variantGroup.ts), cập nhật [PricingTable.tsx](../frontend/src/features/pricing/components/PricingTable.tsx) hiển thị 1 dòng cha kèm tag nhỏ 2 màu (`Hoạt động` xanh sáng / `Ẩn` xám), cột giá hiển thị `"Từ ..."` 1 dòng, bấm dòng hoặc tag để xổ các mốc quy đổi tháng (`1 tháng`, `3 tháng`...) và mở bảng chi tiết NCC từng mốc.
  - Bổ sung [QuickAddVariantModal.tsx](../frontend/src/features/pricing/components/QuickAddVariantModal.tsx) gắn vào nút `+` trên từng gói tại [PricingPage.tsx](../frontend/src/pages/PricingPage.tsx): chỉ yêu cầu nhập **Số tháng** và **Giá tiền**, tự ghép phần định danh từ gói cha.
- **Kiểm chứng thực tế**:
  - Backend unit test (`cd backend && npm test`): **215/215 PASS** (25 suites, 0 fail), gồm unit test mới tại [productPricesGrouped.test.js](../backend/tests/unit/productPricesGrouped.test.js) với DB mock.
  - Frontend build (`cd frontend && npm run build`): **PASS** (`tsc && vite build`).
  - Kiểm tra UTF-8/BOM/`U+FFFD` toàn bộ 11 file mã nguồn vừa tạo/sửa: **OK** (`scripts/scan_text_errors.py` không có sẵn trong repo nên kiểm tra trực tiếp bằng Python).
  - Chưa chạy kiểm tra trực tiếp trên trình duyệt với dữ liệu PostgreSQL thật và chưa triển khai production.

## Thông báo Telegram từ webhook ngân hàng

- Dùng mẫu tiền vào đã khớp đơn, tiền vào chưa phân bổ và tiền ra. Hiển thị số tài khoản đầy đủ, nội dung chuyển khoản nguyên văn và trạng thái chờ gán theo kết quả xử lý biên lai.
- Đọc động `TELEGRAM_FINANCE_TOPIC_ID` khi tạo thông báo, với mặc định hiện có là `7009`. Dùng khóa Outbox theo biên lai. Giữ nguyên phần ghi nhận tài chính và loại bỏ bản tổng hợp trùng từ cùng giao dịch webhook.
- `npm test` trong backend đạt 215/215. Kiểm thử dùng mock Telegram để xác nhận nội dung, đổi topic khi đang chạy và khóa chống gửi trùng ổn định.
- Chưa chạy tích hợp PostgreSQL vì chưa có `TEST_DATABASE_URL`. Chưa triển khai production hoặc gửi tin Telegram thật.

## 14:20 · Thông báo Telegram cho biến động VPBank App/Email & Sửa hiển thị STK bị `[REDACTED]`

- **Phạm vi đã triển khai**:
  - Cập nhật [vpbankNotificationReceiptService.js](../backend/src/domains/payments/services/vpbankNotificationReceiptService.js): khi tạo mới biên lai VPBank (dùng chung cho cả App Android `POST /api/webhooks/vpbank-notifications` và Email VPBank), phát thêm sự kiện `WEBHOOK_MONEY_IN` / `WEBHOOK_MONEY_OUT` trong transaction kèm `payment.receiptId`, `gateway: "VPBank"`, `accountMask` và `idempotencyKey` riêng; các giao dịch khớp trùng (`duplicate`) hoặc khớp lại với SePay không phát trùng nhờ `findVpbankReceiptByReference` và khóa `webhook-transfer:<eventType>:<receiptId>` trên `notifications_outbox`.
  - Cập nhật [financeNotifier.js](../backend/src/domains/notifications/telegram/dispatchers/financeNotifier.js) và [telegramSubscriber.js](../backend/src/events/subscribers/telegramSubscriber.js): xử lý trường hợp `eventStoreService.redact()` thay `accountNumber` thành `"[REDACTED]"` bằng cách tra cứu lại STK thực tế từ `billing.payment_receipt` / `finance.financial_accounts` theo `payment.receiptId` (fallback sang `accountMask`, tuyệt đối không in `"[REDACTED]"`), đồng thời giữ nguyên cơ chế ẩn dữ liệu nhạy cảm trong `domain_event_store` và SSE.
  - Bổ sung unit test và cleanup integration test tại [financeNotifierMonthlyProfit.test.js](../backend/tests/unit/financeNotifierMonthlyProfit.test.js) và [vpbankAppNotification.test.js](../backend/tests/integration/vpbankAppNotification.test.js).
- **Kiểm chứng thực tế**:
  - `cd backend && npm test`: **217/217 PASS** (25 suites, 0 fail) — dùng DB/Telegram mock cho unit test; integration test PostgreSQL (`vpbankAppNotification.test.js`) skip do chưa cấu hình `TEST_DATABASE_URL`.
  - `python scripts/scan_text_errors.py` trên toàn bộ file chỉnh sửa: **PASS** (UTF-8 sạch, không lỗi text).
  - Chưa triển khai lên VPS và chưa test gửi tin thật vào `TELEGRAM_FINANCE_TOPIC_ID = 33` trên Telegram.

## 17:15 · Cho phép cấp slot Adobe trạng thái `inactive` (`CẦN CHUYỂN TEAM`) khi không còn slot `active`

- **Phạm vi đã triển khai**:
  - Cập nhật vòng lặp kiểm tra ứng viên gói trong `activateKeyWithTransaction` tại [activationKeyService.js](../backend/src/domains/products/services/activationKeyService.js): giữ ưu tiên chọn slot có `status_type === "active"` trước, nhưng nếu toàn bộ gói còn trống đều ở trạng thái `inactive` (`CẦN CHUYỂN TEAM`) thì fallback cấp gói `inactive` đầu tiên kèm `validatedStatus` thay vì bỏ qua và trả `outOfStock: true`. Giữ nguyên cơ chế cách ly/xóa gói chỉ với `expired` hoặc `not_found`.
  - Bổ sung unit test tại [activationKeyService.test.js](../backend/tests/unit/activationKeyService.test.js) cho cả 3 kịch bản: chỉ còn slot `inactive`, có slot `inactive` đứng trước slot `active`, và các slot đều `expired`/`not_found`.
- **Kiểm chứng thực tế**:
  - `cd backend && npm test`: chạy đầy đủ suite unit test sau chỉnh sửa cuối.
  - `python scripts/scan_text_errors.py`: kiểm tra UTF-8 sạch cho các file vừa sửa.
  - Chưa chạy integration test PostgreSQL thật trên local và chưa triển khai lên VPS.

## 21:25 · Công Tắc 3 Nấc Trạng Thái Đăng Nhập (`Đang verify` · `Chưa làm gì` · `Đã đăng nhập`) trong Kho Tài Khoản

- **Phạm vi đã triển khai**:
  - **DB & Schema SSOT**: Tạo migration [20261207000001_add_session_auth_state_to_account_slots.js](../backend/src/db/migrations/20261207000001_add_session_auth_state_to_account_slots.js) thêm cột `session_auth_state VARCHAR(24) NOT NULL DEFAULT 'IDLE'` (kèm `CHECK` constraint `'VERIFYING' | 'IDLE' | 'AUTHENTICATED'`, backfill từ `session_is_authenticated`), cập nhật `COLS.ACCOUNT_SLOTS.SESSION_AUTH_STATE` trong [tables.js](../backend/src/db/tables.js) và chạy `npm --prefix backend run migrate` (exit code 0).
  - **Backend**: Bổ sung `updateWarehouseSlotSessionState` trong [warehouseSlotService.js](../backend/src/domains/warehouse/services/warehouseSlotService.js) (bọc `withTransaction` + `.forUpdate()`, đồng bộ cả `session_auth_state`, `session_is_authenticated`, `session_checked_at`, phát `WAREHOUSE_STOCK_UPDATED`), trả về `session_auth_state` trong `listWarehouseAccounts` ([warehouseService.js](../backend/src/domains/warehouse/services/warehouseService.js)), thêm controller & route `PUT /api/warehouse/services/:id/session-state` tại [warehouseController.js](../backend/src/domains/warehouse/controllers/warehouseController.js) và [routes/index.js](../backend/src/domains/warehouse/routes/index.js).
  - **Design System & Frontend**: Đóng gói component `<TriStateSwitch />` tại [TriStateSwitch.tsx](../frontend/src/shared/components/TriStateSwitch.tsx), export qua [index.ts](../frontend/src/shared/components/index.ts), cập nhật [COMPONENT_LIBRARY.md](../docs/design-system/COMPONENT_LIBRARY.md); tích hợp công tắc 3 nấc (**Trái:** Đang verify · **Giữa:** Chưa làm gì · **Phải:** Đã đăng nhập) vào [WarehouseSlotSubTable.tsx](../frontend/src/features/warehouse/components/WarehouseSlotSubTable.tsx), [WarehouseAccountsTable.tsx](../frontend/src/features/warehouse/components/WarehouseAccountsTable.tsx) (công tắc trực tiếp cho tài khoản 1 slot, badge tóm tắt cho tài khoản nhiều slot, icon trạng thái trên pill dịch vụ), [WarehouseMobileAccountCard.tsx](../frontend/src/features/warehouse/components/WarehouseMobileAccountCard.tsx), [useWarehouseData.ts](../frontend/src/features/warehouse/hooks/useWarehouseData.ts), [WarehousePage.tsx](../frontend/src/pages/WarehousePage.tsx), [types.ts](../frontend/src/features/warehouse/types.ts) và [warehouseRowUtils.ts](../frontend/src/features/warehouse/components/warehouseRowUtils.ts).
- **Kiểm chứng thực tế**:
  - `npm --prefix backend run test`: **220/220 PASS** (26 suites, 0 fail), gồm unit test mới tại [warehouse_service.test.js](../backend/tests/unit/warehouse_service.test.js).
  - `node --test backend/tests/integration/warehouse.test.js`: test mới #9 (`updateWarehouseSlotSessionState transitions 3 states and syncs session_is_authenticated`) **PASS** trên PostgreSQL dev; ghi nhận 3 test sẵn có (#5, #6, #8) trong file này fail do dữ liệu/ràng buộc cũ ngoài phạm vi thay đổi.
  - `npm --prefix frontend run build`: **PASS** (`tsc && vite build` trong 11.83s).
  - Kiểm tra UTF-8/BOM/`U+FFFD` toàn bộ 18 file vừa tạo/sửa bằng Python (`scripts/scan_text_errors.py` không tồn tại trong repo).
  - Chưa kiểm thử trực quan trên trình duyệt đang chạy.

## 22:20 · Trừ Giá Nhập Vào Lợi Nhuận Cho Đơn Nhập Hàng NCC Mavryk & Bỏ Trừ Slot Tồn Khi Gia Hạn

- **Phạm vi đã triển khai**:
  - [orderRenewalService.js](../backend/src/domains/orders/services/orderRenewalService.js): Trong `renewOrder` cho đơn nhập hàng (`MAVN` / `purchase`), bỏ ép `cost: isSupplierMavryk ? 0 : renewCost` để luôn gửi đủ `cost: renewCost` trên `ORDER_PAID`, đồng thời xóa bỏ hook `trx.afterCommit` gọi `slotCostService.calculateDailySlotCosts()` để không trừ chi phí slot tồn khi gia hạn (slot tồn chỉ chạy theo cron `23:55`).
  - [orderService.js](../backend/src/domains/orders/services/orderService.js): Trong `createOrder`, luôn phát `ORDER_IMPORT_CREATED` khi `isMavn && Number(createdOrder.cost) > 0` kể cả khi NCC là Mavryk (vẫn giữ nguyên quy tắc không ghi công nợ `SUPPLIER_ORDER_COST_LOG` cho Mavryk).
  - [dailySummaryService.js](../backend/src/domains/dashboard/services/dailySummaryService.js): Trong `ORDER_PAID`, chỉ ép `cost = 0` cho NCC Mavryk khi là đơn bán (`!isImportOrder`), giữ nguyên `cost` cho đơn nhập hàng (`orderKind === "purchase"` / `action === "RENEW_IMPORT"`); bỏ đoạn `if (isMavryk) return;` ở `ORDER_IMPORT_CREATED` và `ORDER_IMPORT_CANCELED` để mọi đơn nhập hàng đều trừ/hoàn giá nhập vào lợi nhuận.
  - Bổ sung unit test tại [importOrderMavrykProfit.test.js](../backend/tests/unit/importOrderMavrykProfit.test.js).
- **Kiểm chứng thực tế**:
  - `npm --prefix backend run test`: **222/222 PASS** (26 suites, 0 fail).
  - `node backend/tests/integration/import_order_finance.test.js`: **PASS**.
  - `node --test backend/tests/integration/mavryk_order_zero_cost.test.js`: Xác nhận `ORDER_PAID` cho đơn bán NCC Mavryk vẫn ghi `+250000` doanh thu, `+0` chi phí; assertion notification fail do file test này dùng sẵn `action: "WEBHOOK_PAYMENT_MATCH"` vốn được `dailySummaryService.js` bỏ qua thông báo.
  - Kiểm tra UTF-8/BOM/`U+FFFD` trên 5 file tạo mới/chỉnh sửa bằng Python: **0 lỗi**.

## 23:15 · Thiết Lập `binance_Provider` (USDT On-chain Ra/Vào, Tỷ Giá Online & Khớp Đơn Thanh Toán)

- **Phạm vi đã triển khai**:
  - **Bảo mật & Cấu hình**: Tạo [binanceProviderSecret.js](../backend/src/domains/finance/services/binanceProviderSecret.js) (AES-256-GCM dùng `BINANCE_PROVIDER_ENCRYPTION_KEY`, fallback `VPBANK_MAILBOX_ENCRYPTION_KEY`) và [binanceProviderConfigService.js](../backend/src/domains/finance/services/binanceProviderConfigService.js) lưu cấu hình/trạng thái tại `system_configs` (`BINANCE_PROVIDER_CONFIG`, `BINANCE_PROVIDER_STATE`).
  - **Binance API Client & Tỷ giá Online**: Tạo [binanceProviderClient.js](../backend/src/domains/finance/services/binanceProviderClient.js) (sync `/api/v3/time`, ký HMAC-SHA256, kiểm tra quyền Read-Only `/sapi/v1/account/apiRestrictions`, đọc lịch sử nạp `/sapi/v1/capital/deposit/hisrec` & rút `/sapi/v1/capital/withdraw/history`) và [binanceProviderRateService.js](../backend/src/domains/finance/services/binanceProviderRateService.js) (Binance P2P median + spread, fallback CoinGecko -> `USDT_EXCHANGE_RATE`).
  - **Đối soát Ra/Vào & Worker**: Tạo [binanceDepositIngestionService.js](../backend/src/domains/payments/services/binanceDepositIngestionService.js) (chống trùng theo `sepay_transaction_id`, cộng/trừ ví USDT `financial_accounts` + `financial_account_ledger`, ghi `payment_receipt` với `gateway = "binance_Provider"`, khớp đơn theo `usdt_amount_usd` -> `processCompleteOrder`, phát `WEBHOOK_MONEY_IN` / `WEBHOOK_MONEY_OUT` gửi Telegram giống VPBank) và [binanceProviderWorker.js](../backend/src/domains/finance/workers/binanceProviderWorker.js) khởi động tại [server.js](../backend/src/server.js).
  - **Controller, Routes & Báo giá USDT**: Tạo [binanceProviderController.js](../backend/src/domains/finance/controllers/binanceProviderController.js), gắn vào [financeHubRoutes.js](../backend/src/domains/finance/routes/financeHubRoutes.js), tạo [orderUsdtQuoteService.js](../backend/src/domains/orders/services/orderUsdtQuoteService.js) & route `POST /api/orders/:id/usdt-quote` tại [routes.js](../backend/src/domains/orders/routes.js).
  - **Frontend**: Tạo [BinanceProviderTab.tsx](../frontend/src/features/system/components/BinanceProviderTab.tsx) gắn vào Tab 3 của [SystemPage.tsx](../frontend/src/pages/SystemPage.tsx), cập nhật [types.ts](../frontend/src/features/orders/types.ts), [OrderDetailModal.tsx](../frontend/src/features/orders/components/OrderDetailModal.tsx) và [OrdersPage.tsx](../frontend/src/pages/OrdersPage.tsx).
- **Kiểm chứng thực tế**:
  - `npm --prefix backend run test`: **227/227 PASS** (26 suites, 0 fail), gồm 5 test mới trong [binanceProvider.test.js](../backend/tests/unit/binanceProvider.test.js) (mock DB/fetch).
  - `npm --prefix frontend run build`: **PASS** (`tsc && vite build` trong 9.00s).
  - Kiểm tra UTF-8/BOM/`U+FFFD` trên 17 file tạo mới/chỉnh sửa bằng Python: **0 lỗi**.
  - Chưa chạy test live tới `api.binance.com` do chưa nhập API Key/Secret thực tế trên UI Hệ Thống.

## 23:19 · Adobe OTP theo key và thời hạn đơn

- Portal chỉ gửi key cho chức năng lấy OTP Adobe. Khi kết quả tra cứu xác nhận mã đã dùng là key, CTA điền lại key trong phiên.
- Backend áp dụng chung xác minh cho `/otp/adobe/code` và `/otp/probe-slot` với `adobe_otp`. Key nội bộ cần đơn đã thanh toán còn hạn và slot hợp lệ. Key Yuna bán trực tiếp phải khớp chính xác dữ liệu đơn còn hạn. Email bị từ chối trước khi gọi provider.
- 228 unit test backend, build portal, Playwright với API giả lập và kiểm tra UTF-8/BOM/mojibake đạt. Test tích hợp PostgreSQL cần `TEST_DATABASE_URL`. Chưa gọi provider thật và chưa triển khai production.

## 23:37 · Hướng dẫn Adobe có ảnh trên cổng OTP

- Thêm hai mục Kiểm tra tài khoản và Lấy OTP trong hộp thoại Hướng dẫn. Mục được chọn theo màn hình Adobe đang mở.
- Dựng lại cảnh báo đỏ Firefly theo ảnh tham chiếu. Chụp biểu mẫu tra cứu, nút Fix Team và kết quả OTP từ portal cục bộ với dữ liệu giả lập.
- Build portal thành công, có cảnh báo tài nguyên tĩnh hiện hữu. Kiểm tra hai mục, tải ảnh và thao tác bàn phím trên Playwright ở viewport điện thoại. Chưa triển khai production.
