# Nghiệm thu ngày 2026-12-09

## Trạng thái kho của dịch vụ thuộc loại gói

- API danh sách Kho Hàng trả **Tồn kho** cho slot thuộc loại gói khi chưa có gói liên kết qua `account_slot_id`. Khi có liên kết, API trả **Đang sử dụng**.
- Kiểm thử tại chỗ bằng dữ liệu mô phỏng đã xác nhận luồng thêm hai liên kết, gỡ một liên kết, gỡ liên kết cuối cùng và giữ trạng thái của dịch vụ cấp trực tiếp. Bộ kiểm thử Warehouse Service & Controller đạt 3/3.
- Truy vấn chỉ đọc trên production xác nhận slot GoogleOne 5000GB số 43 thuộc loại gói, đang lưu `IN_USE` và chưa có liên kết. Đã kiểm tra cú pháp, UTF-8, BOM và ký tự thay thế trên các file thay đổi. Cần xác minh giao diện sau khi triển khai production.
