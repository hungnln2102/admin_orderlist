# Nghiệm thu ngày 2026-11-28

## Nâng cấp bản đồ IP / Visitor Geography sang MapLibre GL JS

- Thay thế bản đồ SVG tĩnh (`worldPaths.json`) trong [TrafficGeography.tsx](frontend/src/features/traffic/components/TrafficGeography.tsx) bằng bản đồ tương tác WebGL **MapLibre GL JS** ([TrafficMapCanvas.tsx](frontend/src/features/traffic/components/TrafficMapCanvas.tsx)) nền tối (`OpenFreeMap Dark` vector style không cần API key, tự động fallback sang OpenStreetMap raster làm tối nếu style vector lỗi), cấu hình `optimizeDeps.exclude: ["maplibre-gl"]` để Vite dev tải đúng worker và tách chunk riêng `maplibre` trong [vite.config.ts](frontend/vite.config.ts).
- Bổ sung bảng tọa độ chuẩn hóa [geoCoordinates.ts](frontend/src/features/traffic/geoCoordinates.ts) hỗ trợ định vị thành phố/tỉnh Việt Nam và quốc tế từ GA4; hỗ trợ lớp **Heatmap** mật độ (bật/tắt bằng `ToggleSwitch`), bong bóng phát sáng kèm tooltip glassmorphism, tự động `flyTo` khi chọn quốc gia/thành phố và sửa lỗi hiển thị `{scale}?` thành `{zoom.toFixed(1)}×`.
- Mở rộng [trafficIpService.js](backend/src/domains/traffic/services/trafficIpService.js) và [trafficRoutes.js](backend/src/domains/traffic/routes/trafficRoutes.js) với endpoint chỉ đọc `GET /api/traffic/ip-map?days=30` tổng hợp tọa độ MaxMind GeoIP theo cụm `0.01°` (không lộ IP thô), phục vụ chế độ chuyển đổi `Phiên GA4` ↔ `Bản đồ IP`.
- Kiểm thử: `npm --prefix backend test` đạt **201/201** (gồm 3 bài test mới trong [trafficIpMap.test.js](backend/tests/unit/trafficIpMap.test.js)); `npm --prefix frontend run build` (`tsc && vite build`) thành công (`TrafficMapCanvas` + `maplibre` tách chunk riêng). Chưa kiểm thử trực tiếp trên trình duyệt với dữ liệu GA4/GeoLite2 thật tại production.

## Gán biên lai money-out cho công nợ theo mã đơn NCC

- Thêm lựa chọn **Thanh toán NCC** trong cửa sổ phân bổ. Tra đúng mã đơn, hiển thị NCC và số còn phải trả trước khi xác nhận.
- Ghi nhận phân bổ, cập nhật công nợ và Outbox trong cùng giao dịch PostgreSQL. Lịch sử NCC hiển thị biên lai đã gán. Biên lai còn dư tiếp tục khả dụng. Mỗi cặp biên lai và khoản công nợ chỉ được gán một lần để chống ghi trùng khi gửi lại.
- Kiểm thử PostgreSQL 16 local cô lập xác nhận biên lai 160.000 ₫ gán 145.000 ₫ cho đơn mẫu MAVL3DXJ1, dư 15.000 ₫, giữ đúng một bút toán ngân hàng và bảo toàn công nợ của đơn khác. Đã kiểm tra gửi lại, phân bổ đồng thời và tất toán số dư sau khi gán một phần. Kiểm thử giao diện Edge với API giả lập xác nhận luồng từ biên lai đến lịch sử NCC.
- Bộ kiểm thử tích hợp biên lai có hai ca trả nợ cá nhân lỗi `receiptMonth is not defined` ở `personalAssetService.js`. Đối chiếu với HEAD xác nhận tham chiếu thiếu import đã có trước thay đổi này.
- Phạm vi kiểm tra là local. Mã đơn và số tiền lấy từ ảnh làm dữ liệu thử. Thêm bản dịch vào `lang.xlsx`. Repo hiện chưa có lệnh `i18n:extract` để sinh từ điển runtime.

## Điều chỉnh giá vốn đơn MAVL3DXJ1 trên VPS

- Cập nhật cùng giao dịch giá vốn đơn ID 1447 và chi phí NCC Yuna tại bản ghi ID 563 từ 145.000 ₫ lên 160.000 ₫. Sự kiện Outbox ID 1888 đã phát thành công.
- Đọc lại sau commit xác nhận công nợ chưa thanh toán của Yuna là 160.000 ₫. Giá bán khách vẫn là 350.005 ₫. Biên lai #138 vẫn chưa phân bổ và còn 160.000 ₫ khả dụng.


