- Master phê duyệt chế độ chỉ dự tính kèm tỷ lệ khấu trừ riêng từng sổ, dùng mức 5% cho nhu cầu Super Sinh Lời. Không khẳng định khoản khấu trừ là thuế TNCN khi chưa có chứng từ.
- Thêm `ESTIMATE_ONLY`: tác vụ định kỳ loại khỏi truy vấn ứng viên và kiểm tra lại sau khóa bản ghi; không cộng số dư, không tăng gốc, không đánh dấu kỳ đã nhận lãi. Chế độ cũ giữ nguyên hành vi ghi tiền.
- Thêm `profit_deduction_rate` qua TABLES/COLS và migration `20261213000004_add_savings_profit_deduction.js`, mặc định 0%, ràng buộc 0–100%. API tạo/sửa/summary trả tỷ lệ riêng từng sổ; cập nhật một phần giữ cấu hình cũ.
- Form mặc định sổ mới ở chế độ chỉ dự tính, có nhập tỷ lệ khấu trừ. Phần xem trước và thẻ sổ hiển thị dự tính thực nhận ngày/tháng bình quân/năm, chỉ làm tròn lúc hiển thị. Không tự áp 5% cho sổ khác.
- Kiểm chứng công thức frontend thực tế: 103.262.840đ × 3% × 95% cho 8.063đ/ngày, 245.249đ/tháng bình quân, 2.942.991đ/năm; kiểm tra cả 0% và 100%.
- Kiểm thử backend `npm.cmd test`: 280/280 đạt; gồm mock tạo/sửa/đọc lại cấu hình, validation và tác vụ không ghi tiền cho sổ chỉ dự tính. Không kết nối DB nghiệp vụ trong các fixture mới.
- Frontend `npm.cmd run build` đạt (TypeScript và Vite); có cảnh báo kích thước chunk. `git diff --check` và kiểm tra UTF-8/BOM/mojibake đạt trên các file thay đổi.
- Migration chưa chạy; chưa đặt 5% vào bản ghi thật, chưa triển khai production, chưa kiểm thử trình duyệt có đăng nhập. Cần chạy migration trước khi dùng API lưu cấu hình mới.
- Repo thiếu `scripts/scan_text_errors.py`: kiểm tra thay thế UTF-8 nghiêm ngặt, BOM và dấu hiệu mojibake trên file sửa. Subagent không khởi chạy được do `Unknown model Codex`.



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


## Nâng cấp giao diện Sidebar 1 cấp sang Floating Bento

- Thiết kế lại [Sidebar.tsx](../frontend/src/layout/Sidebar.tsx) theo phong cách Floating Bento bo góc nổi trên Desktop (`lg:p-2` + thẻ bo góc `lg:rounded-2xl`, giữ nguyên bề rộng `272px` / `76px` của `AppLayout.tsx` để không ảnh hưởng bề rộng bảng Đơn hàng hay Tài Chính).
- Thêm hàng nút Truy cập nhanh (`Tổng quan`, `Tài Chính`, `Đơn hàng`) với `preloadRoute`, ô icon vuông sắc nét cho từng mục menu, thanh chỉ báo trái và chấm màu tiết chế theo từng nhóm.
- Chuyển sang chế độ Single-Accordion (tự đóng nhóm khác khi mở nhóm mới), lưu trạng thái nhóm vào `localStorage` (`v2_sidebar_open_group`) và tự động mở nhóm chứa `location.pathname` đang xem; hỗ trợ `Enter` nhảy nhanh tới mục khớp đầu tiên khi tìm kiếm và `Esc` để xóa từ khóa.
- Tinh gọn chế độ Icon Rail (`76px`), đưa nút thu gọn (`PanelLeftClose`) vào trong Brand Header và bổ sung nút mở rộng (`PanelLeftOpen`) khi thu gọn, giữ nguyên `SidebarRailTooltip` và `SidebarProfileModal`.
- Kiểm thử local: `cd frontend; npm run build` (`tsc && vite build` — 1900 modules) đạt trong `7.49s`; kiểm tra UTF-8, BOM, Mojibake và `git diff --check` trên `frontend/src/layout/Sidebar.tsx` đạt. Chưa kiểm tra trực quan trực tiếp trên trình duyệt dev/production.


