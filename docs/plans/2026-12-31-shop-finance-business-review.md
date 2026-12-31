# Tài Liệu Rà Soát & Chốt Nghiệp Vụ Luồng Tài Chính Shop

- **Ngày lập**: `2026-12-31`
- **Mục đích**: Làm rõ từng điểm đang hiểu sai nguyên lý, lệch luồng hoặc lỗi kỹ thuật trong hệ thống tài chính của Shop để Chủ dự án comment/chốt phương án trực tiếp trên file này trước khi sửa code từng phần.
- **Hướng dẫn sử dụng**: Tại mỗi vấn đề bên dưới, bạn chỉ cần tick chọn phương án (hoặc ghi chú lại ý muốn của bạn) ngay trong khung `> 💬 Chốt nghiệp vụ của Chủ shop`. Sau khi bạn comment xong, mình sẽ bám đúng từng chốt này để lập Spec/Pre-Flight Check và sửa lần lượt.

---

## PHẦN 1: CHÍNH SÁCH KẾ TOÁN & CÔNG THỨC BÁO CÁO (P&L / BALANCE SHEET)

### Vấn đề 1: Trừ đúp 2 lần giữa Giá nhập đơn `MAVN` (`total_shop_cost`) và Chi phí Slot trống (`slot_vacant_cost`)

- **Hiện trạng hệ thống**:
  - Khi tạo hoặc gia hạn đơn nhập `MAVN` (`purchase_orders`), **100% giá nhập (`purchase_cost`)** được cộng thẳng vào `daily_revenue_summary.total_shop_cost` ngay tại ngày nhập/gia hạn (`dailySummaryService.js`).
  - Hàng ngày, tác vụ tính slot trống (`slotCostService.js`) lại lấy `purchase_cost / (tổng_slot × số_ngày) × số_slot_trống` cộng thêm vào `daily_revenue_summary.slot_vacant_cost`.
  - Cả **Dashboard** (`dashboardService.js`) và **Finance Hub** (`financeHubService.js`) đều tính lợi nhuận theo công thức:
    `Lợi nhuận = Doanh thu - total_shop_cost - slot_vacant_cost - Hoàn tiền - Chi phí vận hành`.
- **Ví dụ minh họa lỗi**:
  - Nhập 1 gói `MAVN` giá `300.000 ₫` (30 ngày, 3 slot). Ngày 1 đã trừ đủ `300.000 ₫` vào `total_shop_cost`.
  - Nếu 1 slot bị trống suốt 30 ngày → `slot_vacant_cost` tích lũy thêm `100.000 ₫`.
  - Tổng chi phí bị trừ trên báo cáo thành `400.000 ₫` cho 1 gói vốn chỉ có `300.000 ₫` (**lỗ ảo `100.000 ₫`**).
- **Phương án đề xuất**:
  - **Phương án A (Khuyến nghị — Kế toán tiền mặt / ghi nhận 1 lần khi nhập)**: Giữ nguyên việc trừ 100% `purchase_cost` vào `total_shop_cost` khi nhập/gia hạn `MAVN`. Chỉ số `slot_vacant_cost` chỉ dùng làm **chỉ số phân tích hiệu suất kho (KPI lãng phí slot)** hiển thị riêng, **KHÔNG trừ thêm vào Lợi nhuận** trên Dashboard và Finance Hub.
  - **Phương án B (Kế toán dồn tích / phân bổ theo ngày)**: Không cộng `purchase_cost` của gói `MAVN` vào `total_shop_cost` lúc nhập, mà phân bổ dần giá vốn theo từng ngày (cả slot đã bán lẫn slot trống) vào chi phí ngày. *(Phức tạp hơn, đổi bản chất báo cáo tiền mặt hiện tại)*.

> **💬 Chốt nghiệp vụ của Chủ shop:**
> - Chọn phương án: `[x] A (Khuyến nghị)`
> - Ghi chú thêm:
>   - `slot_vacant_cost` chỉ dùng làm KPI phân tích lãng phí kho, **không trừ thêm vào Lợi nhuận** trên Dashboard và Finance Hub.
>   - **Yêu cầu bổ sung cho mục Tài chính kho (Warehouse Finance)**: Thể hiện theo dõi vòng đời hòa vốn của từng tài khoản/gói nhập (ví dụ: ngày nhập đầu tiên `31/05` → đến hiện tại `31/10`, tổng vốn đã nhập, tổng doanh thu đã thu về từ tài khoản đó là `xxx`, lời/lỗ `yyy`, trạng thái/tiến độ hòa vốn để chủ shop biết chính xác khi nào tài khoản đó hòa vốn).