### Dropdown ngân hàng nhà cung cấp

- Dùng CustomSelect và danh mục 10 ngân hàng dùng chung. Giữ BIN cũ ngoài danh mục.
- Playwright local trên modal: giữ BIN cũ, tìm VCB, chọn Vietcombank ghi 970436 và xóa lựa chọn. Chưa kiểm thử lưu qua backend.


### Mở rộng danh mục ngân hàng nhà cung cấp

- Cập nhật 76 BIN duy nhất từ VietQR. Build frontend và Playwright local qua: VCB theo mã, VIB theo BIN, OCB theo tên, giữ BIN cũ và xóa lựa chọn.


### CI #24 - supplier cost logs

- Mocked the DB module before loading supplierService and normalized whitespace-only order information and slot to null.
- Node 22 with the CI dummy DATABASE_URL: focused test passed and npm test passed 202/202 locally. CI rerun and deployment are pending.

## Hiển thị vốn còn lại trên đơn nhập MAVN

- Bảng desktop, thẻ mobile và phần chi tiết mở rộng hiển thị Giá nhập và Giá trị còn lại. Thẻ tổng vốn dùng `supplierRemainingValue` từ API theo bộ lọc.
- Giá trị còn lại phân bổ theo giá nhập và số ngày còn lại. Ví dụ 165.556 ₫ trong 30 ngày, còn 5 ngày thì hiển thị 27.593 ₫.
- Build frontend thành công. Kiểm tra công thức với giá bán bằng 0, vốn bằng 0, đến hạn, quá hạn, thiếu ngày hết hạn và công thức đơn bán đều đạt. Repo thiếu `scripts/scan_text_errors.py`, nên dùng Python kiểm tra UTF-8, BOM và các dấu hiệu mojibake thường gặp trên các file vừa sửa.
- Playwright trên Edge local với dữ liệu giả lập xác nhận thẻ tổng vốn, bảng và dòng mở rộng ở 1440 × 900, thẻ mobile ở 390 × 844 và giá bán trên thẻ đơn bán. Chưa kiểm tra phân trang hoặc dữ liệu production.

## Bổ sung cột Thông Tin Đơn Hàng trong lịch sử đơn Nhà cung cấp

- Mở rộng `getSupplierCostLogs` trong [supplierService.js](backend/src/domains/suppliers/services/supplierService.js) dùng `LEFT JOIN` sang `order_list` qua `TABLES`/`COLS` để trả thêm `information_order` và `slot`.
- Thêm cột **THÔNG TIN ĐƠN HÀNG** giữa `MÃ ĐƠN HÀNG` và `CHI PHÍ / CÔNG NỢ` trong [SupplierOverviewTable.tsx](frontend/src/features/suppliers/components/SupplierOverviewTable.tsx) kèm `<CopyButton />` và cập nhật [types.ts](frontend/src/features/suppliers/types.ts).
- Kiểm thử: [supplierCostLogsOrderInfo.test.js](backend/tests/unit/supplierCostLogsOrderInfo.test.js) đạt (mock `db.raw`), `npm --prefix frontend run build` đạt. Chưa kiểm thử trên DB/trình duyệt thật.

## Thiết kế lại Form Ngang Tạo/Sửa Sản Phẩm & Bảng Giá Niêm Yết

- Thiết kế lại [PricingCreateEditModal.tsx](frontend/src/features/pricing/components/PricingCreateEditModal.tsx) theo chuẩn **Form Ngang 2 Cột** (`<BaseModal size="5xl" />`) và nối dữ liệu tại [PricingPage.tsx](frontend/src/pages/PricingPage.tsx):
  - Cột trái: chọn **Product chính** (`SearchableCombobox` từ `product.product`, tự điền danh mục Public), chọn/nhập **`variant_name`**, **tự động điền `display_name`** qua [displayName.ts](frontend/src/features/pricing/utils/displayName.ts) (cho phép chỉnh tay và nút `Tự điền`), chọn **NCC & Giá nhập NCC** (tự đồng bộ sang Giá gốc), mô tả ngắn và `ToggleSwitch` trạng thái.
  - Cột phải: Giá gốc, Giá bán lẻ, Giá sỉ/CTV, Giá khuyến mãi (nếu có), Giá sinh viên (nếu có) và bảng tính lợi nhuận/cảnh báo bán dưới vốn theo thời gian thực.
