# Nghiệm thu ngày 2026-12-07

## 00:15 · Gộp Sản Phẩm & Biến Thể `--xm` trên Bảng Giá `/pricing` kèm Thêm Nhanh Mốc Thời Hạn

- **Phạm vi đã triển khai**:
  - Backend tách helper phân giải hậu tố thời hạn tại [variantDuration.js](../backend/src/domains/products/utils/variantDuration.js) (tái sử dụng cho [publicPricingService.js](../backend/src/domains/products/services/publicPricingService.js)) và bổ sung chế độ `grouped=true` cho `GET /api/products/prices` tại [productController.js](../backend/src/domains/products/controllers/productController.js) và [productService.js](../backend/src/domains/products/services/productService.js). Khi `grouped=true`, API gom biến thể theo phần đầu trước `--xm`, giữ nguyên cả mốc đang ẩn cùng nhóm, sắp xếp theo số tháng tăng dần và phân trang theo số nhóm; các caller không truyền `grouped=true` giữ nguyên cấu trúc phẳng cũ.
  - Frontend bổ sung logic gom nhóm và tự ghép tên tại [variantGroup.ts](../frontend/src/features/pricing/utils/variantGroup.ts), cập nhật [PricingTable.tsx](../frontend/src/features/pricing/components/PricingTable.tsx) hiển thị 1 dòng cha kèm tag nhỏ 2 màu (`Hoạt động` xanh sáng / `Ẩn` xám), cột giá hiển thị `"Từ ..."` 1 dòng, bấm dòng hoặc tag để xổ các mốc quy đổi tháng (`1 tháng`, `3 tháng`...) và mở bảng chi tiết NCC từng mốc.
  - Bổ sung [QuickAddVariantModal.tsx](../frontend/src/features/pricing/components/QuickAddVariantModal.tsx) gắn vào nút `+` trên từng gói tại [PricingPage.tsx](../frontend/src/pages/PricingPage.tsx): chỉ yêu cầu nhập **Số tháng** và **Giá tiền**, tự ghép phần định danh từ gói cha.
- **Kiểm chứng thực tế**:
  - Backend unit test (`cd backend && npm test`): **215/215 PASS** (25 suites, 0 fail), gồm unit test mới tại [productPricesGrouped.test.js](../backend/tests/unit/productPricesGrouped.test.js) với DB mock.
  - Frontend build (`cd frontend && npm run build`): **PASS** (`tsc && vite build`).
  - Kiểm tra UTF-8/BOM/`U+FFFD` toàn bộ 11 file mã nguồn vừa tạo/sửa: **OK** (`scripts/scan_text_errors.py` không có sẵn trong repo nên kiểm tra trực tiếp bằng Python).
  - Chưa chạy kiểm tra trực tiếp trên trình duyệt với dữ liệu PostgreSQL thật và chưa triển khai production.

## Thông báo Telegram từ webhook ngân hàng

- Dùng mẫu tiền vào đã khớp đơn, tiền vào chưa phân bổ và tiền ra. Hiển thị số tài khoản đầy đủ, nội dung chuyển khoản nguyên văn và trạng thái chờ gán theo kết quả xử lý biên lai.
- Đọc động `TELEGRAM_FINANCE_TOPIC_ID` khi tạo thông báo, với mặc định hiện có là `7009`. Dùng khóa Outbox theo biên lai. Giữ nguyên phần ghi nhận tài chính và loại bỏ bản tổng hợp trùng từ cùng giao dịch webhook.
- `npm test` trong backend đạt 215/215. Kiểm thử dùng mock Telegram để xác nhận nội dung, đổi topic khi đang chạy và khóa chống gửi trùng ổn định.
- Chưa chạy tích hợp PostgreSQL vì chưa có `TEST_DATABASE_URL`. Chưa triển khai production hoặc gửi tin Telegram thật.
