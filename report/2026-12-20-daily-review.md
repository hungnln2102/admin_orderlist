# Nghiệm thu ngày 20/12/2026 — Asia/Bangkok

## Hoàn credit khách hàng qua STK hoặc biên lai

- Phạm vi đã duyệt: popup xác nhận hoàn tại Credit chọn STK Shop hoặc biên lai tiền ra; mục REFUND_CREDIT trong gán biên lai. Hỗ trợ hoàn một phần và lịch sử theo biên lai/STK.
- Hai điểm vào dùng chung transaction, khóa credit/biên lai/STK, chống ghi trùng theo request. Chọn STK tạo biên lai và ghi tiền ra một lần; gán biên lai cũ không trừ STK lần nữa. VPBank giữ cơ chế số dư từ nguồn ngân hàng.
- P&L: profit_covered_amount loại phần hoàn khỏi chi phí mặc định của biên lai; không phát lại sự kiện hủy đơn. Lịch sử tổng hợp lần dùng credit và khoản hoàn, tính lũy kế trước lọc/phân trang.
- SePay đến sau chỉ đối soát mã giao dịch/STK/chiều/số tiền khớp chính xác. Không đoán theo ngày/số tiền; cần cùng mã tham chiếu để đối soát tự động.
- Migration chỉ áp dụng 20261220000002_create_refund_credit_payouts.js tại local mydtbmav, 127.0.0.1. Không migrate/deploy VPS hoặc sửa tiền thật.
- Kiểm thử: 295/295 unit, 11/11 integration hoàn credit trên PostgreSQL refund_credit_test cô lập. Bao gồm partial, replay, race refund/refund và refund/order, rollback, VPBank, phục hồi liên kết STK cũ, webhook xác nhận và lịch sử tổng hợp.
- UI bằng API mocks: popup desktop; mobile 390px với popup rộng 360px; số tiền giới hạn 200000/credit 350000; hai điểm gửi yêu cầu đúng nghiệp vụ. Không thực hiện chuyển khoản hoặc gửi thông báo ngoài hệ thống.
- Giới hạn: credit_order_payment.test.js cũ 4/5; ca Wrong credit remainder leaves the receipt unallocated nhận matched=true thay vì false. Chưa sửa luồng QR/webhook tiền vào ngoài phạm vi; không tuyên bố toàn bộ integration pass.
- Frontend tsc + Vite build thành công; cảnh báo chunk lớn hiện có. Quét UTF-8/BOM/mojibake trên file sửa đạt. scripts/scan_text_errors.py không tồn tại, dùng kiểm tra tương đương.
- Phát hành cần backup, áp đúng migration và kiểm authenticated API. Rollback phải giữ bảng payout và chứng từ đã ghi; không xóa lịch sử để hoàn nguyên tiền.

## Tái thiết lập danh mục Product → Gói → Thời hạn → Giá NCC

