# Nghiệm thu ngày 02/12/2026

## Tài chính · Tín dụng VP Bank

- Cấu hình hồ sơ local số 2 thành Tín dụng VP Bank, loại CREDIT_CARD, hạn mức 26.000.000 ₫.
- Provider lưu Available Limit từ email biến động. Sao kê lưu dư nợ cuối kỳ và hạn mức quy đổi theo ngày chốt, cùng thời điểm nhận email.
- Đã nhập 30 email đã xác thực qua IMAP chỉ đọc. Kỳ 25/10 có dư nợ 6.746.609 ₫, hạn mức quy đổi 19.253.391 ₫ và chênh lệch +274.000 ₫. Kỳ 25/11 có dư nợ 9.247.250 ₫, hạn mức quy đổi 16.752.750 ₫ và chênh lệch −160.463 ₫. Hạn mức khả dụng mới nhất là 16.980.113 ₫ từ email ngày 01/12. Dư nợ ghi sổ nội bộ vẫn là 7.695.417 ₫.
- Kiểm chứng chống trùng và sao kê đến sai thứ tự qua 2 kiểm thử integration trên PostgreSQL cô lập. Bộ unit backend đạt 213/213 và build frontend thành công. Chưa triển khai production.
- Chạy lại loạt 30 email vẫn trả đúng hai log sao kê. Đã xác minh dữ liệu tổng quan Finance từ PostgreSQL local và render giao diện ở 1366 px và 375 px với dữ liệu mô phỏng theo kết quả đối chiếu.

### Lãi ước tính khi không có biến động giữa hai kỳ

- Khi hai kỳ sao kê liên tiếp không có email giao dịch giữa hai ngày chốt, nhật ký lấy chênh lệch dư nợ cuối kỳ để hiển thị lãi ước tính. Nếu dư nợ giảm, nhật ký hiển thị mức giảm. Email giao dịch đến muộn được đối chiếu theo ngày phát sinh.
- Dữ liệu Finance local vẫn có hạn mức quan sát 16.980.113 ₫. Hai log chốt 25/10 và 25/11 vẫn ghi chênh lệch +274.000 ₫ và −160.463 ₫ theo email giao dịch trong kỳ.
- Build frontend, 213 unit test backend và Playwright với dữ liệu mô phỏng ở 1366 px và 375 px đều đạt.

### Đối chiếu khoản trả nợ thủ công

- Đọc nhật ký trả nợ thủ công của thẻ 2340 vào phép đối chiếu sao kê. Hạn mức kỳ vọng chỉ cộng các khoản sau mốc hạn mức, đến hết ngày chốt. Khoản trả cùng ngày với email biến động và thiếu giờ thực trả được đánh dấu cần đối chiếu.
- Email báo thanh toán vẫn cung cấp hạn mức khả dụng, còn nhật ký trả nợ lấy từ khoản trả do người dùng ghi. Finance local xác nhận hạn mức 16.980.113 ₫ và log trả thủ công 320.251 ₫ còn nguyên. Hai kỳ tháng 10 và 11 giữ nguyên chênh lệch đối chiếu.
- Build frontend, 213 unit test backend và 4 kiểm thử tích hợp VPBank trên PostgreSQL cô lập đều đạt. Kiểm tra UTF-8, BOM và mojibake đạt trên 5 file.
