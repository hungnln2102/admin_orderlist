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

## CI lần chạy 56 — Đồng bộ kiểm thử phản hồi Adobe với profile

- GitHub Actions [lần chạy 56](https://github.com/hungnln2102/admin_orderlist/actions/runs/49063704544) của commit `5894e674751bcf094cc032b9c80e77217d0a83a0` dừng ở bước `npm test`, đạt 238/239. Job deploy bị bỏ qua nên lần chạy này chưa cập nhật production.
- Nguyên nhân tại [otpProviderService.test.js](../backend/tests/unit/otpProviderService.test.js), ca Adobe recovery còn so sánh toàn bộ phản hồi theo hợp đồng cũ, thiếu `profile_name` và `status_check_enabled`. Bộ kiểm thử có trọng tâm trước đó chưa bao gồm ca này.
- Cập nhật mock và kỳ vọng cho tài khoản hiện tại và thay thế, dùng hai tên profile khác nhau để kiểm chứng thông tin đi theo đúng tài khoản. Không sửa mã runtime hoặc workflow.
- Chạy toàn bộ 239 unit tests bằng Node 22 và `DATABASE_URL=postgresql://unit:unit@127.0.0.1:1/unit` giống cấu hình CI. Kết quả 239/239 đạt. Ca focused cũng đạt, provider được giả lập.
- Kiểm tra văn bản và diff cho hai file thay đổi. Chưa commit/push hoặc chạy lại workflow. Lần xác nhận này là kiểm thử local trên Windows, chưa phải lần chạy mới trên GitHub Ubuntu.

## Đồng bộ tài khoản khách theo ID dịch vụ và phục hồi liên kết gói

- Đã được duyệt sửa mã, kiểm thử, commit/push qua CI, triển khai backend và sửa dữ liệu production của sáu dịch vụ Adobe. Trước sửa đã xác minh 21 key còn hiệu lực, 16 key mất liên kết gói và 11 key/đơn giữ email cũ. Ba dịch vụ thiếu gói là 70, 77, 95.
- Helper [warehouseAssignmentSyncService.js](../backend/src/domains/warehouse/services/warehouseAssignmentSyncService.js) đồng bộ key và đơn hiện hành theo ID, giữ dữ liệu hết hạn/hủy/hoàn tiền và ghi Outbox trong cùng transaction. Đổi tên tài khoản mẹ đồng bộ mọi dịch vụ con. Nhánh sửa đơn nhập cũng dùng cơ chế này, từ chối khóa đang bận để tránh chờ khóa ngược chiều.
- Sửa package mutation, recovery và thống kê theo ID gói/dịch vụ. Email chỉ phục vụ dữ liệu legacy. Số slot phản ánh phân bổ thực tế, không chặn số đếm ở sức chứa. Ngăn chuyển sang gói/dịch vụ đích xung đột hoặc giảm sức chứa dưới số khách hiện hành.
- Script [repairWarehousePackageAssignments.js](../backend/scripts/repairWarehousePackageAssignments.js) nhận kế hoạch qua stdin, mặc định preview chỉ đọc. Chế độ apply kiểm tra identity, trạng thái liên kết và capacity, bổ sung gói thiếu, nối key và đồng bộ snapshot trong một transaction. Từ chối liên kết package ngoài tập slot đã kiểm kê. Ghi audit trước/sau và kiểm tra cấu hình slot, gói cũ, dữ liệu lịch sử giữ nguyên.
- Integration PostgreSQL local cách ly đạt ba bộ mới, gồm 8 ca báo cáo ở runner, với rename sibling/current-history, null FK, rollback, lock contention thật, recovery chờ advisory lock khi rename, capacity và idempotence. Bộ activation key rules cũ đạt 8/8. Kiểm tra script bao gồm slot NULL ngoài preview và khách không có key làm vượt sức chứa.
- Đã thêm ba bộ integration mới vào GitHub Actions. Toàn bộ unit Node 22 đạt 242/242 trước khi hoàn tất rà soát. Không gọi provider thật.
- Không thay UNAVAILABLE, hạn dịch vụ, profile, provider hoặc thông tin đơn gốc. Không tự cấp hàng loạt lúc xóa. Trạng thái triển khai và kết quả production sẽ được bổ sung sau CI.

### Kết quả triển khai và dữ liệu production

- Commit `f87d0951` đã qua [CI và triển khai lần 58](https://github.com/hungnln2102/admin_orderlist/actions/runs/49075319114). GitHub Ubuntu đạt unit, integration ngân hàng, ba bộ mới và build frontend. Runtime helper/script đã đối chiếu SHA256 với local, API public health HTTP 200.
- Preview production xác nhận đúng 3 gói thiếu, 16 key cần nối FK, 11 key và 11 đơn cần cập nhật email. Đã apply trong một transaction, tạo gói 56 cho slot70, 57 cho slot77, 58 cho slot95. Giữ gói54/53/50 và toàn bộ cấu hình slot.
- Sau apply, cả 21 key có liên kết đúng, không còn email cũ hoặc FK gói trống trong nhóm mục tiêu. 15 sự kiện 3181–3195 đã PUBLISHED, gồm 11 ORDER_UPDATED, 3 PACKAGE_PRODUCT_CREATED và một audit sửa liên kết có trạng thái trước/sau.
- Đối chiếu sau ghi phát hiện key16 đang ACTIVATED nhưng activated_at NULL, làm gói57 bị tính 4/5. Bổ sung sửa nguồn bỏ điều kiện timestamp vì trạng thái và quyền đơn hàng đã xác định hiệu lực. Regression dùng key không có timestamp đã đạt trên PostgreSQL local, gồm capacity/remap/repair. Script bổ sung điều kiện tổng sử dụng không được nhỏ hơn phân bổ hiện hành đã kiểm kê.
- Năm dịch vụ vẫn UNAVAILABLE theo phạm vi duyệt. Slot70 vẫn giữ hạn 12/12/2026. Không gọi Fix Ades, không sửa thời điểm kích hoạt để che lỗi thống kê, không gia hạn hoặc cấp đổi tài khoản khách.
- Bản sửa timestamp tại commit `31d67212` đã qua [CI và triển khai lần 59](https://github.com/hungnln2102/admin_orderlist/actions/runs/49075668016), gồm 242/242 unit, ngân hàng, ba bộ integration mới và build. Runtime source đối chiếu SHA256 theo Git blob LF khớp, public health HTTP 200.
- Preview chỉ đọc sau rollout cuối xác nhận đủ sáu gói, 21 key đủ điều kiện, không còn FK thiếu hoặc email cũ. Số sử dụng/tổng theo slot69/70/76/77/78/95 lần lượt là 1/5, 5/5, 5/5, 5/5, 5/5, 0/5. Database thử cách ly đã được xóa sau kiểm chứng.

## Ưu tiên profile thủ công khi tắt kiểm tra trạng thái Adobe

- Đã duyệt quy tắc mới cho Adobe. Khi `status_check_enabled === false` và tên profile sau trim không trống, `UNAVAILABLE` được xử lý thành `AVAILABLE`. Khi bật kiểm tra, profile không ghi đè provider. Giá trị null, profile trống và dịch vụ ngoài Adobe không được phục hồi bằng quy tắc này.
- Helper chung tại slotProviderSettings.js ghép bản ghi hiện có với payload trước khi lưu. Sửa riêng công tắc, riêng profile hoặc lưu lại dịch vụ đủ điều kiện đều phục hồi raw status. List hỗ trợ dữ liệu cũ chưa ghi lại và giữ trạng thái IN_USE/EXPIRED ngoài điều kiện chuyển UNAVAILABLE.
- Các cổng tra tài khoản hiện tại, kích hoạt trực tiếp, lựa chọn candidate có/không có tag và thống kê quy tắc dùng cùng chính sách. Candidate vẫn phải đúng nhóm, còn hạn và còn sức chứa. Không thêm điều kiện hạn slot mới cho tra tài khoản hiện tại, giữ quyền đơn và hành vi hạn cũ.
- Unit Node 22 đạt 247/247. Integration local cách ly đạt partial save/list/manual status, chuyển gói, recovery/rename đồng thời, repair và 8 ca activation rules. Bổ sung ca candidate đã quá hạn không được chọn dù có profile; khi hạn hợp lệ thì trả profile mà không gọi validation. Ca current legacy quá hạn slot được bảo toàn theo phạm vi duyệt.
- Đã thêm integration warehouse_manual_profile_status.test.js vào CI. Dự kiến phục hồi production đúng bốn slot69/76/77/95 sau khi kiểm tra dưới khóa. Slot78 giữ AVAILABLE; slot70 giữ UNAVAILABLE vì cờ null. Không sửa key/đơn/gói/profile/hạn/provider và không gọi provider trong bước phục hồi.
- Commit `8657ada2` đã qua [CI và triển khai lần 60](https://github.com/hungnln2102/admin_orderlist/actions/runs/49078678604), gồm unit, ngân hàng, bốn bộ PostgreSQL warehouse và build frontend. Hash source runtime khớp Git blob, health HTTP 200.
- Preview xác nhận đúng tập bốn dịch vụ đã duyệt. Lần apply đầu rollback vì tên source audit vượt varchar30; đã rút ngắn source thành ADOBE_PROFILE_AVAILABILITY, chạy lại preview và apply thành công. Chỉ status/updated_at của 69/76/77/95 đổi sang AVAILABLE; các trường khác, package, key và đơn được assert giữ nguyên trong transaction.
- Đã POST trực tiếp key MAVKEY1O02BQ qua https://www.mavrykpremium.com/api/public/otp/adobe/recovery/check. HTTP 200, trả đúng tài khoản mmap.size.7435 cùng profile hiện có, status_type unchecked, status_check_enabled false, không replaced/outOfStock/replacementRequired. Không xuất mật khẩu. Đối chiếu key/đơn/gói/dịch vụ trước và sau HTTP hoàn toàn không đổi.
- Slot78 giữ AVAILABLE. Slot70 giữ UNAVAILABLE do status_check_enabled NULL, không tự suy ra người dùng đã tắt kiểm tra. Mọi kiểm thử dùng provider giả lập; HTTP thật đi nhánh tắt kiểm tra.

## VPBank: ghi nhận trả nợ qua sổ tài chính chung

- Phạm vi đã được duyệt: sửa resolver và ingestion, migration observation trực tiếp theo hồ sơ nợ, Outbox trả nợ, cảnh báo đối soát, kiểm thử và triển khai qua CI. Không bắt buộc tạo credit account cho hồ sơ nợ hiện có.
- Nguyên nhân: nhánh nhận thông báo vẫn phụ thuộc credit account dù hồ sơ nợ đã nằm trong personal_debts và financial_obligations. Observation ngân hàng và nghiệp vụ thanh toán phải được nối qua bằng chứng giao dịch nguồn, không suy ra chỉ từ số tiền hoặc tài khoản che số.
- Tái sử dụng credit_reconciliation_records với đúng một target; giữ luồng credit cũ. Subscriber trả nợ mở transaction riêng sau ingestion, kiểm tra email APPLIED, ledger đã ghi, tài khoản đầy đủ, mã giao dịch và thời điểm; dùng idempotency chung và không trừ tiền nguồn lần hai. Receipt NOWAIT giúp tránh chờ khóa ngược chiều, Outbox giữ lỗi để thử lại.
- PostgreSQL local cách ly đã đạt App trước/email trước, sai đích không trả nợ, replay không trùng, khóa receipt thực giữ PENDING rồi retry thành công. Các bộ observation, email, bank debit, rollback trả nợ và webhook balance đều đạt. Migration down/up và ràng buộc đúng một target đạt trong transaction rollback.
- Frontend build đạt; 7 trường hợp render kiểm chứng cảnh báo chênh lệch và giữ nguyên phép tính dư nợ/hạn mức. Đã thêm các bộ integration vào CI. Scanner scripts/scan_text_errors.py không tồn tại; thay bằng kiểm UTF-8 nghiêm ngặt, BOM, mojibake, cú pháp và diff trên đúng file thay đổi.
- Kế hoạch dữ liệu đã duyệt chỉ gắn FT26348194188618, 100.000đ, bank log69/ledger987/email864 vào khoản thấu chi1. Ngoại lệ tài khoản đích chỉ áp dụng giao dịch này, giữ cấu hình tài khoản khoản nợ. Dư nợ dự kiến 24.345.652đ; chênh 10.000đ so với ảnh ngân hàng được giữ REVIEW_REQUIRED. Ảnh ghi rõ USER_SCREENSHOT, không giả payload APP. Kết quả production sẽ ghi nối tiếp sau triển khai.
- Kiểm tra cuối: 256/256 unit Node22 đạt. Verified repayment dùng ngày Bangkok và tháng giao dịch thực tế; có ca ranh giới nửa đêm/đầu năm. Chạy lại hai bộ verified repayment và automatic Outbox sau sửa ngày đều đạt. QA không còn blocker trước triển khai. Preview production chỉ đọc xác nhận baseline và số dư nguồn 6.465.340đ khớp kế hoạch.

### Nghiệm thu production VPBank

- Commit d96e6c25 đã qua [CI và triển khai lần 61](https://github.com/hungnln2102/admin_orderlist/actions/runs/49092439356): unit, các bộ PostgreSQL ngân hàng/warehouse, frontend build, kiểm tra cú pháp. Migration production thành công. Bốn file runtime tài chính/migration được đối chiếu SHA256 với Git blob LF; cả hai public API health trả thành công.
- Preview sau triển khai vẫn khớp đúng bộ dữ liệu đã duyệt. Apply atomic đã tạo payment log74 và observation1, giảm personal_debts1 và financial_obligations5 về 24.345.652đ. Tài khoản cấu hình giữ nguyên. Bản ghi bank69/ledger987 được tái sử dụng, số dư nguồn 6.465.340đ và ledger không thay đổi, không tạo credit account.
- Email864 và metadata bank69 liên kết payment74 cùng FT26348194188618. Observation1 ghi USER_SCREENSHOT, số dư ngân hàng -24.335.652đ và REVIEW_REQUIRED chênh10.000đ. Getter thực trên production trả đủ observation và reconciliation cho giao diện. Audit3236 đã PUBLISHED.
- Lần xác minh chỉ đọc đầu dùng nhầm reference_code chưa băm nên assert không tìm thấy; không có ghi bổ sung. Đã kiểm lại ID74, canonical reference thực, số lượng đúng một, liên kết bank/email, ngày13/12/2026 và số dư. Preview cuối trả alreadyLinked=true; không replay thao tác apply.
- Payload APP gốc còn trên điện thoại; không dựng lại fingerprint hoặc xóa hàng đợi điện thoại từ server. Đã kiểm chống trùng khi APP/EMAIL đến sau bằng integration. Chưa kích hoạt đồng bộ lại trực tiếp trên điện thoại của người dùng.

### Bổ sung biên lai 10.000đ trả thấu chi tối 12/12

- Người dùng xác nhận chuyển từ cùng tài khoản VPBank nguồn, duyệt Spec-Kit bổ sung biên lai production. Khảo sát xác định giao dịch FT26346623780957 lúc 23:18:06 ngày 12/12/2026 Bangkok, bank64/ledger977/email860 đã APPLIED. Khoản tiền đã trừ nguồn, chưa ghi trả thấu chi. Biên lai272 là giao dịch MB khác nên giữ nguyên.
- Tạo biên lai đại diện khoản đã ghi chi; dùng payPersonalAssetInTrx với receipt và phân bổ PERSONAL_DEBT, giữ đúng ngày12/12. Không gọi debitFinancialAccount hoặc tạo cash ledger. Metadata bank/email nối biên lai và payment; giữ cấu hình tài khoản nợ cùng bằng chứng chênh lệch gốc. Delta unlisted lúc tạo và phân bổ bù nhau bằng0; không ghi thêm chi phí shop.
- Preview chỉ đọc và rehearsal trong transaction rollback đều đạt. QA đọc script không còn blocker. Apply atomic tạo biên lai279, allocation250, payment76. Dư nợ personal_debts1 và financial_obligations5 cùng24.335.652đ; đối soát observation1 chuyển RESOLVED/difference0, giữ originalReconciliation và chi tiết chứng từ xử lý.
- Kiểm tra trong transaction toàn bộ account1004 và cash ledger giữ nguyên, số dư6.465.340đ. Xác minh độc lập sau ghi: đúng một biên lai theo mã giao dịch, payment ngày12/12, liên kết bank64/email860, getter danh sách biên lai trả279 với PERSONAL_DEBT. Getter thấu chi giữ số ngân hàng-24.335.652đ và không còn cảnh báo. Audit3244/3245 đã PUBLISHED. Preview sau ghi xác nhận alreadyLinked; không gọi apply lần hai.
- Không sửa mã runtime hoặc schema, không cần triển khai lại. Script tạm được xóa sau nghiệm thu. scripts/scan_text_errors.py không tồn tại; kiểm UTF-8/BOM/mojibake trực tiếp trên báo cáo vừa sửa.
