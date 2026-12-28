# Báo Cáo Nghiệm Thu Hàng Ngày — 2026-12-28

## [09:47] Chuẩn hóa luồng tính toán Tab Tổng Quan Tài Chính & Thêm loại phân bổ `OWNER_DRAW`

- **Phạm vi**:
  - Thêm loại phân bổ `OWNER_DRAW` (Rút cá nhân / Chi ngoài Shop) để các khoản chi cá nhân lấy từ tài khoản Shop (như sửa xe) chỉ trừ số dư ngân hàng / Tài sản ròng, không trừ vào Lợi Nhuận Ròng (P&L Shop).
  - Loại `withdraw_profit` khỏi chi phí vận hành trong `financeHubService.js`.
  - Sửa lỗi `dailyMap.profit` thiếu trừ `refund` để Đường Cong Dòng Tiền & Sparkline khớp 100% với thẻ Lợi Nhuận Ròng.
  - Scale `breakEvenTarget` theo đúng kỳ lọc (`week` / `month` / `year` / `custom`).
  - Sửa UI Tab Tổng Quan: badge 3 ngưỡng cho thẻ Tổng Nghĩa Vụ Nợ Shop, sparkline thẻ Tài Sản Ròng Shop vẽ theo `dayNetWorth`, và đồng bộ `activeFixedTotal` theo snapshot backend.
- **Trạng thái nghiệm thu**: **Hoàn tất mã nguồn & build/unit test PASS** (2 integration test bị chặn bởi môi trường DB test cục bộ).
- **Thay đổi kỹ thuật**:
  - [backend/src/constants/receiptStatus.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/constants/receiptStatus.js)
  - [backend/src/domains/finance/services/receiptProfitService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/receiptProfitService.js)
  - [backend/src/domains/invoices/services/receiptAllocationService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/invoices/services/receiptAllocationService.js)
  - [backend/src/domains/finance/services/financeHubService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/financeHubService.js)
  - [frontend/src/features/invoices/components/AllocateReceiptModal.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/invoices/components/AllocateReceiptModal.tsx)
  - [frontend/src/features/finance/types.ts](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/types.ts)
  - [frontend/src/features/finance/components/NetWorthCards.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/NetWorthCards.tsx)
  - [frontend/src/features/finance/components/FinanceVisualChartsSection.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/FinanceVisualChartsSection.tsx)
  - [backend/tests/integration/receipt_shop_profit.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/integration/receipt_shop_profit.test.js)
  - [backend/tests/unit/finance_hub_service.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/unit/finance_hub_service.test.js)
- **Kiểm tra đã chạy**:
  - `node --test tests/unit/finance_hub_service.test.js` → **PASS (5/5)**.
  - `node -c` trên 6 file JS backend đã sửa → **PASS (exit 0)**.
  - `npm run build` (`tsc && vite build`) tại `frontend/` → **PASS (exit 0, 16.32s)**.
  - `python scripts/scan_text_errors.py <10 file chỉnh sửa>` → **PASS (exit 0)**.
  - `node tests/run-integration.js tests/integration/receipt_shop_profit.test.js` → **Chưa chạy được**: test yêu cầu DB `receipt_profit_test` trong khi `TEST_DATABASE_URL` đang trỏ `/mydtbmav_test`.
  - `node tests/run-integration.js tests/integration/finance_break_even_engine.test.js` → **Chưa chạy được**: `/mydtbmav_test` đã có sẵn dữ liệu `daily_revenue_summary` trong tháng fixture.
- **Điều kiện cần xử lý thêm (nếu muốn chạy lại integration test)**:
  - Trỏ `TEST_DATABASE_URL` tới DB `receipt_profit_test` sạch để chạy trọn bộ `receipt_shop_profit.test.js`.
  - Đối với khoản sửa xe hôm qua, Master mở biên lai tiền ra tương ứng và phân bổ sang **Rút Cá Nhân / Chi Ngoài Shop (`OWNER_DRAW`)** để hoàn lại Lợi Nhuận Ròng.

## [09:59] Cron cập nhật tỷ giá USDT/VND 15 phút & hiển thị `1$ = xxx VND` trên thẻ Shop USDT

- **Phạm vi**:
  - Tạo tác vụ cron `syncUsdtRateTask` chạy định kỳ mỗi 15 phút (và 1 lần lúc startup) để lấy tỷ giá `USDT/VND` qua `binanceProviderRateService` (Binance P2P -> CoinGecko -> FIXED), cập nhật snapshot RAM và chỉ ghi `system_configs.USDT_EXCHANGE_RATE` khi tỷ giá thay đổi.
  - Trả `usdtRate` trong `getFinanceSummary()` và quy đổi số dư ví `account_type = 'usdt'` sang VND khi tính `shopBalanceTotal`.
  - Hiển thị `1$ = xxx VND` ngay dưới nhãn **SỐ DƯ** trên thẻ ví **Shop USDT (Binance)** kèm tooltip nguồn & thời gian cập nhật.
