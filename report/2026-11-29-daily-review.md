# Daily Review 2026-11-29

## Đối soát đơn lẻ theo đúng số tiền trên QR

- Webhook chỉ hoàn tất đơn lẻ khi số tiền bằng số phải chuyển của đúng một ứng viên. Áp dụng giá có suffix, số phải trả sau credit và giá Catalog có suffix đối với đơn gia hạn. Nội dung chuyển khoản không làm thay đổi điều kiện khớp đơn lẻ.
- Phân bổ thủ công biên lai tiền vào cho phép bỏ đúng suffix. Khoản thiếu thêm bị từ chối trước khi ghi phân bổ.
- PostgreSQL local: QR 200.002 đồng khớp đúng đơn; chuyển giá gốc giữ UNALLOCATED và có thể phân bổ thủ công; năm đơn đều chờ 200.000 đồng giữ UNPAID; gửi lại không cộng tiền lần hai. Credit 5/5, webhook tài khoản 5/5. Đã dọn fixture theo ID.

## Đối soát QR gộp và số còn thiếu theo đợt

- Webhook chỉ hoàn tất đợt còn hiệu lực khi đúng tổng QR, xác minh được tài khoản nhận và khớp một đợt. Mã MBP không bỏ qua số tiền. Nếu đơn con đã đổi trạng thái, đã dùng credit hoặc phân bổ không khớp tổng, giữ biên lai chưa phân bổ để đối soát.
- PostgreSQL local: QR 300.004 đồng phân bổ 100.000 và 200.004 đồng, chênh lệch từng đơn bằng 0. Kiểm tra thiếu suffix có mã MBP, sai tài khoản, trùng đợt, gửi lại và hiển thị thiếu thật đều đạt. Fixture đã dọn.
- Backend unit 204/204, credit 5/5, webhook tài khoản 5/5, frontend build đạt. Chưa triển khai production.

## Tạo bảng đơn nhập và ánh xạ ID

- Sao chép 76 đơn MAVN từ database local `mydtbmav` vào `business.purchase_orders`. ID mới 1–76, ID kế tiếp 77. Tổng giá nhập 10.883.699 đồng; đối chiếu từng trường không có dòng lệch.
- Bảng `business.purchase_order_id_map` lưu ánh xạ bên dưới. `product_id` giữ định danh catalog cũ; 76/76 mã hiện khớp variant trên local. Giữ trạng thái gốc, ngày tạo/cập nhật và ngày nghiệp vụ/ngày hết hạn theo giờ Việt Nam.
- Database test local có sẵn: sao chép và đối chiếu 77/77 dòng. Nguồn local và 82 dòng công nợ, 317 dòng nhật ký slot vẫn giữ nguyên. Luồng ứng dụng vẫn dùng nguồn hiện tại.

