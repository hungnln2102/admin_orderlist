
## S?a l?i d?i NCC sau khi t?t toán công n?
- Nguyên nhân: guard d?i NCC ch? c?n th?y biên lai dã gán là ch?n, không xét log dã PAID/CANCELED và s? du th?c t?.
- Thay d?i: tính t?ng allocation theo t?ng log; cho phép ti?p t?c khi log dã PAID/CANCELED và remaining <= 0; v?n ch?n UNPAID ho?c còn du.
- Ki?m th?: `node --test backend/tests/unit/supplierOrderDebt.test.js` — 2/2 d?t.
- Ghi chú: repo không có `scripts/scan_text_errors.py`, nên không th? ch?y script quét text theo quy u?c.
- B? sung s?a d?i: tr?ng thái `RENEW_REQUIRED` d?i NCC ch? c?p nh?t don, gi? nguyên toàn b? log công n? cu; tr?ng thái `PAID` ti?p t?c tính di?u ch?nh theo s? ngày còn l?i.
- S?a lu?ng l?y tài kho?n Adobe: key ACTIVATED c?a don PAID/RENEW_REQUIRED chua có slot nay du?c d?nh tuy?n vào package_warehouse d? `activateKeyWithTransaction` t? c?p slot lúc khách tra c?u; UNPAID v?n b? ch?n.
- Ki?m th?: `node --check backend/src/domains/system/services/portalSlotRoutingService.js`; unit activation/debt 7/7 d?t.
- Chu?n hóa t?o key: ch? don có NCC du?c nh?n di?n là Mavryk m?i di qua lu?ng t? t?o activation key; NCC ngoài Mavryk gi? lu?ng don thu?ng.
- Ki?m tra: `node --check backend/src/domains/orders/services/orderService.js` d?t. Tab rule cu chua ?n vì v?n còn API/UI legacy dang s? d?ng, tránh làm m?t c?u hình l?ch s?.
