# VPBank: ghi nhận nhiều nguồn và phân tách SHOP / cá nhân

## Phạm vi đã duyệt

- SePay là nguồn chính của giao dịch tiền vào.
- Mail VPBank là nguồn chính của giao dịch tiền ra.
- Thông báo VPBank ghi nhận dự phòng và cung cấp số dư ngân hàng tại thời điểm giao dịch để đối chiếu.
- Webhook phải xác định duy nhất ngân hàng, tài khoản và phạm vi SHOP / PERSONAL trước khi tạo biên lai hoặc tác động tiền.
- Tài khoản cá nhân không tạo biên lai chưa liệt kê của SHOP và không khớp đơn hàng SHOP.
- Tài khoản chưa xác định, phạm vi không hợp lệ hoặc bằng chứng ghép mơ hồ được giữ chờ xác minh, không mặc định SHOP.
- Mỗi giao dịch thật chỉ tác động số dư, tổng thu chi và phân bổ một lần dù các nguồn đến khác thứ tự hoặc đồng thời.
- Số dư thông báo được lưu riêng. Không ghi đè số dư sổ và không tạo thu/chi bù bằng phần chênh lệch.
- Phạm vi thực hiện: mã nguồn và kiểm thử cục bộ. Không triển khai production, cấu hình kết nối thật hoặc sửa dữ liệu thật.

## Nguyên nhân và điểm thay đổi

Luồng cũ ưu tiên thông báo VPBank để ghi số dư, các writer khác có thể chờ thông báo. Webhook tạo biên lai trước khi rẽ nhánh theo chủ sở hữu; nhánh tiền vào có phạm vi SHOP. Giao diện có thể coi trạng thái áp dụng số dư là đã đối soát và coi trạng thái chưa biết là đến trễ.

Sửa tại các luồng nguồn hiện có; tái sử dụng định danh giao dịch, ledger, liên kết biên lai, ánh xạ ngân hàng và Event Bus Outbox. Giữ bảo vệ các writer thủ công, hóa đơn và sản phẩm tín dụng/thấu chi.

## Mốc chuyển đổi

1. Kiểm tra đúng tài khoản ngân hàng, phạm vi sở hữu, trạng thái hoạt động và ánh xạ duy nhất.
2. Đối soát số dư hiện tại với ngân hàng, xác định thời điểm và giao dịch cuối đã bao gồm, lưu chứng cứ tham chiếu.
3. Chỉ kích hoạt writer mới khi mốc được xác minh rõ ràng. Không coi việc chạy migration là xác nhận số dư.
4. Giao dịch trước hoặc đúng mốc không tự cộng/trừ lại; nếu cần khôi phục chứng từ lịch sử thì xử lý qua đối soát có chứng cứ.
5. Khi không xác định được thứ tự các giao dịch ở cùng thời điểm, giữ chờ xác minh.

## Nghiệm thu

- Tiền vào SePay và tiền ra mail vẫn ghi nhận khi điện thoại không hoạt động.
- PERSONAL không thay đổi biên lai, đơn hàng, lợi nhuận hoặc chỉ số chưa liệt kê của SHOP.
- Không ánh xạ hoặc ánh xạ mơ hồ: có chứng cứ chờ xử lý, không có tác động tài chính.
- Nguồn chính đến trước/sau thông báo dự phòng và các lần retry tạo cùng một kết quả tài chính.
- Hai giao dịch cùng số tiền khác mã tham chiếu không bị gộp.
- Quan sát cũ không thay thế quan sát mới; so sánh số dư tại cùng mốc.
- Lỗi giữa các bước ghi rollback toàn bộ ledger, biên lai và Outbox.
- Số dư bằng nhau không được diễn giải là chứng minh đầy đủ lịch sử.
- Kiểm thử hồi quy MBBANK, phân bổ thanh toán, tín dụng và thấu chi.

## Triển khai và khôi phục

Sau khi kiểm thử cục bộ đạt, lập danh sách migration, tài khoản cần kích hoạt và mốc đối soát để duyệt triển khai riêng. Xác minh khả năng nhận dữ liệu thực tế của SePay và mail; không mặc định SePay gửi lại lịch sử trước khi liên kết.

Nếu phát hiện sai ánh xạ, ghi tiền trùng hoặc thiếu mốc đáng tin cậy: dừng consumer ghi bị ảnh hưởng, giữ chứng cứ và định danh chống trùng. Đối soát các transaction đã commit trước khi khôi phục writer cũ. Không đặt lại số dư, xóa ledger hoặc tự tạo khoản điều chỉnh.

## Kiểm chứng cục bộ

Dùng cơ sở dữ liệu PostgreSQL riêng có tên chứa `test`, không chạy integration test trên `DATABASE_URL` thông thường. Kết quả và giới hạn kiểm chứng được ghi trong `report/2026-12-19-daily-review.md`. Chạy `scripts/scan_text_errors.py` chỉ với danh sách file đã sửa.

## Bàn giao kỹ thuật

- Migration theo thứ tự: `20261219000003_bank_movement_cutover.js`, `20261219000004_create_sepay_webhook_inbox.js`, `20261219000005_create_vpbank_app_evidence.js`.
- Migration chỉ tạo cấu trúc; không tự xác nhận số dư hoặc kích hoạt tài khoản. Khi chưa có mốc, giao dịch VPBank chờ với lý do `BASELINE_REQUIRED`.
- Hàm nội bộ `activateVpbankBaselineInTrx` tại `vpbankBalanceSource.js` yêu cầu transaction, đúng tài khoản, số dư trùng sổ, `observedAt`, `evidenceId`, `verifiedBy` và `lastReference` nếu có. Không được gọi chỉ để vượt qua trạng thái chờ; trước đó phải đối soát thực tế theo quy trình ở trên. Không mở API công khai để tự xác nhận.
- Chứng cứ SePay lưu trong `finance.sepay_webhook_inbox`; thông báo lưu trong `finance.vpbank_app_evidence` (schema theo cấu hình). Các bảng chứa thông tin ngân hàng nội bộ, không đưa nội dung đầy đủ lên nhật ký hoặc thông báo bên ngoài.
- Sau khi sửa ánh xạ hoặc xác minh mốc, có thể xử lý lại chứng cứ qua luồng tiếp nhận hiện có. Không đổi mã giao dịch hoặc tạo chứng cứ mới để vượt qua chống trùng. Giao dịch lịch sử trước mốc cần đối soát riêng.
- SePay thiếu giờ thực hoặc ngày không hợp lệ được giữ chờ đối soát cho VPBank/cá nhân. `accumulatedAmount` không được dùng làm số tiền giao dịch.
- Thông báo có dấu hiệu trùng nhưng thiếu bằng chứng ghép duy nhất được giữ chờ; không cam kết mọi thông báo thiếu mã tham chiếu sẽ được ghép tự động.
- Android chưa thay đổi: trường hợp máy chủ trả chưa áp dụng vẫn được giữ trong hàng đợi thiết bị để người dùng đồng bộ lại; bằng chứng nhận được đã lưu trên máy chủ. Chưa xác minh trên điện thoại thật.
- Đã kiểm chứng 291/291 unit, 33/33 integration trong 9 tệp, frontend build và migration lên/xuống trên PostgreSQL cô lập. Chưa bật SePay VPBank, đọc hộp thư thật, chuyển đổi số dư thật hoặc triển khai production.