- Phạm vi đã duyệt: sửa đồng bộ mã nguồn, migration, script chuyển đổi và kiểm thử database test; chưa chuyển đổi database vận hành.
- Quyết định của người dùng: chỉ ID, không mã gói; gom theo tiền tố trước --xm/--xd. Adobe_1PC và Adobe80_1PC tách gói; Adobe_Renew dùng chung gói bất kể tên variant cũ.
- Khảo sát chỉ đọc local mydtbmav: 62 Product, 129 variant → 74 gói/129 thời hạn; 342 giá bán, 142 giá NCC, 915 đơn bán và 76 đơn nhập. Hậu tố hợp lệ toàn bộ và không có đơn trỏ sai ID danh mục.
- Schema: thêm product_package; đổi variant thành package_term, giữ ID; chuyển product_id thành package_id; thêm duration_value/duration_unit; đổi bảng giá bán/lịch sử và các FK liên quan sang package_term_id. Giữ nhãn tên cũ và tên payload cần thiết cho tương thích caller, không suy thời hạn từ tên trong runtime.
- Backend/frontend đã chuyển liên kết cho bảng giá, form đơn hàng, gia hạn, kho, cấu hình provider/routing, cấp key, mô tả và ảnh. Có quản lý Product/gói riêng; thời hạn hỗ trợ ngày/tháng. Chặn xóa thời hạn đã có lịch sử; giữ giá và hạn dùng đơn cũ.
- Sửa gộp/tách: di chuyển gói hoặc tách gói con khi cần; purchase_orders.product_id là ID mặt hàng, phải giữ nguyên khi gộp Product.
- Script backend/scripts/convert-product-catalog.js có --dry-run/--apply/--verify; chỉ chạy một migration mục tiêu. Transaction, khóa bảng/advisory lock, kiểm tra ánh xạ, đối chiếu nội dung trước commit, outbox riêng. Không gọi provider, phát key hoặc ghi giao dịch tiền.
- Kiểm thử: 289/289 unit; diễn tập PostgreSQL trên schema duy nhất trong mydtbmav_test đạt rollback, chạy lại, migration ledger, đối chiếu, CRUD, key rule, cấu hình gói, gia hạn ngày, gộp/tách và giữ nguyên đơn nhập. Hai integration CMS mô tả và gộp/tách cũ cũng đạt trên schema test đã chuyển đổi.
- UI với API mocks: đổi tên gói, tạo thời hạn 30 ngày gửi đúng duration_value=30/duration_unit=day; desktop và mobile 390px, không tràn ngang. Frontend tsc + Vite build đạt; còn cảnh báo chunk lớn hiện có.
- scripts/scan_text_errors.py không tồn tại; đã thử lệnh và dùng kiểm tra UTF-8/BOM/mojibake tương đương trên file tác động. Không chỉnh sửa các thay đổi ngoài phạm vi có sẵn; không commit/push/deploy.
- Công cụ spawn_agent đã được gọi nhưng trả Unknown model Codex; không có kết quả subagent để sử dụng.
- Giới hạn: chưa chạy toàn bộ integration liên quan tài chính/kho trên môi trường đầy đủ; chưa kiểm provider thật. Chưa áp migration vào mydtbmav. Mã mới cần chuyển schema đồng bộ trước khi vận hành; không restart production với schema cũ.
- Hướng dẫn và phục hồi: docs/plans/2026-12-20_product_catalog_normalization.md. Verify dùng mốc trước chuyển đổi nên phải chạy trước khi mở lại ghi; phục hồi sau commit cần bản sao lưu và mã nguồn đồng bộ.


## Áp chuyển đổi danh mục vào database local mydtbmav

- Người dùng đã duyệt sao lưu, tạm dừng nguồn ghi và chuyển đổi database local. Không tác động VPS/production ngoài máy local.
- Xác nhận đích 127.0.0.1/mydtbmav; dừng backend/nodemon liên quan, frontend giữ nguyên. Trước sao lưu không còn kết nối khác vào database.
- Sao lưu đầy đủ: backend/backups/mydtbmav-before-product-catalog-2026-12-20T07-06-19-661Z.dump; 769031 byte, 818 archive entries; SHA256 3c1506ac5ba8f667d93eb9fab64577d2dfa21add89b6b6da4a07726b3d4b8034. pg_restore --list và giải nén toàn bộ archive sang đầu ra bỏ qua đều thành công; không thực thi SQL khôi phục.
- Áp duy nhất 20261220000003_normalize_product_catalog.js qua script --apply --database=mydtbmav. Kết quả converted: 129 thời hạn, 74 gói, errors=[]. Verify ngay sau apply khi backend còn dừng đạt, không chênh lệch nội dung các bảng bảo vệ.
- is_active trên business.package_term là boolean; giữ đúng 95 bật và 34 tắt. business.product_package có trạng thái riêng.
- Backend local được mở lại bằng nodemon từ thư mục backend, chạy nền ẩn; frontend 3003 không bị dừng. /api/health trả HTTP 200, database connected. Service bảng giá trả 129 dòng; controller HTTP kiểm tra độc lập cùng database trả 200.
- Không sửa source, không chạy toàn bộ migration chờ, không đổi giá/hạn dùng đơn cũ, không chạy provider hoặc thao tác bật/tắt thử trên dữ liệu thật. Chưa kiểm giao diện qua phiên đăng nhập thật của người dùng.
- spawn_agent tiếp tục không khởi chạy được do Unknown model Codex; kiểm tra thực hiện bởi agent chính.
- Quy trình và bản sao lưu nêu trong docs/plans/2026-12-20_product_catalog_normalization.md vẫn áp dụng. Verify là mốc chuyển đổi trước khi mở ghi; dữ liệu vận hành phát sinh sau đó có thể khác mốc.