## Thiết kế lại Tab Nghĩa Vụ & Công Nợ (Gộp Trả Góp + Định Mức Ngày Sổ Nợ Cá Nhân)

- Bổ sung migration [20261213000003_add_daily_repayment_target_to_debts.js](../backend/src/db/migrations/20261213000003_add_daily_repayment_target_to_debts.js) thêm cột nullable `daily_repayment_target` (`NUMERIC(18,2)`) cho `personal_debts`, `financial_obligations` và `personal_assets`, đồng bộ khai báo tại [tables.js](../backend/src/db/tables.js).
- Thêm hàm thuần `calculateDebtDailyProgress` trong [profitObligationService.js](../backend/src/domains/finance/services/profitObligationService.js): nợ có `debt_end_date` tự chia định mức ngày và cộng dồn từ đầu tháng (hoặc ngày tạo theo giờ VN) trừ tổng `PERSONAL_DEBT` đã trả trong tháng; nợ không thời hạn hỗ trợ `daily_repayment_target` tùy chọn hoặc `NULL` (trả linh hoạt, không cộng dồn).
- Cập nhật [personalAssetService.js](../backend/src/domains/finance/services/personalAssetService.js) lưu/xóa trắng `dailyRepaymentTarget` khi tạo/sửa nợ, và cập nhật [financeHubService.js](../backend/src/domains/finance/services/financeHubService.js) tổng hợp `SUM(amount)` trên `DEBT_PAYMENT_LOGS` theo tháng để gắn `dailyProgress` vào từng khoản nợ.
- Thiết kế lại giao diện Tab `OBLIGATIONS` tại [FinanceHubPage.tsx](../frontend/src/features/finance/FinanceHubPage.tsx), [FixedCostList.tsx](../frontend/src/features/finance/components/FixedCostList.tsx), [DebtsAndInstallmentsSection.tsx](../frontend/src/features/finance/components/DebtsAndInstallmentsSection.tsx), [PersonalAssetsModal.tsx](../frontend/src/features/finance/components/PersonalAssetsModal.tsx) và [types.ts](../frontend/src/features/finance/types.ts): nâng cấp 4 thẻ KPI, gộp Trả góp theo kỳ vào Khối 1 cùng Chi phí cố định, tách Sổ Nợ Cá Nhân 2 cột theo Mẫu 1 (dải chỉ số 1 hàng mỏng + thanh hạn mức trực quan + chỉnh nhanh định mức ngày cho nợ không thời hạn).
- Kiểm thử local: toàn bộ `node --test tests/unit/*.test.js` đạt 262/262 (gồm 5 ca mới trong [debtDailyProgress.test.js](../backend/tests/unit/debtDailyProgress.test.js)), `cd frontend; npm run build` (`tsc && vite build` — 1900 modules) đạt, kiểm tra `node --check`, UTF-8/BOM/Mojibake và `git diff --check` đạt. Chưa chạy migration trên DB thử/production và chưa kiểm thử trực quan trên trình duyệt thực tế.

## Khắc phục API tổng hợp tài chính: thiếu schema quan sát nợ trực tiếp

