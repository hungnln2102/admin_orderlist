# Daily Review — 2026-12-25 (Asia/Bangkok)

## 1. Tối giản logic match slot ở Gói Sản Phẩm (không phụ thuộc bật "Theo dõi kho")
- **Nguyên nhân gốc:** `packageProductService.js` tắt `variantConfigs` và chặn hoàn toàn implicit-match khi `resourceState` bật (`if (resourceState) return false;`), khiến các đơn đã điền sẵn cột `Slot` (như `#MAVLP63Y` — `GeminiPro_Add` trỏ tới `kelvindevil2102@gmail.com`) không khớp được vào gói `GoogleOne` khi chưa bật `warehouse.package_rules.enabled`.
- **Thay đổi đã thực hiện:**
  - `backend/src/domains/products/services/packageVariantConfigService.js`: thêm `loadProductTermMatchMap` kết hợp `warehouse.package_variant_configs` với `warehouse.product_names` -> `business.product_package` -> `business.package_term` và `warehouse.package_rules` (`tag_id`, `slots`, `unit`, `amount`).
  - `backend/src/domains/products/services/packageProductService.js`: luôn dùng `loadProductTermMatchMap`, bỏ chặn `if (resourceState) return false;` cho các đơn chưa nằm trong `warehouse.allocations` / `activation_keys`, kiểm tra khớp `tag_id` nếu nguồn có gắn tag, và cộng dồn `implicitMatchedSlots` / `implicitCapacity` không đếm trùng với `ledger`.
  - `backend/src/domains/warehouse/services/slotCostService.js`: chuyển sang dùng `loadProductTermMatchMap` để đồng bộ nhận diện biến thể thuộc bộ sản phẩm.
  - `backend/tests/integration/package_implicit_slot_match.test.js`: bổ sung test tích hợp xác nhận đơn `Slot` khớp vào gói có tag tương ứng ngay cả khi `enabled = false`, và không khớp vào gói khác thiếu tag.
- **Kiểm chứng:**
  - `node --test backend/tests/integration/package_implicit_slot_match.test.js backend/tests/integration/package_assignment_identity.test.js backend/tests/integration/package_rule_http.test.js` → **3/3 pass**.
  - Chưa deploy lên VPS.

## 2. Xử lý cảnh báo "Chưa đủ cấu hình" với gói bán "Không tính tài nguyên"
- **Nguyên nhân:** `packageProductService.js` đặt `capacityMissing = Boolean(r.storage_total) && capacity == null`, khiến gói con đã cấu hình rõ "Không tính tài nguyên" trong `warehouse.package_rules` (`unit = null, amount = null`) vẫn bị đánh dấu `capacityMissing = true` và làm gói cha báo `capacityIncomplete = true`.
- **Thay đổi:**
  - `backend/src/domains/products/services/packageVariantConfigService.js`: trả thêm `hasRule` và `managesResource` trong `loadProductTermMatchMap`.
  - `backend/src/domains/products/services/packageProductService.js`: nếu gói con có rule không tính tài nguyên (`hasRule && !managesResource`), đặt `capacity = 0` và `capacityMissing = false`.
- **Kiểm chứng:** `node --test backend/tests/integration/package_implicit_slot_match.test.js backend/tests/integration/package_assignment_identity.test.js backend/tests/integration/package_rule_http.test.js` → **3/3 pass**.

## 3. Bỏ công tắc "Theo dõi sử dụng kho", giữ duy nhất "Tự tạo key cho đơn"
- **Thay đổi:**
  - `frontend/src/features/warehouse/components/WarehousePackageRules.tsx`: xóa công tắc `"Theo dõi sử dụng kho"` trong modal cấu hình, bỏ khóa `disabled={!form.enabled}` ở `"Tự tạo key cho đơn"`, tự đồng bộ `enabled = autoCreateKey` khi lưu, và cập nhật nhãn bảng/bộ lọc sang `Tự tạo key` / `Match slot` / `Chưa cấu hình định mức`.

## 4. Thêm nút trượt On/Off bật tắt tạo key trực tiếp trên bảng Cấu hình
- **Thay đổi:**
  - `frontend/src/features/warehouse/components/WarehousePackageRules.tsx`: dùng `ToggleSwitch` (`size="sm"`, `variant="purple"`) ở cột `DỊCH VỤ KHO & TRẠNG THÁI` cho từng gói sản phẩm, gọi `PUT /package-rules/:id` đồng bộ `enabled` và `autoCreateKey` mà không cần mở modal.
- **Kiểm chứng:** `npx tsc --noEmit` trong `frontend/` → **pass** (exit code 0).

## 5. Thêm dropdown chọn Tag dịch vụ yêu cầu trực tiếp trên bảng Cấu hình
- **Thay đổi:**
  - `frontend/src/features/warehouse/components/WarehousePackageRules.tsx`: hợp nhất `updateRuleField(row, patch)` dùng chung cho bật/tắt tạo key và đổi tag; thay cột `DỊCH VỤ YÊU CẦU` bằng `CustomSelect` (`size="sm"`, `accent="cyan"`, `leadingIcon={<Tag />}`) giống form log tài chính cá nhân.
- **Kiểm chứng:** `npx tsc --noEmit` trong `frontend/` → **pass** (exit code 0).

## 6. Thiết kế lại form Tag (bật/tắt dung lượng GB) & tự động fill dung lượng cho gói và đơn hàng
- **Thay đổi:**
  - `backend/src/domains/warehouse/services/warehouseResourceService.js`: cho phép sửa loại/dung lượng tag trong `saveTag`, đồng bộ `resource_key, unit, amount` sang `warehouse.package_rules` đang gắn `tag_id` và kiểm tra `assertSourceCapacity` cho các nguồn đang gắn tag; cho phép gắn tag `resource` trong `savePackageRule` (tự kế thừa dung lượng khi không truyền đè).
  - `backend/src/domains/warehouse/services/warehouseAllocationService.js`: bỏ giới hạn `kind === 'service'` khi đối chiếu `tag_id` trên nguồn kho.
  - `frontend/src/features/warehouse/components/WarehouseTagEditor.tsx`: thay dropdown `Loại tag` + 3 ô thủ công bằng nút trượt On/Off `Tính dung lượng (GB)` và ô nhập số GB.
  - `frontend/src/features/warehouse/components/WarehouseConfigTab.tsx`: thiết kế lại danh sách trong modal `Tag · <Sản phẩm>` để sửa trực tiếp tên, nút trượt `Dung lượng` On/Off và số GB ngay trên từng dòng tag.
  - `frontend/src/features/warehouse/components/WarehousePackageRules.tsx`: dropdown `DỊCH VỤ YÊU CẦU` hỗ trợ cả tag có dung lượng và tự động fill `manageResource`, `storage`, `GB`, `amount` khi gắn tag vào gói.
- **Kiểm chứng:**
  - `node --test backend/tests/integration/package_implicit_slot_match.test.js backend/tests/integration/package_assignment_identity.test.js backend/tests/integration/package_rule_http.test.js` → **3/3 pass**.