---

### Vấn đề 2: Rút lợi nhuận (`withdraw_profit`) đang bị tính là Chi phí trên Dashboard

- **Hiện trạng hệ thống**:
  - Trên **Finance Hub** (`financeHubService.js`): loại trừ `expense_type = 'withdraw_profit'` khỏi tổng chi phí vận hành → rút lãi về cá nhân **không làm giảm lợi nhuận** (đúng nguyên lý).
  - Trên **Dashboard** (`dashboardService.js`): **không loại trừ `withdraw_profit`** → rút lãi bao nhiêu thì `totalCost` tăng bấy nhiêu và `grossProfit` / `totalProfit` giảm đi bấy nhiêu.
  - Ngoài ra ở danh sách `storeProfitExpenseService.js`, `monthly_expense_total` cũng đang cộng gộp cả `withdraw_profit`.
- **Ví dụ minh họa lỗi**:
  - Shop tháng này lãi `20.000.000 ₫`, bạn rút `15.000.000 ₫` lợi nhuận về tài khoản cá nhân.
  - Finance Hub báo lãi `20.000.000 ₫`, nhưng Dashboard báo lãi chỉ còn `5.000.000 ₫`.
- **Phương án đề xuất**:
  - **Phương án A (Khuyến nghị)**: Đồng bộ toàn hệ thống: `withdraw_profit` là **phân phối lợi nhuận / rút tiền chủ sở hữu**, **KHÔNG phải chi phí**. Loại trừ `withdraw_profit` khỏi `totalExpenses` / `totalCost` trên Dashboard (khớp 100% với Finance Hub) và tách riêng khỏi `monthlyExpenseTotal` trong thống kê chi phí.
  - **Phương án B**: Giữ nguyên Dashboard trừ `withdraw_profit` như hiện tại (không khuyến nghị).

> **💬 Chốt nghiệp vụ của Chủ shop:**
> - Chọn phương án: `[x] A (Khuyến nghị)`
> - Ghi chú thêm:
>   - **Định phí trả bằng ví cá nhân**: Chốt **Cách 1** — giảm ngay Nợ chưa thanh toán (`unpaidFixedCostsTotal`) về `0`, nhưng **giữ nguyên** khoản đó trong Mục tiêu hòa vốn / Chi phí tháng (`breakEvenTarget`) để theo dõi đúng tháng đó Shop có kiếm đủ bù chi phí không.
>   - **`withdraw_profit` (Rút lợi nhuận)** & **`CASH_WITHDRAWAL` (Rút tiền mặt)**: Đều là rút về cá nhân, **tuyệt đối KHÔNG trừ vào Lợi nhuận Shop** (sửa Dashboard loại trừ `withdraw_profit` cho khớp Finance Hub; giữ `CASH_WITHDRAWAL` không trừ lợi nhuận Shop).
>   - **`PERSONAL_DEBT` (Trả nợ cá nhân)** khi phân bổ biên lai OUT: **KHÔNG trừ vào Lợi nhuận hoạt động Shop** kể cả khi trả vượt định mức tháng (sửa `syncReceiptProfit` không giữ lại phần trả vượt trong `shop_out_expense_id`).
>   - **Các mục phân bổ chi còn lại**: Chỉ duy nhất **`EXTERNAL_IMPORT` (Nhập ngoài luồng)** từ TK Shop là trừ vào Lợi nhuận hoạt động Shop; các mục `REFUND_CREDIT`, `FIXED_COST`, `INSTALLMENT`, `SUPPLIER_ORDER`, `OPERATIONAL_EXPENSE` đều không trừ thêm.

---

### Vấn đề 3: Cách tính Nghĩa vụ định kỳ (Định phí + Trả góp + Nợ cá nhân) khi lọc Tuần / Tùy chọn / Năm

- **Hiện trạng hệ thống**:
  - **Finance Hub** (`financeHubService.js`):
    - Lọc `week` / `custom`: chia tỷ lệ nghĩa vụ theo số ngày giao nhau với từng tháng (`overlapDays / daysInMonth`).
    - Lọc `year`: tính đúng 12 tháng của năm dương lịch (`01/01` đến `31/12`).
  - **Dashboard** (`dashboardService.js`):
    - Lọc `week` / `custom`: lấy mọi tháng có chạm vào khoảng lọc rồi **cộng nguyên 100% cả tháng** (lọc 7 ngày vắt từ `28/12` sang `03/01` bị trừ nguyên **2 tháng** định phí + trả góp + nợ cá nhân vào lợi nhuận của 7 ngày!).
    - Lọc `year`: lấy 1 năm lùi từ hôm nay (thường chạm 13 tháng dương lịch → cộng 13 tháng nghĩa vụ!).