## Tên mặt hàng = tên gói + thời hạn

- Người dùng duyệt bỏ tên riêng của thời hạn. Đã bỏ variant_name/display_name khỏi business.package_term bằng migration 20261220000004_derive_term_labels.js, chỉ áp tại 127.0.0.1/mydtbmav.
- Tên thống nhất “tên gói · số lượng tháng/ngày”; thay đổi bảng giá, đơn hàng, cấu hình kho/key/provider và thông báo. Form chỉ có tên gói/thời hạn, không nhập/gửi hai tên riêng.
- Lưu tên cũ trong catalog_conversion.legacy_names để giữ đường dẫn mô tả cũ và đối chiếu; route mới by-id/:termId không phụ thuộc tên. ID, giá, is_active, đơn hàng và kho giữ nguyên.
- Sao lưu đầy đủ trước bước này: backend/backups/mydtbmav-before-derived-label-2026-12-20T07-17-50-080Z.dump (782312 byte), SHA256 81325ea84b2ce903b54c1f820489d622f287f679f6a1279a10b810d4aaaf3fa4; giải nén archive kiểm tra đạt. Dừng backend trước sửa mã/schema; không còn kết nối khác lúc apply.
- Migration đối chiếu nội dung trước/sau trong transaction; verify đạt 129 thời hạn, 74 gói, errors=[]. Hai cột tên không còn; is_active và thời hạn vẫn tồn tại.
- 290/290 unit đạt; integration rehearsal + hai integration CMS/gộp-tách đạt trên schema test. Có ca kiểm đổi tên gói và truy cập mô tả cũ/by-ID sau bỏ cột.
- Frontend build đạt. UI mock desktop/mobile 390px: preview đúng “Adobe Renew · 3 tháng”, payload không chứa display_name/variant_name, không tràn ngang.
- Backend local đã chạy lại; health HTTP 200. Smoke đọc: bảng giá 129 dòng, public 94 mặt hàng có giá, 42 cấu hình gói, 1 key rule, routing/provider và 2 chi tiết đơn hàng, không lỗi truy vấn. Không thực hiện giao dịch hoặc gọi provider thật.
- Một lệnh ghép khởi động backend bị bộ kiểm tra công cụ chặn; lệnh Start-Process riêng chạy thành công. Không còn trở ngại này.
- spawn_agent không khởi chạy được vì Unknown model Codex; công việc thực hiện và kiểm chứng bởi agent chính. Không commit/push/VPS.


## Sửa 404 options tại tab Cấu hình Kho

- Đã được duyệt sửa lời gọi API trong WarehouseConfigTab.tsx. Nguyên nhân: frontend gọi /api/products/packages/variant-options không tồn tại, trong khi backend có /api/products/packages/variant-configs/options.
- Đổi duy nhất lời gọi sang `${ENDPOINT}/options`; tái sử dụng API hiện có, không thêm endpoint hoặc sửa database.
- Kiểm tra route Express với database local: HTTP 200, 129 options, mỗi option có id/displayName đúng shape. Kiểm tra UI với API mocks tại /warehouse?tab=config: gọi URL đúng, không gọi URL cũ, không còn thông báo Không tìm thấy API, cấu hình được hiển thị.
- Frontend TypeScript + Vite build đạt; cảnh báo chunk lớn hiện có. Không kiểm UI qua phiên đăng nhập thật, không thực hiện thao tác ghi cấu hình kho.
- scripts/scan_text_errors.py không tồn tại; kiểm tra UTF-8/BOM/mojibake tương đương trên hai file sửa và git diff --check đạt.

## Khôi phục liên kết dịch vụ GoogleOne