| ID cũ | ID mới | Mã đơn |
|---:|---:|---|
| 846 | 1 | MAVN252220AHKYOJ |
| 864 | 2 | MAVN946730TROMZH |
| 912 | 3 | MAVNBJ82Q |
| 932 | 4 | MAVN8Y439 |
| 948 | 5 | MAVN8RYZR |
| 990 | 6 | MAVNTN8PR |
| 991 | 7 | MAVN284K7Q |
| 992 | 8 | MAVN9F31B2X |
| 993 | 9 | MAVNPQ88LM4 |
| 994 | 10 | MAVN6120THN9 |
| 995 | 11 | MAVNWX3DK8R |
| 996 | 12 | MAVN7JH42C1M |
| 997 | 13 | MAVNZA19NU56 |
| 1027 | 14 | MAVNQEU86 |
| 1040 | 15 | MAVNDCZEP |
| 1042 | 16 | MAVN5YRMZ |
| 1049 | 17 | MAVNY2VJ8 |
| 1059 | 18 | MAVNQJKWS |
| 1070 | 19 | MAVN2AMQA |
| 1072 | 20 | MAVNT4ZEU |
| 1073 | 21 | MAVNPV5P5 |
| 1086 | 22 | MAVN2FZ28 |
| 1091 | 23 | MAVNS78FD |
| 1107 | 24 | MAVNTSYDC |
| 1108 | 25 | MAVNQFSA3 |
| 1111 | 26 | MAVN3DWMC |
| 1112 | 27 | MAVNP8LGA |
| 1126 | 28 | MAVN3ETHV |
| 1134 | 29 | MAVNCPZVT |
| 1136 | 30 | MAVNZJR69 |
| 1146 | 31 | MAVNKQMKZ |
| 1148 | 32 | MAVNYNG4K |
| 1149 | 33 | MAVND2YMB |
| 1153 | 34 | MAVNKQY6M |
| 1162 | 35 | MAVNY276B |
| 1163 | 36 | MAVNTUXB3 |
| 1164 | 37 | MAVNK3WXK |
| 1165 | 38 | MAVNRZARK |
| 1169 | 39 | MAVNMQGN3 |
| 1173 | 40 | MAVNJM66Z |
| 1175 | 41 | MAVNWWSEP |
| 1180 | 42 | MAVNM492K |
| 1182 | 43 | MAVNW9U99 |
| 1183 | 44 | MAVNQB92F |
| 1189 | 45 | MAVNVAS7A |
| 1192 | 46 | MAVNEWECB |
| 1194 | 47 | MAVNCPFF4 |
| 1204 | 48 | MAVNQA4MX |
| 1241 | 49 | MAVNQXPBH |
| 1250 | 50 | MAVNY68JT |
| 1263 | 51 | MAVNFQN7E |
| 1270 | 52 | MAVNTX7MQ |
| 1278 | 53 | MAVNS5ECR |
| 1282 | 54 | MAVNQR37Y |
| 1289 | 55 | MAVN5DGJU |
| 1291 | 56 | MAVNNDHGX |
| 1296 | 57 | MAVN5XUSH |
| 1312 | 58 | MAVNLFA9V |
| 1318 | 59 | MAVN6JFLG |
| 1326 | 60 | MAVNP3R5G |
| 1328 | 61 | MAVNAGJPQ |
| 1336 | 62 | MAVNWX5B3 |
| 1338 | 63 | MAVNXUQB8 |
| 1352 | 64 | MAVN954U5 |
| 1356 | 65 | MAVNVJM7A |
| 1359 | 66 | MAVNLZUDR |
| 1360 | 67 | MAVNMB3ZK |
| 1361 | 68 | MAVNR2E5M |
| 1362 | 69 | MAVN2HPMY |
| 1363 | 70 | MAVNM7MZK |
| 1364 | 71 | MAVNTZ65H |
| 1365 | 72 | MAVNVPGES |
| 1387 | 73 | MAVNCCEG5 |
| 1420 | 74 | MAVNYIRHQ |
| 1424 | 75 | MAVN8SHZY |
| 1425 | 76 | MAVNMY4PK |

## Giữ ID gốc khi sao chép đơn nhập

- Quyết định này thay thế dãy ID 1–76 và danh sách mapping ở mục trước. Bảng mới giữ trực tiếp ID của từng đơn nguồn. Database không còn bảng mapping.
- Migration 20261129000001 được sửa tại chỗ và chạy lại trên hai database local. PostgreSQL mydtbmav khớp 76/76 dòng và tổng giá nhập 10.883.699 đồng, ID lớn nhất 1425, sequence kế tiếp 1426. Test local khớp 77/77 dòng, sequence kế tiếp 1431.
- Đối chiếu trước/sau xác nhận 76 dòng nguồn, 82 dòng giá vốn NCC và 317 dòng log slot trên mydtbmav. Chưa chuyển API hoặc áp dụng lên production.

## Chuyển nguồn dữ liệu đơn nhập MAVN sang purchase_orders

- Dùng lại migration 20261129000001. Giữ ID gốc, bảo toàn trường nghiệp vụ dùng bởi kho và thêm khóa ngoại purchase_order_id cho sổ giá vốn NCC và nhật ký chi phí slot. Không xóa nguồn order_list và không tạo bảng mapping.
- mydtbmav khớp 76/76 đơn, tổng giá nhập 10.883.699 đồng, ID 846–1425, 82 liên kết giá vốn và 317 liên kết slot. Database test khớp 77 đơn, 82 và 57 liên kết tương ứng trước khi chạy fixture.
- Chuyển tạo, xem, sửa, hủy, gia hạn MAVN sang /api/purchase-orders. Giữ danh sách hết hạn/đã hủy phân trang kết hợp và dùng loại đơn để tách thao tác. Hủy đơn nhập giữ bản ghi và lịch sử. Kho, gói, log slot, scheduler, sổ NCC và các điểm tổng hợp/tra cứu đã được cập nhật. Luồng thanh toán bán hàng và tra cứu đơn khách OTP loại đơn nhập lịch sử.
- PostgreSQL test local đạt vòng đời đơn nhập, ba lựa chọn lưu kho/gói và chạy lại upsert phí slot có delta 0. Bài test import_order_finance xác minh outbox, công nợ và hai loại đơn trùng số ID, dọn theo fixture. Webhook và credit đều 5/5, unit backend 204/204, frontend build đạt, 9 kiểm tra API frontend qua mock đạt. Smoke đọc mydtbmav đạt danh sách 12 đang hoạt động + 61 hết hạn + 3 đã hủy, 26 gói, sổ NCC, log slot và Dashboard.
- Đã áp dụng migration phụ thuộc liên kết gói/slot có sẵn trên DB test local để chạy ca tạo gói. Chưa chạy E2E trình duyệt với server thật, gửi thông báo hoặc kiểm tra provider OTP live. mydtbmav còn thiếu migration ledger receipt_id của thay đổi webhook trước đó. Chưa triển khai production.

