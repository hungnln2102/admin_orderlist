# Tái thiết lập danh mục sản phẩm — 20/12/2026

## Phạm vi đã duyệt

Product → Gói sản phẩm → Thời hạn → Giá NCC. Không yêu cầu mã gói; khóa liên kết là ID.
Người dùng đã xác nhận gom dữ liệu cũ theo tiền tố trước `--xm` / `--xd`, không gom theo `variant_name`.
`Adobe_1PC` và `Adobe80_1PC` tách gói; mọi `Adobe_Renew--xm` cùng gói trong cùng Product.

Phê duyệt hiện tại bao gồm mã nguồn, migration, script và kiểm thử database test; chưa bao gồm chuyển đổi database vận hành.

## Schema và ánh xạ

| Bảng | Quan hệ |
| --- | --- |
| `product` | Giữ nguyên ID sản phẩm |
| `product_package` | `product_id` → `product.id`; tên và trạng thái riêng; không có mã gói |
| `package_term` | `package_id` → gói; `duration_value > 0`; `duration_unit IN ('day','month')` |
| `supplier_cost` | `(supplier_id, package_term_id)` duy nhất; giữ ID và giá cũ |

- Đổi tên `variant` thành `package_term`, giữ nguyên ID và nội dung cũ.
- Thay `product_id` trên mặt hàng bằng `package_id`; Product truy qua gói.
- `variant_price` → `term_price`; `variant_description_revision` → `term_description_revision`.
- Các cột FK `variant_id` của giá bán, giá NCC, tồn kho, lịch sử mô tả, routing, key rules và cấu hình gói đổi thành `package_term_id`.
- Giữ bảng giá bán theo bậc riêng. Bốn bảng nghiệp vụ không bao gồm bảng phụ trợ, bảng NCC hoặc hồ sơ chuyển đổi.
- Giữ các trường tên cũ làm nhãn tương thích; runtime không dùng hậu tố để xác định thời hạn.
- Một số tên route/payload cũ (`variantId`, `variant_id`, `id_product`) được giữ cho các caller hiện có; giá trị đều là ID thời hạn, không phải ID gói hoặc Product.

## Những phần đã cập nhật

- Truy vấn bảng giá nội bộ/công khai, phân nhóm bằng ID gói, hiển thị ngày/tháng riêng.
- Tạo/sửa/xóa Product và gói; tạo/sửa/ẩn/xóa thời hạn và quản lý giá NCC.
- Tạo/sửa đơn nhận ID thời hạn; form tính hạn theo dữ liệu có cấu trúc.
- Gia hạn ngày cộng ngày; gia hạn tháng cộng tháng lịch và chốt ngày cuối tháng.
- Kho, routing/provider, key rules, nguồn Adobe, thông báo, mô tả và tham chiếu ảnh dùng bảng/khóa mới.
- Gộp/tách Product di chuyển gói hoặc tách gói khi chỉ chuyển một số thời hạn. Giữ nguyên ID thời hạn, giá và mặt hàng trong đơn nhập.
- Chặn xóa thời hạn đã có bất kỳ lịch sử đơn hàng nào; dùng ẩn để ngừng bán.
- Tách service bảng giá, thao tác thời hạn, mô tả và giá NCC thành các module có trách nhiệm riêng.

## Script

Chạy tại `E:\Project\admin_store\admin_orderlist\backend`:

```powershell
# Chỉ đọc; mặc định gom theo tiền tố đã chốt.
node scripts/convert-product-catalog.js --dry-run

# Chỉ thực hiện sau khi phê duyệt database đích và hoàn tất sao lưu/dừng ghi.
node scripts/convert-product-catalog.js --apply --database=mydtbmav

# Đối chiếu ngay sau chuyển đổi, trước khi mở ghi trở lại.
node scripts/convert-product-catalog.js --verify
```

Script sử dụng `DATABASE_URL`, chỉ in host/tên database và kết quả, không in thông tin kết nối bí mật.
`--apply` chỉ chạy migration `20261220000003_normalize_product_catalog.js`, không chạy hàng loạt migration đang chờ.
Migration trực tiếp qua Knex cũng dùng quy tắc `prefix` đã chốt.

`--dry-run`/`--verify` chạy transaction chỉ đọc. Apply khóa danh mục và các bảng được đối chiếu, kiểm tra ánh xạ,
đổi schema/backfill trong transaction, đối chiếu trước commit và ghi một outbox event `PRODUCT_CATALOG_CONVERTED`.
Không gọi provider, không tạo key, không tính lại giá/tiền/hạn dùng của đơn cũ.

`catalog_conversion` lưu ánh xạ và dấu đối chiếu nội dung, không lưu bản sao thông tin đơn hàng hoặc thông tin đăng nhập kho.
Verify so sánh với thời điểm chuyển đổi; thay đổi nghiệp vụ hợp lệ sau khi mở ghi cũng tạo chênh lệch với mốc này.
Chạy lại apply sau chuyển đổi không tạo thêm dữ liệu; nếu mốc đối chiếu đã thay đổi thì dừng để kiểm tra.

## Kết quả khảo sát chỉ đọc database vận hành

Nguồn local `mydtbmav`, ngày 20/12/2026:

- 62 Product, 129 variant → 74 gói, 129 thời hạn.
- 342 giá bán theo bậc, 142 giá NCC, 2 lịch sử mô tả.
- 915 đơn bán, 76 đơn nhập; các ID mặt hàng đều khớp danh mục.
- 42 cấu hình gói, 2 routing rule, 1 key rule.
- Hậu tố hợp lệ toàn bộ; không trùng thời hạn theo cách gom đã chốt.