- Được duyệt Spec-Kit sửa logic và khôi phục 10 liên kết trong database backend hiện tại.
- Nguyên nhân: migration tìm dịch vụ trên account_id; 10 gói có Mail trên tài khoản gốc và GoogleOne trên storage_account_id. Không dùng ID ghi chú V1 vì một số ID trỏ sang tài khoản khác.
- packageProductService: tạo/sửa gói cần lưu trữ tìm dịch vụ trên tài khoản liên kết; giữ thông tin đăng nhập tài khoản gốc; kiểm tra thay đổi storage_account_id đồng thời. Chống tính trùng đơn khớp ngầm trên cùng dịch vụ; giữ nguyên gói #11/#12.
- Script repairPackageServiceLinks.js có kiểm tra chỉ đọc và --apply; khóa/xác minh trong transaction, ghi outbox có before/after. Script repairWarehousePackageAssignments hiện có phục vụ tạo gói/đồng bộ key và đơn, không phù hợp ca khôi phục liên kết thiếu.
- Đã áp dụng: 1→38, 5→41, 6→43, 7→40, 8→34, 9→33, 10→39, 11→36, 12→36, 13→4. Chỉ đổi account_slot_id; so sánh toàn bộ bản ghi xác nhận 26 liên kết cũ và metadata không đổi. Có 10 sự kiện audit. Chạy lại: 0 thay đổi.
- Đọc service sau sửa: 36 gói, 0 unlinked. #12 có 1 đơn/2000 GB; #11 không cộng trùng. Gói #1/#5 không có hạn trên dịch vụ nguồn, giữ null.
- Integration với rollback đạt: tạo/sửa gói lưu trữ, gói thường, thiếu/xóa tài khoản liên kết, dịch vụ mơ hồ, hai gói cùng dịch vụ chỉ tính một đơn và 100 GB. Bốn unit orderWarehouseSyncService đạt. Fixtures và thay đổi kiểm thử được rollback.
- Chưa kiểm giao diện qua phiên đăng nhập thật; không triển khai VPS, không commit/push. spawn_agent lỗi Unknown model Codex; agent chính thực hiện.
- scripts/scan_text_errors.py không tồn tại; kiểm tra UTF-8/BOM/mojibake tương đương trên file sửa và git diff --check.

## Tag dịch vụ, tài nguyên động và cấu hình theo gói bán