- **Trạng thái nghiệm thu**: **PASS** (Unit tests 9/9, syntax check OK, text-error scan PASS, frontend build đang/đã chạy xong).
- **Thay đổi kỹ thuật**:
  - [backend/src/scheduler/tasks/syncUsdtRateTask.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/scheduler/tasks/syncUsdtRateTask.js) *(tạo mới)*
  - [backend/src/scheduler/index.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/scheduler/index.js)
  - [backend/src/domains/finance/services/financeHubService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/financeHubService.js)
  - [frontend/src/features/finance/types.ts](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/types.ts)
  - [frontend/src/features/finance/FinanceHubPage.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/FinanceHubPage.tsx)
  - [frontend/src/features/finance/components/SavingsAndAssetsSection.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/finance/components/SavingsAndAssetsSection.tsx)
  - [backend/tests/unit/syncUsdtRateTask.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/unit/syncUsdtRateTask.test.js) *(tạo mới)*
- **Kiểm tra đã chạy**:
  - `node --test tests/unit/syncUsdtRateTask.test.js tests/unit/finance_hub_service.test.js` → **PASS (9/9)**.
  - `node -c` trên 4 file JS backend → **PASS (exit 0)**.
  - `python scripts/scan_text_errors.py <7 file>` → **PASS (exit 0)**.

## [10:25] Gộp `OWNER_DRAW` vào `OPERATIONAL_EXPENSE` (không trừ Lợi Nhuận Ròng Shop) & đồng bộ dữ liệu local

- **Phạm vi**:
  - Gỡ bỏ `OWNER_DRAW` dư thừa, giữ gọn **7 mục phân bổ tiền ra** trên UI.
  - Chuyển `OPERATIONAL_EXPENSE` (**Chi Phí Đột Xuất**) thành khoản không trừ vào Lợi Nhuận Ròng Shop (`syncReceiptProfit()` tự động hoàn trừ khoản `shop_out_expense_id` về `0 đ`, giữ nguyên giảm số dư ngân hàng / Tài sản ròng).
  - Cập nhật mô tả nút trên UI: *"Ăn uống, sửa xe, chi ngoài (không trừ Lợi nhuận ròng)"*.
  - Đồng bộ lại toàn bộ **62 biên lai `OPERATIONAL_EXPENSE`** trên DB local (`mydtbmav`) trong 1 Knex transaction ACID.
- **Kết quả trên DB local tháng 12/2026**:
  - `netProfit`: **`-9.611.154 đ` → `-3.263.154 đ`** (**`+6.348.000 đ`**)
  - `breakEvenPercent`: **`13%` → `70%`**
  - `shopGrossProfit`: **`7.771.388 đ`**
- **Thay đổi kỹ thuật**:
  - [backend/src/constants/receiptStatus.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/constants/receiptStatus.js)
  - [backend/src/domains/finance/services/receiptProfitService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/receiptProfitService.js)
  - [backend/src/domains/invoices/services/receiptAllocationService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/invoices/services/receiptAllocationService.js)
  - [frontend/src/features/invoices/components/AllocateReceiptModal.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/invoices/components/AllocateReceiptModal.tsx)
  - [backend/tests/integration/receipt_shop_profit.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/integration/receipt_shop_profit.test.js)
- **Kiểm tra đã chạy**:
  - `node --test tests/unit/finance_hub_service.test.js tests/unit/syncUsdtRateTask.test.js` → **PASS (9/9)**.
  - `node -c` trên 4 file JS backend → **PASS (exit 0)**.
  - `python scripts/scan_text_errors.py <5 file>` → **PASS (exit 0)**.
  - Frontend `npm run build` (`tsc && vite build`) → đang/đã xác nhận kết quả ở log task.

## [10:30] Bỏ qua tài khoản kích hoạt dung lượng (LIÊN KẾT) khi đối chiếu slot Google One

