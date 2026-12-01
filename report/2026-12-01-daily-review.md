# Nghiệm thu ngày 2026-12-01

## GPT · Cấp tài khoản và lấy OTP

- Tab GPT nhận MAVKEY của đơn GPT đã thanh toán để cấp slot bằng quy trình phân bổ hiện có. Key đã cấp slot trả về tài khoản đã gắn với key.
- Yêu cầu OTP dùng cùng MAVKEY để xác minh slot. Backend ưu tiên cấu hình GPT OTP của gói gắn với slot, sau đó dùng cấu hình của slot nếu gói chưa chỉ định. Provider phải thuộc danh sách cho phép của GPT OTP.
- Kiểm chứng cục bộ gồm 209 unit test backend, kiểm tra cú pháp JavaScript và build TypeScript/Vite. Build còn cảnh báo phân giải tài nguyên tĩnh. Chưa có TEST_DATABASE_URL để chạy integration và chưa kiểm chứng provider thật hoặc production.

## Tài chính · Trả nợ thấu chi từ biên lai SePay

- Modal phân bổ đọc đúng dữ liệu nợ và trả góp từ API Tài chính. Hai đường trả nợ dùng chung giao dịch để ghi phân bổ, sổ tín dụng, nhật ký và sự kiện Outbox. Thử lại cùng khóa trả về kết quả đã xử lý.
- Dữ liệu thử xác nhận khoản trả 1.746.103 ₫ giảm dư nợ còn 24.159.597 ₫ và giảm số tiền khả dụng của biên lai còn 453.897 ₫. Kiểm thử đồng thời và rollback xác nhận không trừ tài khoản lần nữa và không phát sinh chi phí Shop P&L mới.
- Kiểm chứng gồm 209 unit test backend, 41 integration test trên PostgreSQL cô lập, build TypeScript/Vite và Playwright với API mô phỏng qua hai màn hình. Chưa triển khai production hoặc đối soát biên lai thật 104132698.

## Frontend · Đồng bộ toàn bộ dropdown sang CustomSelect

- Mở rộng `CustomSelect` (`size="xs"`, `leadingIcon`, `option.icon`, `menuMinWidth`, cuộn theo phím điều hướng) và cập nhật `docs/design-system/COMPONENT_LIBRARY.md`.
- Thay toàn bộ 16 thẻ `<select>` gốc trình duyệt tại 11 file (`PersonalDebitTransactionsSection`, `FinanceHubPage`, `WarehouseFinanceLedger`, `WarehouseFinancePackageReport`, `OrderFilterBar`, `PackageFilterBar`, `ActivationKeyFilterBar`, `SupplierFilterBar`, `SupplierOverviewTable`, `SystemLogsPage`, `TablePagination`) sang `<CustomSelect />`, đồng thời chuyển menu đổi danh mục nhanh trong `PersonalDebitTransactionsSection` sang Portal Dark Glassmorphism có đóng khi click ngoài/`Esc`.
- Kiểm chứng: `git grep` không còn thẻ `<select>`/`<option>` native trong `frontend/src`, `npm run build` (`tsc && vite build`) thành công, kiểm tra UTF-8/BOM/ký tự lỗi trên 13 file sửa đạt 0 lỗi (chưa kiểm tra render trực tiếp trên trình duyệt).


## Frontend · Nền bản đồ IP và ghim cụm đang chọn

- Dùng nền OpenFreeMap Liberty và giữ màu gốc trên nền OpenStreetMap dự phòng. MapLibre khởi tạo lại lớp Heatmap và điểm khi đổi sang nền dự phòng.
- Hiển thị ghim và tên địa phương tại tọa độ cụm đang chọn, độc lập với công tắc Heatmap.
- Frontend build, git diff --check và kiểm tra UTF-8/BOM đạt. Kiểm thử Chromium với nền dự phòng hết thời gian chờ trước khi xác nhận được các điểm. Chưa triển khai production.
## Finance · Hiển thị hạn mức và hòa vốn trong Sổ Nợ Cá Nhân

- Đã nối `debtKind`, `debtInitialLimit`, `debtAccountNumber` và `debtInterestFrequency` vào mapper tổng quan Finance.
- Sổ Nợ Cá Nhân hiển thị số dư/hạn mức, hạn mức còn lại, cảnh báo vượt hạn mức, và trạng thái `Còn thiếu để hòa vốn` hoặc `Đã hòa vốn`.
- Kiểm chứng: 4/4 kiểm thử Finance Hub backend và build TypeScript/Vite thành công. Playwright cục bộ với dữ liệu mô phỏng kiểm tra hạn mức còn lại, vượt hạn mức, hồ sơ thiếu hạn mức, trạng thái hòa vốn và mở các thao tác giao dịch, sửa, xóa ở 1366 px và 375 px. Kiểm tra UTF-8, BOM và mẫu mojibake bằng Python vì repo thiếu script quét được nêu trong AGENTS.md.
- Chưa triển khai production và chưa thay đổi schema/database.


## Tinh chỉnh ghim cụm IP

- Đổi ghim cụm đang chọn sang marker SVG mặc định của MapLibre, giữ nhãn địa phương phía trên.
- Ẩn bubble và halo riêng của điểm đã chọn để không chồng thành dấu tròn lớn. Heatmap và các cụm còn lại giữ nguyên.
- Frontend build, diff check và UTF-8/BOM đạt.
