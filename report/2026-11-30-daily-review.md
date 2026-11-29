
## Netflix portal — xác minh đơn PAID (30/11/2026)

- Xác minh mã đơn và tài khoản cho cả bốn thao tác Netflix. Đơn phải có trạng thái PAID, còn hiệu lực và khớp gói.
- Đọc TK/MK hiện hành từ Kho Gói Sản Phẩm và profile/PIN từ slot của đơn. Ba form mã/link dùng đúng provider được cấu hình cho từng form.
- Đạt 208 unit test backend và build otp_portal. Playwright với API giả lập đạt kiểm tra nhập đủ hai trường, hiển thị profile/PIN và lấy lại MK mới.
- Chưa triển khai production hoặc gọi provider thật.

## Tinh gọn Header & nút Trở về cho `otp_portal`

- Loại bỏ toàn bộ nút điều hướng thừa (`Trang Chủ`, `Bảng Giá`, `Hệ Thống`) khỏi góc phải thanh header trong [App.tsx](../../otp_portal/src/App.tsx), chỉ giữ lại trạng thái `Hệ thống trực tuyến` và nút `Hướng Dẫn` để người dùng thao tác qua hai thẻ điều hướng chính bên dưới ở trang chủ.
- Bổ sung nút `Trở về` (quay về giao diện Home `/`) ở góc trái thanh header khi đang ở `/system/*`, `/price` hoặc `/price-seller` (định vị góc trái màn hình ở breakpoint `2xl` và xếp cùng hàng bên trái logo ở màn hình nhỏ hơn để không che khuất logo).
- Kiểm thử đạt: `otp_portal` (`tsc && vite build`) **PASS**, Playwright xác nhận đủ ba tuyến `/`, `/system/netflix-otp`, `/price`, và kiểm tra UTF-8 / không BOM trên `App.tsx` đạt. Chưa triển khai production.

## Kết nối nhật ký truy cập IP production

- Nginx ghi IP và timestamp vào /var/log/mavryk-traffic/traffic.log. IP từ Cloudflare chỉ được dùng khi kết nối đến từ dải IP Cloudflare. Nhật ký xoay vòng hằng ngày, giữ 14 bản.
- Backend production nhận TRAFFIC_ACCESS_LOG_DIR=/var/log/mavryk-traffic và mount chỉ đọc qua compose.traffic-vps.yml. Đã bổ sung cùng mount vào Docker Compose trong workspace để đưa vào lần phát hành kế tiếp.
- nginx -t, logrotate debug và API health đạt. Dịch vụ đọc log trong container trả available=true và đếm được lượt truy cập mới. GeoIP chưa cấu hình.
- Lần deploy kế tiếp cần bao gồm thay đổi docker-compose.yml vì deploy.sh chỉ đọc file Compose chính.