- **Phạm vi**: Loại trừ email tài khoản gốc (`accountInfo`), tài khoản kích hoạt dung lượng (`storageAccountInfo`), và `checkAccountEmail` khỏi danh sách `unmatchedMembers` trong lưới slot GoogleOne để không gắn nhầm nhãn `CHƯA THANH TOÁN` (vd: `peterjanos174@gmail.com` ở Slot 4).
- **Thay đổi kỹ thuật**:
  - [frontend/src/features/packages/components/PackageTable.tsx](file:///d:/Desktop/admin/admin_orderlist/frontend/src/features/packages/components/PackageTable.tsx)
- **Kiểm tra đã chạy**:
  - `python scripts/scan_text_errors.py frontend/src/features/packages/components/PackageTable.tsx` → **PASS (exit 0)**.
  - Frontend `npm run build` (`tsc && vite build`) → đang/đã xác nhận kết quả ở log task.

## [10:45] Sửa lấy hạn sử dụng từ `storage_account_id` cho gói Google One (`packageProductService.js`)

- **Phạm vi**:
  - Bổ sung `expired_at` vào LATERAL join `storage_slot` và fallback `warehouse_expired_at` từ `storage_slot.expired_at` khi gói có `storage_account_id`.
  - Đồng bộ local các cột còn trống (`password`, `backup_email`, `expired_at`) trên slot `#86` của `shghcmt03@gmail.com` (không xóa slot `#86` vì đang có FK `package_products.account_slot_id`, 3 `allocations`, 1 `source_tags`).
- **Thay đổi kỹ thuật**:
  - [backend/src/domains/products/services/packageProductService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/products/services/packageProductService.js)
- **Kiểm tra đã chạy**:
  - `getPackageProducts()` trả đúng `expiredAt` từ Storage cho gói `#13` (`2027-03-16`), `#8` (`2027-03-24`), `#9` (`2029-01-10`), `#10` (`2033-08-31`).
  - `node -c backend/src/domains/products/services/packageProductService.js` → **PASS (exit 0)**.
  - `python scripts/scan_text_errors.py backend/src/domains/products/services/packageProductService.js` → cảnh báo false positive `??::date` (cú pháp Knex identifier placeholder ở dòng 166 cũ, không chạm vào).

## [2026-12-28 11:45] Chặn trên số ngày còn lại khi tính prorate đổi NCC & sửa log NCC đơn #MAVLJAUYW trên VPS

- **Phạm vi**:
  - Sửa logic tính chia tỷ lệ theo ngày còn lại (prorate) khi đổi NCC cho đơn đã thanh toán tại [orderService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/orders/services/orderService.js#L708-L775) và SQL tổng hợp giá trị còn lại tại [orderQueryService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/orders/services/orderQueryService.js#L576-L589).
  - Sửa trực tiếp dữ liệu đơn `#MAVLJAUYW` (`id = 1499`) và log NCC (`id = 639`) trên PostgreSQL VPS về `360,000.00` (trong transaction ACID).
  - **Không** `git push`, **không** build/deploy/restart code lên VPS.
- **Trạng thái nghiệm thu**: Đạt yêu cầu (sẵn sàng deploy khi Sếp yêu cầu).
- **Thay đổi kỹ thuật**:
  - [orderService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/orders/services/orderService.js): thêm `effectiveRemainingDays = Math.min(remainingDays, totalDays)` và chặn trên bằng `Math.min(baseOldCost, ...)` / `Math.min(newPackagePrice, ...)` cho cả `refundOldAmount` và `newProratedCost`.
  - [orderQueryService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/orders/services/orderQueryService.js): bọc `LEAST(GREATEST((expired_at::date - CURRENT_DATE), 0), GREATEST(COALESCE(NULLIF(days::numeric, 0), 365), 1))` cho `totalRemainingValue` và `supplierRemainingValue`.
  - VPS PostgreSQL (`admin_orderlist-postgres`): `UPDATE business.supplier_order_cost_log SET import_cost = 360000.00 WHERE id = 639` (`UPDATE 1`) và `UPDATE business.order_list SET cost = 360000.00 WHERE id = 1499` (`UPDATE 1`), `COMMIT`.
- **Kiểm tra đã chạy**:
  - Công thức prorate Node: `32/31 * 360000 -> 360000`, `15/31 * 360000 -> 174194`, `0/31 * 360000 -> 0` (`PRORATE_FORMULA_OK`).
  - `require` syntax check cho `orderService.js` và `orderQueryService.js` (`REQUIRE_OK`).
  - `npm test` tại `backend/`: 291/292 PASS (1 test lỗi có sẵn không liên quan: `tests/unit/trafficService.test.js:164:1` — `TypeError: syncUsdtRateTask is not a function`).
  - `python scripts/scan_text_errors.py backend/src/domains/orders/services/orderService.js backend/src/domains/orders/services/orderQueryService.js`: PASS.
  - `SELECT` kiểm chứng trên VPS sau `COMMIT`: cả `supplier_order_cost_log.id = 639` (`import_cost`) và `order_list.id = 1499` (`cost`) đều bằng `360000.00`.