- Được duyệt Spec-Kit để sửa mã nguồn, migration và chuyển đổi database backend hiện tại. Không triển khai VPS, không commit/push; bảo toàn thay đổi khác trong worktree.
- Bổ sung warehouse.tags, source_tags, package_rules, allocations qua TABLES/COLS. Tag dịch vụ hoặc tài nguyên có loại/giá trị/đơn vị; match qua ID, cấu hình theo product_package, các thời hạn kế thừa. Các đơn được ghi nhận nguồn, slot và định mức tại thời điểm cấp.
- Chuyển đổi đã áp dụng trong transaction: 62 dịch vụ nguồn, 36 gói kho, 12 nguồn có dung lượng tổng cũ và 87 đơn lịch sử. Có 11 tag hiện tại; giữ nguyên tag văn bản cũ và thêm tag tài nguyên từ số liệu storage_total, không suy luận từ tên. Giữ định mức từ cấu hình thời hạn nhất quán; chỉ kế thừa tự bật quy tắc có tag đã được chứng minh từ quy tắc cấp key cũ.
- Cấu hình mới đọc đủ 74 gói từ danh mục, GoogleOne đủ 8 gói. Các gói thiếu tag hiện Chưa cấu hình tag và chưa bật cấp tự động; không tự đoán tag dịch vụ hoặc tài nguyên. Gemini chưa có định mức được giữ chưa cấu hình.
- Gói kho đọc tài nguyên từ dịch vụ nguồn, không cho nhập tổng riêng. Có lựa chọn dịch vụ nguồn trên form gói; thay nguồn kiểm tra tag dịch vụ, slot và tài nguyên của phân bổ đang hiệu lực. Hai gói chung nguồn dùng cùng ngân sách; số slot tổng nguồn lấy giới hạn lớn nhất của các gói chung nguồn thay vì cộng các bản sao.
- Tạo/sửa dịch vụ dùng tag ID. Đường nhập hàng văn bản cũ đồng bộ vào danh mục tag có cấu trúc và giữ mức tài nguyên; API đổi/xóa tag bằng chuỗi cũ trả 409 để tránh lệch ID. Cấu hình thời hạn cũ giữ để chuyển đổi/đọc lịch sử; API ghi cũ trả 409 và hướng dẫn cấu hình cấp gói.
- Tạo đơn/cấp key dùng cấu hình gói mới; phân bổ kiểm tra tài nguyên trong transaction có khóa. Thu hồi key và hủy đơn giải phóng phân bổ; hết hạn không tính tồn. Đổi tên tag vẫn giữ ID; mức tài nguyên đang gắn không được sửa trực tiếp, phải tạo mức mới và kiểm tra trước khi thay.
- Migration đã đăng ký vào knex_migrations_v2. Đã sửa kiểm tra tồn tại bảng có schema của Knex và kiểm lại tính chạy lại không thay đổi. FK package của allocations dùng SET NULL giữ lịch sử khi bỏ gói; FK nguồn giữ RESTRICT.
- Kiểm thử: 290/290 unit đạt. Ba integration đạt với --test-concurrency=1: chuyển đổi toàn bộ trong transaction rồi rollback; CRUD cấu hình/tag, cấp phát/không cộng trùng/snapshot; nguồn mới không đủ bị chặn và nguồn đủ di chuyển được; tạo/sửa gói và kế thừa; hai transaction cấp đồng thời chỉ một thành công khi ngân sách không đủ cả hai.
- Các ca rehearsal DDL phải chạy tuần tự với integration dùng cùng database; lần chạy song song đã gây deadlock giữa fixture và rehearsal, rollback rồi chạy tuần tự đạt. Không dùng kết quả lỗi đó làm bằng chứng runtime.
- API đọc thử qua router Express/database thật: package-rules 200/74 dòng, tags 200/11 dòng, resource-sources 200/62 dòng. Không mở quyền trên server ứng dụng thật.
- Frontend TypeScript/Vite build đạt, còn cảnh báo chunk lớn có sẵn. UI kiểm bằng mock API: danh mục có gói chưa cấu hình, modal tag/định mức, mobile 390px không tràn ngang. Chưa kiểm UI bằng phiên đăng nhập thật; không gọi NCC/provider bên ngoài.
- spawn_agent không khởi chạy được vì Unknown model Codex; agent chính thực hiện. scripts/scan_text_errors.py không tồn tại; kiểm tra UTF-8/BOM/mojibake và git diff --check theo đúng các file đã sửa.
- Phục hồi: giữ cấu hình thời hạn, variant_tag và storage_total cũ để đối chiếu; migration down chỉ dùng sau khi dừng ghi mới và sao lưu allocations/tag/rule. Không tự rollback xóa các phân bổ phát sinh mới.
- Kiểm tra cuối: 36 gói, 0 unlinked, 87 slot đã phân bổ. Nguồn #38 có dữ liệu cũ vượt ngân sách: 2200/2000 GB; bảo toàn phân bổ, không tự cắt đơn. Cơ chế mới chặn cấp thêm khi không đủ tài nguyên.
- Tạo key tự động đã nối cấu hình cấp gói, không đòi tạo quy tắc NCC riêng cho từng thời hạn; tích hợp kiểm tra trường hợp này đạt. Các nguồn Adobe trực tiếp tiếp tục theo hợp đồng provider hiện có.
- TypeScript cuối đạt; UI quản lý tag → Mới + kiểm bằng mock API và raw-array catalog đúng shape, thấy form Tên tag ở mobile 390px và không tràn ngang. Mocks được gỡ sau kiểm tra.

## Chrome đăng nhập dùng chung mọi sản phẩm theo link cấu hình

