# Báo cáo nghiệm thu ngày 17/12/2026

## Traffic · Nâng cấp UX/UI trang Lưu lượng truy cập

- Phạm vi được duyệt bằng “ok” sau Spec-Kit + Pre-Flight: chỉ tinh chỉnh giao diện và điều phối state phía Frontend trong `frontend/src/features/traffic/`; không thay đổi API backend, schema PostgreSQL hay hợp đồng dữ liệu.
- `useTrafficData.ts`: bổ sung `AbortController` và sequence guard hủy request cũ khi đổi khoảng ngày nhanh, giữ dữ liệu hiện có khi refetch để tránh giật bố cục.
- `TrafficHeader.tsx`: hiển thị động `domain`, trạng thái kết nối GA4 (Đang đồng bộ / Live / Chưa khả dụng), thời gian `lastUpdated` theo múi giờ `Asia/Bangkok`, nhóm nút lọc ngày có `aria-pressed` và nút làm mới rõ ràng.
- `TrafficKpiGrid.tsx`: bổ sung skeleton shimmer khi tải lần đầu (tránh nhấp nháy số `0` giả) và hiệu ứng chuyển mượt khi đang làm mới.
- `TrafficChart.tsx`: hỗ trợ bật/tắt 3 chuỗi dữ liệu (`Pageviews`, `Visitors`, `Sessions`) từ legend, hỗ trợ focus bàn phím trên điểm biểu đồ, tooltip tự căn lề tránh tràn mép, bỏ fallback cứng `65%`/`35%` ở cơ cấu khách hàng (chỉ hiển thị số liệu thật hoặc trạng thái trống), và nút chuyển nhanh sang tab `Nguồn & Kênh`.
- `TrafficGeography.tsx`: giữ bản đồ ổn định khi đang tải kỳ mới (hiển thị badge cập nhật thay vì unmount), bổ sung ô lọc nhanh cho danh sách quốc gia và IP, và chip bỏ ghim IP đang chọn.
- `TrafficDataTable.tsx`, `TrafficIpTable.tsx`, `TrafficPage.tsx`: hiển thị banner lỗi `errorMsg` kèm nút thử lại; reset `currentPage` về `1` khi đổi `searchTerm` hoặc `days` và clamp khi vượt `totalPages`; hiển thị mũi tên sắp xếp `ArrowUp`/`ArrowDown` kèm `aria-sort`; dùng `role="tablist"`/`role="tab"`/`aria-selected` cho 6 tab; đồng bộ giao diện bảng `Chi tiết IP` với `CopyButton` cho từng IP, skeleton tải, nút thử lại khi lỗi và nút bỏ ghim bản đồ. Tắt hiệu ứng nhảy `-2px` khi hover trên các container lớn của trang Traffic.
- Kiểm chứng: `tsc && vite build` trong `frontend/` đạt (exit code 0, `TrafficPage-CS50X8D8.js` và toàn bộ bundle biên dịch thành công). `git diff --check -- frontend/src/features/traffic` đạt. Repo không có `scripts/scan_text_errors.py`; đã chạy kiểm tra tương đương UTF-8, BOM và ký tự thay thế (`\ufffd`) trên cả 8 file đã sửa đạt.
- Chưa kiểm chứng: chưa chạy giao diện trực tiếp trên trình duyệt với API/GA4 live trong phiên này.


## Kho hàng · Chạy migration còn chờ

- Master đã duyệt Spec-Kit + Pre-Flight cho 4 migration trên database backend đang cấu hình.
- Nguyên nhân: database thiếu warehouse.account_slots.profile_name nhưng listWarehouseAccounts đã đọc cột này.
- Kiểm tra trước chạy: Knex CLI và runtime cùng đích kết nối; khóa mở; đúng 4 migration chờ. Chỉ mục có điều kiện trên cột JSONB mới cho phép NULL nên dữ liệu cũ không thuộc phạm vi chỉ mục.
- Lệnh tại backend: npx.cmd knex migrate:latest --knexfile knexfile.js. Kết quả: Using environment: development; Batch 43 run: 4 migrations; exit code 0.
- Đã áp dụng: 20261213000001_add_account_slot_profile_name.js; 20261213000003_add_daily_repayment_target_to_debts.js; 20261213000004_add_savings_profit_deduction.js; 20261216000001_order_receipt_cycles.js.
- Hậu kiểm chỉ đọc: 0 migration chờ; profile_name là varchar(255), cho phép NULL; SELECT ss.profile_name LIMIT 0 thành công; order_receipt_once và order_receipt_request_once đều hợp lệ.
- Chưa kiểm chứng HTTP hoặc giao diện Kho hàng. Không rollback, không sửa mã nghiệp vụ hoặc thay đổi Traffic hiện có.
- Repo thiếu scripts/scan_text_errors.py; kiểm tra tương đương UTF-8, BOM, ký tự thay thế và mojibake trên báo cáo đạt.