- **Phương án đề xuất**:
  - **Phương án A (Khuyến nghị)**: Dùng chung 1 hàm tính nghĩa vụ theo kỳ (`getObligationsForRange`) cho cả Dashboard và Finance Hub (chia tỷ lệ theo ngày cho `week`/`custom`, chuẩn hóa `year` giống nhau) để hai màn hình luôn khớp 100%.
  - **Phương án B**: Dashboard chỉ hiển thị **Lợi nhuận hoạt động của Shop** (không trừ nghĩa vụ cá nhân/định phí), còn trừ nghĩa vụ cá nhân chỉ xem ở Finance Hub.

> **💬 Chốt nghiệp vụ của Chủ shop:**
> - Chọn phương án: `[x] A (Khuyến nghị)`
> - Ghi chú thêm:
>   - Trang Tài Chính (`/finance`) hiện đã tính đúng theo tỷ lệ ngày (`week`/`custom`) và 12 tháng dương lịch (`year`).
>   - Đồng bộ lại `dashboardService.js` (`/api/dashboard/summary`) dùng chung logic để khớp 100% với `/finance`.

---

### Vấn đề 4: Định nghĩa Tài sản ròng Shop (`netWorth`), Công nợ NCC, Trả góp đã trả và Biểu đồ `dayNetWorth`

- **Hiện trạng hệ thống** (`financeHubService.js` & `NetWorthCards.tsx`):
  1. **Không trừ Công nợ NCC (`supplierDebtTotal`) vào `shopLiabilities`**: Code hiện ghi comment *"Loại bỏ công nợ NCC vì đã ghi nhận trong COGS"*.
     - *Lỗi nguyên lý*: COGS chỉ nằm trên **Báo cáo P&L**, còn tiền chưa trả NCC **vẫn đang nằm trong số dư ngân hàng Shop (`shopBalanceTotal`)**. Do đó khi lấy `shopBalanceTotal - shopLiabilities` mà không trừ `supplierDebtTotal`, Tài sản ròng Shop bị **phóng đại ảo** đúng bằng số tiền đang nợ NCC.
  2. **Trộn lẫn phạm vi Shop và Cá nhân**: Card *"Tổng Nghĩa Vụ Nợ Shop"* (`shopLiabilities`) hiện bằng `totalInstallmentsRemainingDebt + unpaidFixedCostsTotal` (gồm cả trả góp & định phí sinh hoạt `LIVING` cá nhân), nhưng Tài sản chỉ lấy `shopBalanceTotal` (không lấy tài sản cá nhân) và cũng không trừ `personalDebtPayableTotal`.
  3. **Trả góp kỳ hiện tại đã trả vẫn bị tính nợ**: `calculateInstallmentState` không kiểm tra `isPaidThisMonth` → khi đã bấm trả góp tháng này (tiền đã trừ khỏi ngân hàng), `remainingDebt` vẫn tính cả kỳ này → **trừ 2 lần vào Net Worth**.
  4. **Đường cong `dayNetWorth` bị double-count lợi nhuận**: Code viết `dayNetWorth = netWorthBase + cumulativeProfit`, trong khi chính `netWorthBase` đã dùng số dư ngân hàng hiện tại (đã chứa sẵn tiền lãi tích lũy).
- **Phương án đề xuất**:
  - **Phương án A (Khuyến nghị — Tách bạch đúng chuẩn kế toán)**:
    - **Tài sản ròng Shop (Shop Balance Sheet)** = `Tổng số dư Bank Shop + Ví USDT quy đổi` − `Công nợ NCC chưa trả (supplierDebtTotal)` − `Chi phí cố định thuộc Shop chưa trả (nếu có tách category SHOP)`. *(Hoặc nếu chủ shop muốn coi toàn bộ định phí/trả góp đều lấy từ Shop trả thì trừ thêm phần đó, nhưng bắt buộc phải trừ `supplierDebtTotal`)*.
    - **Tài sản ròng Toàn phần (Cá nhân + Shop)** = `(Tài sản Shop + Tài sản cá nhân + Tiết kiệm + Đầu tư + Phải thu)` − `(Công nợ NCC + Nợ cá nhân + Trả góp còn lại chưa trả + Định phí chưa trả)`.
    - Sửa `calculateInstallmentState`: nếu `isPaidThisMonth === true` thì giảm `remainingPeriods` đi 1 kỳ.
    - Sửa `dayNetWorth`: không cộng đúp `cumulativeProfit` vào số dư hiện tại (hoặc dựng ngược từ `netWorth` hiện tại lùi về đầu tháng theo biến động lợi nhuận ngày).

