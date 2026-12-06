# Nghiệm thu ngày 2026-12-05

## Đồng bộ VPBank App vào tài chính

- Truy vết chỉ đọc trên production xác nhận route VPBank có trong backend nhưng `VPBANK_MOBILE_INGEST_KEY` thiếu trong `backend/.env.docker` và container. Có 0 dòng sổ cái SHOP và 0 dòng nhật ký PERSONAL từ VPBank App.
- Middleware trả `503 VPBANK_INGEST_UNCONFIGURED` khi máy chủ thiếu mã. Mã sai trên thiết bị tiếp tục trả `401` khi máy chủ đã cấu hình.
- Backend đạt 207/207 unit test. PostgreSQL cô lập áp dụng 71 migration và đạt 7/7 test tích hợp VPBank App, sản phẩm tín dụng và email, cùng 5/5 kịch bản kiểm tra số dư webhook SePay.
- Còn chờ kích hoạt trên production và đối chiếu một thông báo VPBank thật từ thiết bị tới biên lai, sổ cái và số dư nội bộ.
