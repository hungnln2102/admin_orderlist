# Nghiệm thu ngày 2026-12-21

## Kho: nguồn chỉ định thủ công theo slot

- Phạm vi đã được duyệt: local; không triển khai hoặc migration VPS.
- Đơn đối chiếu chính xác tài khoản nguồn qua `order.slot` (bỏ khoảng trắng đầu/cuối, không phân biệt hoa/thường). Không dùng `information_order`, không tự tìm nguồn còn chỗ.
- Gói bán cấu hình dịch vụ yêu cầu tùy chọn, số slot và tài nguyên mỗi đơn. Tag dịch vụ kiểm tra khả năng nguồn; tag tài nguyên cung cấp hạn mức. Pro/Plus phải được người quản trị gắn đúng vào nguồn, không suy luận từ tên.
- Key lấy nguồn trên đơn hoặc phân bổ hiện có. Chưa chỉ định nguồn phải chờ; khôi phục không tự thay nguồn. Giữ tương thích key đã được gán nguồn trước đây.
- Đổi nguồn hoặc thời hạn trên đơn chuyển phân bổ và cập nhật nguồn của key trong cùng transaction; lỗi phải rollback. Xóa slot giải phóng phân bổ và đưa key về trạng thái chờ nguồn.
- Migration local `20261221000001_manual_warehouse_sources.js`: cho phép cấu hình không yêu cầu tag dịch vụ; ràng buộc slot dương và tự tạo key phải bật theo dõi kho. Không chuyển đổi dữ liệu nghiệp vụ; migration down yêu cầu phục hồi backup.
- Loại bỏ luồng tự chọn/thay thế nguồn cũ trong activationKeyService và 12 kiểm thử cũ yêu cầu tự thay thế; hành vi mới được kiểm tra bằng tích hợp.

### Kết quả kiểm chứng

- Unit: 279/279 đạt trong lần chạy trước kiểm tra cuối.
- Tích hợp cuối: 6/6 đạt (`manual_source`, `package_auto_key`, `package_rule_http`, `package_storage_links`, `warehouse_resource_concurrency`, `warehouse_resources`). Bao gồm Pro/Plus, nguồn không tồn tại/trùng, phân bổ lặp, hạn mức đồng thời, đổi nguồn và rollback.
- Frontend build đạt: 1911 modules; còn cảnh báo kích thước chunk hiện hữu.
- UI dùng dữ liệu giả lập trên desktop và mobile 390px: chỉ hiện tag dịch vụ ở yêu cầu, cho phép bỏ dịch vụ riêng và bật tự tạo key; không tràn ngang. Chưa nghiệm thu thao tác UI bằng phiên đăng nhập dữ liệu thật.
- Backend local khởi động lại thành công; `/api/health` trả 200, kết nối database hoạt động. Background services tiếp tục tắt trên bản sao dữ liệu production.
- Số cấu hình/key hiện hữu giữ nguyên ở lần kiểm tra dữ liệu: 20 cấu hình, 32 key.
- Subagent không khởi tạo được do `Unknown model Codex`; agent chính thực hiện kiểm chứng.
- Script `scripts/scan_text_errors.py` không tồn tại trong checkout; dùng kiểm tra UTF-8 nghiêm ngặt, BOM, dấu hiệu mojibake và `git diff --check` cho các file thuộc tác vụ.

## Chuẩn bị triển khai production và sửa CI #70

- Người dùng đã duyệt sửa CI, sao lưu, hợp nhất cấu hình VPS và migration production. Môi trường xác minh: `/var/www/admin_orderlist`, host `admin.mavrykpremium.com`, PostgreSQL 16.
- CI thất bại vì phép tính mới bỏ qua key legacy chưa có ledger. Giữ các key ACTIVATED đang hiệu lực trong số slot, loại key đã có ledger (kể cả released) để không đếm trùng hoặc tái xuất hiện phân bổ đã giải phóng.
- Cập nhật kiểm thử cũ còn kỳ vọng tự chọn/thay nguồn để kiểm tra nguồn chỉ định. Fixture khai báo rõ không cần tài khoản dung lượng. Bổ sung kiểm tra key không có activated_at, ledger đếm một lần và released không hồi sinh key.
- Sửa khảo sát FK catalog để luôn lấy tên schema đầy đủ, không phụ thuộc search_path của kết nối migration.
- Chuẩn hóa DATE thành text trong hash đối chiếu catalog: CLI migration và runtime có pg DATE parser khác nhau, trước đây báo sai dữ liệu thay đổi sau migration dù ngày trong database không đổi. Kiểm thử chuyển parser xác nhận hash ổn định. Giữ chặn migration khi đơn còn tham chiếu mặt hàng không tồn tại; 23 tham chiếu đã được sửa đúng trước triển khai.
- Migration snapshot Google One nhận diện bảng đã triển khai thủ công, kiểm tra kiểu cột trước khi ghi nhận. Thêm migration một lần cho Adobe/Paid #267 thành Adobe_Paid--6m theo quyết định 6 tháng đã duyệt.
- Chạy thử trên bản sao VPS: 14 migration thành công; 955 đơn bán, 83 đơn nhập, 32 key, 40 gói kho được bảo toàn; 125 thời hạn/74 gói bán sau chuyển đổi. Hash dữ liệu nghiệp vụ giữ nguyên; alias #267 là thay đổi đã duyệt.
- Có 23 đơn nhập lịch sử trỏ tới ID Renew2 đã bị xóa trước đó. Đã được người dùng duyệt chuyển cùng thời hạn: #257→#239 (3 đơn), #258→#240 (14 đơn), #259→#13 (6 đơn). Không xóa đơn. Production transaction cập nhật đúng 23 dòng, giữ nguyên mọi trường khác, 25 nhật ký NCC và số dư. Chạy lại changed=0.
- Bản sao lưu và cấu hình cũ: `/var/backups/admin_orderlist/deploy-20261221/`; gồm dump trước chuyển Renew2 và bản lưu thay đổi riêng trên VPS. Không đưa database local lên production.
- Deploy bổ sung sao lưu sau khi dừng backend ghi dữ liệu, kiểm tra danh sách dump và hash dữ liệu trước/sau migration. Giữ PostgreSQL/Redis và volume profile trình duyệt; không chạy down migration không thể đảo an toàn.
- Kết quả kiểm chứng hiện tại: 279 unit đạt, 15 kiểm thử nhóm Kho đạt, 1 rehearsal catalog có rollback/idempotence/CRUD đạt; frontend build đạt. CI bổ sung sáu kiểm thử nguồn thủ công và tài nguyên.
- CI #71 vượt qua lỗi ban đầu và nhóm ngân hàng; phát hiện fixture package_storage_links phụ thuộc catalog local. Sửa dùng catalogTermFixture để tự tạo term trong transaction. Chạy toàn bộ 17 file tích hợp đúng thứ tự CI trên database trống sau 95 migration: tất cả đạt. Bộ kiểm thử trình duyệt Kho đạt 5/5 sau cài dependency và Chromium headless cho kiểm thử.