> **💬 Chốt nghiệp vụ của Chủ shop:**
> - Chọn phương án: `[x] Tùy chỉnh công thức chuẩn theo ý Chủ shop`
> - Công nợ NCC (`supplierDebtTotal`) có trừ vào Tài sản ròng Shop không?: `[x] Có`
> - Trả góp & Định phí cá nhân muốn tính vào "Nghĩa vụ nợ Shop" hay tách sang "Nghĩa vụ cá nhân"?: **Giữ nguyên nằm trong Nghĩa vụ nợ Shop** (vì mọi khoản đó đều do Shop nuôi để hoạt động).
> - Ghi chú thêm:
>   - Công thức chốt: **Tổng Nghĩa Vụ Nợ Shop** = `Công nợ NCC chưa trả (supplierDebtTotal)` + `Tổng Trả góp còn lại (đã trừ kỳ hiện tại nếu đã thanh toán)` + `Định phí chưa trả tháng này`.
>   - **Tài Sản Ròng Shop (`netWorth`)** = `Tổng số dư Bank Shop + Ví USDT quy đổi` − `Tổng Nghĩa Vụ Nợ Shop`.
>   - Sửa `calculateInstallmentState`: kiểm tra `isPaidThisMonth` để giảm `remainingPeriods` đi 1 kỳ khi kỳ hiện tại đã trả.
>   - Sửa đường cong `dayNetWorth`: điểm hiện tại khớp đúng `netWorth`, tính lùi về đầu kỳ theo lợi nhuận ngày (không cộng đúp `cumulativeProfit`).

---

## PHẦN 2: LUỒNG NGHIỆP VỤ ĐƠN HÀNG – CREDIT – NGÂN HÀNG – NCC

### Vấn đề 5: Thanh toán 100% bằng Credit Note đang bị MẤT doanh thu & giá vốn

- **Hiện trạng hệ thống** (`orderCreditService.js`):
  - Khi khách hủy đơn cũ → hệ thống tạo Credit Note và cộng ngay vào `daily_revenue_summary.revenue_reversed` (làm giảm lợi nhuận).
  - Khi khách dùng Credit Note mua đơn mới:
    - Nếu trả **99% Credit + 1% chuyển khoản**: `daily_revenue_summary` ghi đủ **100% doanh thu & 100% giá vốn** (đúng).
    - Nếu trả **100% bằng Credit Note**: `payOrderWithCredit` **KHÔNG phát `EVENTS.ORDER_PAID`**, không set `was_paid = true`, không gỡ đơn khỏi batch chờ thanh toán → `daily_revenue_summary` ghi **0 ₫ doanh thu và 0 ₫ giá vốn** (đơn mới bị tàng hình trên báo cáo doanh thu/lợi nhuận).
- **Phương án đề xuất**:
  - **Phương án A (Khuyến nghị)**: Khi `payOrderWithCredit` thanh toán đủ 100% đơn (`status -> PAID`), bắt buộc set `was_paid = true`, gỡ đơn khỏi batch pending, và phát `EVENTS.ORDER_PAID` (kèm `ORDER_RENEWED` nếu là gia hạn) với `revenueAmount = order.price` (hoặc `totalCreditPaid`) và `cost = order.cost`, `transactionDate = now` để ghi nhận doanh thu & giá vốn nhất quán với trường hợp trả 1 phần Credit + chuyển khoản (vẫn **không tạo `payment_receipt`** vì không có dòng tiền ngân hàng mới).

> **💬 Chốt nghiệp vụ của Chủ shop:**
> - Chọn phương án: `[x] A (Khuyến nghị)`
> - Ghi chú thêm: Đồng ý sửa theo Phương án A.

---

### Vấn đề 6: Luồng tiền ra (OUT) từ tài khoản VPBank SHOP bị lệch hoàn toàn so với các Bank khác

