# Daily Review — 2027-01-01

## 1. Nâng cấp đồng bộ CI/CD và Docker sang Node 24 LTS

- **Phạm vi thực hiện:**
  - `.github/workflows/admin-deploy.yml`: nâng `actions/checkout@v4` → `actions/checkout@v5`, `actions/setup-node@v4` → `actions/setup-node@v5`, `node-version: 22` → `node-version: 24`.
  - `backend/Dockerfile`: nâng `node:22-bookworm-slim` → `node:24-bookworm-slim` (giữ nguyên Debian Bookworm tương thích `bookworm-pgdg` / `postgresql-client-16`).
  - `frontend/Dockerfile`: nâng cả 2 stage `deps` và `build` từ `node:20-alpine` → `node:24-alpine` (giữ nguyên runtime `nginx:1.27-alpine`).
  - `docker-compose.yml`: cập nhật comment service backend từ `Node.js 20` → `Node.js 24`.
- **Kết quả kiểm chứng thực tế (Node `v24.11.0` / npm `11.11.0`):**
  - `backend`: `npm test` đạt **303/303 pass** (0 fail); `node --check` trên toàn bộ **417/417** file `backend/src/**/*.js` không lỗi.
  - `frontend`: `npm run build` (`tsc && vite build`) thành công (1968 modules, 7.79s, 0 lỗi).
  - `tools/warehouse-browser`: `npm test` đạt **11/11 pass**.
- **Phần chưa xác minh cục bộ:**
  - `docker compose -f docker-compose.yml build backend frontend` chưa chạy được do Docker Desktop/daemon trên máy local đang tắt (`DOCKER_EXIT=1`); sẽ được xác minh khi chạy CI/CD hoặc bật Docker.
  - Integration tests với PostgreSQL (`npm run test:integration`) chưa chạy cục bộ; sẽ chạy tự động trong job `validate` trên GitHub Actions.