Đây là số liệu tại lúc khảo sát; script kiểm tra lại toàn bộ khi apply.

## Kiểm thử và giới hạn

- Unit: 289/289 tại thời điểm nghiệm thu.
- Diễn tập trên schema mới riêng trong `mydtbmav_test`: dữ liệu danh mục nguồn, đơn giả lập và FK giả lập; không sao chép khách hàng hoặc mật khẩu/key của kho.
- Kiểm tra rollback, chạy lại, migration ledger, đối chiếu nội dung, CRUD, giá công khai, chặn xóa lịch sử, key rule, cấu hình gói, gia hạn ngày và gộp/tách giữ đơn nhập.
- Chạy thêm hai bộ integration hiện có về CMS mô tả và gộp/tách Product trên schema test đã chuyển đổi; đều đạt.
- Giao diện desktop/mobile dùng API giả lập: đổi tên gói, tạo thời hạn ngày; viewport 390px không tràn ngang.
- Không chạy E2E đầy đủ với provider thật, không triển khai, không chuyển đổi database vận hành.
- `scripts/scan_text_errors.py` không tồn tại trong repo; đã thử lệnh được quy định và kiểm tra tương đương UTF-8/BOM/mojibake trên các file tác động.
- Subagent đã được gọi nhưng công cụ không khởi chạy được do `Unknown model Codex`; việc thực hiện và kiểm chứng do agent chính đảm nhiệm.

## Quy trình chuyển đổi và phục hồi

1. Xác nhận đúng database/repo/schema, sao lưu đầy đủ và kiểm tra khả năng khôi phục vào database khác.
2. Tạm dừng API ghi, scheduler, webhook consumer và worker liên quan. Giữ mọi request đến trong cơ chế tiếp nhận hiện có hoặc cửa sổ bảo trì phù hợp.
3. Chạy dry-run; chỉ tiếp tục khi không có lỗi. Không bỏ qua bản ghi lỗi.
4. Chạy apply và verify khi ghi vẫn đang dừng. Mã cũ không tương thích schema mới; chuyển mã và schema trong cùng cửa sổ bảo trì.
5. Kiểm tra các thao tác đại diện rồi mới mở lại nguồn ghi.
6. Lỗi trong transaction tự rollback. Sau commit và trước khi mở ghi, khôi phục database từ bản sao lưu cùng mã nguồn tương ứng nếu cần.
7. Nếu đã mở ghi và có giao dịch mới, không khôi phục mù bản sao lưu cũ; phải đối chiếu các giao dịch phát sinh trước khi phục hồi.

Không hỗ trợ `down` tự động vì việc suy ngược dữ liệu sau khi đã phát sinh gói/thời hạn mới có thể làm mất thông tin.


## Cập nhật sau phê duyệt chạy local

Ngày 20/12/2026 người dùng đã duyệt chuyển database local 127.0.0.1/mydtbmav. Đã sao lưu đầy đủ,
áp duy nhất migration danh mục, verify thành công trước khi mở lại ghi. Kết quả: 74 gói, 129 thời hạn,
95 thời hạn bật/34 tắt; backend health HTTP 200. Các mục “chưa chuyển database vận hành” phía trên
là trạng thái trước lần phê duyệt này. Chưa triển khai hoặc chuyển database trên VPS.
Bản sao lưu: backend/backups/mydtbmav-before-product-catalog-2026-12-20T07-06-19-661Z.dump.


## Tên mặt hàng từ tên gói và thời hạn

Theo xác nhận bổ sung của người dùng, tên duy nhất là `tên gói · số lượng tháng/ngày`.
Đã áp migration `20261220000004_derive_term_labels.js` trên local `mydtbmav`, bỏ hai cột
`variant_name` và `display_name` khỏi `package_term`. Tên được tính khi đọc qua cùng một phép định dạng;
form không còn nhập hoặc gửi tên riêng. Một số khóa response cũ vẫn giữ tên để tương thích caller,
nhưng giá trị được tính từ gói/thời hạn, không lưu trong bảng thời hạn.

Tên trước chuyển đổi được lưu trong `catalog_conversion.legacy_names`, chỉ phục vụ đường dẫn mô tả cũ
và đối chiếu migration; không là nguồn tên hiển thị. API mô tả mới có `/by-id/:termId`; URL cũ vẫn được ánh xạ
đúng ID, áp cùng kiểm tra trạng thái và bản mô tả đã xuất bản. Không sao chép description, lịch sử hoặc giá.

Bản sao lưu trước bước này: `backend/backups/mydtbmav-before-derived-label-2026-12-20T07-17-50-080Z.dump`,
SHA256 `81325ea84b2ce903b54c1f820489d622f287f679f6a1279a10b810d4aaaf3fa4`.
Migration so sánh nội dung các bảng trước/sau trong transaction; verify đạt 129 thời hạn/74 gói, không chênh lệch.
Backend local được khởi động lại; health 200. Đã kiểm tra đọc bảng giá, 42 cấu hình gói, key rules,
routing/provider và hai chi tiết đơn hàng, không lỗi truy vấn.

Kiểm thử bổ sung: 290/290 unit, diễn tập chuyển đổi và CMS/gộp-tách trên schema PostgreSQL test,
đổi tên gói cập nhật nhãn, URL mô tả cũ và by-ID vẫn hoạt động. UI mock desktop/mobile 390px:
preview “Adobe Renew · 3 tháng”, payload chỉ chứa gói và thời hạn, không có hai tên riêng.
Frontend build đạt; cảnh báo chunk lớn hiện có.