- **Hiện trạng hệ thống**:
  - Với Bank SHOP thường: SePay OUT tạo `payment_receipt`, tự khớp công nợ NCC nếu nội dung có mã `N<id>C`, và nếu chưa khớp thì gọi `startReceiptProfit` để tạo 1 dòng chi phí tạm (`shop_out_expense_id`) trong `store_profit_expenses`. Sau đó khi bạn phân bổ biên lai, `syncReceiptProfit` tự giảm trừ dòng tạm này.
  - Với **VPBank SHOP**: SePay OUT bị chặn ở `AWAITING_PRIMARY_OUTFLOW` (chờ VPBank App Notification). Nhưng khi VPBank App Notification nhận tiền ra (`OUTFLOW`), nó chỉ tạo `payment_receipt` với `shop_out_expense_id = NULL` mà **không chạy `processOutboundReceiptInTrx`**.
  - Hệ quả: Giao dịch tiền ra trên VPBank SHOP **không tự khớp công nợ NCC (`N{id}C`)** và **không được tạm tính vào chi phí vận hành** khi chưa phân bổ.
- **Phương án đề xuất**:
  - **Phương án A (Khuyến nghị)**: Khi VPBank App Notification ghi nhận `OUTFLOW` cho tài khoản `account_scope = 'SHOP'`, chạy tiếp cùng pipeline xử lý tiền ra như Bank thường (tự khớp `MANUAL_CREDIT_REFUND` / tự khớp công nợ NCC `N{id}C` / tạo `startReceiptProfit` nếu chưa khớp).
  - **Phương án B**: Giữ VPBank OUT không tạo `shop_out_expense_id` tạm (chỉ tính chi phí khi admin tự phân bổ thủ công). *(Nếu chọn B thì các bank thường cũng nên đồng nhất theo B để không lệch nhau)*.

> **💬 Chốt nghiệp vụ của Chủ shop:**
> - Chọn phương án: `[x] B`
> - Ghi chú thêm:
>   - **Bỏ cơ chế tạm trừ `shop_out_expense_id` ở TẤT CẢ các Bank Shop** (cả Bank thường lẫn VPBank SHOP): biên lai tiền ra chưa phân bổ chỉ ghi nhận biến động số dư ngân hàng & hiện ở Biên lai chờ gán, **không tạm trừ vào Lợi nhuận Shop**. Chỉ khi phân bổ đúng là **`Nhập ngoài luồng` (`EXTERNAL_IMPORT`)** mới trừ vào Lợi nhuận Shop.
>   - **Đồng nhất tự động khớp cho VPBank SHOP OUT**: tự khớp công nợ NCC (`N<id>C`) và tự khớp `MANUAL_CREDIT_REFUND` giống hệt các Bank Shop khác.

---

### Vấn đề 7: Thanh toán công nợ NCC thủ công & Tất toán NCC bằng biên lai bị lệch sổ cái / double-count

- **Hiện trạng hệ thống**:
  1. **Thanh toán thủ công ở màn hình NCC** (`supplierService.js` — `paySupplierDebt`):
     - Nhánh trả nợ NCC (`settledDebt > 0`): tạo `payment_receipt` (`gateway: "MANUAL"`) nhưng **không gắn `financial_account_id` và không gọi `debitFinancialAccount`** → số dư bank không giảm, sổ cái không có bút toán, nhưng Telegram vẫn gửi thông báo `bankBalanceDelta: -amount`.
     - Nhánh thu hồi tiền NCC nợ Shop (`settledDebt < 0`): không tạo biên lai, không cộng tiền vào bank, và phát event sai tên trường (`supplierId`/`paidAmount` thay vì `id`/`amount`).
  2. **Tất toán NCC bằng biên lai** (`supplierSettlementService.js` — `settleSupplierDebtTransaction`):
     - Nếu biên lai OUT có số tiền **lớn hơn** tổng nợ NCC, hàm vẫn hardcode `unallocated_amount = 0` và `FULLY_ALLOCATED` → **làm mất phần tiền thừa chưa phân bổ**.
     - Hàm **không gọi `syncReceiptProfit`** → nếu tất toán NCC bằng một biên lai OUT đã có `shop_out_expense_id`, khoản chi tạm trên `store_profit_expenses` không được giảm đi → **trừ chi phí 2 lần**.
- **Phương án đề xuất**:
  - **Phương án A (Khuyến nghị)**:
    - Sửa `settleSupplierDebtTransaction`: tính đúng `remaining = availableAmount - paidAmount` (chỉ `FULLY_ALLOCATED` khi `remaining === 0`), và gọi `syncReceiptProfit(trx, receiptId)` sau khi phân bổ.
    - Sửa `paySupplierDebt`: bắt buộc chọn `financialAccountId` (hoặc biên lai `receiptId`) để trừ/cộng đúng số dư ngân hàng & ghi `financial_account_ledger` theo chuẩn ACID; sửa đúng payload event `SUPPLIER_DEBT_PAID`.

