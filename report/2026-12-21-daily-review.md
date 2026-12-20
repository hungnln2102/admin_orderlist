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