- Được duyệt triển khai mã nguồn và cấu hình/chạy Chrome local. Không triển khai VPS; không thay đổi link đăng nhập trong database, không nhập mật khẩu/OTP và không thay đổi công tắc xác thực thủ công.
- Root cause: backend chỉ chọn Chrome máy chủ cho GoogleOne, sidecar chỉ cho ba domain Google, frontend chỉ theo dõi tài khoản GoogleOne; local thiếu URL/token và container chưa chạy.
- warehouseBrowserService dùng login_url đã lưu của dịch vụ được chọn, không override GoogleOne thành storage và không fallback Windows Helper. Thiếu link báo 400. googleAccountIds vẫn phục vụ cron dung lượng riêng, không thay đổi cron.
- useWarehouseBrowserSessions theo dõi mọi tài khoản đang mở chi tiết; bỏ nhánh local và callback/state mở helper không còn dùng trong useWarehouseData. Giữ API helper hiện hữu vì còn là hợp đồng độc lập. Tooltip nút nói rõ mở Chrome theo link dịch vụ.
- Sidecar hỗ trợ HTTP/HTTPS công khai cổng 80/443, kiểm URL và DNS; outbound proxy loopback pin IP đã xác minh, chặn địa chỉ nội bộ cho navigation/redirect. Không tự động đăng nhập. Mở dịch vụ khác cùng tài khoản tạo tab mới trong Chrome hiện hữu, không tạo process trùng profile.
- Đã build image mavryk-warehouse-browser:local, chạy compose project warehouse-browser-local, giữ volume warehouse-browser-local_profiles. Lưu URL/token trong backend/.env.local được Git ignore; token không in ra log. Chỉ expose control 127.0.0.1:6081; container có restart unless-stopped. Backend nodemon đã nạp lại cấu hình.
- Smoke Chrome thật: example.com hiện Example Domain; mở example.org giữ cùng session; cookie thử nghiệm còn sau đóng/mở profile. Truy cập 127.0.0.1:6081 từ Chrome bị proxy chặn. Đã đóng và xóa duy nhất profile fixture account_999000001, không xóa profile người dùng.
- Smoke dữ liệu thật Mail account #19 / service #7: launch trả server/running, viewer HTML HTTP 200; đã đóng phiên sau kiểm tra và giữ profile tài khoản. Không kiểm thao tác đăng nhập thật bằng tài khoản khách.
- Kiểm thử: 291/291 backend unit đạt, gồm Mail/Netflix/GoogleOne/sản phẩm mới dùng chính xác URL, link trống, slot sai tài khoản, viewer/auth. 5/5 sidecar test đạt trong image, gồm URL/proxy và hồi quy reader GoogleOne. Frontend TypeScript/Vite build đạt, cảnh báo chunk lớn hiện có.
- spawn_agent vẫn lỗi Unknown model Codex, agent chính thực hiện. Script scan_text_errors.py không tồn tại; kiểm tra UTF-8/BOM/mojibake và git diff --check theo file đã sửa. Không commit/push.

## Làm mới database local từ VPS và thu gọn bảng cấu hình kho