> **💬 Chốt nghiệp vụ của Chủ shop:**
> - Chọn phương án: `[x] A (7A — Khuyến nghị)`
> - Khi bấm thanh toán NCC thủ công không qua webhook, bạn có muốn **bắt buộc chọn tài khoản ngân hàng/tiền mặt** để trừ số dư thật không?: `[x] Có (hoặc chọn biên lai có sẵn)`
> - Ghi chú thêm:
>   - Sửa `settleSupplierDebtTransaction`: giữ nguyên `unallocated_amount = availableAmount - paidAmount` (không xóa tiền thừa).
>   - Sửa `paySupplierDebt`: bắt buộc chọn `financialAccountId` (hoặc `receiptId`) để trừ/cộng đúng số dư & ghi `financial_account_ledger` chuẩn ACID; sửa đúng payload event `SUPPLIER_DEBT_PAID`.

---

### Vấn đề 8: Đứt gãy đồng bộ Công nợ NCC & Doanh thu khi Hủy đơn bán, Sửa giá vốn, Gia hạn

- **Hiện trạng hệ thống** (gồm 6 điểm nhỏ cùng nhóm vòng đời đơn hàng):
  1. **Hủy đơn bán `PAID → CANCELED`** (`orderService.js`): chỉ tạo Credit Note hoàn tiền khách & cộng `revenue_reversed`, **không xử lý `supplier_order_cost_log`** (công nợ NCC của đơn đó vẫn giữ nguyên `UNPAID` hoặc chưa có dòng hoàn công nợ từ NCC).
  2. **Sửa `cost` trên đơn (`updateOrder`)** mà không đổi NCC: `supplier_order_cost_log.import_cost` và `daily_revenue_summary.total_shop_cost` không đổi theo.
  3. **Luồng `RENEW_REQUIRED → PROCESSING → PAID`**: chuyển sang `PROCESSING` đã cộng ngày gia hạn nhưng không tạo log công nợ NCC mới; khi thanh toán từ `PROCESSING → PAID` hệ thống không nhận diện là gia hạn nữa → **mất hẳn công nợ NCC kỳ gia hạn & mất event `ORDER_RENEWED`**.
  4. **Gia hạn cùng ngày** (`supplierCostLogService.js`): điều kiện chống trùng `logged_at >= CURRENT_DATE` khiến đơn bán tạo/thanh toán và gia hạn (hoặc gia hạn 2 lần) trong cùng 1 ngày bị bỏ qua công nợ NCC.
  5. **Ngày ghi nhận doanh thu gia hạn** (`dailySummaryService.js`): khi hoàn tất đơn qua nút Complete thủ công hoặc Batch thủ công (không truyền `transactionDate`), hệ thống lấy `newOrderDate` (`expired_at + 1 ngày`). Nếu khách gia hạn sớm trước hạn cũ (VD 28/12 gia hạn cho kỳ bắt đầu 02/01), doanh thu bị đẩy sang **tháng sau** thay vì ngày thu tiền.
  6. **Gia hạn đơn nhập `RENEW_IMPORT`**: phát `ORDER_PAID` làm tăng `+1` vào `dashboard_orders_count` (trong khi tạo đơn nhập mới không đếm vào số đơn bán).
- **Phương án đề xuất**:
  - **8.1 (Hủy đơn bán `PAID -> CANCELED`)**:
    - *8.1-A*: Nếu đơn hủy và log NCC vẫn `UNPAID` (chưa phân bổ biên lai) → tự động tính phần tiền còn lại theo ngày (hoặc hủy toàn bộ) để giảm công nợ NCC? Hay *8.1-B*: Giữ nguyên công nợ NCC (vì thực tế nhiều NCC không hoàn tiền khi khách hủy giữa chừng), chỉ cho phép admin điều chỉnh công nợ NCC thủ công nếu NCC đồng ý hoàn?
  - **8.2 → 8.6 (Khuyến nghị sửa toàn bộ)**:
    - Sửa `cost` trên đơn `UNPAID` (chưa allocate biên lai) tự đồng bộ `supplier_order_cost_log` (và đẩy delta `total_shop_cost` nếu đơn đã `PAID`).
    - Đánh dấu cờ gia hạn rõ ràng để `RENEW_REQUIRED → PROCESSING → PAID` không mất công nợ NCC & không mất `ORDER_RENEWED`.
    - Bỏ check `CURRENT_DATE` thô trong `ensureSupplierCostLog`, thay bằng định danh chu kỳ (`payment_cycle` / `renewal_key`).
    - Luôn truyền `transactionDate = ngày thanh toán thực tế` khi hoàn tất đơn / batch để doanh thu gia hạn ghi đúng ngày thu tiền.
    - Không cộng `dashboard_orders_count` cho `RENEW_IMPORT`.