- Phê duyệt: Master trả lời “ok” cho Spec-Kit + Pre-Flight chạy riêng migration `20261213000002_add_direct_debt_observations.js` trên DB `mydtbmav`, kiểm chứng và cập nhật báo cáo.
- Nguyên nhân đã xác minh: `getLatestVpbankAppBalanceObservations` sử dụng `credit_reconciliation_records.personal_debt_id`, nhưng DB cấu hình backend chưa áp dụng migration bổ sung cột này; PostgreSQL trả lỗi `42703` khi tải tháng `2026-12`.
- Preflight chỉ đọc: đúng DB đích; bảng observation có 0 dòng, 0 dữ liệu vi phạm ràng buộc và không có khóa xung đột tại thời điểm kiểm tra. Chạy riêng migration bằng Knex, có giới hạn chờ khóa và transaction; migration đã commit, batch 42. Hai migration `20261213000001` và `20261213000003` giữ nguyên trạng thái chưa chạy.
- Postflight: `personal_debt_id` và `account_id` là bigint nullable; khóa ngoại RESTRICT, hai CHECK và partial unique index hợp lệ; lịch sử Knex ghi nhận đúng migration. Không sửa mã nguồn, không ghi số dư, công nợ hoặc bút toán.
- Kiểm chứng runtime trên DB thật trong chế độ READ ONLY: helper đọc OVERDRAFT và CREDIT_CARD đều thực thi thành công với danh sách 2 ID mỗi nhánh, trả 0 observation do bảng chưa có dữ liệu. `getFinanceSummary("2026-12", undefined, undefined, "month")` thành công, trả đủ 12 nhóm dữ liệu hiện hành. Không tạo fixture hoặc chạy integration có ghi trên DB nghiệp vụ; chưa xác minh HTTP có xác thực hoặc giao diện trình duyệt.


### Cập nhật Sidebar: Gỡ bỏ khối Truy cập nhanh

- Xóa khối `Truy cập nhanh` (`PINNED_SHORTCUTS` gồm 3 nút `Tổng quan`, `Tài Chính`, `Đơn hàng`) và các icon import không dùng khỏi [Sidebar.tsx](../frontend/src/layout/Sidebar.tsx), giữ lại ô tìm menu nhanh và khung Floating Bento.
- Kiểm thử local: `cd frontend; npm run build` (`tsc && vite build` — 1900 modules) đạt trong `7.83s`; kiểm tra UTF-8, không BOM và `git diff --check` trên `frontend/src/layout/Sidebar.tsx` đạt.
- QA độc lập xác nhận lại schema, lịch sử batch 42, FK/CHECK/index và hai helper cùng tổng hợp tháng trong phiên READ ONLY. Chưa thử ghi bản ghi sai/trùng. `scripts/scan_text_errors.py` không tồn tại; thay bằng giải mã UTF-8 nghiêm ngặt, kiểm BOM và dấu hiệu mojibake trên đúng báo cáo đã sửa, kết hợp `git diff --check`: đạt.

### Bản đồ truy cập: mỗi IP một ghim

- Master đã duyệt “ok” và yêu cầu “Tiếp”; triển khai local, không sửa DB hay phát hành production.
- Backend trả một điểm mỗi IP với tọa độ MaxMind gốc; bỏ gộp ô 0,01 độ và giới hạn 500 cụm. IP thiếu tọa độ không tạo ghim giả.
- Đồng bộ selectedIp giữa bảng, danh sách và bản đồ. Ghim thường xanh lam, active xanh ngọc; IP trùng tọa độ tách biểu tượng theo pixel và có đường nối về tọa độ gốc.
- Backend trafficIpMap 4/4 đạt, gồm IP trùng tọa độ và 501 IP; frontend npm run build đạt (cảnh báo bundle MapLibre lớn).
- Chrome headless với React thật và HTTP fixture: bảng sang bản đồ, ghim sang bảng, thiếu tọa độ, chuyển GA4 rồi chọn lại IP, đổi kỳ xóa active đều đạt. MapLibre thật/SwiftShader với style local xác minh hai IP đồng vị trí có vùng bấm riêng. Stress 2.003 IP render đủ định danh trong khoảng 1.460 ms ở một lượt đo local; không phải SLA production.
- Chưa kiểm tra access log/MMDB production hoặc tile mạng thật. Harness trình duyệt chạy tạm qua stdin, không thêm dependency.
- scripts/scan_text_errors.py không tồn tại; thay bằng giải mã UTF-8 nghiêm ngặt, kiểm BOM, dấu hiệu mojibake và git diff --check trên các file thay đổi.