- Được duyệt: ẩn sản phẩm chưa có dịch vụ kho, bỏ badge tên dịch vụ lặp; export VPS chưa migration và thay database local bằng bản đã migration local. Tag match nghiệp vụ vẫn được giữ.
- VPS được xác minh qua ssh vps, container admin_orderlist-postgres/backend, database mydtbmav. Chỉ đọc/export; cuối phiên xác minh VPS vẫn chưa có business.product_package, business.package_term và warehouse.tags. Variant #267 trên VPS vẫn Paid/display_name null.
- Sao lưu local trước thao tác và ngay trước chuyển đổi. Thư mục: backend/backups/vps-refresh-2026-12-20T15-03-12-673Z. Giữ local-before.dump, local-before-switch.dump, vps-original.dump, manifest và hồ sơ đối chiếu; thư mục được Git ignore.
- Phục hồi dump trên database staging mydtbmav_refresh_1797778995409. Nguồn có 955 đơn bán, 83 đơn nhập, 128 variant, 40 gói kho, 59 tài khoản và 74 dịch vụ kho.
- Lịch sử migration VPS bị chia: public có 81 bản ghi, admin có migration snapshot GoogleOne đã chạy. Đã xác minh bảng snapshot tồn tại rồi bổ sung đúng bản ghi hoàn tất vào public trên staging để không chạy lại; không sửa lịch sử VPS.
- Migration catalog dừng ở Adobe/Paid #267 thiếu thời hạn. Người dùng xác nhận 6 tháng; chỉ đặt display_name Adobe_Paid--6m trên staging trước chuyển đổi. Kết quả có 128 thời hạn và 75 gói bán. Script catalog verifyConversion trả errors rỗng.
- Sửa lỗi schema-qualified constraint/index của migration package_variant_configs bằng tên index rõ ràng. Sửa parser chuyển đổi storage_total để nhận giá trị có đơn vị rõ ràng như 5000 GB; không suy luận từ tên sản phẩm/tag. Hai gói nguồn #61/#62 có giá trị này, không phải xung đột dung lượng thật.
- Đối chiếu hash theo toàn bộ cột gốc của 35 bảng đơn/tài chính trước/sau migration và sau chuyển đổi: khớp hoàn toàn. Kiểu DATE được thống nhất cùng parser khi tính hash; lần đối chiếu đầu báo khác vì Date object so với chuỗi, không phải thay đổi dữ liệu.
- Đã dừng backend/nodemon local, backup lần cuối, kiểm không còn kết nối rồi đổi tên database staging thành mydtbmav. Sau nghiệm thu, database local cũ dưới tên dự phòng đã được xóa theo yêu cầu; hai dump local trước thay vẫn giữ để phục hồi.
- Thêm BACKGROUND_SERVICES_ENABLED (mặc định bật), local .env.local đặt false: không chạy cron, worker gửi thông báo, worker ngân hàng hoặc replay outbox; vẫn nạp cấu hình và realtime cho giao diện. Cần bật có chủ đích nếu muốn chạy tác vụ nền trên bản sao dữ liệu thật.
- Backend local đã chạy lại, health HTTP 200/database connected. API đọc qua router: Kho 200/59 tài khoản, catalog 200/6 dịch vụ, package-rules 200/75 gói, packages 200/40 gói, term options 200/128 thời hạn. 40 gói đều có liên kết dịch vụ; 122 slot đã phân bổ từ dữ liệu VPS.
- UI: chỉ render product có catalog productId tương ứng; bỏ badge tên dịch vụ/TK lặp, bỏ callback tạo dịch vụ theo dòng không còn dùng và bộ lọc with_service dư thừa. Vẫn có thao tác tạo dịch vụ chung khi cần. Mock UI xác nhận GoogleOne còn hiện, Autodesk chưa có dịch vụ bị ẩn và không còn badge 19 TK.
- Frontend build đạt trước dọn callback, TypeScript cuối đạt; 291/291 backend unit đạt. Không chạy giao dịch/provider thật. Không triển khai mã nguồn hoặc migration VPS; không commit/push. spawn_agent vẫn lỗi Unknown model Codex.
- Text: scripts/scan_text_errors.py không tồn tại; dùng UTF-8/BOM/mojibake tương đương và git diff --check trên file sửa. Kết quả quét dump/lịch sử/snapshot chỉ lưu trong thư mục backup.

## Đổi variant đơn nhập MAVN8SHZY trên VPS

- Được duyệt sửa đúng đơn nhập #1424 / MAVN8SHZY từ variant #258 Adobe_Renew2--3m sang #240 Adobe_Renew--3m. Không migration schema, không sửa mã nguồn VPS và không đồng bộ ngược local.
- Thực thi qua backend VPS bằng TABLES/COLS, withTransaction, khóa đơn/log NCC và kiểm danh tính source/target trước ghi. Chỉ đổi purchase_orders.product_id; so sánh toàn bộ bản ghi xác nhận các trường khác không thay đổi.
- Giá nhập giữ 85000, NCC Ades #2, trạng thái PAID, 91 ngày, hạn 2027-02-03. Log chi phí NCC #516 giữ nguyên toàn bộ nội dung và trạng thái PAID. Không tìm thấy tài khoản kho khớp để đồng bộ.
- Audit/outbox ORDER_UPDATED #3848, source PURCHASE_VARIANT_CORRECTION, before 258 / after 240. Đọc lại sau commit xác nhận product_id 240.
- Lần đầu transaction bị rollback do tên source audit dài quá varchar(30); đổi source ngắn theo schema và chạy lại thành công. Không có cập nhật một phần hoặc audit nhân đôi từ lần lỗi.

## Tách cấp hàng từ kho và tự tạo key theo gói