> **💬 Chốt nghiệp vụ của Chủ shop:**
> - Mục 8.1 (Hủy đơn bán đã PAID → Công nợ NCC): `[x] 8.1-A (Tự động hoàn/prorate công nợ NCC theo ngày còn lại)`
> - Mục 8.2 → 8.6: `[x] Chốt chi tiết từng mục bên dưới`
> - Ghi chú thêm:
>   - **8.2**: **Khóa cứng** mọi giá trị tiền đối với đơn đã `PAID` và các log NCC đã thanh toán (`PAID` / đã gắn biên lai) — tuyệt đối không cho thay đổi để bảo toàn sổ sách lịch sử. Chỉ đồng bộ `cost` sang `supplier_order_cost_log` khi đơn chưa `PAID` và log NCC còn `UNPAID` chưa phân bổ.
>   - **8.3**: Sửa chuẩn luồng `RENEW_REQUIRED → PROCESSING → PAID` để không mất công nợ NCC kỳ gia hạn & không mất `ORDER_RENEWED`.
>   - **8.4**: Ghi nhận hiện chưa có luồng gia hạn thêm cho đơn đã thanh toán (chỉ cần sửa múi giờ `CURRENT_DATE` / chống trùng theo chu kỳ cho an toàn).
>   - **8.5**: OK — luôn ghi doanh thu gia hạn vào ngày thanh toán thực tế (`transactionDate`).
>   - **8.6**: OK — `RENEW_IMPORT` vẫn ghi vào `purchase_orders`, `supplier_order_cost_log`, `total_shop_cost`, chỉ không cộng `+1` vào `dashboard_orders_count`.

---

## PHẦN 3: BUG KỸ THUẬT & CHUẨN HÓA SỔ CÁI / ĐỐI SOÁT

### Vấn đề 9: [CRITICAL] Crash 100% khi rút tiền thủ công (`recordBankWithdrawal` & `recordUsdtWithdrawal`)

- **Hiện trạng**: `walletService.js` đang insert 3 cột không tồn tại (`signed_amount`, `source_kind`, `note`) vào `financial_account_ledger`; riêng `recordUsdtWithdrawal` còn dùng biến `account` chưa khai báo (`ReferenceError`) và thiếu `.forUpdate()` (nguy cơ race condition rút vượt số dư).
- **Phương án**: Sửa đúng tên cột theo SSOT `tables.js` (`COLS.FINANCIAL_ACCOUNT_LEDGER`), thay `account` thành `wallet` và thêm `.forUpdate()`.

> **💬 Chốt nghiệp vụ của Chủ shop:**
> - Xác nhận sửa: `[x] Đồng ý sửa ngay (Khuyến nghị)`
> - Ghi chú thêm: OK.

---

### Vấn đề 10: [CRITICAL] Lỗi điều kiện đảo ngược trong `assertSupplierCostLogsUnallocated`

- **Hiện trạng**: `supplierOrderDebt.js:57` kiểm tra `if (status === UNPAID || remaining > 0) throw "Khoản công nợ NCC đã có biên lai tiền ra được gán"` → chặn nhầm cả những dòng công nợ **chưa từng gán biên lai nào**, làm lỗi luồng hủy đơn nhập, đổi NCC đơn chưa thanh toán, xóa đơn nháp, xóa NCC.
- **Phương án**: Sửa đúng điều kiện kiểm tra: chỉ throw khi `allocated > 0` (thực sự đã có bản ghi phân bổ biên lai).

> **💬 Chốt nghiệp vụ của Chủ shop:**
> - Xác nhận sửa: `[x] Đồng ý sửa ngay (Khuyến nghị)`
> - Ghi chú thêm: OK.

---

### Vấn đề 11: Tính khép kín của Sổ cái (`financial_account_ledger`) & Đối soát `daily_revenue_summary`

