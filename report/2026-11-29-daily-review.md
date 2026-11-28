# Daily Review 2026-11-29

## Đối soát đơn lẻ theo đúng số tiền trên QR

- Webhook chỉ hoàn tất đơn lẻ khi số tiền bằng số phải chuyển của đúng một ứng viên. Áp dụng giá có suffix, số phải trả sau credit và giá Catalog có suffix đối với đơn gia hạn. Nội dung chuyển khoản không làm thay đổi điều kiện khớp đơn lẻ.
- Phân bổ thủ công biên lai tiền vào cho phép bỏ đúng suffix. Khoản thiếu thêm bị từ chối trước khi ghi phân bổ.
- PostgreSQL local: QR 200.002 đồng khớp đúng đơn; chuyển giá gốc giữ UNALLOCATED và có thể phân bổ thủ công; năm đơn đều chờ 200.000 đồng giữ UNPAID; gửi lại không cộng tiền lần hai. Credit 5/5, webhook tài khoản 5/5. Đã dọn fixture theo ID.

## Đối soát QR gộp và số còn thiếu theo đợt

- Webhook chỉ hoàn tất đợt còn hiệu lực khi đúng tổng QR, xác minh được tài khoản nhận và khớp một đợt. Mã MBP không bỏ qua số tiền. Nếu đơn con đã đổi trạng thái, đã dùng credit hoặc phân bổ không khớp tổng, giữ biên lai chưa phân bổ để đối soát.
- PostgreSQL local: QR 300.004 đồng phân bổ 100.000 và 200.004 đồng, chênh lệch từng đơn bằng 0. Kiểm tra thiếu suffix có mã MBP, sai tài khoản, trùng đợt, gửi lại và hiển thị thiếu thật đều đạt. Fixture đã dọn.
- Backend unit 204/204, credit 5/5, webhook tài khoản 5/5, frontend build đạt. Chưa triển khai production.
