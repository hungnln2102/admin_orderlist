# Báo cáo nghiệm thu ngày 2026-12-03

## Android · Kết nối API admin qua OTA

- Đổi URL mặc định và cấu hình đóng gói sang `https://admin.mavrykpremium.com`. Màn hình kiểm tra kết nối đọc đúng trạng thái PostgreSQL từ `GET /api/health`.
- TypeScript đạt. API thật trả `ok`, `database: connected`, phiên bản `2.0.0`. Đã thử nhánh lỗi HTTP 500, lỗi mạng và phản hồi sai định dạng.
- OTA Android kênh `preview`, runtime `1.0.0`, update `01a237b2-c33d-7ff2-8a93-3f6f40283dc2`. Đã tải lại bundle từ EAS, đối chiếu SHA-256 và xác nhận URL mới trong bundle. Chưa có điện thoại qua ADB để thử áp dụng OTA.
- Kiểm tra bổ sung qua ADB xác nhận điện thoại tải, áp dụng OTA và hiển thị API cùng cơ sở dữ liệu đã kết nối.

## Android · Ghi nhận mẫu thông báo VPBank

- APK `1.1.0`, version code `2`, đã cài đè thành công qua ADB. Chế độ chờ do người dùng bật, thu một mẫu VPBank NEO trước parser và lưu cục bộ các trường đã che định danh. App giữ mẫu cũ đến khi nhận mẫu mới hoặc người dùng xóa.
- Build, TypeScript và 7 bài kiểm thử Kotlin đạt. Chưa có thông báo VPBank NEO thật để đối chiếu cấu trúc.


## Android & Backend · Đồng bộ biến động VPBank NEO vào `financial_accounts`

- Đối chiếu ảnh chụp thông báo thật trên app (`title` chứa biến động `+`/`-`, `body` gồm `Tài khoản: XX****YY`, `Số dư: ... ₫` và dòng nội dung bên dưới). Sửa [VpbankParser.kt](file:///d:/Desktop/admin/admin_orderlist/mobile/expo-admin-app/modules/vpbank-notifications/android/src/main/java/expo/modules/vpbanknotifications/VpbankParser.kt) để đọc biến động từ `title`, tách `accountMask`, `balance` và `content`, đồng thời nâng cấp [VpbankStore.kt](file:///d:/Desktop/admin/admin_orderlist/mobile/expo-admin-app/modules/vpbank-notifications/android/src/main/java/expo/modules/vpbanknotifications/VpbankStore.kt) lưu tách biệt theo từng tài khoản kèm hàng đợi đồng bộ nền qua [VpbankSyncClient.kt](file:///d:/Desktop/admin/admin_orderlist/mobile/expo-admin-app/modules/vpbank-notifications/android/src/main/java/expo/modules/vpbanknotifications/VpbankSyncClient.kt) và giao diện [VpbankNotificationsCard.tsx](file:///d:/Desktop/admin/admin_orderlist/mobile/expo-admin-app/src/features/vpbank-notifications/components/VpbankNotificationsCard.tsx). Tăng `version`/`runtimeVersion` lên `1.2.0` (`versionCode: 3`) tại [app.json](file:///d:/Desktop/admin/admin_orderlist/mobile/expo-admin-app/app.json).
- Backend bổ sung endpoint `POST /api/webhooks/vpbank-notifications` xác thực `VPBANK_MOBILE_INGEST_KEY` theo `timingSafeEqual` ([sepayAuth.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/webhooks/services/sepayAuth.js), [webhookController.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/webhooks/controllers/webhookController.js), [routes.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/webhooks/routes.js)) và [vpbankAppNotificationService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/finance/services/vpbankAppNotificationService.js): khớp duy nhất 1 tài khoản VPBank theo `accountMask`, lấy `balance` từ thông báo làm nguồn sự thật cập nhật `financial_accounts`, ghi sổ cái `financial_account_ledger` / `personal_debit_transaction_logs`, tự gán danh mục theo từ khóa, chống trùng theo `business_key`, chống ghi đè ngược khi tin cũ đến muộn và phát Domain Event qua Outbox.
- Kiểm thử: 218/218 unit test backend và 1/1 kiểm thử tích hợp trên PostgreSQL cô lập đều đạt; `scan_text_errors.py` đạt trên toàn bộ file chỉnh sửa. Chưa chạy Gradle Kotlin test và build APK trên máy hiện tại (chưa cài Android SDK/`node_modules` mobile trên máy này).

## Gói sản phẩm · Hiển thị gói GoogleOne chưa liên kết

- PostgreSQL production xác nhận 15 gói GoogleOne, gồm 5 gói có slot và 10 gói chưa liên kết. Truy vấn đã chỉnh trả đủ 15 bản ghi trong giao dịch chỉ đọc.
- Trang quản trị hiển thị các gói chưa liên kết ở chế độ chỉ xem. Các gói này chỉ tăng tổng số gói. API mặc định vẫn chỉ trả gói có slot.
- 218 unit test backend đạt. Build frontend và Playwright với dữ liệu giả lập đạt trên desktop và mobile, gồm bộ đếm, lọc, tìm kiếm và xem chi tiết.
- Nút Xuất Excel hiện chỉ hiện thông báo. Bản sửa tại workspace chưa triển khai lên production.
