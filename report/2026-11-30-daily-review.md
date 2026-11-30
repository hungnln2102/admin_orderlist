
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

## Đồng bộ quy tắc match_rule cho cổng OTP Netflix

- Nguyên nhân gốc trên VPS: 4/4 gói Netflix trong `warehouse.package_products` lưu `match_rule = "information_order"`, trong khi `netflixPortalAccessService.js` chỉ chấp nhận `"slot"`, `"both"`, `"information"` nên trả `null` (`NETFLIX_ORDER_ACCESS_DENIED`) và API `/api/public/otp/netflix/household` báo HTTP 400 `"Vui lòng liên hệ admin."`.
- Tách helper dùng chung `matchesPackageOrderRule` tại [packageMatchRule.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/products/utils/packageMatchRule.js) và tái sử dụng cho [packageProductService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/products/services/packageProductService.js), [slotCostService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/warehouse/services/slotCostService.js) và [netflixPortalAccessService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/system/services/netflixPortalAccessService.js), bảo đảm `"information_order"` khớp đồng nhất theo `information_order`.
- Bổ sung `reason: err.message` vào log cảnh báo nội bộ nhánh `isNetflix` tại [publicOtpRoutes.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/system/routes/publicOtpRoutes.js#L137) và thêm kiểm thử `match_rule = "information_order"` trong [netflixPublicOtp.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/unit/netflixPublicOtp.test.js).
- Kiểm thử: `node --test tests/unit/netflixPublicOtp.test.js tests/unit/otpProviderService.test.js tests/unit/package_categories.test.js tests/unit/portalUrlConfigService.test.js` đạt **36/36 PASS**. Toàn bộ `npm --prefix backend test` đạt **201/206 PASS** (5 lỗi còn lại do máy local thiếu package `@aws-sdk/client-s3` và dependency của `trafficIpService.js` trong `node_modules`). Chưa commit/push hay deploy lên VPS.


## Hiển thị nhà cung cấp trong chi tiết đơn nhập

- Sửa điều kiện ẩn ô nhà cung cấp trong OrderTable.tsx. Đơn nhập hiển thị Nhà cung cấp và dùng Chưa xác định khi thiếu dữ liệu.
- Production đã có purchase_orders.supplier_id kiểu bigint. 79/79 đơn nhập có NCC hợp lệ và khớp order_list.supply_id. MAVNTZ65H có supplier_id 11 (Member Ji). Không cần migration hay cập nhật dữ liệu.
- Frontend build và kiểm tra UTF-8 đạt. GitHub Actions 46455217192 hoàn tất CI/CD cho commit 7d8ac03d. VPS xác nhận đúng commit và backend healthy.

## Sửa định tuyến tạo đơn nhập MAVN

- Form tạo đơn gán `order_kind` từ chế độ nhập hàng để API client chọn đúng endpoint.
- Kiểm tra kiểu dữ liệu frontend bằng `tsc --noEmit` đạt. Giả lập gửi form đạt 3/3 trường hợp: tab Nhập hàng, mã MAVN ngoài tab Nhập hàng và đơn bán MAVC. Đã xác minh cờ Lưu kho bật, Lưu gói tắt trong yêu cầu đơn nhập.
- Kiểm thử dùng API giả lập. Chưa xác minh lưu đơn vào cơ sở dữ liệu hay triển khai production.
