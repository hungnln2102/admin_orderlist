# Báo cáo nghiệm thu ngày 2026-12-03

## Android · Kết nối API admin qua OTA

- Đổi URL mặc định và cấu hình đóng gói sang `https://admin.mavrykpremium.com`. Màn hình kiểm tra kết nối đọc đúng trạng thái PostgreSQL từ `GET /api/health`.
- TypeScript đạt. API thật trả `ok`, `database: connected`, phiên bản `2.0.0`. Đã thử nhánh lỗi HTTP 500, lỗi mạng và phản hồi sai định dạng.
- OTA Android kênh `preview`, runtime `1.0.0`, update `01a237b2-c33d-7ff2-8a93-3f6f40283dc2`. Đã tải lại bundle từ EAS, đối chiếu SHA-256 và xác nhận URL mới trong bundle. Chưa có điện thoại qua ADB để thử áp dụng OTA.
- Kiểm tra bổ sung qua ADB xác nhận điện thoại tải, áp dụng OTA và hiển thị API cùng cơ sở dữ liệu đã kết nối.

## Android · Ghi nhận mẫu thông báo VPBank

- APK `1.1.0`, version code `2`, đã cài đè thành công qua ADB. Chế độ chờ do người dùng bật, thu một mẫu VPBank NEO trước parser và lưu cục bộ các trường đã che định danh. App giữ mẫu cũ đến khi nhận mẫu mới hoặc người dùng xóa.
- Build, TypeScript và 7 bài kiểm thử Kotlin đạt. Chưa có thông báo VPBank NEO thật để đối chiếu cấu trúc.
