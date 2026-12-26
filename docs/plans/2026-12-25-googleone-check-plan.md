# Kế hoạch triển khai: Kiểm tra dung lượng thực tế GoogleOne (`GoogleOne_check`)

- **Ngày lập:** 2026-12-25 (Asia/Bangkok)
- **Trạng thái:** Chờ triển khai (đã khảo sát đầy đủ backend, `warehouse-browser` và frontend)

---

## 1. Mục tiêu nghiệp vụ
Tại màn hình **Gói Sản Phẩm** (`/warehouse?tab=packages`), trong phần mở rộng `Chi Tiết Các Vị Trí (GoogleOne)`:
- Đặt riêng một component **`GoogleOne_check`** chỉ hiển thị cho gói `GoogleOne`.
- Sau khi tài khoản gốc đã đăng nhập Google và bật nút **`Đã đăng nhập`** trong Kho Hàng, người dùng có thể bấm nút **`Kiểm tra`** ở chi tiết vị trí.
- Backend gọi `warehouse-browser` (Playwright Chrome profile của tài khoản) tới `https://one.google.com/storage`, mở danh sách **"Bộ nhớ cho gia đình"** và đọc dung lượng thực tế từng thành viên (`email` + `GB` đang dùng) + tổng dung lượng (`totalText`), lưu snapshot và hiển thị ngay trên giao diện để đối chiếu nhanh với các slot đang bán.

---

## 2. Tài nguyên đã có sẵn trong repo (Reuse)
- **Playwright reader:** `tools/warehouse-browser/googleOneReader.mjs` (`readGoogleOne(page, expectedEmail)`) và route `POST /checks/google-one` trong `tools/warehouse-browser/server.mjs`.
- **Database table:** `warehouse.google_one_storage_snapshots` (`account_id`, `last_attempt_at`, `last_success_at`, `status`, `data`, `last_error`).
- **Backend service:** `backend/src/domains/warehouse/services/googleOneStorageService.js` (`checkAccountStorage(id)`, `getSnapshot(id)`).
- **Backend route hiện có:** `GET /api/warehouse/accounts/:id/google-one-storage` trong `backend/src/domains/warehouse/routes/index.js`.

---

## 3. Các phần cần triển khai

### 3.1. Backend
1. **`backend/src/domains/warehouse/services/googleOneStorageService.js`**
   - Trước khi chạy `client.request('/checks/google-one', ...)`, kiểm tra slot GoogleOne của `account_id` đã bật `Đã đăng nhập` (`session_is_authenticated = true` hoặc `session_auth_state = 'authenticated'`) chưa; nếu chưa, trả trạng thái/lỗi rõ ràng để UI nhắc người dùng bật `Đã đăng nhập` trong Kho Hàng.
   - Cho `checkAccountStorage(id)` trả về cả `snapshot` mới nhất sau khi upsert vào `warehouse.google_one_storage_snapshots` (gồm `status`, `data`, `last_success_at`, `last_error`).
2. **`backend/src/domains/warehouse/routes/index.js`**
   - Thêm endpoint:
     ```js
     router.post('/accounts/:id/google-one-storage/check', async (req, res, next) => { ... });
     ```
     gọi `googleOneStorageService.checkAccountStorage(req.params.id)`.
3. **`backend/src/domains/products/services/packageProductService.js`**
   - Trả thêm `accountId: Number(r.account_id)` và trạng thái `isAuthenticated` (của `acc_slot.session_is_authenticated` / `acc_slot.session_auth_state === 'authenticated'`) trong payload từng gói để frontend biết tài khoản nào được phép check.

### 3.2. Frontend
1. **`frontend/src/features/packages/types.ts`**
   - Bổ sung `accountId?: number;` và `isAuthenticated?: boolean;` vào `PackageProductItem` (hoặc type tương ứng).
2. **`frontend/src/features/packages/components/GoogleOne_check.tsx`** *(file mới)*
   - Render nút **`Kiểm tra`** cạnh badge `X DÙNG / Y TRỐNG` trong khung `Chi Tiết Các Vị Trí (GoogleOne)`.
   - Nếu `!item.isAuthenticated`, disable hoặc hiện tooltip/thông báo: *"Cần đăng nhập và bật trạng thái Đã đăng nhập trong Kho Hàng trước khi kiểm tra."*
   - Khi mở gói hoặc bấm `Kiểm tra`:
     - Gọi `GET /api/warehouse/accounts/:accountId/google-one-storage` lấy snapshot gần nhất.
     - Bấm `Kiểm tra` → gọi `POST /api/warehouse/accounts/:accountId/google-one-storage/check`, hiển thị loading.
   - Hiển thị kết quả:
     - Tổng dung lượng thực tế (`data.totalText`, VD: `Đã dùng 346,08 GB/5 TB`) + thời gian check (`last_success_at`).
     - Danh sách thành viên (`data.members`: `email`, `sharedStorageText`, `usedBytes`) đối chiếu với các email khách trong `item.slotAssignments` (đánh dấu thành viên khớp slot / thành viên lạ nếu có).
     - Map mã lỗi (`login_required`, `account_mismatch`, `profile_busy`, `check_failed`, `identity_unavailable`) sang thông báo tiếng Việt.
3. **`frontend/src/features/packages/components/PackageTable.tsx`**
   - Gắn `<GoogleOne_check item={item} />` vào phần header của `Chi Tiết Các Vị Trí` khi gói là `GoogleOne` (`item.productName` / `item.category` normalize bằng `'googleone'`).

---

## 4. Checklist kiểm thử khi làm
- [ ] Backend: test API `POST /api/warehouse/accounts/:id/google-one-storage/check` trả về snapshot hợp lệ (và trả lỗi rõ nếu chưa bật `Đã đăng nhập`).
- [ ] Frontend: chạy `npx tsc --noEmit` trong `frontend/` không lỗi.
- [ ] Thực tế trên UI: mở gói GoogleOne đã đăng nhập, bấm **Kiểm tra** → Playwright mở `one.google.com/storage`, bung `Bộ nhớ cho gia đình` và hiển thị dung lượng từng thành viên đúng với trang GoogleOne.
