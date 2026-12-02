# Expo Mobile Bootstrap

Ứng dụng mobile bootstrap cho `admin_orderlist`, chạy độc lập và gọi API backend hiện có.

## Mục tiêu bootstrap

- Tạo nền tảng Expo + TypeScript trong repo hiện tại mà không thay đổi backend.
- Kiểm tra nhanh kết nối backend bằng endpoint `GET /api/health`.
- Chuẩn bị cấu trúc theo feature để mở rộng dần.

## Cấu trúc thư mục

```txt
mobile/expo-admin-app/
  App.tsx
  src/
    config/
      env.ts
    features/
      health-check/
        screens/
          HealthCheckScreen.tsx
    shared/
      api/
        client.ts
        types.ts
```

## Chạy local trên Windows

1. Mở backend:

```powershell
cd backend
npm run dev
```

2. Chạy Expo app:

```powershell
cd mobile/expo-admin-app
copy .env.example .env
npm run start
```

3. Chạy trên Android emulator:

```powershell
npm run android
```

## Cấu hình API base URL

- Android Emulator: `http://10.0.2.2:3001`
- iOS Simulator: `http://localhost:3001`
- Thiết bị thật: `http://<LAN_IP_MAY_TINH>:3001` (ví dụ `http://192.168.1.25:3001`)

Thiết lập trong file `.env`:

```env
EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:3001
```

## Ghi chú kỹ thuật quan trọng

Backend hiện dùng session cookie + CSRF. Bản bootstrap này mới kiểm tra endpoint public (`/api/health`).  
Khi triển khai đăng nhập/ghi dữ liệu, cần thêm chiến lược auth phù hợp cho mobile (ưu tiên access token riêng cho mobile hoặc endpoint auth chuyên biệt), tránh phụ thuộc hoàn toàn vào browser cookie flow.

## Build APK với Expo EAS

1. Cài EAS CLI (nếu máy chưa có):

```powershell
npm install -g eas-cli
```

2. Đăng nhập Expo account (bước này cần thao tác thủ công):

```powershell
eas login
```

3. Vào thư mục app và build APK bằng profile `preview`:

```powershell
cd mobile/expo-admin-app
npm run build:apk
```

4. Sau khi build xong, EAS sẽ trả về link tải file `.apk`.

### Ghi chú env cho bản build

- `EXPO_PUBLIC_*` được nhúng vào app tại thời điểm build.
- Trước khi chạy build, cần đặt đúng `EXPO_PUBLIC_API_BASE_URL` cho môi trường cần dùng (staging/prod).
- Có thể cấu hình env trong dashboard EAS (Environment Variables/Secrets) nếu không muốn lưu trực tiếp trong repo.

## Cập nhật OTA cho Android

Bản APK có `expo-updates` kiểm tra kênh `preview` khi mở app và dùng bản đã có nếu không có mạng. Bản tải thành công được áp dụng khi mở lại ứng dụng. APK cũ cần cài đè bằng bản có OTA một lần, với cùng package và chứng thư ký.

Từ thư mục `mobile/expo-admin-app`, dùng tài khoản Expo có quyền trên dự án `mobile-app` để phát bản cập nhật:

```powershell
npx eas-cli whoami
npx eas-cli update --channel preview --platform android --message "Mô tả bản cập nhật"
```

Lệnh phát lần đầu tạo kênh và nhánh cùng tên nếu chúng chưa tồn tại. Dùng cùng `EXPO_PUBLIC_API_BASE_URL` khi build APK và phát OTA. Giá trị này được nhúng vào JavaScript, nên chỉ cấu hình URL công khai hoặc nội bộ mà thiết bị có thể kết nối.

Giữ `runtimeVersion` khi chỉ thay đổi UI, nội dung hoặc logic JavaScript/TypeScript tương thích. Khi đổi mã Kotlin, parser VPBank, quyền hoặc thư viện native, tăng `runtimeVersion` và build APK mới trước khi phát OTA cho runtime mới.

Để đóng gói APK thử nghiệm cục bộ trên Windows, chạy từ thư mục Expo app:

```powershell
npx expo prebuild --platform android --no-install
cd android
.\gradlew.bat '-Dorg.gradle.jvmargs=-Xmx3072m -XX:MaxMetaspaceSize=1024m -Dfile.encoding=UTF-8' :app:assembleRelease '-PreactNativeArchitectures=arm64-v8a,armeabi-v7a' --max-workers=4
```

Prebuild đưa cấu hình OTA từ `app.json` vào manifest. Bản Gradle cục bộ dùng khóa ký thử nghiệm Android. Nếu dùng EAS Build, kiểm tra chứng thư ký trước khi cài đè bản cục bộ.
