# Báo Cáo Nghiệm Thu Ngày 2026-12-11

## [00:10] Đóng gói lại APK Android `mavrykpremium` phiên bản `1.5.0` (`versionCode 6`)

- **Phạm vi**: Nâng phiên bản `1.5.0` (`runtimeVersion: "1.5.0"`, `versionCode: 6`), đồng bộ `expo prebuild --platform android`, chạy kiểm thử TypeScript + Kotlin và đóng gói lại file APK release cục bộ bằng Gradle cho `mobile/expo-admin-app`.
- **Trạng thái**: Hoàn thành đóng gói APK thành công; chưa cài đặt trực tiếp lên thiết bị thật/emulator (`adb` chưa cấu hình trong `PATH` và chưa kiểm thử runtime trên máy).
- **Thay đổi kỹ thuật**:
  - [app.json](file:///e:/Project/admin_store/admin_orderlist/mobile/expo-admin-app/app.json): Nâng `version` và `runtimeVersion` từ `1.4.0` lên `1.5.0`, nâng `android.versionCode` từ `5` lên `6`.
  - [package.json](file:///e:/Project/admin_store/admin_orderlist/mobile/expo-admin-app/package.json): Nâng `version` từ `1.4.0` lên `1.5.0`.
  - Đồng bộ native `android/` qua `npx expo prebuild --platform android --no-install` (`versionName "1.5.0"`, `versionCode 6` trong `android/app/build.gradle`).
  - Build APK release với `:app:createReleaseUpdatesResources --rerun` và `:app:assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a`, xuất artifact tại [mavrykpremium-1.5.0-preview.apk](file:///e:/Project/admin_store/admin_orderlist/mobile/expo-admin-app/dist/mavrykpremium-1.5.0-preview.apk) (`33.443.208` bytes).
- **Kiểm tra đã chạy**:
  - `npm --prefix mobile/expo-admin-app run typecheck` (`tsc --noEmit`): **PASS** (0 lỗi).
  - Gradle `:vpbank-notifications:testDebugUnitTest`: **PASS** (`10/10` test đạt: `VpbankParserTest` 5/5, `VpbankSampleTest` 3/3, `VpbankSyncClientTest` 2/2).
  - Gradle `:app:createReleaseUpdatesResources --rerun :app:assembleRelease`: **PASS** (`BUILD SUCCESSFUL in 2m 35s`, bundle JS `598 modules`, `output-metadata.json` xác nhận `versionCode: 6`, `versionName: "1.5.0"`).
  - Kiểm tra text/encoding (do `scripts/scan_text_errors.py` không có trong repo): kiểm tra trực tiếp UTF-8, không BOM và không ký tự lỗi `\ufffd` trên `app.json`, `package.json` và `report/2026-12-11-daily-review.md`.
- **Chưa kiểm chứng**:
  - Cài đặt và chạy thử trực tiếp APK `1.5.0` trên thiết bị Android thật hoặc emulator (chưa có kết nối ADB trong phiên làm việc).
