
## S?a l?i t?o package khi th�m t�i kho?n kho
- Nguy�n nh�n: sau khi t?o slot, nh�nh t?o package truy v?n l?i danh s�ch slot theo account/name/tag v� c� th? tr? 0 ho?c nhi?u d�ng.
- Thay d?i: gi? ID slot v?a t?o ho?c t�i s? d?ng, d�ng tr?c ti?p ID d� l�m `package_product.account_slot_id`; ch? fallback truy v?n khi c� t�i kho?n li�n k?t.
- Ki?m th?: `node --check backend/src/domains/warehouse/services/warehouseService.js` d?t; `git diff --check` d?t.

## [15:15] Tự động cấp 1 sản phẩm từ kho khi khách check key chưa có slot
- **Phạm vi**: Khôi phục luồng tự động chọn đúng 1 gói kho (`package_products`) hoặc slot trực tiếp (`account_slots`) khả dụng khi khách tự tra cứu/kích hoạt key (`MAVKEY...`) mà đơn chưa có `slot`, đồng thời giữ nguyên HTTP `409` khi hết kho.
- **Thay đổi kỹ thuật**:
  - [warehouseAllocationService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/warehouse/services/warehouseAllocationService.js): Thêm `selectAvailablePackageInTrx`.
  - [manualSourceKeyService.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/warehouse/services/manualSourceKeyService.js): Tự động cấp 1 gói/slot khả dụng khi đơn chưa có `slot` hoặc khi `recovery = "replace"`, cập nhật `warehouse_allocations`, `activation_keys` và `order_list.slot`.
  - [publicOtpRoutes.js](file:///d:/Desktop/admin/admin_orderlist/backend/src/domains/system/routes/publicOtpRoutes.js): Giữ nguyên HTTP `409` và thông báo lỗi gốc thay vì nuốt thành `400`.
  - [manual_source.test.js](file:///d:/Desktop/admin/admin_orderlist/backend/tests/integration/manual_source.test.js): Cập nhật test tự động cấp, thay thế và hết kho.
- **Kiểm tra đã chạy**:
  - `node --test tests/integration/manual_source.test.js tests/unit/activationKeyService.test.js`: PASS (6/6 tests).
  - `python scripts/scan_text_errors.py` trên 4 file vừa sửa: PASS (exit code 0).
