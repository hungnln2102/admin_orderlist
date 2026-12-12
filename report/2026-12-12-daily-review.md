## Nhận diện thông báo VPBank theo hồ sơ tài khoản và thẻ

- Backend đối chiếu tài khoản đã che theo hai số đầu và hai số cuối, thẻ theo bốn số cuối, và số tài khoản đầy đủ theo giá trị chính xác.
- Hồ sơ thấu chi và thẻ được tìm trực tiếp từ dữ liệu VPBank đã lưu. Khi có nhiều ứng viên, backend yêu cầu đối soát. Khi khớp hồ sơ nhưng thiếu sổ tín dụng, backend trả `MISSING_CREDIT_ACCOUNT`.
- Kiểm chứng 34 bài unit và integration trên PostgreSQL local với 76 migration. Database kiểm thử cũ có dữ liệu trùng, kết quả nghiệm thu dùng database kiểm thử mới.
- Phạm vi nghiệm thu là nhận diện backend local. Hai log production chưa được phát lại.