- Nâng cấp backend [packageProductService.js](backend/src/domains/products/services/packageProductService.js) (`getAllCatalogProductNames` trả thêm `category`), [productService.js](backend/src/domains/products/services/productService.js) (`createProduct` / `updateProduct` khớp hoặc tạo đúng `product.product`, lưu `variant`, `variant_price` và tùy chọn chèn `supplier_cost` + emit `SUPPLIER_COST_ADDED` trong cùng Knex transaction) và [productController.js](backend/src/domains/products/controllers/productController.js).
- Kiểm thử: `npm --prefix backend test` đạt **204/204** trên 24 suite (gồm [productCreateWithSupplier.test.js](backend/tests/unit/productCreateWithSupplier.test.js) dùng mock transaction/DB); `npm --prefix frontend run build` (`tsc && vite build`) thành công trong `8.08s`; kiểm tra UTF-8/BOM đạt trên 12 file liên quan (`UTF8_OK 12`). Chưa kiểm thử end-to-end với PostgreSQL và trình duyệt thực tế.

## Sắp xếp lại thứ tự Giá Sỉ / CTV trước Giá Bán Lẻ trong Form Bảng Giá

- Đổi thứ tự hiển thị **Giá Sỉ / CTV (Đại lý)** trước **Giá Bán Lẻ (Khách lẻ)** (kèm thứ tự thẻ Lợi nhuận dự kiến tương ứng) trong [PricingCreateEditModal.tsx](frontend/src/features/pricing/components/PricingCreateEditModal.tsx) (áp dụng cho cả Tạo mới và Sửa giá) và [SupplierCostModal.tsx](frontend/src/features/pricing/components/SupplierCostModal.tsx).
- Kiểm thử: `npm --prefix frontend run build` (`tsc && vite build`) thành công trong `11.13s`; kiểm tra UTF-8/BOM đạt (`UTF8_OK`).


## Dọn mã không còn đường gọi — Lô 1

- Gỡ 6 module External API cũ và 2 module Finance đã mất điểm gọi. Đối chiếu daily 01/11, 02/11, 09/11, 10/11 và 24/11 với Git và cây import hiện hành.
- Gỡ bản `updateCatalogItem` nội bộ trong `warehouseSlotService` và hàng đợi `processQueue` cũ trong `telegramClient`. Daily 09/11 và 03/11 ghi lại luồng Warehouse và Notification Hub hiện hành.
- Frontend build đạt. Chromium với API giả lập mở được `/external-api-config` và `/finance`. Backend unit test đạt 204/204. Unified Notification Hub integration đạt trên PostgreSQL 16 cô lập với 68 migration.
- Warehouse integration có 5 kết quả đạt và 4 thất bại, gồm 3 ca và suite cha. Lỗi liên quan đến dấu slash cuối URL, trạng thái slot và fixture activation key thiếu `id_order`. Kết quả tương tự khi nạp lại hai module backend từ HEAD trên database test riêng.

## Dọn logic trùng sau refactor — Lô 2

- Gỡ bản sao calculateInstallmentState trong installmentService, dùng lại financeNumber và giữ điểm gọi qua Finance Hub. Gỡ formatShorthand, isTickVisible và getConfigObj sau khi kiểm tra tham chiếu.
- Frontend build đạt. Chromium với API giả lập mở được /dashboard và /system-config. Backend unit test đạt 204/204. So sánh 64 tổ hợp trạng thái và số tiền với bản trước khi dọn cho kết quả giống nhau.
- PostgreSQL 16 cô lập chạy 68 migration. Finance integration đạt TC-01 đến TC-03, dừng ở TC-04 vì lãi gộp đơn mẫu là 0. Kết quả tương tự khi nạp lại installmentService từ HEAD.

## Nghiệm thu bài kiểm thử hòa vốn trên PostgreSQL local

- TC-04 dùng doanh thu và giá vốn đã hạch toán vào tổng hợp ngày 05/10. Kết quả 15 triệu doanh thu, 2 triệu giá vốn, 13 triệu lãi gộp, còn 5 triệu sau khi bù chi phí.
- TC-05 kiểm tra tiền tiết kiệm cá nhân trong phần tài sản cá nhân theo Daily 02/11; tổng tài sản Shop khớp số dư Shop. Fixture được dọn theo ID.
- Finance Break-even đạt 6/6 trên database test PostgreSQL local có sẵn. Không clone database hoặc chạy migration. Phạm vi kiểm thử bắt đầu từ dữ liệu đã hạch toán.