## Loại bộ lọc tiền tố khỏi truy vấn đơn bán

- Các truy vấn runtime đã đổi bộ lọc tiền tố trên order_list sang NOT EXISTS đối chiếu mã với purchase_orders. Kho, Dashboard, hóa đơn, webhook, cấp suffix, OTP, activation và cron dùng cùng phạm vi loại bản sao lịch sử.
- Sửa, hủy, gia hạn và QR đơn nhập dùng loại đơn từ API/bảng nguồn. Sổ NCC và thông báo tra dữ liệu nhập từ purchase_orders. Script tổng hợp và nhập sandbox dùng nguồn chi phí nhập từ bảng mới.
- Local đối chiếu đủ 76/76 mã nguồn. Smoke truy vấn đơn bán bỏ bản sao đúng theo mã, đơn nhập vẫn tra được, Dashboard và phí slot đọc được. Unit 204/204, credit 5/5, webhook 5/5, vòng đời đơn nhập và frontend build đạt. Chưa chạy script nhập V1 hoặc provider OTP live.

## Hoàn tất chuyển liên kết đơn nhập sang purchase_orders

- Biên lai chọn nguồn theo loại phân bổ. Sổ NCC và log slot dùng purchase_order_id khi trỏ đến đơn nhập. Sự kiện phát loại đơn tường minh và tra NCC theo đúng bảng khi có loại đơn. Script nhập V1 chỉ ghi đơn nhập vào purchase_orders và gán khóa NCC tương ứng. Bỏ nhánh Dashboard theo giờ vì không có bộ lọc nào chọn chế độ này.
- Đồng bộ mydtbmav bằng hàm trong migration hiện có. Giữ 76 đơn nhập, 76 bản sao và tổng giá nhập 10.883.699 đồng. Giữ đủ 82 liên kết sổ NCC và 317 liên kết log slot. Số dòng còn đồng thời mang khóa đơn nhập và khóa cũ giảm về 0 ở cả hai bảng.
- Unit backend đạt 204/204. Integration vòng đời đơn nhập, công nợ, outbox và cách ly ID đạt trên mydtbmav_credit_test có sẵn. Smoke đọc biên lai, Dashboard và log slot trên mydtbmav đạt. Suite biên lai chuyên biệt chưa chạy được do schema test cũ thiếu credit_paid_amount và migration nền vướng lỗi personal_assets is not a view. Chưa chạy script nhập V1, OTP live hoặc triển khai production.
## Gỡ importer V1, chuẩn hóa trạng thái thanh toán NCC và gom webhook SePay

- Gỡ script nhập V1 và các lệnh chạy trong hồ sơ lưu trữ. Đưa bốn đường dẫn backend SePay về một handler xác thực, giữ alias vì VPS vẫn ghi nhận POST thành công từ đường /bot/payment_sepay/ và chưa xác nhận chuyển cấu hình tại SePay.
- Áp dụng migration 20261129000002 trên VPS bằng bản triển khai chỉ gồm thay đổi NCC, webhook và importer. Kết quả 471 PAID, 8 UNPAID, một dòng lỗi dấu ID 522 giữ nguyên và hiển thị Chưa xác định. Đối chiếu đủ 480 dòng, tổng giá vốn 89.111.681 đồng và công nợ các dòng UNPAID 1.321.096 đồng ở cả hai phía của migration. Bản sao ID và trạng thái trước migration lưu cùng gói triển khai VPS.
- Unit backend 204/204, frontend build, integration đơn nhập/công nợ và kiểm thử bốn đường dẫn SePay với handler giả lập đạt. Trên VPS, backend healthy, frontend HTTP 200, nginx -t đạt và cả URL chuẩn lẫn alias đang dùng trả HTTP 401 khi thiếu xác thực. Bản triển khai này chưa đưa migration purchase_orders lên VPS và chưa đẩy Git.

## Bảng giá CTV riêng tư (`/price-seller`) dùng chung giao diện `/price`

