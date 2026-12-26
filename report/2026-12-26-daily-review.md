# Daily Review — 2026-12-26 (Asia/Bangkok)

## 1. Triển khai tính năng kiểm tra dung lượng thực tế GoogleOne (`GoogleOne_check`)
- **Backend:**
  - `backend/src/domains/warehouse/services/googleOneStorageService.js`: bổ sung `assertGoogleOneAuthenticated` kiểm tra slot GoogleOne đã bật `Đã đăng nhập` (`session_is_authenticated` hoặc `session_auth_state = 'AUTHENTICATED'`) khi gọi `checkAccountStorage(id, { requireAuthenticated: true })`, và trả về `snapshot` mới nhất sau khi upsert.
  - `backend/src/domains/warehouse/routes/index.js`: thêm `POST /api/warehouse/accounts/:id/google-one-storage/check`.
  - `backend/src/domains/products/services/packageProductService.js`: trả thêm `accountId` và `isAuthenticated` trong danh sách gói sản phẩm.
- **Frontend:**
  - `frontend/src/features/packages/types.ts`: bổ sung `accountId`, `isAuthenticated`, `productName`, `informationOrder`, `orderSlot`.
  - `frontend/src/features/packages/components/GoogleOne_check.tsx`: tạo component riêng cho GoogleOne gồm nút **`Kiểm tra`**, tải snapshot gần nhất, gọi Playwright endpoint, hiển thị tổng dung lượng thực tế (`totalText`) và danh sách thành viên gia đình đối chiếu theo từng slot.
  - `frontend/src/features/packages/components/PackageTable.tsx`: tích hợp `GoogleOne_check` vào phần `Chi Tiết Các Vị Trí` cho các gói GoogleOne.
- **Kiểm chứng:**
  - Backend: `node --test backend/tests/integration/google_one_check.test.js backend/tests/integration/package_implicit_slot_match.test.js backend/tests/integration/package_assignment_identity.test.js backend/tests/integration/package_rule_http.test.js` → **4/4 pass**.
  - Frontend: `npx tsc --noEmit` → **pass** (exit code 0).

## 2. Ưu tiên chủ fam / fallback Storage & thêm Đăng nhập + gạt Đã đăng nhập trong Chi Tiết Gói
- **Thay đổi:**
  - `backend/src/domains/products/services/packageProductService.js`: ưu tiên kiểm tra GoogleOne bằng tài khoản chủ fam (`account_id`), nếu chủ fam chưa bật `Đã đăng nhập` thì fallback sang tài khoản Storage (`storage_account_id`); trả thêm `storageSlotId`, `famAuthenticated`, `storageAuthenticated`, `checkAccountId`, `checkAccountEmail`, `checkAccountSource`.
  - `backend/src/domains/warehouse/services/googleOneStorageService.js`: kiểm tra trạng thái `Đã đăng nhập` trên các slot của `account_id` (hỗ trợ cả slot Storage).
  - `frontend/src/features/packages/components/GoogleOne_check.tsx`: dùng `checkAccountId`, hiển thị ghi chú khi kiểm tra qua Storage.
  - `frontend/src/features/packages/components/PackageDetailModal.tsx` & `PackageManagementPage.tsx`: thêm nút `Đăng nhập` (mở Chrome Profile) và công tắc `Đã đăng nhập` (`PUT /api/warehouse/services/:slotId/session-state`) trên cả thẻ GỐC và LIÊN KẾT, đồng bộ trực tiếp với Kho Hàng.
- **Kiểm chứng:**
  - Backend: `node --test backend/tests/integration/google_one_check.test.js backend/tests/integration/package_implicit_slot_match.test.js backend/tests/integration/package_assignment_identity.test.js backend/tests/integration/package_rule_http.test.js` → **4/4 pass**.
  - Frontend: `npx tsc --noEmit` → **pass** (exit code 0).

## 3. Bỏ tab "Cấu Hình Cấp Key (Variant + NCC)" trong Quản Lý Key
- **Thay đổi:**
  - `frontend/src/pages/ActivationKeysPage.tsx`: xóa thanh chuyển tab và tab `Cấu Hình Cấp Key (Variant + NCC)`, hiển thị trực tiếp Danh Sách Mã Key.
- **Kiểm chứng:** `npx tsc --noEmit` trong `frontend/` → **pass** (exit code 0).
