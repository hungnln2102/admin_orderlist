# Báo cáo nghiệm thu ngày 19/12/2026

## Kho Gói Sản Phẩm: cấu hình biến thể và dung lượng

- Phạm vi đã được duyệt: tab Cấu hình biến thể trong Kho Gói Sản Phẩm, liên kết theo loại gói và variant ID, dung lượng GB do quản trị nhập.
- Thêm bảng warehouse.package_variant_configs, API CRUD và sự kiện Outbox trong transaction. API nằm sau middleware session, admin và trusted mutation origin của server.
- Thay matching theo sản phẩm/tên và parser dung lượng runtime bằng bảng cấu hình; giữ quy tắc tài khoản, trạng thái, hạn và ưu tiên key đã cấp.
- Đồng bộ cấu hình cho đếm slot chi phí và truy cập Netflix. Không chạy tác vụ ghi tài chính hoặc backfill lịch sử.
- Migration 20261219000001_create_package_variant_configs.js đã áp dụng duy nhất trên PostgreSQL local 127.0.0.1:5432/mydtbmav; khởi tạo 61 liên kết từ logic cũ. Không tự thêm Gemini hoặc đoán dung lượng Gemini.
- Đối chiếu trước/sau: 26 gói, 68 slot đang dùng; danh sách mã đơn và tổng dung lượng không đổi, không có gói đang dùng thiếu cấu hình dung lượng.
- Kiểm thử backend: 33/33 qua, gồm CRUD/route, quyền session/admin, chống trùng đồng thời, dung lượng 0/null/âm, đổi tên, ghép chéo sản phẩm, giữ key khi xóa cấu hình, chi phí dryRun, Netflix, hồi quy activation key và assignment identity.
- Frontend: npm run build qua. Playwright với API giả lập: chọn loại gói và Gemini, thêm 2000 GB, mở xác nhận sửa/xóa có số đơn ảnh hưởng. Màn hình 390x844 không tràn ngang. Chưa kiểm thử giao diện với phiên đăng nhập backend thật; middleware quyền đã kiểm thử qua HTTP riêng.
- Không triển khai production, không commit/push. Giữ nguyên thay đổi Traffic/Redis có trước.
- Hạn chế công cụ: spawn_agent lỗi model Codex không khả dụng, không có đánh giá độc lập bằng subagent. Repo không có scripts/scan_text_errors.py; dùng kiểm tra thay thế UTF-8 nghiêm ngặt, BOM, ký tự thay thế, dấu hỏi hỏng và dấu hiệu Mojibake trên đúng các file sửa.
- Hoàn tác: phục hồi bản ứng dụng trước thay đổi theo bộ; không xóa bảng cấu hình trước khi phục hồi ứng dụng. Migration down làm mất cấu hình, phải xuất cấu hình trước nếu cần dùng.


## Thông báo Telegram Biến Động Tháng: nâng cấp bố cục 3 khối (Demo 3)

- Phạm vi đã được duyệt: nâng cấp tầng trình bày tin nhắn `BIẾN ĐỘNG THÁNG` tại `backend/src/domains/notifications/telegram/dispatchers/financeNotifier.js` theo mẫu Demo 3 (3 khối `<blockquote>`, bỏ thanh gạch ngang `━━━━━━━━━━━━━━`, chỉ tô đậm giá trị tĩnh bằng `<b>` và làm nổi bật dòng biến động bằng `🔸` + `<code>±delta</code>`, tách công thức `Nghĩa vụ` xuống dòng phụ `<i>`).
- Không thay đổi công thức tính số liệu, schema DB hay luồng kích hoạt/idempotency.
- Đã gửi kiểm chứng thực tế 3 mẫu demo vào topic Telegram `7009` (`message_id` `13920`–`13922`, HTTP `200 OK`) trước khi chủ dự án chốt chọn Demo 3.
- Cập nhật assertion tại `backend/tests/unit/financeNotifierMonthlyProfit.test.js`; chạy `node --test tests/unit/financeNotifierMonthlyProfit.test.js tests/unit/slotCostFinanceSync.test.js tests/unit/supplierDebtPaymentAccounting.test.js tests/unit/importOrderMavrykProfit.test.js` đạt `7/7` PASS.

