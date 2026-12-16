# Báo cáo nghiệm thu ngày 16/12/2026

## Tài chính cá nhân · Ghi nhớ danh mục theo STK đối ứng

- Đã được duyệt Spec-Kit + Pre-Flight trong hội thoại trước khi sửa.
- Nguyên nhân: đổi danh mục chỉ lưu MANUAL trên một giao dịch; luồng VPBank chỉ phân loại từ khóa trước khi liên kết STK từ email.
- Bổ sung khớp danh mục khi liên kết duy nhất email chi tiết, hỗ trợ cả email đến trước và đến muộn. Dùng lịch sử MANUAL cùng tài khoản cá nhân, chiều thu/chi và STK đối ứng đầy đủ, có emailReceiptId; chỉ dùng danh mục còn hoạt động.
- Ưu tiên MANUAL > STK đối ứng > từ khóa. Không tự gán khi lịch sử có danh mục hoặc tên người hưởng mâu thuẫn; giữ số 0 đầu STK, loại STK thiếu/bị che. Kiểm tra lại MANUAL ngay khi ghi để bảo vệ chỉnh sửa đồng thời.
- Không migration, không hồi tố hàng loạt giao dịch đã liên kết, không thay đổi luồng hạch toán số dư/công nợ. Chưa triển khai production.
- Kiểm thử đơn vị liên quan: 39/39 đạt (VPBank App, email parser, repayment subscriber, verified debt payment).
- PostgreSQL `vpbank_matching_test_20261212`: toàn bộ file `vpbankAppNotification.test.js` đạt 2/2, không bỏ qua. Bài kiểm thử hồi quy bao gồm 13 kịch bản trong transaction rollback; xác nhận số dư và số dòng ledger. Chạy cùng bài mới với service từ HEAD qua bộ nạp trong bộ nhớ thất bại đúng tại `outgoing before email`; mã đã sửa đạt.
- DB test phát cảnh báo FinanceNotifier thiếu cột `observation.personal_debt_id` trong bài cũ; không sửa schema ngoài phạm vi.
- Chưa nghiệm thu hai suite `vpbankEmailIngestion.test.js` và `vpbankAutomaticDebtRepayment.test.js`: bước dọn fixture phụ thuộc cột `personal_debt_id` đang thiếu trong DB test. Không chạy migration ngoài phạm vi; kiểm thử đồng thời của suite trả nợ chưa được xác minh.
- Kiểm tra cú pháp JavaScript và `git diff --check` đạt. Repo thiếu `scripts/scan_text_errors.py`; dùng kiểm tra tương đương UTF-8, BOM, ký tự thay thế và dấu hiệu Mojibake trên đúng các file đã sửa.

## Đơn hàng · Thanh toán nhiều lần bằng biên lai

