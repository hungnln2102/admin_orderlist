# Tài Liệu Nghiệp Vụ: Luồng Chuyển Tiền Từ Tài Khoản Shop / Thấu Chi Vào Thấu Chi / Tín Dụng

- **Ngày lập tài liệu:** 2026-12-12
- **Đối tượng đọc:** Chủ dự án, Quản trị viên (Admin), Vận hành, Kế toán, Product / BA
- **Tài liệu kỹ thuật đối chiếu:** [Phân Tích Kiến Trúc Backend, Logic Nghiệp Vụ & Database/Hạch Toán](../architecture/2026-12-12-shop-overdraft-credit-transfer-analysis.md)
- **Mục tiêu:** Giải thích dễ hiểu cách hệ thống đang vận hành dòng tiền giữa **Tài khoản Shop**, **Tài khoản Thấu chi** và **Thẻ Tín dụng**, làm rõ việc gì đang làm được, việc gì chưa làm được, ảnh hưởng tới Lợi nhuận Shop (P&L) ra sao và những quyết định nghiệp vụ cần chốt trước khi mở rộng tính năng.

---

## Mục Lục

1. [Tóm Tắt Nhanh Cho Người Đọc Nhanh](#1-tóm-tắt-nhanh-cho-người-đọc-nhanh)
2. [Hiểu Đúng 3 Loại Tài Khoản Trong Hệ Thống](#2-hiểu-đúng-3-loại-tài-khoản-trong-hệ-thống)
3. [Bảng Tổng Hợp 4 Cặp Chuyển Tiền](#3-bảng-tổng-hợp-4-cặp-chuyển-tiền)
4. [Cách Hệ Thống Đang Xử Lý Cặp 1 & Cặp 2 (Từ Tài Khoản Shop Sang Thấu Chi / Tín Dụng)](#4-cách-hệ-thống-đang-xử-lý-cặp-1--cặp-2-từ-tài-khoản-shop-sang-thấu-chi--tín-dụng)
5. [Quy Tắc Trừ Nợ Theo Thứ Tự Ưu Tiên (Phí → Lãi → Gốc)](#5-quy-tắc-trừ-nợ-theo-thứ-tự-ưu-tiên-phí--lãi--gốc)
6. [Ảnh Hưởng Đến Lợi Nhuận Shop (P&L) & Báo Cáo Tài Chính](#6-ảnh-hưởng-đến-lợi-nhuận-shop-pl--báo-cáo-tài-chính)
7. [Vì Sao Cặp 3 & Cặp 4 (Từ Thấu Chi Sang Thấu Chi / Tín Dụng) Chưa Làm Được?](#7-vì-sao-cặp-3--cặp-4-từ-thấu-chi-sang-thấu-chi--tín-dụng-chưa-làm-được)
8. [Các Rủi Ro Nghiệp Vụ Đang Tồn Tại Cần Tránh](#8-các-rủi-ro-nghiệp-vụ-đang-tồn-tại-cần-tránh)
9. [Checklist Quyết Định Nghiệp Vụ Trước Khi Mở Rộng Tính Năng](#9-checklist-quyết-định-nghiệp-vụ-trước-khi-mở-rộng-tính-năng)
10. [Ma Trận Kịch Bản Đối Soát Đa Kênh (App, Email IMAP, SePay & Tag UI)](#10-ma-trận-kịch-bản-đối-soát-đa-kênh-app-email-imap-sepay--tag-ui)

---

## 1. Tóm Tắt Nhanh Cho Người Đọc Nhanh

- **Hệ thống hiện chưa có nút hoặc nghiệp vụ "Chuyển khoản nội bộ" giữa các tài khoản nợ với nhau.** Mọi thao tác đưa tiền vào Tài khoản Thấu chi hoặc Thẻ Tín dụng hiện nay đều được hiểu là **nghiệp vụ Trả nợ** (hoặc **Phân bổ một biên lai tiền ra để trả nợ**).
- **Từ Tài khoản Shop → Thấu chi / Thẻ tín dụng (Cặp 1 & Cặp 2):** **Đã chạy được** theo 2 cách:
  1. **Trả trực tiếp trên màn hình Tài chính:** Chọn khoản nợ Thấu chi/Thẻ tín dụng rồi chọn Tài khoản Shop để trả.
  2. **Trả qua Biên lai tiền ra:** Khi ngân hàng báo tiền ra (SePay, thông báo App VPBank, rút Binance hoặc tạo tay), Admin lấy biên lai đó phân bổ vào khoản nợ Thấu chi/Thẻ tín dụng.
- **Từ Tài khoản Thấu chi → Thấu chi / Thẻ tín dụng (Cặp 3 & Cặp 4):** **Chưa hỗ trợ.** Hệ thống chưa có cơ chế "rút từ thấu chi A để trả ngay cho thấu chi B hoặc thẻ tín dụng C" trong một giao dịch an toàn; nếu cố đi vòng qua thao tác vay vào tài khoản ngân hàng rồi trả tiếp cũng đang bị lỗi kỹ thuật chặn lại.
- **Điểm kế toán cần chú ý nhất:**
  - Nếu trả nợ **trực tiếp từ Tài khoản Shop**, lợi nhuận kinh doanh (Lãi gộp Shop) **không bị trừ chi phí**.
  - Nếu chuyển tiền qua **Ngân hàng có SePay rồi mới phân bổ biên lai trả nợ**, hệ thống tạm ghi toàn bộ khoản tiền ra là **chi phí tháng**, sau đó chỉ **hoàn lại phần chi phí** trong phạm vi định mức nghĩa vụ nợ của tháng đó. Nếu trả vượt định mức tháng, phần vượt sẽ tính thẳng vào chi phí làm giảm Lợi nhuận Shop.

---

## 2. Hiểu Đúng 3 Loại Tài Khoản Trong Hệ Thống

Trong tư duy vận hành thường ngày, người dùng hay gọi chung cả ba là "tài khoản". Tuy nhiên bên trong hệ thống, chúng được quản lý theo 2 nhóm hoàn toàn khác nhau:

| Loại tài khoản | Bản chất nghiệp vụ | Cách hệ thống quản lý |
|---|---|---|
| **1. Tài khoản Shop** | **Tiền đang có (Thanh khoản)** — gồm tài khoản ngân hàng của Shop (`bank`) và ví `USDT` (`usdt`). *(Lưu ý: bảng này cũng lưu cả tài khoản ngân hàng cá nhân, phân biệt bằng phạm vi Shop / Cá nhân).* | Lưu số dư tiền dương hiện có, tổng tiền vào, tổng tiền ra và sổ cái từng lần thu/chi. |
| **2. Tài khoản Thấu chi** | **Khoản nợ vay theo hạn mức ngân hàng** — tiêu đến đâu tính nợ đến đó, có lãi suất ngày và kỳ chốt thu lãi hàng tháng. | Lưu như một **Hồ sơ nợ (Phải trả)**, có thể gắn thêm **Sổ cái tín dụng** để theo dõi tách bạch: gốc vay, lãi tích lũy hàng ngày, lãi đã chốt kỳ thu và phí. |
| **3. Tài khoản Tín dụng (Thẻ tín dụng)** | **Khoản nợ chi tiêu qua thẻ** — có chu kỳ sao kê, ngày đến hạn thanh toán, phần chi tiêu trong kỳ miễn lãi và phần dư nợ quay vòng/quá hạn. | Lưu cùng nhóm **Hồ sơ nợ (Phải trả)** như Thấu chi, kèm **Sổ cái tín dụng** để theo dõi từng kỳ sao kê, phí, lãi và các khoản quẹt thẻ. |

> **Ý nghĩa thực tế:** Vì **Tài khoản Shop** là *Tiền mặt đang có*, còn **Thấu chi & Thẻ tín dụng** là *Khoản nợ phải trả*, nên hệ thống hiện tại chỉ thiết kế sẵn chiều **"Dùng tiền mặt trả bớt nợ"** (Shop → Thấu chi / Tín dụng), chứ chưa thiết kế chiều **"Vay nợ này để trả nợ kia"** (Thấu chi → Thấu chi / Tín dụng).

---

## 3. Bảng Tổng Hợp 4 Cặp Chuyển Tiền

| STT | Chiều chuyển tiền | Trạng thái hiện tại | Nghiệp vụ tương ứng đang có | Điểm cần lưu ý |
|---|---|---|---|---|
| **1** | **Tài khoản Shop → Tài khoản Thấu chi** | **Đã hỗ trợ** | Trả nợ trực tiếp từ TK thanh khoản, hoặc phân bổ biên lai tiền ra vào hồ sơ nợ Thấu chi. | Chặn trả vượt tổng dư nợ. Nếu TK Shop là VPBank đang đồng bộ bằng App Notification, số dư TK Shop trên phần mềm không trừ ngay lúc bấm trả mà chờ thông báo ngân hàng về. |
| **2** | **Tài khoản Shop → Tài khoản Tín dụng** | **Đã hỗ trợ** | Giống hệt Cặp 1, đích là hồ sơ nợ Thẻ tín dụng. | Tiền trả vào sẽ tự động ưu tiên trừ **Phí → Lãi đã chốt → Gốc kỳ sao kê → Chi tiêu mới**. Kênh đọc Email/App VPBank hiện chỉ ghi nhận thông tin đối soát, **không** tự trừ tiền TK Shop. |
| **3** | **Tài khoản Thấu chi → Tài khoản Thấu chi** | **Chưa hỗ trợ** | Không có. | Chưa có tính năng rút thấu chi A để trả thấu chi B. Luồng đi vòng (rút thấu chi vào TK Shop rồi trả tiếp) hiện cũng đang bị lỗi kỹ thuật. |
| **4** | **Tài khoản Thấu chi → Tài khoản Tín dụng** | **Chưa hỗ trợ** | Không có. | Chưa có tính năng rút thấu chi A để thanh toán thẻ tín dụng C trong một thao tác liên kết hai đầu. |

---

## 4. Cách Hệ Thống Đang Xử Lý Cặp 1 & Cặp 2 (Từ Tài Khoản Shop Sang Thấu Chi / Tín Dụng)

Hiện tại có **2 con đường chính** để tiền từ Tài khoản Shop đi vào trả cho Tài khoản Thấu chi hoặc Thẻ Tín dụng, cùng **1 con đường phụ** chỉ cập nhật sổ nợ:

### Cách A: Trả nợ trực tiếp từ Tài khoản Shop (Thao tác tay 1 bước)
Phù hợp khi Admin chủ động vào mục quản lý nợ, bấm **Trả nợ** và chọn tài khoản ngân hàng nguồn.

1. **Kiểm tra điều kiện hợp lệ:**
   - Số tiền trả phải lớn hơn `0` và **không được vượt quá dư nợ hiện tại** của khoản Thấu chi / Thẻ tín dụng.
   - Bắt buộc có mã chống trùng giao dịch (nếu khoản nợ có dùng sổ cái tín dụng) để tránh bấm nhầm 2 lần bị trừ tiền 2 lần.
2. **Trừ tiền Tài khoản Shop:**
   - **Nếu là ngân hàng thường (không phải VPBank đồng bộ qua App):** Kiểm tra đủ số dư (không cho âm), trừ ngay số dư Tài khoản Shop và ghi sổ cái tiền ra.
   - **Nếu là tài khoản VPBank bật chế độ đồng bộ số dư qua thông báo App:** Hệ thống **chưa trừ số dư Tài khoản Shop ngay** lúc bấm nút, vì coi thông báo từ App/Email VPBank mới là nguồn cập nhật số dư thật của tài khoản đó.
3. **Giảm nợ bên Thấu chi / Tín dụng:**
   - Trừ dư nợ trên hồ sơ nợ và ghi bút toán thanh toán vào sổ cái tín dụng (nếu có).
   - Lưu lại một dòng trong **Nhật ký trả nợ** để lên báo cáo các khoản nợ đã trả trong tháng.
   - Hệ thống cho phép trả **nhiều lần trong cùng một tháng** đối với Thấu chi / Tín dụng (khác với chi phí cố định hay trả góp chỉ chốt 1 lần/tháng).

### Cách B: Chuyển tiền ngân hàng trước → Phân bổ Biên lai tiền ra sau (2 bước)
Phù hợp với vận hành thực tế khi Admin chuyển khoản trên App ngân hàng trước, rồi hệ thống tự nhận biến động tiền ra thành **Biên lai tiền ra (chưa phân bổ)**:

1. **Bước 1 — Ghi nhận Biên lai tiền ra:**
   - **Qua SePay Webhook:** Khi TK ngân hàng Shop (không phải VPBank) chuyển tiền đi, SePay báo về → hệ thống trừ số dư TK Shop ngay, tạo 1 **Biên lai tiền ra** (trạng thái *Chưa phân bổ*). Nếu khoản chi này chưa khớp tự động với Nhà cung cấp nào, hệ thống **tạm ghi nhận toàn bộ số tiền đó vào Chi phí tháng của Shop**.
   - **Qua thông báo App VPBank:** Tạo **Biên lai tiền ra** từ tài khoản VPBank (không tạm ghi vào Chi phí tháng của Shop).
   - **Qua rút ví Binance USDT:** Trừ ví USDT và tạo **Biên lai tiền ra** quy đổi VNĐ (không tạm ghi vào Chi phí tháng của Shop).
   - **Tạo biên lai chi thủ công:** Tạo biên lai chi ra bằng tay (có thể trừ số dư tài khoản thường, nhưng hiện tại biên lai tạo tay chưa gắn lại mã tài khoản nguồn lên chính tờ biên lai).
2. **Bước 2 — Admin phân bổ biên lai vào Thấu chi / Tín dụng:**
   - Admin chọn **Biên lai tiền ra** → chọn phân bổ vào khoản nợ Thấu chi hoặc Thẻ Tín dụng (có thể phân bổ toàn bộ hoặc một phần biên lai).
   - Hệ thống **không trừ lại số dư Tài khoản Shop nữa** (vì đã trừ ở Bước 1), chỉ đánh dấu biên lai đã phân bổ, giảm dư nợ Thấu chi / Tín dụng và ghi **Nhật ký trả nợ**.
   - Nếu là biên lai SePay có tạm ghi Chi phí tháng ở Bước 1, hệ thống sẽ thực hiện **bù trừ lại phần chi phí tạm** (xem chi tiết ở [Mục 6](#6-ảnh-hưởng-đến-lợi-nhuận-shop-pl--báo-cáo-tài-chính)).

### Lưu ý về Kênh phụ & Kênh tự động VPBank (Không trừ tiền TK Shop)
- **Nút ghi nhận thanh toán thẳng lên Sổ cái Tín dụng:** Chỉ làm giảm nợ trên Thẻ tín dụng / Thấu chi, **hoàn toàn không trừ tiền Tài khoản Shop** và **không ghi vào Nhật ký trả nợ tháng**. Nếu dùng nhầm thao tác này thay cho Cách A/B, số dư TK Shop trên phần mềm sẽ bị dư ảo so với thực tế.
- **Worker đọc Email / App Notification của Thẻ Tín dụng VPBank:** Khi ngân hàng gửi email hoặc thông báo báo đã thanh toán thẻ VPBank, hệ thống hiện tại chỉ lưu lại thông tin để đối soát hạn mức thẻ, **không tự động trích tiền từ bất kỳ Tài khoản Shop nào** và **không tự ghi Nhật ký trả nợ**.

---

## 5. Quy Tắc Trừ Nợ Theo Thứ Tự Ưu Tiên (Phí → Lãi → Gốc)

Khi Tài khoản Thấu chi hoặc Thẻ Tín dụng có bật **Sổ cái tín dụng**, tiền chuyển vào trả nợ **không** trừ bừa vào một cục tổng, mà bắt buộc phân bổ lần lượt từ khoản ưu tiên cao nhất đến thấp nhất:

1. **Ưu tiên 1 — Phí (`FEE`):** Phí thường niên, phí chậm trả, phí phát sinh đã ghi nhận.
2. **Ưu tiên 2 — Lãi đã chốt kỳ (`POSTED_INTEREST`):** Tiền lãi của kỳ trước đã chốt sang trạng thái phải thu.
3. **Ưu tiên 3 — Nợ gốc quay vòng / Gốc sao kê (`REVOLVING_PRINCIPAL`):**
   - Với **Thấu chi**: Toàn bộ nợ gốc đã rút nằm ở nhóm này.
   - Với **Thẻ tín dụng**: Phần dư nợ đã chốt trên kỳ sao kê.
4. **Ưu tiên 4 — Chi tiêu mới trong kỳ ân hạn (`GRACE_PRINCIPAL`):** Các giao dịch quẹt thẻ mới phát sinh chưa đến kỳ chốt sao kê.

### Quy tắc quan trọng với Lãi Thấu chi chưa chốt kỳ
- Hàng ngày, hệ thống tự động tính lãi thấu chi phát sinh và cộng vào nhóm **Lãi đang tích lũy (`ACCRUED_INTEREST`)**.
- Nhóm lãi đang tích lũy này **chưa nằm trong thứ tự trừ nợ khi trả tiền thông thường**. Chỉ đến ngày chốt kỳ thu lãi hàng tháng, lãi tích lũy mới được chuyển thành **Lãi đã chốt kỳ (`POSTED_INTEREST`)** để trừ tiền khi trả hoặc thu riêng theo kỳ sao kê.

### Ví dụ minh họa cho Thẻ Tín dụng
Giả sử một Thẻ Tín dụng đang có tổng nợ **15.000.000 đ**, gồm:
- Phí phát sinh: `200.000 đ`
- Lãi đã chốt kỳ sao kê: `300.000 đ`
- Dư nợ gốc kỳ sao kê trước: `10.000.000 đ`
- Chi tiêu mới tuần này (chưa chốt sao kê): `4.500.000 đ`

Khi Shop chuyển **6.000.000 đ** vào trả thẻ, hệ thống tự chia tiền như sau:
1. Trả hết Phí: `200.000 đ` (còn `5.800.000 đ`)
2. Trả hết Lãi đã chốt: `300.000 đ` (còn `5.500.000 đ`)
3. Trả vào Gốc kỳ sao kê: `5.500.000 đ` (còn lại gốc sao kê `4.500.000 đ`, chi tiêu mới giữ nguyên `4.500.000 đ`)
- **Tổng dư nợ sau khi trả:** `9.000.000 đ`.

---

## 6. Ảnh Hưởng Đến Lợi Nhuận Shop (P&L) & Báo Cáo Tài Chính

Một câu hỏi rất quan trọng trong kế toán là: *"Lấy tiền Shop đi trả nợ Thấu chi / Thẻ tín dụng thì có bị tính thành Chi phí làm giảm Lãi của Shop không?"* Câu trả lời phụ thuộc vào **cách bạn thực hiện giao dịch**:

| Tình huống | Ảnh hưởng Số dư TK Shop | Ảnh hưởng Tổng Nợ | Ảnh hưởng Lợi nhuận Shop (P&L) |
|---|---|---|---|
| **Trả trực tiếp từ TK Shop (Cách A)** | Giảm (trừ TK VPBank chờ App báo) | Giảm | **Không làm giảm Lãi Shop.** Chỉ chốt mức nghĩa vụ nợ tháng để tính điểm hòa vốn. |
| **Qua Biên lai VPBank App hoặc Binance USDT (Cách B)** | Đã giảm từ bước nhận biên lai | Giảm | **Không làm giảm Lãi Shop.** |
| **Qua Biên lai SePay Outbound (Cách B)** | Đã giảm lúc SePay báo tiền ra | Giảm | **Có cơ chế bù trừ theo định mức nghĩa vụ tháng** (xem ví dụ bên dưới). |

### Ví dụ minh họa cơ chế bù trừ P&L khi đi qua SePay Outbound
Giả sử định mức nghĩa vụ trả nợ hàng tháng của Thẻ tín dụng này (hệ thống tự tính hoặc cấu hình) là **5.000.000 đ/tháng**:

- **Tình huống 1 — Trả đúng hoặc nhỏ hơn định mức tháng (ví dụ trả `5.000.000 đ`):**
  1. Lúc ngân hàng chuyển đi qua SePay: Hệ thống tạm ghi **Chi phí tháng `+5.000.000 đ`** (làm Lãi Shop tạm giảm 5 triệu vì lúc đó chưa biết bạn chuyển tiền làm gì).
  2. Lúc Admin phân bổ biên lai vào Thẻ tín dụng: Hệ thống thấy khoản trả nằm gọn trong định mức `5.000.000 đ/tháng` nên **trừ ngược `-5.000.000 đ` khỏi Chi phí tháng**.
  3. **Kết quả cuối cùng:** Chi phí phát sinh thực tế = `0 đ` (không bị tính trùng chi phí vào Lãi Shop).

- **Tình huống 2 — Trả vượt định mức tháng (ví dụ trả `8.000.000 đ`, hoặc trả thêm lần 2 trong cùng tháng):**
  1. Lúc SePay báo tiền ra: Hệ thống tạm ghi **Chi phí tháng `+8.000.000 đ`**.
  2. Lúc phân bổ biên lai vào Thẻ tín dụng: Định mức tháng chỉ cho bù tối đa `5.000.000 đ` → hệ thống chỉ rút lại `-5.000.000 đ` chi phí tạm.
  3. **Kết quả cuối cùng:** Phần vượt **`3.000.000 đ` vẫn nằm lại trong mục Chi phí tháng**, làm **giảm Lợi nhuận gộp/ròng của Shop** tương ứng `3.000.000 đ`.

> **Điểm kế toán cần lưu ý:** Vì cơ chế trên, nếu trả một khoản nợ lớn hơn mức nghĩa vụ tháng thông qua tài khoản có SePay Outbound, báo cáo Lãi Shop tháng đó sẽ bị kéo xuống dù bản chất dòng tiền chỉ là trả gốc nợ.

---

## 7. Vì Sao Cặp 3 & Cặp 4 (Từ Thấu Chi Sang Thấu Chi / Tín Dụng) Chưa Làm Được?

Nếu bạn muốn làm nghiệp vụ **"rút hạn mức từ Tài khoản Thấu chi A để trả sang Tài khoản Thấu chi B hoặc Thẻ Tín dụng C"** (đảo nợ / xoay vòng hạn mức), hiện hệ thống đang thiếu 4 mảnh ghép cốt lõi:

1. **Không có giao dịch 2 đầu gắn liền nhau:**
   Hiện nay chỉ có chức năng đơn lẻ: *"ghi rút tiền trên Thấu chi A"* và *"ghi trả tiền trên Thẻ/Thấu chi B"*. Nếu nhân viên làm 2 thao tác rời rạc bằng tay, lỡ thao tác 1 thành công mà thao tác 2 lỗi hoặc quên làm, sổ sách giữa 2 tài khoản sẽ bị lệch ngay lập tức.
2. **Nghiệp vụ Trả nợ hiện tại chỉ hiểu "nguồn là Tài khoản tiền mặt hoặc Biên lai":**
   Màn hình và logic trả nợ hiện tại bắt buộc đầu vào phải là một Tài khoản thanh khoản (`Shop` / `Cá nhân` / `Ví USDT`) hoặc một Biên lai tiền ra, không có lựa chọn *"nguồn tiền là một khoản Thấu chi khác"*.
3. **Đi vòng qua 2 bước trung gian cũng đang bị lỗi:**
   Nếu định làm theo đường vòng: *Rút Thấu chi A vào Tài khoản Shop → Dùng Tài khoản Shop trả cho Thẻ/Thấu chi B*, thì ngay ở bước 1 (*Vay/rút thêm tiền từ khoản nợ đổ vào Tài khoản thanh khoản*), hệ thống đang gặp lỗi kỹ thuật khiến giao dịch bị hủy ngay lập tức.
4. **Sổ nhật ký trả nợ chưa lưu được "nguồn là tài khoản vay":**
   Nhật ký trả nợ hiện chỉ có chỗ ghi lại ID của Tài khoản thanh khoản hoặc ID Biên lai, chưa có trường để ghi nhận *"khoản trả này được lấy tiền từ Thấu chi A"*. Ngoài ra, nếu tính khoản đảo nợ này vào "Nghĩa vụ đã trả trong tháng", báo cáo tài chính sẽ hiểu nhầm là Shop đã dùng tiền mặt trả bớt nợ, trong khi thực chất **tổng nợ của chủ Shop không hề giảm** (chỉ chuyển nợ từ chỗ này sang chỗ khác).

---

## 8. Các Rủi Ro Nghiệp Vụ Đang Tồn Tại Cần Tránh

Khi vận hành hiện tại hoặc chuẩn bị nâng cấp, cần nắm rõ **6 rủi ro nghiệp vụ** đã phát hiện trong hệ thống:

1. **Rủi ro chọn nhầm hoặc truyền sai mã Tài khoản nguồn (Nguy cơ trừ nhầm tiền Shop):**
   Nếu vì một lý do nào đó (lỗi giao diện, thao tác API) mã tài khoản thanh khoản truyền vào bị sai hoặc đã bị xóa, hệ thống **không báo lỗi** mà tự động tìm xuống **Tài khoản mặc định** (hoặc tài khoản đang hoạt động bất kỳ, thậm chí là ví USDT hoặc tài khoản cá nhân) để trừ tiền.
2. **Trả nợ bằng Ví USDT bị sai đơn vị tiền tệ:**
   Hệ thống không chặn việc chọn Ví USDT để trả một khoản nợ đang tính bằng VNĐ và cũng **không có bước nhân tỷ giá**. Nếu chọn nhầm Ví USDT để trả nợ `5.000.000 đ`, hệ thống có thể trừ thẳng `5.000.000` vào số dư đang tính bằng **USDT**.
3. **Không phân biệt tài khoản Shop và tài khoản Cá nhân khi trả nợ trực tiếp:**
   Luồng trả nợ trực tiếp chấp nhận cả tài khoản ngân hàng phạm vi `SHOP` lẫn `PERSONAL` mà không có cảnh báo hay quy tắc tách quỹ riêng.
4. **Lệch nhịp thời gian số dư với tài khoản VPBank:**
   Khi trả nợ trực tiếp bằng TK Shop VPBank (đang đồng bộ qua App Notification), nợ trên Thấu chi/Thẻ tín dụng giảm ngay lập tức, nhưng số dư TK Shop trên phần mềm **giữ nguyên chờ thông báo App VPBank về**. Nếu sau đó thông báo App VPBank về và tạo ra một Biên lai tiền ra mới, Admin cần chú ý **không phân bổ lặp lại** biên lai đó vào khoản nợ vừa trả tay kẻo bị trừ nợ 2 lần.
5. **Chưa chặn vượt hạn mức khi rút Thấu chi:**
   Khi ghi nhận rút tiền từ Tài khoản Thấu chi, hệ thống chưa tự động kiểm tra `Tổng gốc đã rút + Số tiền rút mới <= Hạn mức thấu chi được cấp`.
6. **Lệch ngày đầu tháng (00:00 – 06:59 sáng ngày mùng 1) & Lỗi rút tiền ví thủ công:**
   - Nếu trả nợ trực tiếp vào khung `00:00–06:59` sáng ngày mùng 1 đầu tháng, hệ thống chốt định mức cho **tháng mới** (theo giờ Việt Nam) nhưng nhật ký trả nợ lại ghi ngày của **cuối tháng cũ** (do lấy theo giờ quốc tế UTC).
   - Chức năng rút tiền thủ công từ Ví ngân hàng Shop / Ví USDT (`/withdraw`) hiện đang gặp lỗi kỹ thuật nên không dùng được làm bước trung gian.

---

## 9. Checklist Quyết Định Nghiệp Vụ Trước Khi Mở Rộng Tính Năng

Trước khi đội kỹ thuật bắt tay sửa đổi hoặc làm tính năng chuyển tiền giữa 4 cặp tài khoản (đặc biệt là mở **Cặp 3: Thấu chi → Thấu chi** và **Cặp 4: Thấu chi → Tín dụng**), Chủ dự án cần chốt các quy tắc sau:

1. **Chính sách nguồn tiền được phép chuyển:**
   - Có cho phép dùng **Tài khoản Cá nhân** trả cho nợ công việc/Shop trong cùng màn hình chuyển tiền không, hay chỉ cho phép **Tài khoản Shop (`SHOP`)**?
   - Có cấm chọn **Ví USDT** trả trực tiếp cho khoản nợ VNĐ (hoặc yêu cầu nhập tỷ giá quy đổi) không?
   - Ở chiều nguồn vay, chỉ cho phép chuyển từ **Thấu chi → Thấu chi / Tín dụng**, hay sau này có cho phép **Thẻ tín dụng → Thấu chi / Tín dụng** (rút tiền mặt thẻ) không?
2. **Giới hạn hạn mức Thấu chi:**
   - Khi rút từ Thấu chi A để trả cho B/C, hệ thống phải **chặn cứng nếu vượt hạn mức thấu chi**, hay cho phép cảnh báo và vượt hạn mức?
3. **Cách hạch toán trên Báo cáo Tài chính (P&L & Nghĩa vụ tháng):**
   - Giao dịch **Đảo nợ (Thấu chi → Thấu chi / Tín dụng)** chắc chắn **không tính vào Chi phí Shop (P&L)**, nhưng có tính là **"Đã hoàn thành nghĩa vụ trả nợ tháng"** cho tài khoản đích không, hay phải tách thành một loại giao dịch *"Đảo nợ / Chuyển nợ nội bộ"* riêng để không làm sai lệch số tiền mặt thực trả trong tháng?
4. **Cách xử lý tài khoản VPBank đồng bộ qua App:**
   - Khi lấy TK Shop VPBank làm nguồn trả nợ trực tiếp, có nên tự động đánh dấu *"Đang chờ khớp biến động ngân hàng"* để khi thông báo App VPBank về thì tự khớp thay vì đẻ ra một biên lai *Chưa phân bổ* dễ gây phân bổ nhầm 2 lần không?
5. **Quy tắc hiển thị & Hủy giao dịch:**
   - Nếu Admin lỡ thực hiện nhầm một giao dịch chuyển tiền từ Thấu chi A sang Tín dụng B, có cần nút **Đảo ngược / Hủy giao dịch** hai đầu cùng lúc (vì sổ cái tín dụng là sổ ghi thêm, không sửa xóa trực tiếp) hay không?

---

## 10. Ma Trận Kịch Bản Đối Soát Đa Kênh (App, Email IMAP, SePay & Tag UI)

Mục này tổng hợp toàn bộ kịch bản thực tế khi vận hành dòng tiền giữa **Tài khoản Cá nhân (VPBank)**, **Tài khoản Thấu chi (VPBank)** và **Tài khoản Shop (MB Bank)** dựa trên 4 nguồn tín hiệu: **SePay Webhook**, **VPBank App Notification**, **VPBank Email IMAP** và **Thao tác trên UI**.

> **Phân tách hiện trạng vs. thiết kế mục tiêu:**
> - **[Đang có sẵn]:** Hệ thống đã có SePay Webhook, VPBank App Notification, VPBank Email IMAP Worker, cơ chế ghép trùng `App ↔ Email` trong cửa sổ `±120 giây` cho tài khoản thanh khoản/observation, và bảng giao dịch cá nhân có đổi danh mục inline.
> - **[Đề xuất bổ sung]:** Bộ bóc **STK người nhận + Ngân hàng nhận** từ Email IMAP VPBank, cơ chế ghép cặp 2 đầu tự động (`transfer_group_id` + khóa chống tranh chấp), tự động hạch toán `OVERDRAFT_DRAW` / `PAYMENT` từ biến động, và tag **`Trả nợ` / `Nhận từ Thấu chi`** trên UI làm lớp dự phòng.

### 10.1. Nguyên tắc lõi chống nhầm & chống ghi đúp
1. **Định danh tài khoản theo cặp `(Ngân hàng, Số tài khoản)`:** Không bao giờ khớp chỉ bằng mỗi số tài khoản (đặc biệt khi dùng cùng số điện thoại cho cả **VPBank** và **MB Bank**).
2. **Tín hiệu nào đến trước ghi phần của nó; tín hiệu đến sau đối soát và bù phần còn thiếu:** Tuyệt đối không để mất giao dịch dù thiếu 1 trong 2 kênh App/Email, và không bao giờ trừ/cộng số dư 2 lần.
3. **Khớp giao dịch cùng 1 tài khoản dựa trên bộ 4 khóa:** `tài khoản + chiều tiền + số tiền + số dư sau giao dịch` (trong cửa sổ `±120 giây` hoặc theo `mã tham chiếu`) để 2 lệnh giống hệt nhau liên tiếp không bị gộp nhầm thành 1.

---

### 10.2. Nhóm Case A — Số lượng & Thứ tự tín hiệu đến (App vs. Email)

| Case | Tín hiệu thực tế xảy ra | Cách xử lý chuẩn để đủ 2 đầu & không ghi đúp |
|---|---|---|
| **A1. App báo 1 đầu → Email về sau** | Ví dụ `Cá nhân VP → Thấu chi VP`: App chỉ báo `-X` ở TK Cá nhân; vài chục giây sau Email IMAP về có đủ `STK gửi + STK nhận`. | 1. **[Đang có sẵn]** App cập nhật số dư TK Cá nhân, ghi dòng `CHI RA` (`Khác`).<br>2. **[Đề xuất bổ sung]** Email về sau khớp vào dòng log đó (`±120s`, cùng số tiền & số dư sau GD) → **không trừ lại tiền TK Cá nhân**, đọc `STK nhận + Ngân hàng nhận` thấy là Thấu chi VP → tự động đổi tag sang `Trả nợ` + ghi `PAYMENT` giảm nợ Thấu chi. |
| **A2. Email về trước → App báo sau** | Email IMAP đọc được trước khi App Notification đẩy về (hoặc App đẩy trễ vài tiếng). | 1. **[Đề xuất bổ sung]** Email làm luôn 2 việc: cập nhật đầu gửi (Cá nhân/Thấu chi) và nếu `STK nhận` thuộc hệ thống thì ghi luôn đầu nhận.<br>2. **[Đang có sẵn]** Khi App về sau: tìm thấy bản ghi do `VPBANK_EMAIL_SYNC` tạo khớp `±120s` + số tiền + số dư → đánh dấu trùng (`duplicate`), bỏ qua không cập nhật đúp. |
| **A3. App báo CÙNG LÚC 2 thông báo** | Ví dụ `Thấu chi VP → Cá nhân VP`: App đầu Thấu chi (`CHI RA`) và App đầu Cá nhân (`THU VÀO`) nổ song song cách nhau vài trăm mili-giây. | **[Đề xuất bổ sung]**<br>1. Dùng **khóa giao dịch theo số tiền** (Advisory Lock) để 2 request không chạy đua song song.<br>2. Request đến trước tạo bản ghi đầu của mình; request đến ngay sau vài ms thấy đã có giao dịch đối xứng cùng số tiền trong `±120s` → **gộp cả 2 vào cùng 1 mã cặp `transfer_group_id`**: Thấu chi ghi `OVERDRAFT_DRAW` (tăng nợ gốc), Cá nhân cộng tiền + gắn tag `Nhận từ Thấu chi` (không tính là thu nhập).<br>3. Nếu Email IMAP về sau nữa (tín hiệu thứ 3) → thấy `transfer_group_id` đã đủ 2 đầu, chỉ đính kèm mã tham chiếu đối soát, **không ghi lần 3**. |
| **A4. App KHÔNG BÁO cái nào → Chỉ có Email** | Điện thoại tắt nguồn, mất mạng, rớt listener App; chỉ có Gmail IMAP nhận được mail biến động VPBank. | **[Đề xuất bổ sung]** IMAP Worker chạy độc lập hoàn toàn với App: tự cập nhật số dư TK nguồn, tạo log giao dịch (TK Cá nhân) hoặc biên lai (TK Shop) hoặc `OVERDRAFT_DRAW` (Thấu chi), đồng thời đọc `STK nhận + Ngân hàng nhận` trong mail để hạch toán luôn đầu kia nếu thuộc hệ thống. |
| **A5. App báo 1 đầu → Email KHÔNG VỀ** | Giao dịch nhỏ VPBank không gửi mail, hoặc mail vào spam/mất kết nối IMAP, chỉ có đúng 1 biến động App. | **[Đề xuất bổ sung]**<br>- **App báo `CHI RA` ở TK Cá nhân:** User **đổi tag từ `Khác` → `Trả nợ`** ngay trên bảng giao dịch cá nhân → chọn `Thấu chi / Tín dụng` → hệ thống ghi `PAYMENT` giảm nợ (không trừ lại tiền TK Cá nhân, gắn khóa 1-1 để mail về trễ sau đó cũng không trừ đúp).<br>- **App báo `THU VÀO` ở TK Cá nhân (mất tin Thấu chi):** User đổi tag sang **`Nhận từ Thấu chi`** → chọn Thấu chi nguồn → bù `OVERDRAFT_DRAW`.<br>- **App báo `CHI RA` ở Thấu chi (mất tin Cá nhân):** Thấu chi ghi `OVERDRAFT_DRAW`; đầu Cá nhân tạo giao dịch thủ công gắn cặp hoặc chờ đối soát số dư. |
| **A6. Mất CẢ App lẫn Email** | Không có bất kỳ biến động tự động nào về hệ thống. | **[Đang có sẵn + Cần lưu ý]** Chỉ xử lý qua thao tác tay: **Trả nợ trực tiếp** hoặc **Tạo giao dịch thủ công**. Lưu ý: với tài khoản đang bật đồng bộ số dư VPBank (`usesVpbankNotificationBalance`), nút trả nợ tay hiện không tự trừ số dư TK nguồn, nên cần cập nhật/chốt số dư thủ công nếu mất hoàn toàn thông báo. |
| **A7. Hai giao dịch GIỐNG HỆT NHAU liên tiếp** | Ví dụ chuyển `-10.000 đ` hai lần liên tiếp cho cùng một người lúc `11:43` và `11:46` (hoặc cách nhau dưới 2 phút). | **Không ghép chỉ bằng `số tiền + ±120s`.**<br>- **[Đang có sẵn]** Khi khớp App ↔ Email cùng 1 tài khoản: bắt buộc khớp thêm **`observedBalanceAfter` (số dư sau GD)** và **`bankReference`** (vì 2 lệnh `-10.000 đ` liên tiếp có số dư sau giao dịch khác nhau).<br>- **[Đề xuất bổ sung]** Khi ghép cặp 2 đầu `Thấu chi ↔ Cá nhân`: ưu tiên khớp mã tham chiếu; nếu ghép 2 App thì chỉ ghép các giao dịch chưa gắn `transfer_group_id` theo quy tắc 1-1. |

---

### 10.3. Nhóm Case B — Trùng số tài khoản & Nhập nhằng định danh

- **Case B1 — Trùng STK giữa VPBank và MB Bank (ví dụ cùng dùng SĐT `0378...`):**
  - **[Đang có sẵn]** Tín hiệu từ **SePay** lọc theo `gateway` (`MBBank` vs `VPBank`); tín hiệu từ **VPBank App** chỉ lọc các tài khoản VPBank.
  - **[Đề xuất bổ sung]** Ở đầu nhận từ **Email IMAP VPBank**, Parser phải bóc cả **`Ngân hàng nhận` (`destinationBank`)** kèm `STK nhận`:
    - Nếu `Ngân hàng nhận` là **MB Bank** → tuyệt đối **không** khớp vào Thấu chi VPBank dù trùng số điện thoại.
    - Nếu `Ngân hàng nhận` là **VPBank** (hoặc chuyển nội bộ VPBank) → mới đối chiếu vào tài khoản / Thấu chi VPBank.
    - Nếu email **không có** tên ngân hàng nhận và STK đó trùng ở **≥ 2 ngân hàng** → **dừng tự động**, đẩy sang trạng thái `MANUAL_REVIEW` để người dùng chọn tay qua tag.
- **Case B2 — App chỉ có 4 số cuối (`03****63` / `****4963`) và nhiều TK trùng 4 số cuối:**
  - **[Đang có sẵn]** Hệ thống không đoán mò, trả trạng thái `AMBIGUOUS_ACCOUNT` / `MANUAL_REVIEW`, chờ đối chiếu từ Email IMAP (thường có đủ số tài khoản) hoặc xử lý tay.
- **Case B3 — Sai mã tài khoản nguồn hoặc tài khoản đã ngừng dùng:**
  - **[Cần sửa gấp]** Hiện tại hàm tìm tài khoản thanh khoản (`resolveFinancialAccount`) có cơ chế tự động rơi về tài khoản mặc định nếu không tìm thấy ID truyền vào. Khi mở rộng bắt buộc bật chế độ kiểm tra nghiêm ngặt: không thấy đúng tài khoản hoạt động → báo lỗi hoặc đẩy `MANUAL_REVIEW`, cấm trừ nhầm sang tài khoản mặc định.

---

### 10.4. Nhóm Case C — Thứ tự thời gian, Dư nợ & Hoàn tác

- **Case C1 — Thông báo đến trễ (`Late Arrival`):**
  - **[Đang có sẵn]** Nếu đã có giao dịch mới hơn cập nhật số dư trước đó (`occurredAt <= mốc mới nhất`), thông báo đến muộn **vẫn được ghi vào lịch sử và vẫn đối soát trả nợ được**, nhưng **không ghi đè ngược `balance` hiện tại** bằng số dư cũ trong quá khứ (`lateAlreadyCovered`).
- **Case C2 — Số tiền chuyển trả > Dư nợ Thấu chi đang ghi nhận trên hệ thống:**
  - *Ví dụ:* Chuyển trả `5.000.000 đ` gồm cả gốc + lãi tháng, nhưng trên hệ thống phần lãi tích lũy `ACCRUED_INTEREST` chưa chốt kỳ sang `POSTED_INTEREST` nên dư nợ có thể trừ mới là `4.800.000 đ`.
  - **[Đề xuất bổ sung]** **Tuyệt đối không rollback làm mất giao dịch trừ tiền ở TK Cá nhân/Shop.** Bên TK nguồn vẫn cập nhật số dư và ghi dòng log bình thường; riêng phần tự động ghi `PAYMENT` sang Thấu chi đưa vào **`MANUAL_REVIEW`** (`Số tiền vượt dư nợ khả dụng`) để Admin chốt lãi kỳ hoặc xử lý phần chênh lệch `200.000 đ`.
- **Case C3 — Phân biệt Thấu chi bị trừ do Ngân hàng thu lãi vs. Bạn rút/chuyển tiền:**
  - **[Đang có sẵn]** Email có nội dung thu lãi thấu chi (`OVERDRAFT_INTEREST_COLLECTION`) đi vào luồng thu lãi (`recordVpbankOverdraftEmail` → giảm `POSTED_INTEREST`, **không** tăng nợ gốc).
  - **[Đề xuất bổ sung]** Giao dịch rút/chuyển tiền `OUTFLOW` thông thường mới ghi `OVERDRAFT_DRAW` (tăng nợ gốc Thấu chi).
- **Case C4 — User đổi tag `Trả nợ` trên UI trước khi Email IMAP đọc tới:**
  - **[Đề xuất bổ sung]** Nhờ khóa liên kết 1-1 trên dòng giao dịch cá nhân (`personal_debit_transaction_log_id`), khi Email IMAP đọc trúng giao dịch đó sau này sẽ thấy đã có `debt_payment_logs` gắn sẵn → chỉ đánh dấu `APPLIED` để lưu vết email, **không trừ nợ Thấu chi lần 2**.
- **Case C5 — User chọn nhầm tag `Trả nợ` (hoặc gắn nhầm Thấu chi A sang Thấu chi B):**
  - **[Đề xuất bổ sung]** Sau khi dòng giao dịch đã gắn `Trả nợ` và tạo bút toán `PAYMENT` bên sổ cái bất biến, **khóa đổi tag trực tiếp** trên dropdown (tránh làm bút toán trả nợ bên Thấu chi bị "mồ côi"). Muốn đổi tag khác phải bấm nút **Hủy liên kết trả nợ** riêng để hệ thống ghi bút toán đảo/hoàn tác đồng bộ 2 bên trước.

---

### 10.5. Nhóm Case D — Chiều liên quan đến Tài khoản Shop (MB Bank ↔ VPBank)

- **Case D1 — Shop (MB Bank) → Cá nhân (VPBank) (Rút vốn / Chuyển quỹ nội bộ):**
  - **[Đang có sẵn]** SePay Outbound Webhook trừ TK Shop MB, tạo `payment_receipt` (`out`) và nếu chưa khớp NCC sẽ tạm ghi toàn bộ thành **Chi phí tháng (`store_profit_expenses`)**; phía Cá nhân VPBank nhận `THU VÀO` ở `personal_debit_transaction_logs`.
  - **[Lưu ý vận hành / Mở rộng]** Cần phân bổ biên lai `payment_receipt` của Shop sang loại giao dịch chuyển quỹ/rút vốn (không tính là chi phí vận hành P&L) để hoàn lại khoản chi phí tạm, tránh làm tụt giả Lãi Shop; đồng thời gắn tag bên Cá nhân là `Nhận từ Shop` để tách khỏi thu nhập ngoài.
- **Case D2 — Shop (MB Bank) → Thấu chi (VPBank):**
  - **[Đang có sẵn]** SePay trừ TK Shop MB và tạo `payment_receipt` (`out`); Admin phân bổ biên lai vào `PERSONAL_DEBT` của Thấu chi VPBank (`coverReceiptObligation` bù trừ chi phí tạm theo định mức nghĩa vụ tháng).
  - **[Đề xuất bổ sung]** Nếu SePay Webhook có đủ số tài khoản nhận và khớp theo cặp `(VPBANK, STK Thấu chi)` (không nhầm sang MB Bank trùng SĐT), có thể tự động phân bổ luôn biên lai vào khoản Thấu chi VPBank tương ứng.
- **Case D3 — Tổng hợp kiến trúc 3 tầng phòng thủ khi triển khai:**
  1. **Tầng 1 (Nhận diện & Chống trùng):** Ghép `App ↔ Email` theo cặp `(Ngân hàng, STK, Số tiền, Số dư sau GD, ±120s / Mã tham chiếu)`.
  2. **Tầng 2 (Ghép cặp nội bộ tự động):** Dùng khóa giao dịch + `transfer_group_id` để tự nối 2 đầu khi Email có đủ STK nhận hoặc khi 2 App nổ cùng lúc.
  3. **Tầng 3 (Tag tương tác & `MANUAL_REVIEW`):** Đổi tag `Trả nợ` / `Nhận từ Thấu chi` trên UI và hàng đợi `MANUAL_REVIEW` đón toàn bộ trường hợp mất mail, mất app, che 4 số cuối hoặc lệch dư nợ.