- **Hiện trạng**:
  1. `updateBankAccount` (`walletService.js`) cho phép sửa thẳng cột `balance` mà không ghi bút toán `adjustment` vào `financial_account_ledger` → số dư tài khoản lệch vĩnh viễn với sổ cái.
  2. `creditFinancialAccount` (`walletService.js`) bọc `INSERT ledger` trong `try/catch` bên trong PostgreSQL transaction → có thể làm abort transaction hoặc mất dòng ledger idempotency.
  3. `daily_revenue_summary` chỉ cộng dồn qua event in-memory (`eventBus`), không có cơ chế đối soát lại từ `order_list` / `purchase_orders` / `refund_credit_notes` (kể cả trong `finalizeDailySummaryTask.js`).
- **Phương án đề xuất**:
  - Sửa `updateBankAccount`: mọi lần chỉnh `balance` thủ công phải tự ghi 1 bút toán `adjustment` (`delta = newBalance - oldBalance`) trong cùng transaction.
  - Bỏ `try/catch` nuốt lỗi trong `creditFinancialAccount` (đồng nhất chuẩn ACID với `debitFinancialAccount`).
  - Bổ sung công cụ/job đối soát (reconcile) `daily_revenue_summary` theo ngày/tháng (so sánh số cộng dồn với dữ liệu gốc và báo lệch / cho phép rebuild an toàn khi cần).

> **💬 Chốt nghiệp vụ của Chủ shop:**
> - Xác nhận sửa: `[x] Đồng ý toàn bộ (Khuyến nghị)`
> - Ghi chú thêm: OK.

---

### Vấn đề 12: Các điểm lệch nhỏ nhưng ảnh hưởng vận hành & báo cáo

- **Danh sách**:
  1. **Múi giờ UTC vs UTC+7**: `dashboardService.js`, `receiptAllocationService.js`, `fixedCostService.js`, `installmentService.js` đang dùng `.toISOString().slice(0, 10)` (UTC) thay vì `getVietnamDateString()` → dễ lùi ngày/tháng lúc 00:00–06:59 sáng giờ VN.
  2. **Telegram `financeNotifier.js`**: đọc `breakEven.totalOffFlow` không tồn tại (luôn hiển thị `0`) và tính `currentBankBalance` không lọc `is_active = true`, không tính ví USDT (lệch với Finance Hub).
  3. **Hiển thị tiền hoàn đơn (`order_list.refund` & `orderQueryService.js`)**: `order_list.refund` không bao giờ được ghi khi hủy đơn; thống kê `refundedCustomerAmount` đang cộng `SUM(price)` (tổng giá trị đơn) thay vì số tiền thực hoàn.
  4. **Batch Payment**: `completeBatchPayment` chưa chặn đơn đã dùng Credit Note một phần (`credit_paid_amount > 0`); `batchPaymentService.js:599` dùng hằng số `ALLOCATION_CREATOR.ADMIN_MANUAL` (`undefined`).
  5. **Lọc NCC Mavryk không đồng nhất**: nơi lọc `id IN (1, 22)` + `'mavryk'`, nơi chỉ lọc `id = 1`, nơi (`financeHubService.js`) không lọc.
  6. **Binance USDT**: thiếu lock chống race condition khi sync song song; auto-match chưa check `credit_paid_amount > 0`; cần ghi chú rõ đơn vị VND trên `payment_receipt` vs USDT trên `financial_account_ledger`.

> **💬 Chốt nghiệp vụ của Chủ shop:**
> - Xác nhận sửa: `[x] Đồng ý sửa toàn bộ nhóm 12 (Khuyến nghị)`
> - Ghi chú thêm: OK.

---

## THỨ TỰ ƯU TIÊN TRIỂN KHAI (Chủ shop có thể đổi thứ tự)

1. **Đợt 1**: Vấn đề 9, 10 (Bug crash/chặn nhầm) + Vấn đề 1, 5 (Double-count slot cost & mất doanh thu Credit Note)
2. **Đợt 2**: Vấn đề 2, 3, 4 (Chuẩn hóa công thức Dashboard – Finance Hub – Balance Sheet – Telegram)
3. **Đợt 3**: Vấn đề 6, 7, 8 (Luồng OUT VPBank SHOP, Thanh toán NCC, Đồng bộ vòng đời đơn hàng)
4. **Đợt 4**: Vấn đề 11, 12 (Khép kín sổ cái, đối soát `daily_revenue_summary`, múi giờ & các lỗi nhỏ)

> **💬 Thứ tự bạn muốn làm trước:**
> - Triển khai lần lượt theo 4 đợt (Đợt 1 → Đợt 2 → Đợt 3 → Đợt 4).
