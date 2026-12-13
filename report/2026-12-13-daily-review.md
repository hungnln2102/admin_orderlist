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

## 10 giờ 50 — Công tắc kiểm tra trạng thái và profile Adobe tại dịch vụ Kho Hàng

- Đã sửa giá trị `status_check_enabled=false` để ưu tiên trước provider của gói và quy tắc điều phối. Giữ hành vi cũ của cấu hình `NULL`. Gói tắt kiểm tra vẫn được xét cấp thay thế theo nhóm, hạn dùng, sức chứa và trạng thái kho.
- Thêm `warehouse.account_slots.profile_name` bằng migration `20261213000001_add_account_slot_profile_name.js`, nullable và tối đa 255 ký tự. API tạo/sửa/đọc dịch vụ lưu profile, chuẩn hóa chuỗi trắng thành `NULL` và giữ giá trị nếu không gửi trường này.
- Bổ sung ô Tên profile Adobe vào chỉnh sửa dịch vụ Kho Hàng. Phản hồi tài khoản hiện tại, kích hoạt lần đầu và cấp thay thế trả profile của đúng dịch vụ. Portal hiển thị Profile cần chọn, nhãn Không kiểm tra trạng thái và ẩn nút kiểm tra lại khi tắt.
- Mã chính tại [activationKeyService.js](../backend/src/domains/products/services/activationKeyService.js), [portalSlotRoutingService.js](../backend/src/domains/system/services/portalSlotRoutingService.js), [warehouseSlotService.js](../backend/src/domains/warehouse/services/warehouseSlotService.js) và [WarehouseEditSlotModal.tsx](../frontend/src/features/warehouse/components/WarehouseEditSlotModal.tsx).
- Unit/HTTP có trọng tâm đạt 20/20, gồm xác nhận provider được gọi 0 lần khi tắt, tương thích cấu hình cũ và profile hiện tại/lần đầu/thay thế. Integration khôi phục key đạt 8/8 trên database local cách ly `admin_orderlist_profile_20261213_test`.
- Ca integration mới cho tạo/sửa/xóa trắng profile và bật/tắt trạng thái đạt. Bộ Kho Hàng còn hai ca con thất bại về kỳ vọng IN_USE/AVAILABLE và fixture key thiếu id_order. Đã chạy mã HEAD trước sửa trên cùng database thử và tái hiện cả hai lỗi. Lần chạy đầu còn lỗi fixture login URL, lần chạy lại sau suite activation đã đạt ca này.
- Migration đã được kiểm tra up/down/up bằng information_schema trên database thử. Không chạy migration trên database local chính hoặc production.
- Build hai frontend đạt. Playwright local với phản hồi giả lập xác nhận profile hiển thị như văn bản, nhãn tắt, ẩn kiểm tra lại và không tràn ngang ở 1440/390 px. Kiểm tra modal riêng xác nhận hydrate theo slot, sửa/lưu/xóa trắng profile, giữ công tắc tắt và giới hạn 255 ký tự.
- Script `scripts/scan_text_errors.py` không tồn tại. Dùng kiểm tra UTF-8 nghiêm ngặt, BOM, dấu hiệu Mojibake và `git diff --check` trên các file thay đổi.
- Chưa triển khai production, chưa khôi phục gói #51/#55 hay sửa key khách. Không gọi provider thật. Khi triển khai cần chạy migration trước backend mới. Nếu quay lui mã, giữ cột profile để bảo toàn dữ liệu đã nhập.