## VPBank: ngừng ba cron tín dụng cũ và ghi nhận thu lãi theo email thực tế

- Phạm vi: chủ dự án duyệt Spec-Kit và Pre-Flight trong hội thoại bằng "ok"; thực hiện mã nguồn và kiểm thử cục bộ. Không triển khai production, không xử lý lại mail lịch sử.
- Nguyên nhân: số dư/hạn mức hiện tại đã lấy từ provider VPBank nhưng ba cron tính lãi, chốt kỳ thấu chi và đánh giá hạn thẻ vẫn được đăng ký. Nhánh mail thu lãi còn yêu cầu statement và `INTEREST_POSTED` nội bộ.
- Gỡ ba handler và `scheduler/tasks/creditLedgerTask.js`. Migration `20261219000002_retire_credit_ledger_jobs.js` thêm `retired_at`, kiểm tra đúng cặp ID/handler, tắt ba job và giữ toàn bộ nhật ký. Chặn lập lịch, chạy bù, chạy thủ công và cập nhật job đã ngừng. Job tùy chỉnh và `credit_savings_profit` giữ nguyên.
- Mail thu lãi lưu số tiền thực vào biên nhận IMAP, không cần statement, không tạo lãi giả hoặc delta giảm gốc/lãi. Biên nhận, checkpoint và Outbox cùng transaction. Giữ ledger lịch sử và API sao kê thủ công; kiểm tra trùng hai chiều với provider khi có mã tham chiếu.
- Nhật ký thu lãi hợp nhất biên nhận mới, ledger cũ và app theo đúng hồ sơ, mã giao dịch, số tiền và thời điểm. Sửa liên kết hồ sơ legacy qua `legacy_personal_asset_id`, không giả định ID cũ bằng ID hồ sơ nợ mới. Bằng chứng xung đột chuyển `MANUAL_REVIEW`.
- Kiểm thử cuối: `npm.cmd test` trong backend đạt **289/289**, không bỏ qua. Tích hợp PostgreSQL đạt **16/16**, không bỏ qua: IMAP 7, cron retirement 1, ledger thủ công 5, app product 1, app notification 2.
- Các ca trọng yếu: không có sao kê, email đồng thời từ hai mailbox, app trước/sau mail, trùng và xung đột, hồ sơ nợ không có credit account, suffix rồi số tài khoản đầy đủ dùng cùng khóa nghiệp vụ, lỗi PostgreSQL `23502` ngay khi ghi Outbox và retry chỉ phát một event, giữ log cron, migration chạy lặp và thiếu job, rollback không bật lại cron.
- Môi trường: database mới `vpbank_retirement_20261219_test` trên `127.0.0.1:5432`, 82 migrations ban đầu và migration retirement là batch kế tiếp. Kiểm tra SQL xác nhận đúng ba job `enabled=false`, `retired_at` khác null; tiết kiệm vẫn bật. Không áp migration trên database nghiệp vụ `mydtbmav` hoặc production.
- Kiểm tra tĩnh: `node --check`, `git diff --check`; repo thiếu `scripts/scan_text_errors.py`, dùng Python kiểm tra UTF-8 nghiêm ngặt, BOM và dấu hiệu Mojibake trên đúng các file sửa. Giữ các thay đổi Traffic, Redis, cấu hình gói và Telegram đang dở.
- Đã có review backend, finance và QA; không còn điểm chặn cục bộ. Chưa kiểm thử trên mailbox thật, phiên giao diện đăng nhập thật hoặc production. API thủ công thiếu `sourceReference` không thể đối chiếu trùng theo mã; không tự suy đoán ghép giao dịch.
- Phát hành: dừng toàn bộ backend/worker cũ, chạy migration, khởi động bản mới và kiểm tra danh sách/lịch sử. Phục hồi giữ ba cron tắt; không tự chạy bù, replay hoặc đảo bút toán. Chi tiết tại phần cập nhật ngày 19/12/2026 của `docs/plans/2026-11-04_vpbank_imap_email_reconciliation_pipeline_plan.md`.


### Bổ sung: áp dụng migration trên database nghiệp vụ local