## Bản đồ hệ thống phục vụ refactor

- Tạo [bản đồ hệ thống](../docs/architecture/system-map/README.md) và [HTML tra cứu offline](../docs/architecture/system-map/index.html) cho admin_orderlist và otp_portal. Bộ tài liệu có 8 mục, 6 sơ đồ và bảng dẫn chứng theo luồng.
- Ghi rõ các điểm cần xác minh trước khi refactor, gồm đối soát credit thiếu, báo cáo ngày của credit đủ, hai đường hoàn tất thanh toán và quy tắc khớp NCC. Topology triển khai được đọc từ cấu hình repo.
- Nghiệm thu 77 đích liên kết, UTF-8, BOM, mojibake và Chromium ở khổ desktop/mobile. Kiểm tra mục lục và bộ lọc từ khóa. Không chạy giao dịch hay thay đổi mã nguồn trong đợt lập bản đồ.

## Sơ đồ tương tác trong bản đồ hệ thống

- Nâng cấp HTML offline để hiển thị 6 sơ đồ SVG với 64 đường nối, phóng to, thu nhỏ, vừa khung, kéo và chọn khối để mở bảng giải thích cùng nguồn liên quan.
- Chromium xác nhận 6 sơ đồ, 2 đường nét đứt cần xác minh, thao tác zoom, kéo, chọn, tìm kiếm và khổ mobile 390 px. Kiểm tra liên kết và UTF-8/BOM/mojibake đạt.

## Tái hiện thanh toán credit thiếu rồi chuyển khoản bù

- Trên PostgreSQL local mydtbmav_credit_test, đơn 100.000 đồng dùng 60.000 đồng credit, sau đó webhook nhận 40.000 đồng cùng mã đơn. Số dư Shop tăng đúng 40.000 đồng và gửi lại webhook được nhận diện là trùng.
- Kết quả hiện hành: matched false, biên lai UNALLOCATED, đơn UNPAID, 0 phân bổ và 0 dòng giá vốn NCC. Hai ca credit sẵn có đạt, ca hồi quy mới thất bại tại bước khớp đơn. Đã kiểm tra dọn tài khoản, biên lai và sự kiện webhook thử nghiệm.
- Luồng webhook đơn lẻ đang so số tiền nhận với giá đơn và chưa tính credit_paid_amount. Lô này ghi nhận bằng chứng, chưa sửa mã thanh toán hoặc cách hạch toán.

## Sửa đối soát phần chuyển khoản sau credit

- Webhook đơn lẻ dùng giá có suffix trừ credit đã áp dụng. Chỉ phân bổ khi xác định được một ứng viên nếu có đơn dùng credit. Ca sai tiền và ca trùng ứng viên giữ biên lai chưa phân bổ.
- PostgreSQL local mydtbmav_credit_test: credit 5/5, backend unit 204/204. Ca chính nhận và phân bổ 40.002 đồng, đưa đơn sang PAID và ghi đúng một khoản công nợ NCC. ORDER_PAID phân biệt số tiền thực nhận 40.002 đồng và giá trị thanh toán 100.002 đồng.
- Suite webhook tài khoản đạt 4/5. TC-05 replay tiền ra thất bại tương tự khi nạp các module từ HEAD trên cùng database local. Không sửa nhánh đó trong lô này.

## Liên kết biên lai webhook với sổ cái và sửa gửi lại tiền ra

- Thêm receipt_id nullable, khóa ngoại và ràng buộc duy nhất trong financial_account_ledger. Webhook mới ghi liên kết bằng ID biên lai; transaction_id SePay vẫn dùng để tìm biên lai và lưu tham chiếu giao dịch.
- Nhánh tiền ra gửi lại kiểm tra liên kết trực tiếp, đồng thời bảo vệ bút toán tiền ra lịch sử chưa có receipt_id. Ca va chạm với mã tham chiếu tiền vào và hai lần gọi đồng thời ghi đúng một bút toán tiền ra, giảm đúng 91.357 đồng.
- Migration chạy trên PostgreSQL test local mydtbmav_credit_test. Webhook tài khoản đạt 5/5, credit đạt 5/5, backend unit đạt 204/204. Dữ liệu lịch sử chưa được backfill. Chưa triển khai production.
