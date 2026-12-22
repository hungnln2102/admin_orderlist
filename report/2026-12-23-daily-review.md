
## S?a l?i t?o package khi thêm tài kho?n kho
- Nguyên nhân: sau khi t?o slot, nhánh t?o package truy v?n l?i danh sách slot theo account/name/tag và có th? tr? 0 ho?c nhi?u dòng.
- Thay d?i: gi? ID slot v?a t?o ho?c tái s? d?ng, dùng tr?c ti?p ID dó làm `package_product.account_slot_id`; ch? fallback truy v?n khi có tài kho?n liên k?t.
- Ki?m th?: `node --check backend/src/domains/warehouse/services/warehouseService.js` d?t; `git diff --check` d?t.
