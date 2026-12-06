# Nghiệm thu ngày 2026-12-06

## Kích hoạt xác thực đồng bộ VPBank trên production

- Đã tạo mã ngẫu nhiên 256 bit, lưu trong `backend/.env.docker` trên production và khởi tạo lại riêng container backend bằng image đang chạy.
- Container báo `healthy`. API công khai trả HTTP 200 và xác nhận PostgreSQL đã kết nối. Endpoint VPBank trả HTTP 401 với mã sai và HTTP 400 khi mã đúng đi kèm payload rỗng. Payload kiểm tra dừng ở bước kiểm tra dữ liệu đầu vào.
- Đã bàn giao mã qua clipboard Windows. Nghiệm thu thông báo thật còn chờ nhập mã trên Android và đối chiếu bản ghi sau đồng bộ.

## Màn hình khởi động và tiến độ OTA Android

- Màn hình khởi động đọc trạng thái `expo-updates`, hiển thị phần trăm tải thật khi có dữ liệu và tự mở lại để áp dụng bản đã tải. Người dùng có thể vào bản hiện tại trong lúc kiểm tra hoặc tải. Màn hình chờ có giới hạn 8 giây.
- Màn hình chính hiển thị ID, ngày, runtime và nguồn bản đang chạy. Kiểm tra TypeScript, xuất bundle Android và mô phỏng trạng thái cập nhật đều đạt.
- APK cục bộ được xác minh có runtime `1.1.0`, còn cấu hình Expo trong repo là `1.2.0`. Chưa phát OTA và chưa thử trên thiết bị Android vì ADB chưa có thiết bị kết nối.
- Đã phát OTA Android lên kênh `preview` với update ID `01a24762-6142-7d12-8c4c-e26d82e0fc75`, runtime `1.2.0`, thời điểm `2026-12-05T18:05:59.490Z`. Endpoint Expo trả HTTP 200 cho runtime `1.2.0` và HTTP 204 cho runtime `1.1.0`, nên APK runtime `1.1.0` không nhận bản này.
- Đã tải bundle từ CDN bằng header xác thực trong phần mở rộng manifest Expo. CDN trả HTTP 200 và SHA-256 khớp manifest.

## Xuất và cài đè APK Android 1.2.0

- Expo prebuild đồng bộ cấu hình Android từ `app.json`. Typecheck và Gradle `assembleRelease` đạt. APK `mobile/expo-admin-app/dist/mavrykpremium-1.2.0-preview.apk` có `versionCode 3`, runtime `1.2.0`, kênh `preview` và cùng chứng thư ký với bản `1.1.0`.
- Đã cài đè qua ADB, xác nhận package lên `1.2.0` và thời điểm cài lần đầu được giữ. Nhật ký Expo ghi nhận tải xong OTA `01a24762-6142-7d12-8c4c-e26d82e0fc75` trong lần mở đầu, đồng thời ghi một lỗi `UpdateFailedToLoad`. Lần mở lại sau đó kết thúc kiểm tra mà không có bản mới. Thiết bị đang khóa nên chưa đối chiếu được ID bản đang chạy trên giao diện.

## Android Emulator riêng cho admin_orderlist