## Dropdown Phân Bổ trực tiếp tại bảng Biên Lai (/invoices)

- Thay cột `NGUỒN GỐC BIÊN LAI` (và bỏ badge `Biên lai gốc mới`) ở tab `CHƯA ĐƯỢC LIỆT KÊ` của [ReceiptsPage.tsx](../frontend/src/pages/ReceiptsPage.tsx) thành cột `PHÂN BỔ` với nút dropdown Portal dark-glass `Phân bổ ▾` / `Phân bổ tiếp ▾` (hiển thị 6 loại cho giao dịch chi `out`, 2 loại cho giao dịch thu `in`, tự đảo chiều lên trên khi gần mép dưới, đóng khi click outside / `Esc` / cuộn). Giữ thông tin phần còn lại khi `PARTIALLY_ALLOCATED` ngay dưới nút và thu gọn cột `THAO TÁC` còn nút xem chi tiết.
- Cập nhật [AllocateReceiptModal.tsx](../frontend/src/features/invoices/components/AllocateReceiptModal.tsx) nhận `initialAllocationType` để mở thẳng form chi tiết của loại đã chọn (ẩn lưới chọn 6 card lớn, thay bằng thanh badge loại đang điền kèm nút `Đổi loại` và giữ đầy đủ dữ liệu gợi ý ban đầu cho từng loại).
- Kiểm thử local: `cd frontend; npm run build` (`tsc && vite build`), kiểm tra UTF-8, không BOM, không mojibake và `git diff --check` trên các file sửa.

### Thanh toán công nợ NCC: nội dung N[ID]C và số tiền đầy đủ

- Phê duyệt: Master chốt `N[ID]C`, sau đó xác nhận “ok, thực hiện thay đổi logic cho tôi”. Thay thế phương án tên NCC bằng mã `N6C`, `N12C` và đối soát mã cùng số tiền.
- Nguyên nhân: QR, biên lai thủ công và settlement trừ ID NCC khỏi công nợ; webhook tìm ngược bằng tiền chuyển cộng ID, bỏ qua nội dung. Đã bỏ phép trừ này đồng bộ trong ba dịch vụ backend.
- QR thanh toán công nợ tại chi tiết NCC chứa addInfo `N{id}C`, chuyển toàn bộ công nợ. Biên lai thủ công và audit sử dụng cùng mã, không ghi suffix cho lần thanh toán mới. Mã phân bổ nội bộ `NCC-{id}` vẫn giữ để tương thích lịch sử và chống ghi trùng.
- Webhook tiền ra yêu cầu đúng một mã N[ID]C độc lập, không phân biệt hoa thường, đúng NCC và tổng công nợ còn lại bằng tiền chuyển. Không dò theo số tiền đơn thuần. Thiếu mã, sai tiền, mã dính chữ khác hoặc nhiều mã sẽ giữ biên lai chưa phân bổ theo luồng hiện có. QR cũ đã lưu cần tạo lại; không sửa giao dịch lịch sử.
- Kiểm thử: targeted 17/17; toàn bộ `cd backend; npm test` đạt 279/279. Fixture gọi QR/manual/settlement thật với DB mock, xác minh số tiền QR = biên lai = allocation = outbox; chống settlement lặp và từ chối số tiền đã trừ ID. Webhook kiểm tra N1C/N11C, n6c, thiếu mã, nhiều mã, NCC6, N06C, XN6C và N6CX. Không chuyển tiền thật, không ghi DB nghiệp vụ, không triển khai production.
- Kiểm tra cú pháp và diff đạt. Repo thiếu `scripts/scan_text_errors.py`; kiểm tra thay thế UTF-8 nghiêm ngặt, BOM và dấu hiệu mojibake trên đúng ba dịch vụ, test mới và báo cáo.
### Định mức trả nợ theo dư nợ còn lại

