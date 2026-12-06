# Nghiệm thu ngày 2026-12-06

## Kích hoạt xác thực đồng bộ VPBank trên production

- Đã tạo mã ngẫu nhiên 256 bit, lưu trong `backend/.env.docker` trên production và khởi tạo lại riêng container backend bằng image đang chạy.
- Container báo `healthy`. API công khai trả HTTP 200 và xác nhận PostgreSQL đã kết nối. Endpoint VPBank trả HTTP 401 với mã sai và HTTP 400 khi mã đúng đi kèm payload rỗng. Payload kiểm tra dừng ở bước kiểm tra dữ liệu đầu vào.
- Đã bàn giao mã qua clipboard Windows. Nghiệm thu thông báo thật còn chờ nhập mã trên Android và đối chiếu bản ghi sau đồng bộ.

## Màn hình khởi động và tiến độ OTA Android

- Màn hình khởi động đọc trạng thái `expo-updates`, hiển thị phần trăm tải thật khi có dữ liệu và tự mở lại để áp dụng bản đã tải. Người dùng có thể vào bản hiện tại trong lúc kiểm tra hoặc tải. Màn hình chờ có giới hạn 8 giây.
- Màn hình chính hiển thị ID, ngày, runtime và nguồn bản đang chạy. Kiểm tra TypeScript, xuất bundle Android và mô phỏng trạng thái cập nhật đều đạt.
- APK cục bộ được xác minh có runtime `1.1.0`, còn cấu hình Expo trong repo là `1.2.0`. Chưa phát OTA và chưa thử trên thiết bị Android vì ADB chưa có thiết bị kết nối.
- Đã phát OTA Android lên kênh `preview` với update ID `01a24762-6142-7d12-8c4c-e26d82e0fc75`, runtime `1.2.0`, thời điểm `2026-12-05T18:05:59.490Z`. Endpoint Expo trả HTTP 200 cho runtime `1.2.0` và HTTP 204 cho runtime `1.1.0`, nên APK runtime `1.1.0` không nhận bản này.
- Đã tải bundle từ CDN bằng header xác thực trong phần mở rộng manifest Expo. CDN trả HTTP 200 và SHA-256 khớp manifest.

## Xuất và cài đè APK Android 1.2.0

- Expo prebuild đồng bộ cấu hình Android từ `app.json`. Typecheck và Gradle `assembleRelease` đạt. APK `mobile/expo-admin-app/dist/mavrykpremium-1.2.0-preview.apk` có `versionCode 3`, runtime `1.2.0`, kênh `preview` và cùng chứng thư ký với bản `1.1.0`.
- Đã cài đè qua ADB, xác nhận package lên `1.2.0` và thời điểm cài lần đầu được giữ. Nhật ký Expo ghi nhận tải xong OTA `01a24762-6142-7d12-8c4c-e26d82e0fc75` trong lần mở đầu, đồng thời ghi một lỗi `UpdateFailedToLoad`. Lần mở lại sau đó kết thúc kiểm tra mà không có bản mới. Thiết bị đang khóa nên chưa đối chiếu được ID bản đang chạy trên giao diện.

## Android Emulator riêng cho admin_orderlist

- Cài SDK riêng tại `%LOCALAPPDATA%\admin_orderlist\android-sdk`, gồm Emulator, Platform 35/36, system image Google APIs `x86_64` và WHPX. Tạo AVD `admin_orderlist_api35` tại `%LOCALAPPDATA%\admin_orderlist\avd`.
- APK ARM gây crash `libreactnative.so` trên máy ảo x64. Đã build APK riêng với `-PreactNativeArchitectures=x86_64`, cài thành công và mở app trên `emulator-5554`. App xác nhận runtime `1.2.0`, nguồn `Bản OTA · preview`, API `https://admin.mavrykpremium.com`.
- Đã cấu hình [`.vscode/settings.json`](file:///E:/Project/admin_store/admin_orderlist/.vscode/settings.json) để extension Android Emulator dùng SDK và AVD riêng của `admin_orderlist`.

## Xóa đơn chưa thanh toán cùng mã kích hoạt

- Luồng xóa đơn loại đơn khỏi đợt thanh toán đang chờ, xóa key chưa sử dụng trước đơn và ghi Outbox trong cùng giao dịch. Kiểm tra lịch sử thanh toán, dữ liệu sử dụng key và phân bổ chi phí trước khi xóa.
- Đã qua 207 unit test, build frontend, 8 ca tích hợp activation key và ca tích hợp tài chính đơn nhập trên PostgreSQL 16 cô lập. Chưa thao tác với đơn thật MAVCF0M21.