- Phạm vi được duyệt bằng “ok” sau Spec-Kit + Pre-Flight: nhận nhiều biên lai cho cùng đơn và kỳ; hiển thị đã thanh toán/còn thiếu; giữ quy tắc miễn hậu tố slot hiện có. Chưa triển khai production hoặc thay đổi database phát triển.
- Nguyên nhân gốc: `receiptAllocationService` bắt buộc một lần phân bổ bằng toàn bộ tiền còn phải thu; `createInvoice` lại tất toán đơn vô điều kiện. API tra đơn chưa cung cấp dư nợ theo kỳ, số tổng theo mã đơn có thể lẫn lịch sử gia hạn.
- Bổ sung snapshot kỳ trong `order_list.payment_cycle` và snapshot từng phân bổ trong `payment_receipt_allocations.order_payment_cycle`; không backfill hoặc sửa lịch sử cũ. Migration `20261216000001_order_receipt_cycles.js` có index chống trùng và từ chối rollback khi đã phát sinh phân bổ mới.
- Phân bổ khóa biên lai và đơn trong transaction, ghi outbox cùng giao dịch. Cộng dồn đúng kỳ, trừ credit một lần; chỉ tất toán và gia hạn khi đủ. Ví dụ 450.000đ đầu còn 450.002đ; lần sau thu 450.002đ thì đủ, hoặc thu 450.000đ và ghi miễn hậu tố hợp lệ 2đ. Không tạo khoản thu giả, không tăng số dư ngân hàng lần nữa khi phân bổ biên lai đã có.
- Chặn các kênh tất toán khác, sửa giá/kỳ, xóa đơn khi đang trả dở. Webhook đến cho đơn trả dở được giữ chưa phân bổ để gán tiếp bằng biên lai. Kỳ gia hạn đang trả dở vẫn chọn được sau ngày hết hạn, nhưng chưa tự cộng thời gian sử dụng. Giá catalog thay đổi không làm đổi kỳ đã nhận tiền.
- Tạo biên lai trực tiếp kèm mã đơn phải có `reference_code` hoặc `idempotencyKey` cố định. Khóa yêu cầu đồng thời; từ chối gửi lại cùng khóa nhưng khác số tiền, đơn, tài khoản, gateway, chiều hoặc ngày được chỉ định. Trả kết quả dư nợ hiện tại khi gửi lại yêu cầu cùng kỳ.
- Frontend hiển thị giá/đã thanh toán/còn thiếu, mức tất toán bỏ hậu tố, nhãn đã trả một phần; giới hạn nhập và nút nhanh theo min(số dư biên lai, còn thiếu). Hủy kết quả tra cứu cũ khi đổi mã, ưu tiên mã khớp chính xác. Cập nhật trang đơn theo sự kiện phân bổ và hướng dẫn thanh toán tiếp tại Biên lai.
- Kiểm thử PostgreSQL riêng `admin_orderlist_partial_test_20261216_d8e33`: tái hiện lỗi cũ trên 80 migration nền, chạy thêm migration mới thành công. `node tests/run-integration.js tests/integration/order_receipt_cycles.test.js` đạt 14/14, gồm nhiều biên lai, credit/hậu tố, kỳ gia hạn, tiền dư, giới hạn, gửi lặp và đồng thời, rollback/outbox, số dư/ledger, các kênh bị chặn, giá catalog, đơn cũ và truy vấn UNION sales/purchase. Đã kiểm thử reference 255 ký tự và gửi lại sau tất toán.
- Kiểm tra migration down/up trên dữ liệu thử đã dọn thành công; rollback có phân bổ bị từ chối đúng thiết kế. Không chạy migration trên dữ liệu thật. Các fixture được dọn sau kiểm thử.
- `npm.cmd test`: 283/283 đạt. Kiểm tra lại catalog renewal/batch: 21/21 đạt. Cú pháp JavaScript 17 file và `git diff --check` đạt.
- `npm.cmd run build` frontend đạt. Chromium thực với API giả lập ở 1440×900 và 390×900 đạt: nhập mã, đổi mã nhanh, tự điền/nút 50%/tối đa, chặn vượt, lỗi mạng và thử lại giữ khóa, hiển thị dư nợ đúng kỳ, không tràn ngang form. Chưa nghiệm thu trình duyệt với backend production.
- Rà soát bảo mật đã phát hiện và sửa lỗi gửi lặp khi tạo biên lai trực tiếp. Kiểm tra UTF-8/BOM/ký tự thay thế/Mojibake trên đúng các file của phạm vi đạt; script chuẩn không tồn tại trong repo. Giữ nguyên hai file VPBank đã sửa từ trước và nội dung báo cáo trước mục này.
- Điều kiện đưa vào sử dụng: áp dụng migration mới trên môi trường đích trước khi chạy backend mới và phát hành frontend đồng bộ. Không hạ schema sau khi đã có phân bổ theo kỳ; giữ nguyên lịch sử để đối soát.

## Đơn hàng · QR thanh toán số tiền còn thiếu

