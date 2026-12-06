# Kế hoạch đồng bộ biến động VPBank

Ngày 06/12/2026 · Đã duyệt lập kế hoạch

## 1. Phạm vi đợt đầu

- Dùng chung luồng tiếp nhận VPBank cho nhiều hồ sơ. Nhận tiền vào, tiền ra và giá trị ngân hàng báo sau giao dịch.
- App là nguồn chính. Email đã xác thực có thể cung cấp giao dịch khi push vắng mặt hoặc bổ sung thông tin cho log đã tồn tại.
- Một biến động trên một hồ sơ có một log nghiệp vụ. Chuyển tiền giữa hai hồ sơ có hai log, mỗi hồ sơ một vế.
- Hạch toán trả nợ, phân bổ gốc/lãi/phí, P&L và kênh chia sẻ push trên trình duyệt thuộc các bước thảo luận sau.

## 2. Cấu hình nhận diện

| Trường | Quy tắc |
| --- | --- |
| Ngân hàng | VPBank cho toàn bộ cấu hình thuộc luồng này |
| Hồ sơ đích | Chọn hồ sơ đã có trong hệ thống và xác định loại cá nhân, tín dụng hoặc thấu chi |
| Số tài khoản | Luôn hiện ô nhập. Dùng số tài khoản đầy đủ để đối chiếu phần số còn hiện trong bản tin |
| Số thẻ | Luôn hiện ô nhập. Có thể dùng số đã che, ví dụ `4786…2340` |

Yêu cầu ít nhất một định danh. Nếu điền cả hai, số tài khoản và số thẻ là hai cách nhận diện cùng hồ sơ. Cấu hình dùng dữ liệu người dùng khai báo cho từng hồ sơ và áp dụng chung quy tắc VPBank. Ưu tiên tái sử dụng ánh xạ hiện có để lưu mỗi định danh theo loại và liên kết chúng với cùng hồ sơ đích.

## 3. Định tuyến mỗi bản tin

1. Trích loại định danh từ trường nguồn, chẳng hạn `Tài khoản` hoặc `Thẻ`, đồng thời giữ phần số nhìn thấy và vai trò của trường trong bản tin. Dùng tài khoản hoặc thẻ có biến động làm định danh chính. Thông tin đối tác dùng để đối soát.
2. So khớp trong cấu hình VPBank đang hoạt động và đúng loại định danh. Số đầy đủ khớp chính xác. Mẫu che phần giữa kiểm tra cả đầu và đuôi. Mẫu chỉ hiện đuôi kiểm tra phần đuôi. Chuẩn hóa khoảng trắng và ký tự che mà vẫn giữ các số 0 đầu.
3. Khi bản tin có một định danh của hồ sơ biến động, chấp nhận nếu xác định được duy nhất một hồ sơ. Khi có cả số tài khoản và số thẻ của hồ sơ biến động, kiểm tra cả hai cùng trỏ tới đúng hồ sơ.
4. Nếu chưa có ánh xạ, có nhiều hồ sơ khớp hoặc hai định danh xung đột, giữ bản tin ở trạng thái chờ đối soát. Sau khi sửa ánh xạ, cho phép xử lý lại qua cùng cơ chế chống trùng.

Ví dụ, push hiện `91…98` và email hiện số thẻ đã che. Hai bản tin có thể cùng định tuyến vào một hồ sơ nếu người dùng đã liên kết đúng cặp định danh. Việc cùng hồ sơ mới giải quyết nhận diện. Bước tiếp theo kiểm tra chúng có cùng giao dịch hay không.

## 4. Tạo log và đối soát app với email