- Sau khi nhận lỗi PostgreSQL `42703` thiếu cột `retired_at`, đã xác minh database `127.0.0.1:5432/mydtbmav` chưa có cột và chưa ghi nhận migration retirement. Chủ dự án duyệt riêng việc áp dụng migration local bằng "ok".
- Dừng tiến trình backend local đã xác minh, chạy duy nhất `20261219000002_retire_credit_ledger_jobs.js` bằng `knex.migrate.up({ name })`, batch 45; không chạy các migration chờ khác.
- Sau migration: đúng ba cron tín dụng `enabled=false`, `retired_at` khác null; giữ đủ 6 nhật ký cũ. Service danh sách trả 6 tác vụ hoạt động, không còn ba cron cũ; lịch sử cron vẫn đọc được.
- Khởi động lại backend trong phiên terminal trực tiếp; HTTP `/api/health` trả 200, scheduler khởi tạo 6 lịch. HTTP `/api/system/cron-jobs` không đăng nhập trả 401 đúng bảo vệ; chức năng truy vấn danh sách được kiểm tra trực tiếp qua service, không còn lỗi thiếu cột.
- Công cụ từ chối lệnh khởi động ẩn; backend được chạy bằng `npm.cmd run dev` trong phiên terminal công cụ. Không triển khai production hoặc xử lý lại mail.

## Kho Gói Sản Phẩm — Tab Cấu hình biến thể: nâng cấp giao diện SSOT

- Phạm vi đã được duyệt: nâng cấp giao diện tab `Cấu hình biến thể` và thanh chuyển tab tại `/package-products` mà không đổi API backend hay schema DB.
- Tạo mới `frontend/src/features/packages/components/PackageVariantEditModal.tsx` dùng `BaseModal` (hiển thị ngữ cảnh liên kết, số đơn đang dùng, input GB có preset chọn nhanh, cảnh báo giữ nguyên key đã cấp và xác nhận qua `notify.confirm`).
- Nâng cấp `frontend/src/features/packages/components/PackageVariantConfigTab.tsx`: bổ sung dải 4 `StatCard` lọc nhanh (*Tổng liên kết*, *Đã cấu hình GB*, *Thiếu dung lượng*, *Đơn đang gắn*), form thêm liên kết đồng bộ chiều cao với `CustomSelect`, thanh tìm kiếm + lọc trạng thái + chip lọc theo loại gói, bảng dữ liệu 6 cột trên Desktop (`getServiceBrandStyle`, `tabular-nums`, badge trạng thái dung lượng) / card gọn trên Mobile và phân trang `TablePagination`.
- Nâng cấp thanh chuyển tab tại `frontend/src/features/packages/PackageManagementPage.tsx` sang segmented pill bar đồng bộ Dark Glassmorphism.
- Kiểm chứng: `cd frontend ; npm run build` (`tsc && vite build`) PASS; kiểm tra UTF-8/no-BOM PASS cho các file sửa. Kiểm tra trình duyệt tự động chưa thực hiện được do `browser` subagent không kết nối được Chrome (`DevToolsActivePort` không tồn tại); cần người dùng F5 kiểm tra trực tiếp trên `localhost:3003/package-products`.

## Kho Gói Sản Phẩm — Tab Cấu hình biến thể: cây 3 cấp Product → Biến thể → Mốc tháng

- Phạm vi đã được duyệt: tổ chức lại bảng/danh sách trong tab `Cấu hình biến thể` theo cấu trúc cây 3 cấp tương tự `Bảng giá` (`Product` → `Nhóm biến thể` → `Các mốc biến thể tháng`), không đổi backend API hay DB.
- Tạo helper thuần `frontend/src/features/packages/utils/variantHierarchy.ts` (`buildVariantHierarchy`, `getStorageKind`) tách hậu tố `--(\d+)\s*([dmy])$` theo quy ước `Pricing` để gom `Product` (`row.product`) → nhóm biến thể theo tiền tố (`Adobe_1PC`, `Adobe_Renew`, …) → danh sách mốc tháng sắp tăng dần (`1T`, `3T`, `6T`, `12T`).
- Cập nhật `frontend/src/features/packages/components/PackageVariantConfigTab.tsx`:
  - Desktop & Mobile hiển thị accordion 3 cấp kèm pill mốc tháng (`1T`, `3T`, `6T`, `12T`) đổi màu theo trạng thái dung lượng; bấm pill tự mở rộng và highlight đúng dòng mốc tháng.
  - Bổ sung nút `Mở tất cả / Thu gọn tất cả`, tự mở nhánh khi đang tìm kiếm/lọc, và phân trang `TablePagination` theo `Product` cấp 1.