- Đã được duyệt Spec-Kit + Pre-Flight bổ sung bằng “ok”. Sửa thiếu sót của bản trước: backend trả QR rỗng và modal thay khung QR bằng thông tin công nợ khi đơn đã thu một phần.
- `orderQueryService` tạo QR từ `remaining_amount`, kèm mã đơn. Dùng ngân hàng SHOP đang hoạt động, chưa xóa, có STK và mã ngân hàng hợp lệ; ưu tiên tài khoản mặc định. Với khoản trả dở, đọc lại cấu hình ngân hàng thay vì dùng cache hoặc tài khoản viết sẵn. Dùng chung luồng này cho danh sách, chi tiết và kết quả cập nhật đơn.
- `OrderDetailModal` hiển thị cả giá đơn/đã thanh toán/còn thiếu và QR. Ví dụ đã thu 450.000đ cho đơn 900.002đ thì QR thu tiếp 450.002đ. VietQR chính và SePay dự phòng dùng cùng số còn thiếu, ngân hàng và mã đơn; chức năng sao chép lấy ảnh đang hiển thị. Có nút thử lại nếu hai nguồn ảnh đều lỗi; QR đổi khi số còn thiếu đổi. Giữ ẩn quy đổi USDT cho đơn trả dở.
- Đơn tất toán, bị hủy, gia hạn có sản phẩm ngừng hoạt động hoặc thiếu cấu hình hợp lệ không hiện QR thu tiếp. Không thay đổi schema, không có migration mới cho phần QR này.
- Webhook giữ khoản trả tiếp ở trạng thái chưa phân bổ khi trùng dư nợ hoặc nội dung chứa mã đơn trả dở, kể cả xung đột với đợt gộp. Mã MBP rõ ràng vẫn khớp đúng đợt gộp khi không có mã đơn trả dở xung đột. Không tự cộng thêm tiền ngân hàng khi phân bổ biên lai đã nhận.
- PostgreSQL riêng `admin_orderlist_qr_test_20261216_c726d2`, dựng từ 81 migration: `node tests/run-integration.js tests/integration/order_receipt_cycles.test.js` đạt 17/17. Bao gồm QR 450.002đ/mã đơn/ngân hàng trên list/detail/updateOrder, tắt ngân hàng sau cache, ngừng sản phẩm, tất toán, chuyển tiếp đổi dư nợ, trùng số tiền với batch và mã MBP tường minh.
- Kiểm thử đơn vị QR, batch, hậu tố và giá gia hạn đạt 26/26: `node --test tests/unit/qrUrl.test.js tests/unit/batchPaymentReconciliation.test.js tests/unit/slotSuffixImmutability.test.js tests/unit/catalogRenewalPricing.test.js`.
- Chromium với API giả lập ở 1440px và 390px đạt: QR 450.002đ, dự phòng SePay, sao chép PNG đang hiển thị, cập nhật còn thiếu 200.002đ, lỗi cả hai nguồn và thử lại, thiếu ngân hàng/đã đủ/đã hủy/ngừng hoạt động ẩn QR. Kiểm tra dùng 11 yêu cầu ảnh cho mỗi kích thước; không chuyển tiền thật.
- Rà soát bảo mật không phát hiện lỗi chặn trong bốn file thay đổi. Cú pháp backend và `git diff --check` đạt. Repo vẫn thiếu `scripts/scan_text_errors.py`; kiểm tra tương đương UTF-8/BOM/ký tự thay thế/Mojibake trên đúng các file thay đổi.
- Phạm vi thực hiện là mã nguồn cục bộ và database thử riêng. Chưa triển khai hoặc xác minh production.
- Kết quả cuối: `npm.cmd run build` frontend đạt; kiểm tra văn bản cả 5 file thay đổi không phát hiện lỗi. Đã xác minh 11 bảng không còn fixture rồi xóa database thử do đợt này tạo.
