# Nghiệm thu ngày 2026-12-09

## Trạng thái kho của dịch vụ thuộc loại gói

- API danh sách Kho Hàng trả **Tồn kho** cho slot thuộc loại gói khi chưa có gói liên kết qua `account_slot_id`. Khi có liên kết, API trả **Đang sử dụng**.
- Kiểm thử tại chỗ bằng dữ liệu mô phỏng đã xác nhận luồng thêm hai liên kết, gỡ một liên kết, gỡ liên kết cuối cùng và giữ trạng thái của dịch vụ cấp trực tiếp. Bộ kiểm thử Warehouse Service & Controller đạt 3/3.
- Truy vấn chỉ đọc trên production xác nhận slot GoogleOne 5000GB số 43 thuộc loại gói, đang lưu `IN_USE` và chưa có liên kết. Đã kiểm tra cú pháp, UTF-8, BOM và ký tự thay thế trên các file thay đổi. Cần xác minh giao diện sau khi triển khai production.

## Phân luồng biến động VPBank cá nhân

- Nhánh tài khoản `PERSONAL` ghi lịch sử, ledger và số dư qua luồng Tài chính cá nhân. Nhánh `SHOP` tiếp tục tạo biên lai.
- Kiểm thử VPBank đạt 29/29 unit và 7/7 integration trên PostgreSQL thử nghiệm. Đã kiểm tra khoản lãi 8.063 đ ở hai ngày, gửi lại thông báo, đối chiếu app và email, số dư khi thông báo đến muộn và việc nhánh cá nhân tạo 0 biên lai, 0 sự kiện biên lai hoặc webhook tiền vào/ra của shop.
- Truy vấn chỉ đọc trên cơ sở dữ liệu local trả 0 biên lai cũ khớp liên kết tài khoản, ledger và log VPBank cá nhân. Các dòng trong ảnh cần đối soát trên môi trường phát sinh. Chưa phát hành production hoặc sửa dữ liệu lịch sử.

## Lỗi bộ chạy kiểm thử Node 22 trên GitHub Actions

- Bốn lần chạy dừng ở unit test lợi nhuận nhập hàng do lỗi giải mã của `node:test` trên Node 22.23.5 khi xử lý log UTF-8. Giới hạn mock log trong đúng test gọi `dailySummaryService` và giữ nguyên các assertion nghiệp vụ.
- Toàn bộ backend unit suite đạt 228/228 trên máy local với cấu hình URL cơ sở dữ liệu giả như CI.

## Đối soát biên lai VPBank cá nhân trên production

- Đã gỡ 15 biên lai chưa phân bổ tạo thừa. Đối soát sau ghi xác nhận đủ 16 giao dịch trong Tài chính cá nhân, số dư giữ 8.114 đ và biên lai shop có mã 105866151 vẫn tồn tại.
- Đã phát 15 sự kiện kiểm toán kèm bản ghi trước khi gỡ. Biên lai cá nhân 240 còn phân bổ chi phí 46.000 đ, có mức trích lợi nhuận 0 đ và chưa thấy liên kết snapshot lợi nhuận hoặc dòng chi phí shop.