- Cài SDK riêng tại `%LOCALAPPDATA%\admin_orderlist\android-sdk`, gồm Emulator, Platform 35/36, system image Google APIs `x86_64` và WHPX. Tạo AVD `admin_orderlist_api35` tại `%LOCALAPPDATA%\admin_orderlist\avd`.
- APK ARM gây crash `libreactnative.so` trên máy ảo x64. Đã build APK riêng với `-PreactNativeArchitectures=x86_64`, cài thành công và mở app trên `emulator-5554`. App xác nhận runtime `1.2.0`, nguồn `Bản OTA · preview`, API `https://admin.mavrykpremium.com`.
- Đã cấu hình [`.vscode/settings.json`](file:///E:/Project/admin_store/admin_orderlist/.vscode/settings.json) để extension Android Emulator dùng SDK và AVD riêng của `admin_orderlist`.

## Loading animation và cập nhật OTA có tiến độ

- `StartupUpdateGate` chuyển sang điều phối `checkForUpdateAsync()` và `fetchUpdateAsync()` sau khi native startup hoàn tất. `app.json` đặt runtime `1.3.0`, versionCode `4` và `ERROR_RECOVERY_ONLY` để tránh chạy song song hai luồng tải.
- Thêm [StartupLoadingScreen.tsx](file:///E:/Project/admin_store/admin_orderlist/mobile/expo-admin-app/src/features/app-update/components/StartupLoadingScreen.tsx) với logo, animation, progress thật, trạng thái kiểm tra/tải/áp dụng, nút tiếp tục khi lỗi hoặc chờ lâu và hỗ trợ giảm chuyển động.
- Typecheck đạt. Mô phỏng 7 trạng thái OTA đạt. Gradle release đạt cho ARM và `x86_64`. APK `mavrykpremium-1.3.0-preview.apk` đã cài trên AVD `admin_orderlist_api35`, package `1.3.0` và runtime `1.3.0` xác nhận. Thiết bị mở được màn hình chính và API production `https://admin.mavrykpremium.com`.
- Lần cài đè đầu phát hiện Gradle dùng lại ID manifest nhúng của APK cũ. Đã chạy lại `:app:createReleaseUpdatesResources --rerun`, đóng gói lại và xác nhận AVD chạy bundle nhúng với ID mới. AVD vào màn hình chính khi có mạng và khi bật chế độ máy bay, có thông báo dùng phiên bản hiện tại ở ca mất mạng.
- Endpoint EAS `preview` trả HTTP 204 cho runtime `1.3.0`. Tiến độ tải và tự mở lại được kiểm tra bằng mô phỏng. Chưa xác nhận tải một OTA thật trên runtime mới.

## Xóa đơn chưa thanh toán cùng mã kích hoạt

- Luồng xóa đơn loại đơn khỏi đợt thanh toán đang chờ, xóa key chưa sử dụng trước đơn và ghi Outbox trong cùng giao dịch. Kiểm tra lịch sử thanh toán, dữ liệu sử dụng key và phân bổ chi phí trước khi xóa.
- Đã qua 207 unit test, build frontend, 8 ca tích hợp activation key và ca tích hợp tài chính đơn nhập trên PostgreSQL 16 cô lập. Chưa thao tác với đơn thật MAVCF0M21.

## App quản trị Android 1.4.0

- WebView dành cho Android mở Đơn hàng sau đăng nhập. Thanh dưới có Đơn hàng, Biên lai, Tài chính, Kho và Thêm. Mục Thêm dẫn đến Gói Sản Phẩm, Bảng Giá, Nhà Cung Cấp và Cài đặt thiết bị. Dùng phiên và API quản trị hiện có. Luồng mở phiên kho tự động vẫn cần ứng dụng hỗ trợ Windows.
- Dịch vụ VPBank Android dùng WorkManager để tự thử gửi lại biến động đang chờ khi có mạng. Khóa đồng bộ và trạng thái nằm trong Cài đặt thiết bị.
- Typecheck app, build frontend và 9 kiểm thử Kotlin đạt. Playwright ở 390×844 với API giả lập mở được 7 phân hệ và 6 biểu mẫu đại diện, kiểm tra điều hướng, đăng xuất, thông điệp mở cài đặt và hành vi desktop.
- Gradle build APK 1.4.0 phiên bản 5 cho arm64-v8a và x86_64. Đã cài trên emulator-5554 và mở màn hình đăng nhập. Đường dẫn APK là mobile/expo-admin-app/dist/mavrykpremium-1.4.0-preview.apk.
- Chưa phát hành OTA hoặc triển khai frontend lên production. Chưa nghiệm thu thao tác ghi với tài khoản thật, tải tệp trên APK và luồng VPBank mất mạng rồi khôi phục trên thiết bị.

## Sửa hiển thị hạn mức Sổ Nợ Cá Nhân

- Dòng chính hiển thị hạn mức còn lại trên tổng hạn mức. Dư nợ hiện tại và hạn mức do VPBank báo hiển thị ở các dòng riêng.
- TypeScript và 4 tình huống kết xuất JSX đều đạt. Kiểm tra trực tiếp UTF-8, BOM và dấu hiệu mojibake do kho mã thiếu scripts/scan_text_errors.py.

## Nâng cấp giao diện Mobile WebView, Menu trượt phải & Loading Shinkai Twilight

- Mở rộng danh sách route Mobile WebView (`MavrykAdminMobile/1`) lên đủ 10 phân hệ (`/dashboard`, `/finance`, `/orders`, `/credit`, `/invoices`, `/pricing`, `/package-products`, `/activation-keys`, `/sources`, `/warehouse`) và đặt `/dashboard` làm route mặc định.
- Thay thanh điều hướng đáy bằng [MobileRightDrawer.tsx](file:///E:/Project/admin_store/admin_orderlist/frontend/src/layout/MobileRightDrawer.tsx) gắn trên [AppLayout.tsx](file:///E:/Project/admin_store/admin_orderlist/frontend/src/layout/AppLayout.tsx) (4 nhóm × 10 phân hệ bố cục 2 cột, nút mở góc phải và tab cạnh phải tránh xung đột cử chỉ quay lại hệ thống, kèm nút Cài đặt thiết bị và Đăng xuất).
- Tối ưu [OrderFilterBar.tsx](file:///E:/Project/admin_store/admin_orderlist/frontend/src/features/orders/components/OrderFilterBar.tsx) và [OrderTable.tsx](file:///E:/Project/admin_store/admin_orderlist/frontend/src/features/orders/components/OrderTable.tsx) trên màn nhỏ: thu gọn thẻ thống kê thành 1 thanh gập mặc định, bổ sung bộ chuyển chế độ `Gọn` / `Đủ` / `Bảng` (mặc định `Gọn` hiển thị đủ `#MãĐơn` + `Khách hàng` | `Trạng thái`, `Tên SP` | `Giá`, `Info` | `Số ngày còn lại`, và `Slot:` ở dòng riêng bên dưới `Info`).
- Tối ưu [ReceiptsPage.tsx](file:///E:/Project/admin_store/admin_orderlist/frontend/src/pages/ReceiptsPage.tsx) trên màn nhỏ: thanh tổng quan thu gọn, 3 tab chuyển nhanh (`Biên lai đơn`, `Chưa liệt kê`, `Chi phí khác`), bộ lọc nhanh `Tất cả / Tiền Vào / Tiền Ra` và danh sách thẻ mobile hỗ trợ `Gán Đơn`, `Xem` và mở rộng lịch sử phân bổ con.
- Nâng cấp [StartupLoadingScreen.tsx](file:///E:/Project/admin_store/admin_orderlist/mobile/expo-admin-app/src/features/app-update/components/StartupLoadingScreen.tsx) sang phong cách **Shinkai Twilight & Sakura** dùng logo `MK` trắng từ `assets/splash-icon.png` (sao 4 cánh sắc nét, sao băng, cánh sakura rơi, vòng quỹ đạo và thanh tiến độ), đồng thời nối luồng tải từ `StartupUpdateGate` sang [AdminWorkspace.tsx](file:///E:/Project/admin_store/admin_orderlist/mobile/expo-admin-app/src/features/admin-workspace/AdminWorkspace.tsx) trỏ thẳng vào `/dashboard` và tự ẩn màn loading khi WebView tải xong.
- Kiểm chứng đạt: `npm --prefix frontend run build` (0 lỗi, 1895 module), `npm --prefix mobile/expo-admin-app run typecheck` (0 lỗi) và kiểm tra UTF-8 / không BOM / không ký tự `\ufffd` trên 9 tệp đã sửa (thay cho `scripts/scan_text_errors.py` không có trong repo). Chưa build lại APK hay kiểm thử trực tiếp trên máy ảo Android/Playwright sau đợt chỉnh sửa này.

## Sửa lỗi cắt logo MK trên màn hình khởi động app và bản demo

- Phát hiện bản demo trước đó chứa chuỗi base64 PNG bị cắt luồng nên logo `MK` chỉ hiển thị nửa trên, đồng thời asset `splash-icon.png` (`1024×1024`) có viền rỗng lớn khiến logo hiển thị nhỏ trong khung tròn của `StartupLoadingScreen`.
- Trích xuất nguyên vẹn dấu hiệu `MK` màu trắng kèm kênh trong suốt từ `splash-icon.png` sang [logo-mk-mark.png](file:///E:/Project/admin_store/admin_orderlist/mobile/expo-admin-app/assets/logo-mk-mark.png) (`621×429`, `bbox=(24, 24, 597, 405)`), giữ đủ hai chân chữ `M` và đuôi chéo chữ `K`.
- Cập nhật [StartupLoadingScreen.tsx](file:///E:/Project/admin_store/admin_orderlist/mobile/expo-admin-app/src/features/app-update/components/StartupLoadingScreen.tsx) dùng `logo-mk-mark.png` (`78×54` trong khung tròn `122×122`) và thay thế đầy đủ chuỗi base64 nguyên vẹn vào hai tệp demo HTML để xem trước đồng nhất.
- Kiểm chứng đạt: `npm --prefix mobile/expo-admin-app run typecheck` (exit 0), kiểm tra giải mã PNG đầy đủ từ HTML và phần chân logo (`BOTTOM_HALF_BBOX=(62, 0, 597, 127)`), kiểm tra UTF-8 / không BOM / không `\ufffd` trên `StartupLoadingScreen.tsx`. Chưa build lại APK hay chụp lại màn hình thiết bị sau bản vá logo này.
## Đồng bộ biến động VPBank theo hồ sơ

- Cập nhật kế hoạch `docs/plans/vpbank-transaction-sync.md`. Form VPBank nhận số tài khoản và số thẻ cho cùng hồ sơ nghiệp vụ. Các bảng tài khoản, tín dụng và sổ giao dịch hiện có giữ quan hệ riêng.
- Android phân biệt push tài khoản và thẻ. Backend dùng giá trị quan sát sau giao dịch cho số dư cá nhân, số dư âm của thấu chi và hạn mức còn lại của tín dụng. Email đủ dữ liệu có thể bổ sung biến động hoặc liên kết với log đã ghi.
- PostgreSQL kiểm thử riêng chạy 72 migration. Bộ kiểm thử backend có 208 ca unit và 7 ca tích hợp VPBank đạt. Gradle unit test VPBank, TypeScript mobile và build frontend đạt.
- Chưa áp dụng migration, ánh xạ tài khoản thật hoặc phát hành APK trên môi trường đang sử dụng. Chưa đối chiếu giao dịch thật sau thay đổi.


## Bảo toàn dữ liệu Kho Hàng và đồng bộ Giá + NCC sang Kho Gói khi tạo/sửa đơn nhập hàng

- Bổ sung đầy đủ cột bảng `warehouse.package_products` vào `COLS.PACKAGE_PRODUCT` tại [tables.js](file:///e:/Project/admin_store/admin_orderlist/backend/src/db/tables.js), khắc phục lỗi cập nhật trường `undefined` và lỗi thiếu alias `"v"` trong `resolveWarehouseProductNameIdInTrx`.
- Cập nhật [orderWarehouseSyncService.js](file:///e:/Project/admin_store/admin_orderlist/backend/src/domains/orders/services/orderWarehouseSyncService.js) và [orderService.js](file:///e:/Project/admin_store/admin_orderlist/backend/src/domains/orders/services/orderService.js): khi tạo mới, sửa hoặc gia hạn đơn nhập `MAVN`, giữ nguyên `password`, `two_fa`, `backup_email`, `otp_type`, `service_note` trong `warehouse.account_slots` nếu đơn nhập bỏ trống, chỉ cập nhật `expired_at` (+ `days`), đồng thời tái sử dụng slot cũ chưa gắn `variant_tag` thay vì tạo slot mới trống mật khẩu.
- Đối chiếu tài khoản gốc + loại dịch vụ sang `warehouse.package_products` qua `syncMatchingPackageProductsInTrx`: tự động cập nhật lại `cost` và `supplier` khi gói đã tồn tại (kể cả khi tắt công tắc Lưu gói hoặc quên tắt Lưu gói), giữ nguyên cấu hình `slot`/`storage` hiện có và chống tạo bản ghi gói trùng lặp.
- Kiểm chứng đạt: `212/212` unit test (`backend/tests/unit/orderWarehouseSyncService.test.js` bổ sung 4 ca mới) và các ca tích hợp `import_order_warehouse_package_sync.test.js`, `import_order_finance.test.js` trên PostgreSQL cô lập `mydtbmav_import_test`. (`warehouse.test.js` trên DB này có 5 ca đạt, 4 ca không đạt do thiếu dữ liệu/ràng buộc mẫu sẵn của DB kiểm thử đó). Kiểm tra trực tiếp UTF-8, không BOM, không `\ufffd` do repo thiếu `scripts/scan_text_errors.py`.