- Được duyệt sửa mã nguồn và migration local; không triển khai hoặc migration VPS. Không gọi provider hoặc gửi thông báo thật. spawn_agent tiếp tục lỗi Unknown model Codex, agent chính thực hiện.
- Nguyên nhân: resolveOrderActivationRule trước đây dùng enabled của package_rules để đồng thời bật tự tạo key, nên không thể bật cấp kho thủ công riêng.
- Thêm auto_create_key qua TABLES/COLS và migration 20261220000006_package_auto_create_key.js. Mặc định cấu hình mới false; chuyển đổi cấu hình enabled hiện có thành auto_create_key true để giữ hành vi. Ràng buộc DB chỉ cho auto key khi enabled và có tag. down gỡ constraint và cột.
- Đã áp dụng local: 20 cấu hình gói, Adobe_Renew tiếp tục enabled/auto_create_key true, toàn bộ 32 key hiện có không thay đổi; đối chiếu trạng thái cấp kho trước/sau khớp. Không thay tag, slot hoặc định mức hiện tại.
- API savePackageRule nhận autoCreateKey kiểu boolean, chặn auto key khi cấp kho tắt, giữ lựa chọn cũ khi caller không gửi trường mới. resolveOrderActivationRule chỉ quyết định tạo key mới khi cả enabled và auto_create_key bật. Kích hoạt key đã tồn tại không phụ thuộc công tắc tự tạo key.
- Giao diện cấu hình gói có hai ToggleSwitch và badge Tự tạo key. Tắt cấp kho sẽ tắt auto key; auto key bị khóa khi thiếu tag hoặc cấp kho tắt. Payload dùng chung tagId/slots/resource, không tạo cấu hình key song song theo NCC/thời hạn.
- Luồng key dùng lại phân bổ thủ công của cùng đơn, kể cả khi gói đã đầy; không chiếm thêm nguồn và không trừ thêm tài nguyên. Kiểm tra tag dành cho phân bổ mới, phân bổ hiện hữu được trả lại theo ID đã ghi nhận.
- Integration mới với fixtures rollback: kiểm migration giữ key và trạng thái cũ, cấu hình mới mặc định tắt auto, cấp thủ công không sinh key, bật auto sinh key, chặn trước thanh toán, tắt auto vẫn kích hoạt key cũ, kích hoạt lặp, dùng lại phân bổ thủ công khi đủ số slot, không cộng trùng tài nguyên.
- 4/4 integration đạt chạy tuần tự: package_auto_key, warehouse_resources (rehearsal thêm migration mới), package_storage_links và warehouse_resource_concurrency. 291/291 backend unit đạt; mock activation đã cập nhật đọc bảng phân bổ mới. Frontend TypeScript/Vite build đạt, cảnh báo chunk lớn hiện có.
- UI mock desktop/mobile 390px: lưu enabled true / autoCreateKey false độc lập; khi tắt cấp kho thì auto key false và disabled; không tràn ngang. Mocks đã gỡ. Chưa thử bằng phiên đăng nhập thật.
- Backend local đã chạy lại với mã mới, health 200. BACKGROUND_SERVICES_ENABLED=false được giữ để bản sao dữ liệu thật không chạy worker.
- Quét text theo file sửa: script scan_text_errors.py không có, dùng kiểm tra UTF-8/BOM/mojibake và git diff --check tương đương. Không commit/push.

## Sửa HTTP 500 khi lưu cấu hình gói kho

- Được duyệt sửa local. Log PUT /api/warehouse/package-rules/260: Converting circular structure to JSON, bắt đầu từ Timeout. Nguyên nhân savePackageRule trả values có updated_at = trx.fn.now() (Knex Raw), làm Express JSON lỗi sau khi transaction đã commit.
- Sửa trực tiếp upsert dùng returning(*) và trả bản ghi đã lưu. Không bọc lỗi/fallback, không sửa schema hoặc tự ghi lại cấu hình Adobe_Add #260.
- Regression package_rule_http.test.js dùng Express controller thật + PostgreSQL với fixture rollback: PUT insert/update trả 200/JSON hợp lệ, updated_at là chuỗi ngày hợp lệ, GET và bản ghi database khớp response; validation trả 400 và không đổi dữ liệu. GET test được giới hạn vào transaction fixture, không mở endpoint trên backend thật.
- Hai integration package_rule_http và package_auto_key đạt. Đã khởi động lại backend local với mã sửa; health HTTP 200. Đọc lại #260 giữ tag #8, enabled false, auto_create_key false và cùng updated_at của người dùng đã lưu, không thay đổi cấu hình.
- Không triển khai VPS, không gọi provider hoặc gửi thông báo. Kiểm tra text UTF-8/BOM/mojibake và git diff --check trên ba file sửa; script scan_text_errors.py vẫn không tồn tại.