| Tình huống | Hành vi |
| --- | --- |
| App đến trước và đủ dữ liệu | Ghi log ngay. Cập nhật giá trị hiện tại nếu quan sát mới hơn |
| Email xác thực đến trước và đủ dữ liệu | Ghi log từ email. Khi app đến, đối chiếu với log đã có |
| Hai nguồn có cùng mã giao dịch | Đối chiếu mã VPBank trong cùng hồ sơ và cùng chiều biến động. Gắn hai bằng chứng vào một log |
| Một nguồn thiếu mã giao dịch | Đối chiếu hồ sơ, chiều, số tiền, thời điểm giao dịch và giá trị sau giao dịch nếu hai nguồn cùng cung cấp giá trị có cùng ý nghĩa. Chỉ tự ghép khi có một ứng viên đủ căn cứ |
| Có nhiều ứng viên hoặc dữ liệu xung đột | Giữ bằng chứng chờ đối soát trước khi ghi thêm. Giữ nguyên log đã xác nhận |
| Gửi lại cùng bản tin | Nhận biết theo định danh của bản tin nguồn. Giữ một log và một lần cập nhật giá trị hiện tại |

- Dùng thời điểm giao dịch từ ngân hàng khi có. Nếu push chỉ có giờ nhận, lưu rõ đó là giờ nhận. Xác định khoảng đối chiếu từ mẫu thực nhận trước khi triển khai ghép tự động.
- Nếu hai giao dịch có mã VPBank khác nhau, giữ hai log dù số tiền giống nhau. Mã giao dịch và thời gian đến từ hai nguồn cần lưu riêng để truy vết.
- Khi hai nguồn xử lý đồng thời hoặc khi chạy lại, kiểm tra trùng và ghi bằng chứng, log, cập nhật liên quan trong cùng Knex transaction. Nếu phát sự kiện cho thay đổi nhiều bảng, dùng Outbox hiện có.
- Bản tin cũ đến muộn vẫn có thể bổ sung lịch sử. Giá trị hiện tại lấy theo quan sát mới nhất có căn cứ về thứ tự. Nếu thứ tự chưa xác định được, giữ để đối soát.

### Ví dụ dòng tiền

| Hành động | Các log biến động |
| --- | --- |
| Shop chuyển cá nhân 200.000đ | Shop −200.000đ và cá nhân +200.000đ. Nếu mới thấy vế cá nhân, ghi vế đó và chờ vế Shop |
| Cá nhân chuyển vào thấu chi 10.000đ | Cá nhân −10.000đ và thấu chi +10.000đ. Email đến sau cho vế thấu chi bổ sung bằng chứng vào log +10.000đ |

## 5. Hiển thị số dư và hạn mức

| Loại hồ sơ | Cách hiển thị |
| --- | --- |
| Tài khoản cá nhân | **Số dư còn lại** lấy từ giá trị ngân hàng báo sau giao dịch. Mẫu `4963` là 50.392đ |
| Thấu chi | **Số dư thực tế** giữ dấu. **Hạn mức còn lại** = tổng hạn mức đã cấu hình − max(0, −số dư thực tế). Với mẫu `0998`, lấy tổng hạn mức trừ 26.298.093đ. Khi thiếu tổng hạn mức, hiển thị số dư và trạng thái thiếu hạn mức. Giữ số âm của kết quả nếu số đã sử dụng vượt tổng hạn mức để đối soát |
| Thẻ tín dụng | **Hạn mức còn lại** lấy trực tiếp từ trường đã xác minh. Với mẫu thẻ `2340`, push ghi `Số dư` và email cùng giao dịch xác nhận giá trị 16.864.033đ là `Hạn mức còn lại` |

Giữ riêng số tiền biến động có dấu và giá trị ngân hàng báo sau giao dịch. Kiểm tra mẫu tín dụng theo loại bản tin trước khi áp dụng cách hiểu trường `Số dư` cho định dạng mới.

## 6. Trình tự triển khai sau khi duyệt thực hiện

1. Đọc mẫu Android và email thực tế, schema ánh xạ và hồ sơ đích. Xác minh cách phân biệt tài khoản/thẻ và cấu hình của các hồ sơ mẫu.
2. Rà bộ phân tích Android và email để giữ loại định danh, các chữ số còn hiện, mã giao dịch và loại giá trị sau giao dịch. Kiểm tra riêng khả năng nhận dòng `Thẻ` trên Android đang chạy.
3. Mở hai ô cấu hình và dùng chung quy tắc nhận diện giữa app và email. Kiểm tra khả năng tái sử dụng dữ liệu ánh xạ đã có trước khi quyết định thay đổi schema.
4. Nối hai nguồn vào cơ chế ghi log và đối soát hiện có. Rà `vpbankAppNotificationService.js`, `vpbankAppProductService.js`, `vpbankEmailIngestionService.js` và các nơi đang ghi cùng biến động.
5. Cập nhật truy vấn và giao diện hiển thị theo từng sản phẩm. Với thấu chi và tín dụng, kiểm tra trường `appBalanceObservation` và nơi giao diện đang lấy hạn mức.
6. Chạy thử trên dữ liệu kiểm thử trước. Sau khi xác minh ánh xạ đúng và chống trùng, mới đưa các bản tin đang chờ vào phạm vi xử lý lại đã duyệt.

