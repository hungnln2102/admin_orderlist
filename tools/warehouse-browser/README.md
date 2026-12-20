# Warehouse Chrome service

Chrome Stable runs independently for manual login to every configured Warehouse service. Each Warehouse account owns
`/profiles/account_<id>`; services of that account share it. The volume contains
sensitive session data and must not be committed or exposed as downloads.

The existing Warehouse login button opens the authenticated same-origin noVNC viewer.
Closing Chrome leaves the service running and changes the account state to `closed`.
Opening the button again reuses the profile. Browser state does not modify the manual
slot authentication switch. Every service opens its saved catalog login URL; missing/invalid URLs
are reported instead of falling back to another page or the Windows helper.
Opening another service for an already running account opens a tab in the same Chrome profile.
Public HTTP/HTTPS destinations on ports 80/443 are supported. An outbound proxy rejects
private/local addresses for navigation and redirects and connects directly to the validated DNS result.

## Deployment

Set `WAREHOUSE_BROWSER_TOKEN` (at least 32 random characters) in the deployment Compose
environment; the same token is injected into backend and sidecar. No host port, Docker
socket, VNC port or CDP port is exposed by production Compose. Defaults to one active
Chrome session on the current VPS. `MAX_BROWSER_SESSIONS` can raise the cap after measuring RAM.

Use `docker compose -f docker-compose.yml` on production to avoid the development override.
Apply only `20261220000001_create_google_one_storage_snapshots.js` when preparing the cron.
Back up the Compose environment, profile volume and current backend/frontend images first.
The host reverse proxy must forward WebSocket upgrades for
`/api/warehouse/browser-viewer/` to backend. Backend checks session, admin role, Origin
and account existence; active viewer sockets recheck the session every 30 seconds.

## Independent storage cron

`GOOGLE_ONE_STORAGE_CRON_ENABLED=true` enables the separate schedule;
`GOOGLE_ONE_STORAGE_CRON` defaults to `0 */6 * * *` in UTC+7. It does not run at login,
at Chrome close or at backend startup. An interactive profile is skipped with
`profile_busy`; a never logged-in profile returns `login_required`.

The cron serializes checks, verifies the Google account email, expands the Family
toggle only when collapsed, and reads the scoped member list. This is **shared Family
storage**, not a complete breakdown of each member's personal Google storage.
Localized values are converted as decimal Google units; displayed totals can be rounded.

Read last snapshot with authenticated admin API
`GET /api/warehouse/accounts/:id/google-one-storage`. A failure updates its status and
attempt time without overwriting last success data/time. No storage UI is added to Warehouse.

## Recovery

Disable the storage cron first, close interactive sessions gracefully, then roll back
backend/frontend images and Compose if needed. Keep the profile volume. Do not run two
Chrome processes against one profile. Never delete a live Chrome profile lock.
Google may request manual verification after a restart or network/environment change.

## Local validation

Build with `docker build -t mavryk-warehouse-browser:local tools/warehouse-browser`.
`compose.local.yaml` exposes control only on host loopback for development. Generate a
separate development token and configure the local backend URL/token accordingly.
Start locally with `docker compose --env-file backend/.env.local -p warehouse-browser-local -f tools/warehouse-browser/compose.local.yaml up -d`.
Keep the project name stable to reuse the existing `warehouse-browser-local_profiles` volume.
Run reader tests inside the Playwright image, and backend tests with
`node --test tests/unit/warehouseBrowser.test.js`.