- Kiểm chứng: `cd frontend ; npm run build` (`tsc && vite build`) PASS (`✓ built in 17.07s`); kiểm tra UTF-8/no-BOM PASS trên các file đã sửa/tạo mới.

## Kho Gói Sản Phẩm: tắt dung lượng theo Product/Loại gói & dọn cấu hình mồ côi

- Phạm vi đã được duyệt: dọn các `package_variant_configs` thuộc `product_names.is_package = false` (`Adobe All Apps 12M Slot`, `Youtube Premium` — 0 gói dùng trong `warehouse.package_products`), lọc `listConfigs` theo `is_package = true`, và khi tắt `requires_storage = false` trên loại gói thì xóa `capacity_gb = null` cho toàn bộ variant của loại gói/product đó (vẫn cho cấu hình thủ công riêng từng gói trong `PackageCreateEditModal`).
- Migration `backend/src/db/migrations/20261219000002_cleanup_non_package_variant_configs.js` đã chạy trên PostgreSQL local `127.0.0.1:5432/mydtbmav` (Batch 46).
- Cập nhật `backend/src/domains/products/services/packageProductService.js` (`syncDisabledStorageForCategoryInTrx`), `backend/src/domains/products/services/packageVariantConfigService.js` (`listConfigs`), `frontend/src/features/packages/components/PackageCreateEditModal.tsx`, `frontend/src/features/packages/components/PackageVariantConfigTab.tsx`, và `backend/tests/integration/package_variant_configs.test.js`.
- Kiểm chứng: `cd backend ; node --test tests/integration/package_variant_configs.test.js` đạt `12/12` PASS; `listConfigs()` trên DB local còn `42` liên kết sạch (`Adobe|Adobe|false`: `13`, không còn `13 thiếu GB`); `cd frontend ; npm run build` PASS (`✓ built in 11.99s`); kiểm tra UTF-8/no-BOM PASS trên toàn bộ file sửa.

## Kho Gói Sản Phẩm — Tab Cấu hình biến thể: kế thừa 3 cấp & override thủ công

- Phạm vi đã được duyệt: cho phép cấu hình dung lượng ở cả 3 cấp (`Product` → `Nhóm biến thể` → `Mốc tháng lẻ`) theo cơ chế cha cấu hình thì toàn bộ con nhận giá trị mới, con vẫn sửa thủ công riêng lẻ khi cần.
- Backend:
  - Thêm `bulkUpdateCapacity(payload, actorId)` tại `backend/src/domains/products/services/packageVariantConfigService.js` (Knex transaction ACID, `FOR UPDATE`, kiểm tra `requires_storage`, phát `PACKAGE_VARIANT_CONFIG_CHANGED` action `BULK_UPDATE`).
  - Thêm `bulkSave` tại `backend/src/domains/products/controllers/packageVariantConfigController.js` và route `PUT /api/products/packages/variant-configs/bulk` trước `/:id` tại `backend/src/domains/products/routes/index.js`.
- Frontend:
  - Mở rộng `frontend/src/features/packages/components/PackageVariantEditModal.tsx` hỗ trợ `PackageVariantEditTarget` 3 cấp (`product`, `group`, `item`), hiển thị cảnh báo nếu các mục con đang có giá trị khác nhau và tổng số đơn ảnh hưởng.
  - Cập nhật `frontend/src/features/packages/components/PackageVariantConfigTab.tsx` bổ sung nút cấu hình ở dòng Cấp 1 (`Product`) và Cấp 2 (`Biến thể`) trên Desktop & Mobile, đồng thời hiển thị badge `min – max GB (tùy biến)` khi các con có mức GB khác nhau.
- Kiểm chứng: `cd backend ; node --test tests/integration/package_variant_configs.test.js` đạt `13/13` PASS; `cd frontend ; npm run build` PASS (`✓ built in 15.11s`); kiểm tra UTF-8/no-BOM PASS trên toàn bộ file sửa.