## Traffic · Tự thu thập GA4 định kỳ và snapshot Redis

- Phạm vi được duyệt bằng “ok”: backend tự thu thập 5 khoảng 30, 1, 7, 14, 90 ngày mỗi 15 phút, độc lập với lượt mở trang; frontend tự đọc snapshot. Không deploy production, không migration, không thay đổi dữ liệu PostgreSQL.
- Thay cache RAM tại `backend/src/domains/traffic/services/trafficService.js` bằng snapshot Redis. API chỉ đọc cache; thiếu snapshot trả trạng thái đang chuẩn bị, Redis lỗi trả tạm không khả dụng, không gọi GA4 từ request mở trang.
- Snapshot thành công giữ tối đa 24 giờ, đánh dấu cũ sau 15 phút, không gia hạn timestamp/TTL khi thu thập thất bại. Worker dùng khóa Redis có token sở hữu, ghi snapshot và giải phóng khóa nguyên tử, giới hạn timeout GA4 và gộp tác vụ cùng khoảng ngày.
- Scheduler chạy mỗi 15 phút và chuẩn bị dữ liệu thiếu/quá hạn khi khởi động, ưu tiên 30 ngày. Bổ sung client `redis@4.7.1` và hướng dẫn `REDIS_URL` trong `backend/.env.example`.
- Frontend giữ chỉnh sửa UI có sẵn; tự đọc snapshot mỗi 60 giây khi tab hiển thị và khi quay lại tab, hủy request cũ khi đổi bộ lọc, giữ snapshot và cảnh báo khi cập nhật lỗi. Preload bản đồ song song với API.
- Kiểm chứng ban đầu: 8/8 kiểm thử Traffic service và bản đồ IP đạt; toàn bộ backend unit suite 287/287 đạt, exit 0. Frontend `tsc && vite build` đạt; MapLibre còn cảnh báo kích thước chunk lớn.
- Giới hạn: local không có Redis đang chạy và Docker Desktop engine chưa sẵn sàng; kiểm thử Redis/GA4 bằng mô phỏng cô lập, không gọi thêm GA4 production. Chưa đo lại thời gian tải production sau triển khai.
- Nghiệm thu bổ sung: 9/9 ca Traffic và bản đồ IP đạt sau khi thêm kiểm thử lịch `*/15 * * * *`, khởi tạo hai lần không tạo lịch trùng và `noOverlap`. Client node-redis thật với máy chủ RESP mô phỏng loopback đã xác minh timeout khoảng 2 giây, cooldown và phục hồi kết nối; không dùng Redis production.
- Kiểm soát cuối: `git diff --check` đạt; repo thiếu `scripts/scan_text_errors.py`, đã chạy kiểm tra thay thế strict UTF-8, BOM, ký tự thay thế và dấu hiệu mojibake trên danh sách file thay đổi. Giữ nguyên các chỉnh sửa UI trước phiên.
- Playwright với API và bản đồ giả lập: xác nhận preload TrafficMapCanvas, tự chuyển pending -> ready -> stale sau hai chu kỳ 60 giây, giữ KPI cũ và hủy request 7 ngày khi chuyển sang 14 ngày. Không kiểm chứng SSE/Redis thật/GA4 live.

## Traffic · Đổi điểm bản đồ Phiên GA4 sang cột ghim đứng

- Phạm vi được duyệt bằng “ok” sau Spec-Kit + Pre-Flight: chỉ chỉnh sửa hiển thị điểm GA4 trong `frontend/src/features/traffic/components/TrafficMapCanvas.tsx`.
- Bổ sung helper `addLollipopPinImage` vẽ cột ghim đứng trên Canvas 2D độ phân giải 2x (đế neo nhỏ tại tọa độ, thân cột viền tối nổi bật và đầu ghim tròn chuyển màu xanh ngọc khi đang chọn), gắn qua symbol layer `traffic-ga4-pins` (`icon-anchor: "bottom"`, `icon-size` tỷ lệ theo `weight`).
- Thu gọn `traffic-halo` và `traffic-bubbles` thành chấm neo chân cột (`radius` 3–4px) để không che tên thành phố trên nền bản đồ; cập nhật `INTERACTIVE_LAYERS` và nhãn nổi `Marker` phía trên đầu cột ghim đang chọn để tránh trùng hai ghim.
- Kiểm chứng: `tsc && vite build` trong `frontend/` đạt (exit code 0, `TrafficMapCanvas-CLd7ExnO.js`). Kiểm tra UTF-8, BOM, ký tự thay thế và `git diff --check` trên `TrafficMapCanvas.tsx` đạt.
- Chưa kiểm chứng: chưa mở trình duyệt kiểm tra hiển thị trực quan trực tiếp trên bản đồ live trong phiên này.