- Master phê duyệt “ok”: định mức/ngày bằng dư nợ hiện tại chia số ngày còn lại, làm tròn lên đến đồng, tính cả ngày hiện tại và ngày đáo hạn; đến hạn/quá hạn dùng tối thiểu một ngày.
- Sửa `calculateDebtDailyProgress` để không cộng lãi tương lai ước tính. Dư nợ đã giảm sau thanh toán nên không trừ lại số tiền đã trả tháng.
- Luồng trả nợ hiện có cập nhật dư nợ trong transaction và giao diện gọi tải lại sau thành công; không cần sửa luồng ghi tiền hoặc schema.
- Nợ có thời hạn bỏ phép nhân định mức mới ngược về các ngày trước; thay ô Lũy kế bằng Số ngày còn lại. Nợ không thời hạn với định mức tự đặt giữ nguyên cộng dồn.
- Kiểm thử tập trung: `node --test tests/unit/debtDailyProgress.test.js tests/unit/vpbankVerifiedDebtPayment.test.js` đạt 12/12. Bao gồm hai lần trả 500.000đ cùng ngày, chuyển ngày, tất toán, đến hạn/quá hạn và chống trả trùng.
- Kiểm tra TypeScript: `cd frontend; npx.cmd tsc --noEmit` đạt. `git diff --check` và kiểm tra thay thế UTF-8/BOM/mojibake đạt trên năm file thay đổi.
- Chưa kiểm thử giao diện đăng nhập thực tế, chưa triển khai production và không ghi dữ liệu nghiệp vụ. Subagent không khởi chạy được do cấu hình `Unknown model Codex`.
- Repo thiếu `scripts/scan_text_errors.py`; kiểm tra thay thế UTF-8 nghiêm ngặt, BOM, dấu hiệu mojibake trên đúng file sửa và báo cáo.
### Sinh lời chỉ dự tính và khấu trừ theo từng sổ


### VPBank: đọc tài khoản nhận có chữ và số

- Phạm vi đã duyệt: đọc tài khoản ghi có dài 6–25 ký tự chữ ASCII, số và dấu che, bắt buộc có chữ số. Giữ nguyên định danh PMC, không suy đoán.
- Kiểm thử HTML song ngữ và văn bản cho giao dịch 69.000đ; từ chối giá trị thiếu, sai ký tự, quá dài. Quy tắc đối soát tài khoản trả nợ chỉ có số giữ nguyên.
- Kiểm thử parser, thông báo ứng dụng và trả nợ VPBank đạt 38/38; kiểm tra diff và UTF-8/BOM/mojibake trên đúng ba file sửa.
- Email APPLIED trả alreadyProcessed trước bước đọc nội dung. Sửa parser chưa bổ sung dữ liệu dòng cũ; chưa phát lại lịch sử, sửa DB hoặc triển khai production.
- Subagent không khởi chạy được do Unknown model Codex. Repo thiếu script quét text, dùng kiểm tra thay thế.

### VPS: bổ sung thông tin đối ứng lịch sử VPBank

