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

### Adobe Recovery báo hết kho khi chưa xác minh được tài khoản

- Luồng cấp slot tách kết quả Fix-Ades chưa xác minh được khỏi `outOfStock`. Portal hiển thị thông báo thử lại. Ứng viên chưa xác minh được giữ nguyên, các kết quả hết hạn hoặc mất đăng ký đã xác nhận vẫn xử lý theo quy tắc hiện hành.
- 213 unit test backend và build OTP Portal đạt. PostgreSQL local `mydtbmav_package_test` chạy 7 ca tích hợp, 6 đạt, gồm hồi quy 1 gói đầy và 4 gói còn slot cùng kiểm tra cấp phát đồng thời. Ca cấp key thủ công tại dòng 90 lệch ngày hết hạn 02/12 so với 03/12.
- Chưa triển khai hoặc đối chiếu log hai lượt bấm trên production.

## Tài chính · Tổng hạn mức và dư nợ trong form khoản phải trả

- Form thêm/sửa yêu cầu nhập Tổng hạn mức và Dư nợ còn lại. Dư nợ 0 hợp lệ, tổng hạn mức phải dương. Backend lưu hạn mức cho cả hồ sơ nợ cá nhân và giữ cấu hình lãi đã có trên hồ sơ cũ.
- Kiểm tra Playwright với hồ sơ nợ cá nhân, thẻ tín dụng và thấu chi. Đã xác nhận trường bắt buộc, nhập 0, dư nợ vượt hạn mức và mở lại form với dữ liệu đã lưu mô phỏng. Kiểm thử tích hợp PostgreSQL cô lập đạt 5/5.
- Danh sách Sổ Nợ Cá Nhân đã hiển thị dạng dư nợ/hạn mức cho mọi khoản phải trả có hạn mức dương, gồm cả hồ sơ PERSONAL_EXTERNAL 8181. Build frontend và kiểm tra Playwright với khoản có hạn mức, khoản VPBank và khoản thiếu hạn mức đều đạt.

## VPBank · Tách luồng thẻ tín dụng và thấu chi

- Provider thấu chi nhận email có nội dung Thanh toan lai thau chi. Giao dịch trừ tiền cần có mã, thời điểm và ánh xạ tài khoản duy nhất tới kỳ thấu chi có lãi đã ghi nhận.
- Bút toán chỉ giảm phần lãi đã ghi nhận. Worker IMAP và API dùng chung transaction để chống trùng theo mã giao dịch, ghi biên nhận và Outbox. Nhật ký Finance hiển thị mục Thanh toán lãi thấu chi.
- Backend unit 215/215, tích hợp VPBank 5/5 và sổ tín dụng 5/5 trên PostgreSQL cô lập, build frontend đạt. Kiểm tra UTF-8, BOM và mojibake bằng Python vì script quét của repo vắng mặt.
- Hồ sơ local 8181 chưa có ánh xạ tới sổ cái thấu chi. Chưa có email thật khớp nội dung trong 318 email đã quét qua IMAP chỉ đọc và chưa áp dụng bút toán thật.

## Android · Cập nhật OTA cho mavrykpremium

- APK thử nghiệm đã bật Expo Updates cho kênh `preview`, runtime `1.0.0`, cùng package và chứng thư ký với bản Gradle trước. Đã xác minh cấu hình, bundle nhúng và chữ ký trực tiếp trên APK.
- Đã phát bản OTA Android đầu tiên. Máy chủ Expo trả HTTP 200 với update `01a237aa-eb2b-7ebe-bdec-969811863e27` và SHA-256 của bundle tải về khớp manifest.
- TypeScript và 4 bài kiểm thử parser VPBank đều đạt. Chưa có thiết bị Android qua ADB để kiểm tra tải, áp dụng OTA và khởi động khi mất mạng.