## Bảng Giá: hiển thị 3 cấp (Product → Variant → Biến thể tháng) & Gộp/Tách Product

- Phạm vi đã được duyệt (Mức LỚN): nâng cấp trang `/pricing` thành cây 3 cấp đồng bộ với tab Cấu hình biến thể, đồng thời bổ sung API và giao diện Gộp nhiều Product (giữ `MIN(id)` làm chuẩn) và Tách các Variant ra Product mới (cấp ID trống nhỏ nhất trong `business.product`).
- Backend:
  - Tạo `backend/src/domains/products/services/productMergeSplitService.js` (`mergeProducts`, `splitProductVariants`, `findLowestAvailableProductIdInTrx`, `syncProductSequenceInTrx`) bọc trong `withTransaction` với `pg_advisory_xact_lock(720019)`; chuyển toàn bộ tham chiếu `product_id` (`variant`, `product_api_configs` khử trùng `provider_key`, `purchase_orders`, `activation_keys`, `product_names`), giữ nguyên 100% `variant.id`, `supplier_cost`, `variant_price` và `order_list`; phát Outbox event `PRODUCT_MERGED` / `PRODUCT_SPLIT`.
  - Cập nhật `backend/src/domains/products/services/productService.js` (`getProductPrices` với `grouped=true`) phân trang theo Product cấp 1; thêm endpoint `POST /api/products/merge` & `POST /api/products/split` tại `productController.js` và `routes/index.js`.
- Frontend:
  - Bổ sung `PricingProductGroup` (`types.ts`) và `buildPricingProductHierarchy` (`variantGroup.ts`).
  - Nâng cấp `PricingTable.tsx` lên 3 cấp (`Product` → `Variant` → `biến thể tháng` + bảng NCC), giữ nút thêm/tách nhanh ngay trên dòng Product.
  - Tạo `ProductMergeSplitModal.tsx` dùng `BaseModal`, gắn nút `Gộp / Tách` vào `PricingFilterBar.tsx` và nối luồng trong `PricingPage.tsx`.
- Kiểm chứng: `cd backend ; node --test tests/integration/product_merge_split.test.js tests/integration/package_variant_configs.test.js` đạt `14/14` PASS; `cd frontend ; npm run build` PASS (`✓ built in 15.64s`); kiểm tra UTF-8/no-BOM PASS trên toàn bộ file tạo/sửa.


## Bảng Giá: phân màu dịu cho cây 3 cấp (Product → Variant → Mốc tháng)

- Phạm vi đã được duyệt: điều chỉnh màu nền, hover và viền trái cho 3 cấp dòng trong `frontend/src/features/pricing/components/PricingTable.tsx` để phân biệt trực quan khi mở rộng nhiều cấp.
- Phân tầng màu mới:
  - Cấp 1 (`Product`): nền Slate dịu (`bg-slate-800/45` khi thu gọn, `bg-slate-800/65` + viền trái `border-l-sky-400/70` khi mở).
  - Cấp 2 (`Variant` & single-variant): nền Indigo nhạt (`bg-indigo-950/35` khi thu gọn, `bg-indigo-950/50` + viền trái `border-l-indigo-400/45`→`75`).
  - Cấp 3 (`Mốc tháng`): nền Cyan nhạt (`bg-cyan-950/25`, mở NCC/highlight `bg-cyan-950/45` + viền trái `border-l-cyan-400/50`→`85`).
  - Panel NCC mở rộng giữ nền sẫm `bg-slate-950/85` để tách biệt khỏi 3 cấp phía trên.
- Kiểm chứng: `cd frontend ; npm run build` (`tsc && vite build`) PASS (`✓ built in 15.74s`); kiểm tra UTF-8/no-BOM PASS trên các file sửa.


## Bảng Giá: ưu tiên Variant có nhiều biến thể đang active lên trên