## 7. Nghiệm thu

| Kịch bản | Kết quả cần thấy |
| --- | --- |
| Cấu hình chỉ có số tài khoản hoặc chỉ có số thẻ | Lưu được và khớp đúng loại bản tin |
| Cùng hồ sơ có cả hai định danh | Push theo tài khoản, email theo thẻ đều về cùng hồ sơ |
| Một bản tin có cả hai định danh nhưng trỏ hai hồ sơ | Chờ đối soát, chưa ghi biến động |
| Nhiều định danh trùng đuôi | Mẫu chỉ có đuôi chờ đối soát. Mẫu có đầu và đuôi khớp duy nhất được xử lý |
| App-only và email-only | Mỗi nguồn đủ dữ liệu tạo đúng một log |
| App rồi email, email rồi app, gửi lại hoặc đồng thời | Một log cho cùng vế và bằng chứng từ các nguồn tương ứng |
| Hai giao dịch trùng số tiền | Hai mã khác nhau tạo hai log. Trường hợp thiếu mã và mơ hồ chờ đối soát |
| Bản tin cũ đến sau | Lịch sử đầy đủ, giá trị hiện tại giữ theo giao dịch mới hơn |
| Shop chuyển 200.000đ và cá nhân chuyển thấu chi 10.000đ | Mỗi khoản chuyển có đúng hai vế khi nhận đủ dữ liệu |
| Thấu chi có số dư âm, 0, dương hoặc thiếu tổng hạn mức | Hiển thị số dư có dấu và tính hạn mức theo công thức khi đủ dữ liệu |
| Push mẫu thẻ 2340 | Hiển thị hạn mức còn lại đúng giá trị đã đối chiếu với email |

Điều kiện để thử trên dữ liệu thật là xác định được hồ sơ đích duy nhất và có cách kiểm tra lại log theo bản tin nguồn. Nếu chạy thử phát hiện lệch tài khoản hoặc sinh log trùng, dừng xử lý lại và đối chiếu trên dữ liệu kiểm thử trước khi tiếp tục.

## 8. Nội dung bàn ở bước tiếp theo

- Dấu hiệu xác nhận một biến động tín dụng là trả nợ, hoàn tiền hoặc điều chỉnh.
- Quy tắc hạch toán thấu chi và tín dụng, bao gồm gốc, lãi, phí và đối chiếu sao kê.

## 9. Mô hình hồ sơ VPBank dùng chung

- Không gộp vật lý `financial_accounts` và `credit_accounts` trong cùng migration. Hai bảng có vòng đời, khóa chính và các bảng con khác nhau.
- Dùng một hồ sơ VPBank thống nhất ở lớp cấu hình và hiển thị. Hồ sơ liên kết được `financial_accounts` hoặc `credit_accounts`, đồng thời có thể chứa cả số tài khoản và số thẻ.
- Mỗi hồ sơ có `total_limit` khi sản phẩm có hạn mức, giá trị VPBank báo gần nhất và loại giá trị (`CURRENT_BALANCE` hoặc `AVAILABLE_LIMIT`). Giá trị suy ra khi đọc.
- Thấu chi: `available_limit = total_limit - max(0, -current_balance)`.
- Tín dụng: `used_limit = total_limit - available_limit`.
- Tài khoản thanh toán: chỉ hiển thị `current_balance`, không suy ra hạn mức.
- Các ledger, sao kê và khóa ngoại nghiệp vụ hiện có tiếp tục dùng bảng chuyên biệt. Lớp hồ sơ chung chỉ làm nơi nhận diện, cấu hình và trình bày.
