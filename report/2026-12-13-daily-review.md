## VPBank IMAP và cột Nhận / Chuyển

- Bóc tài khoản trích nợ, tài khoản ghi có và tên người hưởng từ email chuyển tiền VPBank. Giữ định danh dưới dạng chuỗi, kể cả số đầu 0 và ký tự che.
- Đối chiếu email với log cá nhân hiện có bằng tài khoản, chiều, số tiền và thời điểm trong 10 giây. Ưu tiên mã tham chiếu khi có. Chiều thu yêu cầu mã tham chiếu chung vì email chưa cung cấp ngân hàng nhận.
- Cột Nhận / Chuyển hiển thị tài khoản nhận ở dòng chi và tài khoản chuyển ở dòng thu. Lưu metadata và phát sự kiện cập nhật log, không ghi lại số dư hoặc phát sinh bút toán.
- Kiểm tra local với 36 bài unit và integration VPBank, bao gồm HTML/text, email đến trước hoặc sau App, giao dịch trùng và gửi lại. Kiểm tra TypeScript frontend đạt.
- Production chưa triển khai và chưa bóc lại email lịch sử.

## Tô xanh dữ liệu thông báo Biến Động Tháng (Telegram)

- Cập nhật `buildFlowMetric` và `notifyFinanceMonthlyDelta` trong `backend/src/domains/notifications/telegram/dispatchers/financeNotifier.js`: bọc toàn bộ giá trị số liệu, dòng `Nghĩa vụ` (đã trả/tổng nghĩa vụ, cố định, nợ) và `Nguồn` (`toInlineCode`) trong thẻ `<code>...</code>` để hiển thị màu xanh dương nổi bật trên Telegram, tách biệt rõ với nhãn chữ.
- Cập nhật kỳ vọng chuỗi HTML trong `backend/tests/unit/financeNotifierMonthlyProfit.test.js` và `backend/tests/integration/finance_delta_notification.test.js`.
- Kiểm thử local: `node --test backend/tests/unit/financeNotifierMonthlyProfit.test.js` đạt 3/3 pass; `node --check` và kiểm tra UTF-8/BOM đạt. Chưa chạy integration test chạm DB (`finance_delta_notification.test.js`).

## Hiển thị hạng mục và nội dung biên lai

- Tab Chi phí & Ngoài luồng dùng cùng quy tắc cho desktop và mobile. Hạng mục lấy ghi chú phân bổ, rồi đến tên loại phân bổ, hoặc hiển thị Chưa phân loại khi thiếu dữ liệu.
- Cột Nội dung chỉ hiển thị một dòng nội dung chuyển khoản gốc. Nội dung đầy đủ có trong chi tiết biên lai.
- Kiểm tra năm tình huống nhãn và build frontend đạt. Chưa xác nhận giao diện trên trình duyệt hoặc triển khai production.
- Ghi chú tất toán NCC tự động từ webhook hiển thị dạng Tất toán NCC kèm tên nhà cung cấp. Dùng mã NCC khi thiếu tên. Chi tiết biên lai vẫn hiển thị ghi chú gốc.

## Sửa lỗi nhấp nháy modal Danh Mục khi di chuột qua Quỹ & Mục Tiêu

- Đưa `PersonalCategoryManageModal`, `PersonalTransactionCreateModal` và `VpbankMailboxConfigModal` (trong `PersonalDebitTransactionsSection`) ra khỏi `<GlassCard>` bằng `createPortal(..., document.body)` và nâng lớp lên `z-[60]` (trên `Sidebar` `z-50`, dưới `CustomSelect`/`NotificationModal` `z-[9999]`), loại bỏ bẫy containing-block/stacking-context của `.glass-card` (`backdrop-filter: blur(12px)`, `overflow-hidden`, `.glass-card:hover` `transform: translateY(-2px)`).
- Kiểm thử local: `npm run build` (`tsc && vite build` — 1900 modules) đạt, kiểm tra UTF-8/BOM đạt. Chưa kiểm thử lại trực tiếp trên trình duyệt production (`admin.mavrykstore.com`).
