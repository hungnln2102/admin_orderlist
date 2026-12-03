# Mavryk Warehouse Browser Helper

Helper dành cho Windows. Nếu máy đã cài Google Chrome, helper ưu tiên Chrome. Khi Chrome không có, helper dùng Microsoft Edge. Giải nén gói cài đặt cho từng người dùng Windows, giữ hai tệp PowerShell trong cùng thư mục.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Install-WarehouseBrowserHelper.ps1
```

Trong trang Kho trên `https://admin.mavrykpremium.com`, bấm nút mở profile của slot rồi cho phép trình duyệt mở ứng dụng khi được hỏi. Đăng nhập dịch vụ trong cửa sổ vừa mở. Mỗi tài khoản kho có thư mục dữ liệu riêng tại `%LOCALAPPDATA%\Mavryk\WarehouseBrowser\<chrome hoặc msedge>\account_<id>`. Các slot cùng tài khoản dùng chung thư mục trong cùng trình duyệt. Trình duyệt giữ phiên cho những lần mở tiếp theo.

Helper đổi ticket một lần tại API HTTPS production. Khi ticket hết hạn hoặc đã được sử dụng, bấm lại nút mở profile trong trang Kho để tạo ticket mới. Tài khoản Windows khác cần cài helper và đăng nhập dịch vụ riêng.

Để gỡ đăng ký giao thức cho người dùng Windows hiện tại, chạy lệnh sau. Các thư mục dữ liệu trình duyệt vẫn ở vị trí đã nêu.

```powershell
Remove-Item -LiteralPath 'HKCU:\Software\Classes\mavryk-warehouse' -Recurse
```