- Master duyệt cập nhật 27 cặp bản ghi production. Xác minh repo `/var/www/admin_orderlist`, backend Docker đang chạy tại commit `2f5ee0a5`; parser runtime vẫn cũ nên dùng bản sửa trong bộ nhớ, không triển khai ứng dụng.
- Dùng script `backend/scripts/backfillVpbankTransferDetails.js`: mặc định chỉ đọc, chỉ `--apply` mới ghi; đọc email IMAP readOnly, xác minh UIDVALIDITY/Message-ID/người gửi; khớp tài khoản, chiều, số tiền, thời điểm trong 10 giây và mã tham chiếu khi có, bắt buộc khớp duy nhất.
- Thành công: bổ sung metadata 27 dòng `finance.personal_debit_transaction_logs` và 27 dòng email, tạo 27 audit outbox. Trước sửa có 18 dòng có đối ứng, sau sửa có 45; 29 dòng chưa đủ bằng chứng giữ nguyên.
- Dòng #74, 69.000đ: đã có tài khoản nhận `PMC2600415500000014` và tên người hưởng theo email gốc. Không suy đoán hoặc sửa tên.
- Transaction khóa các bảng liên quan; so sánh hash trước/sau toàn bộ số dư tài khoản, ledger, biên lai, allocation, công nợ và log thanh toán; log giao dịch/email giữ nguyên mọi trường ngoài metadata và updated_at. Toàn bộ invariant đạt, không tạo giao dịch tiền hoặc tất toán nợ.
- Run: `vpbank-counterparty-2026-12-13T15-47-51-227Z`. Backup metadata cũ trên host VPS: `/var/backups/admin_orderlist/vpbank-counterparty-2026-12-13T15-47-51-227Z.json`, quyền 600, 20.966 byte. Có thể phục hồi metadata theo ID sau khi kiểm tra không có thay đổi mới.
- Lần apply đầu rollback do so sánh JSONB bằng hash nhạy thứ tự khóa; thay bằng deep equality, lần thứ hai commit thành công. Kiểm tra độc lập sau commit xác nhận 45 dòng có đối ứng, còn 29; audit đang PENDING tại thời điểm kiểm tra.
- Không thay đổi bảng biên lai tiền shop hoặc triển khai parser trên VPS. Script kiểm tra cú pháp đạt; kiểm tra UTF-8/BOM/mojibake và diff trên script/báo cáo; subagent lỗi `Unknown model Codex`.

### Telegram: quỹ cá nhân / mục tiêu ưu tiên

- Master duyệt sửa hiển thị local. Nguyên nhân: notifier chỉ dùng currentFund, không sử dụng activeGoals đã có trong summary. Sửa trực tiếp financeNotifier, chọn isNextFocus, nếu không có thì mục tiêu hoạt động đầu tiên; không có mục tiêu thì ghi rõ.
- Dòng quỹ hiển thị số dư / số tiền mục tiêu kèm tên được escape HTML. Nạp/rút vẫn giữ trước → sau và delta, mỗi giá trị có mẫu số mục tiêu. Không thay đổi số dư, schema hoặc nghiệp vụ chọn mục tiêu.
- Kiểm thử mock trường hợp 0 / 80.000.000 MT03, nhiều mục tiêu, tất cả đã đạt, không có mục tiêu, nạp/rút, tên HTML. Targeted 3/3 đạt; toàn bộ backend npm.cmd test đạt 282/282. Không gửi Telegram thật, chưa triển khai VPS; tin nhắn cũ không sửa.
- Repo thiếu scripts/scan_text_errors.py; kiểm tra thay thế UTF-8 nghiêm ngặt/BOM/mojibake trên đúng ba file sửa, git diff --check đạt. Subagent không chạy được do Unknown model Codex.

### Điều chỉnh quỹ Telegram: tổng mục tiêu và tỷ lệ tích lũy

- Master làm rõ và duyệt: mẫu số là tổng targetAmount của tất cả activeGoals, không chọn một mục tiêu ưu tiên. Mẫu cuối: Quỹ cá nhân: 25.000.000 / 100.000.000 · 25%.
- Thay thế logic chọn mục tiêu bằng tổng; bỏ tên riêng, thêm currentFund / tổng × 100%, tối đa hai số lẻ theo vi-VN, cho phép vượt 100%. Mục tiêu COMPLETED không tính; chưa có tổng mục tiêu hợp lệ thì ghi Chưa có mục tiêu.
- Giữ biểu diễn nạp/rút trước → sau và delta, tỷ lệ thể hiện tiến độ sau biến động. Không sửa số dư, schema hoặc thay đổi cách vận hành quỹ.
- Targeted notifier 3/3 đạt, kiểm tra nhiều mục tiêu (gồm mục tiêu đã đạt nhưng còn ACTIVE), COMPLETED bị loại, 0%, 25%, 1,23%, 500%, không có mục tiêu và mục tiêu bằng 0.
- Chưa triển khai VPS, không gửi Telegram thật, không sửa tin nhắn cũ. Subagent không chạy được do Unknown model Codex.