- Phạm vi đã được duyệt: sắp xếp danh sách `Variant` (Cấp 2) theo số lượng mốc đang active giảm dần (`activeCount` DESC, cùng số active thì giữ thứ tự tên A-Z), giữ nguyên thứ tự Product Cấp 1 và thứ tự thời hạn tăng dần ở Cấp 3 (`1T → 3T → 6T → 12T`).
- Cập nhật `comparePricingGroupsByActiveCount` tại `frontend/src/features/pricing/utils/variantGroup.ts` (`buildPricingGroups` và `buildPricingProductHierarchy`) và đồng bộ `groups.sort` theo `activeCount` giảm dần trong `getProductPrices({ grouped: true })` tại `backend/src/domains/products/services/productService.js`.
- Bổ sung unit test tại `backend/tests/unit/productPricesGrouped.test.js`.
- Kiểm chứng: `cd backend ; node --test tests/unit/productPricesGrouped.test.js` đạt `4/4` PASS; `cd frontend ; npm run build` PASS (`✓ built in 18.38s`); kiểm tra UTF-8/no-BOM PASS trên các file sửa.


## VPBank — nhiều nguồn ghi nhận và phân tách SHOP / cá nhân

- Phạm vi đã được duyệt: mã nguồn và kiểm thử cục bộ; SePay tiền vào, mail tiền ra, thông báo VPBank dự phòng và số dư quan sát riêng để đối chiếu. Không triển khai production hoặc sửa dữ liệu ngân hàng thật.
- Sửa nguồn: webhook xác minh ngân hàng + tài khoản hoạt động + phạm vi SHOP/PERSONAL duy nhất trước khi tạo biên lai/bút toán. PERSONAL không tạo biên lai chưa liệt kê, không phân bổ đơn hàng hay phát sự kiện thu/chi SHOP. Không ánh xạ/ánh xạ mơ hồ được lưu inbox chờ xác minh.
- Thêm chứng cứ SePay và thông báo app; kiểm tra xung đột định danh, giữ tài khoản gốc khi phát lại thông báo đã áp dụng. Không dùng accumulatedAmount làm số tiền giao dịch; giữ chờ khi thiếu giờ hoặc ngày không hợp lệ.
- Ghi tiền đúng một lần giữa các nguồn dưới transaction/khóa tài khoản và Outbox. Số dư app không ghi đè số dư sổ; giao dịch đến trễ tính lại đối soát tại mốc phát sinh. Cùng thời điểm chưa rõ thứ tự giữ chờ, không tự điều chỉnh chênh lệch.
- Thêm 3 migration: 20261219000003_bank_movement_cutover.js, 20261219000004_create_sepay_webhook_inbox.js, 20261219000005_create_vpbank_app_evidence.js. Chỉ áp dụng vào database cô lập vpbank_sources_20261219_test. Kiểm tra down/up của cả 3 trong transaction rồi rollback đạt; không áp dụng vào database vận hành.
- Kích hoạt cần mốc số dư có chứng cứ được xác minh riêng; migration không tự kích hoạt. BASELINE_REQUIRED / BEFORE_CUTOVER_REVIEW không được tự bỏ qua. Chưa có tài khoản thật nào được kích hoạt trong phiên này.
- Giao diện: tách số dư sổ/app, thời điểm, nguồn ghi nhận/xác minh; Chờ xác minh / Đã khớp / Lệch và chênh lệch; số dư 0 hiển thị đúng.
- Kiểm chứng: npm test tại backend đạt 291/291; integration 33/33 trong 9 tệp (ownership 6, app notification 2, email 7, webhook receipt 5, webhook financial balance 5, app product 1, direct debt 1, automatic debt 5, verified debt 1). Bao gồm 3 thứ tự nguồn, đồng thời, rollback/outbox, định danh xung đột, ánh xạ PERSONAL/SHOP mơ hồ, replay đổi tài khoản, giao dịch muộn và hồi quy MBBANK/tín dụng/thấu chi.
- Frontend tsc + Vite build đạt. Chưa xác minh giao diện trong phiên đăng nhập thật, webhook SePay thật, hộp thư thực tế hoặc điện thoại thật.
- Repo thiếu scripts/scan_text_errors.py; dùng kiểm tra thay thế UTF-8 strict, BOM, ký tự thay thế Unicode và mẫu mojibake trên đúng các file thuộc phạm vi; git diff --check trên các file liên quan.
- Kế hoạch và hướng dẫn bàn giao: docs/plans/2026-12-19_vpbank_multi_source_reconciliation.md. Giữ nguyên thay đổi sẵn có của các tác vụ khác; không commit/push.
