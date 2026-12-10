# Đặc Tả & Kế Hoạch Nâng Cấp Giao Diện Trung Tâm Tài Chính (`FinanceHubPage`)

- **Ngày lập**: `2026-12-10`
- **Trạng thái**: Đã hoàn thành toàn bộ & build production PASS
- **Phạm vi**: Frontend (`frontend/src/features/finance/`)

---

## 1. Mục Tiêu Nâng Cấp (5 Hạng Mục)

1. **Sparkline dữ liệu thật (`NetWorthCards.tsx`)**: Thay đường cong SVG tĩnh bằng sparkline tính từ chuỗi `dailyBreakEven.chartData` thực tế theo ngày.
2. **Đồng bộ công thức Thu–Chi (`FinanceVisualChartsSection.tsx`)**: Bổ sung `totalOperationalExpenses` và `shopRefunds` vào thanh Tổng Chi Phí để khớp 100% với P&L (`netProfit = revenue - totalExpense`).
3. **Badge đếm số trên Tab & Thanh nhắc việc (`FinanceHubPage.tsx`)**: Hiển thị số khoản cố định chưa trả tháng này và số khoản nợ/trả góp đang hiệu lực ngay trên thanh Tab + dải nhắc việc nhanh ở đầu Tab Tổng Quan.
4. **Bộ lọc Tháng/Năm chuẩn Design System & Loading mượt (`FinanceHubPage.tsx`)**: Thay `<input type="month">` native bằng cặp `CustomSelect` (Tháng + Năm) đồng bộ dark mode, kèm thanh progress mảnh và hiệu ứng `opacity-60` khi đang tải lại kỳ mới.
5. **Khối tóm tắt đối xứng `Shop vs Cá Nhân` (`FinanceHubPage.tsx`)**: Hiển thị nhanh `Bank Shop`, `Tài sản cá nhân`, `Quỹ cá nhân` ngay tại Tab Tổng Quan, khớp 1-1 với báo cáo Telegram `📊 BIẾN ĐỘNG THÁNG`.

---

## 2. Checklist Thực Thi

- [x] Khảo sát `FinanceHubPage.tsx`, `NetWorthCards.tsx`, `FinanceVisualChartsSection.tsx`, `types.ts`.
- [x] Cập nhật `types.ts`, `NetWorthCards.tsx` (sparkline dữ liệu thật) và `FinanceVisualChartsSection.tsx` (khớp P&L).
- [x] Cập nhật `FinanceHubPage.tsx` (bộ chọn Tháng/Năm `CustomSelect`, badge tab, thanh nhắc việc nhanh, khối tóm tắt `Shop vs Cá nhân`, loading mượt).
- [x] Chạy `npm run build` (`tsc && vite build`), `python scripts/scan_text_errors.py`, ghi nhận vào `report/2026-12-10-daily-review.md`.