### Nhật ký hệ thống: phân loại đúng trạng thái outbox

- Master duyệt sửa local. Đối chiếu VPS xác nhận 27 audit của đợt bổ sung metadata đều PUBLISHED, attempts 0, error_message null; không có lỗi xử lý nghiệp vụ. Tổng trạng thái lúc khảo sát: 309 PROCESSED, 2.981 PUBLISHED.
- Nguyên nhân: SystemLogsPage coi mọi trạng thái khác PROCESSED là lỗi; systemLogService chỉ đếm/lọc PROCESSED là thành công. Sửa nguồn API bổ sung status_category cho danh sách/chi tiết, giữ nguyên status thật; dùng chung phân nhóm khi lọc/thống kê.
- PROCESSED/PUBLISHED → SUCCESS; PENDING không có lỗi → chờ xử lý, có lỗi → chờ thử lại; ERROR/FAILED → lỗi; trạng thái lạ → chưa xác định. Frontend nhận phân loại từ API, không lặp quy tắc suy đoán lỗi.
- Bổ sung tên sự kiện Đồng bộ giao dịch cá nhân và phân hệ Giao dịch cá nhân. Không sửa dữ liệu Event Store, không phát lại sự kiện hoặc thao tác tiền.
- Kiểm thử mới xác minh list/detail/filter/stats, tương thích PROCESSED cũ và trạng thái outbox. Toàn bộ backend npm.cmd test đạt 283/283; frontend npm.cmd run build đạt, có cảnh báo chunk lớn.
- Kiểm tra UTF-8/BOM/mojibake và git diff --check trên các file sửa. Repo thiếu scripts/scan_text_errors.py nên dùng kiểm tra thay thế. Chưa triển khai VPS hoặc kiểm thử trình duyệt đăng nhập. Subagent lỗi Unknown model Codex.


### Thiết kế lại Danh Mục Tài Khoản & Ví (Mẫu 1 — 2 Tầng Co Giãn, TK Cá Nhân trước Sổ)

- Phê duyệt: Master chọn Mẫu 1 và duyệt triển khai trực tiếp vào [SavingsAndAssetsSection.tsx](../frontend/src/features/finance/components/SavingsAndAssetsSection.tsx).
- Sắp xếp lại thứ tự khối Cá nhân trong `unifiedAccounts` để tài khoản ngân hàng cá nhân (`CASH_BANK`) luôn hiển thị trước sổ tiết kiệm và tài sản đầu tư (`SAVINGS`, `GOLD_INVESTMENT`), đồng thời bỏ chuỗi giả `"Sổ tích lũy"` ở ô số tài khoản khi sổ không có STK.
- Tách giao diện lưới thành 2 tầng độc lập (`Ví Shop` và `Tài Khoản & Sổ Cá Nhân`) với lưới co giãn theo số lượng mục (`<=1` cột đơn, `2` mục dùng 2 cột từ `lg`, `>=3` mục dùng 3 cột từ `xl`) giúp thẻ cân đối theo hàng ngay cả khi có nhiều sổ và tài khoản cá nhân.
- Gom khối ước tính lãi `calculateSavingsProfit` trên thẻ `Tiết Kiệm` thành 1 dải ngang 3 cột (`Lãi / ngày`, `Tháng BQ`, `Năm (ròng)`), đưa badge lãi suất/khấu trừ lên phần đầu thẻ và bổ sung khung `Số tài khoản` gọn ở thẻ `Cá Nhân` cùng nút biểu tượng cấu hình `VPBank` (`Settings2`).
- Kiểm thử local: `cd frontend; npm run build` (`tsc && vite build` — 1901 modules) đạt trong `8.90s`; `scripts/scan_text_errors.py` không tồn tại nên kiểm tra thay thế bằng giải mã UTF-8 nghiêm ngặt, kiểm BOM, mojibake và `git diff --check` trên các file vừa sửa. Chưa kiểm thử trực quan trên trình duyệt dev/production.