- Bổ sung tuyến `/price-seller` trên `otp_portal` dùng chung hoàn toàn hệ thống giao diện bảng giá với `/price` (`PublicPricePage`, `PricingCategorySidebar`, `PricingTable`, `usePublicPriceList`) qua tham số chế độ `public` / `seller` để mọi thay đổi UI tự đồng bộ hai nơi. Khi truy cập `/price-seller`, cổng xác minh (`SellerKeyGate`) luôn hiển thị trước khi tải dữ liệu, ẩn hoàn toàn cột `Khuyến mãi` sau khi mở khóa và đổi nhãn cột giá thành `Giá CTV`.
- Backend (`publicPricingService.js` + `publicOtpRoutes.js`) dùng chung hàm truy vấn theo bậc giá, mở endpoint `POST /api/public/price-list/seller` (`Cache-Control: no-store`, giới hạn 10 lần nhập sai/phút/IP trả HTTP 429) xác minh hằng thời gian key mặc định `MAVRYKSELLER` (hỗ trợ ghi đè qua `SELLER_PRICE_KEY`) và trả giá CTV (`tier_id = 1`, `promo_price: null`) mà không rò rỉ dữ liệu nội bộ hay làm ảnh hưởng `GET /api/public/price-list`.
- Kiểm thử đạt: Backend unit test **206/206 PASS** (24 suites, gồm test `verifySellerPriceKey` và `getSellerPriceList`), `otp_portal` build production (`tsc && vite build`) **PASS**, kiểm tra Playwright & HTTP thực tế trên `localhost:3005` xác nhận sai key trả HTTP 401 + cảnh báo lỗi, key `MAVRYKSELLER` mở khóa 94 gói giá CTV (ẩn cột `Khuyến mãi`), còn `/price` vẫn trả giá bán lẻ bình thường. Kiểm tra UTF-8 / không BOM đạt 12/12 file đã sửa. Chưa triển khai production (lưu ý cấu hình Nginx host ngoài cùng trên VPS proxy thêm `location ^~ /price-seller` về `127.0.0.1:3005` khi deploy).

## Giao diện tab Lấy Mật Khẩu và ô nhập mã đơn cho Netflix (`otp_portal`)

- Thực hiện phần giao diện UI (không thay đổi backend theo yêu cầu): bổ sung sub-tab `Lấy Mật Khẩu` đặt bên trái `Hộ Gia Đình` trong [NetflixSection.tsx](../../otp_portal/src/features/netflix/components/NetflixSection.tsx) và hỗ trợ định tuyến `/system/netflix-password` tại [portalRoutes.ts](../../otp_portal/src/config/portalRoutes.ts), [App.tsx](../../otp_portal/src/App.tsx), [otp.ts](../../otp_portal/src/types/otp.ts).
- Bổ sung đồng bộ 2 ô input (**Tài khoản/Email Netflix** và **Mã đơn hàng**) cho cả 4 sub-tab (`Lấy Mật Khẩu`, `Hộ Gia Đình`, `Mã TV 6 Số`, `OTP Đăng Nhập`), dùng chung trạng thái nhập để chuyển tab không bị mất dữ liệu, và truyền kèm `order_code` tùy chọn trong [otpService.ts](../../otp_portal/src/services/otpService.ts).
- Kiểm thử đạt: `otp_portal` build production (`tsc && vite build`) **PASS**, kiểm tra Playwright cả 4 đường dẫn `/system/netflix-password`, `/system/netflix-household`, `/system/netflix-tv`, `/system/netflix-otp` hiển thị đúng 2 ô input và nút thao tác. Kiểm tra UTF-8 / không BOM đạt 5/5 file. Chưa triển khai backend API cho `Lấy Mật Khẩu` và chưa kiểm tra nút gửi OTP thật sau 30s.

## Khắc phục production /price-seller — 29/11/2026

- Vhost ngoài cùng thiếu tuyến /price-seller, khiến yêu cầu chuyển đến cổng 4001 đang không lắng nghe và trả 502.
- Bổ sung hai tuyến chính xác /price-seller và /price-seller/ trong /etc/nginx/sites-available/mavrykpremium, proxy về 127.0.0.1:3005. Kiểm tra nginx -t đạt và đã reload.
- Cả hai tuyến, /price và /system/ trả HTTP 200 tại origin và qua Cloudflare. JS/CSS trả 200 đúng loại nội dung. API bảng giá CTV trả 401 và Cache-Control: no-store khi thiếu mã. Playwright mở được trang Bảng Giá CTV — Mavryk Premium.
- Bản sao vhost trên VPS: /etc/nginx/mavrykpremium.pre-price-seller.20261129-233742.

## Chuyển hướng /otp về trang chủ production

- Cập nhật vhost /etc/nginx/sites-available/mavrykpremium để /otp, /otp/ và đường dẫn con trả 301 về https://www.mavrykpremium.com/, giữ query string. nginx -t đạt và đã reload.
- Kiểm tra origin và Cloudflare đạt. URL không-www qua bước chuẩn hóa www rồi về trang chủ HTTP 200. /system/ và /price-seller trả HTTP 200.
- Bản sao phục hồi trên VPS: /etc/nginx/mavrykpremium.pre-otp-home.20261129-234422.
