#!/bin/bash

# Deploy trên server — bật BuildKit (cache apt trong Dockerfile; Chromium baked vào image backend).
# Rebuild có cache (nhanh). Buộc sạch: ./deploy.sh --no-cache
# Usage: ./deploy.sh | ./deploy.sh --no-cache

set -euo pipefail

export DOCKER_BUILDKIT=1
export COMPOSE_DOCKER_CLI_BUILD=1

if docker compose version >/dev/null 2>&1; then
  DC=(docker compose)
else
  DC=(docker-compose)
fi

NO_CACHE=""
if [ "${1:-}" = "--no-cache" ]; then
  NO_CACHE="--no-cache"
fi

echo "======================================"
echo "  Deploying Admin Order List"
echo "======================================"
echo ""

if ! git diff --ignore-submodules=all --quiet || ! git diff --cached --ignore-submodules=all --quiet; then
  echo "Refusing to deploy from a dirty worktree. Commit or stash server-side changes first."
  exit 1
fi

echo "[1/5] Pulling latest code from Git..."
if [ "${1:-}" = "--commit" ]; then
  [[ "${2:-}" =~ ^[0-9a-f]{40}$ ]]
  git fetch origin main
  git merge-base --is-ancestor "$2" FETCH_HEAD
  git merge --ff-only "$2"
  test "$(git rev-parse HEAD)" = "$2"
else
  git pull --ff-only origin main || git pull --ff-only origin master
fi
git submodule update --init --recursive

echo ""
if [ -n "$NO_CACHE" ]; then
  echo "[2/5] Rebuilding Docker images (--no-cache)..."
else
  echo "[2/5] Rebuilding Docker images (BuildKit + layer cache)..."
fi
"${DC[@]}" -f docker-compose.yml build $NO_CACHE
"${DC[@]}" -f docker-compose.yml up -d --wait --wait-timeout 120 postgres redis

echo ""
echo "[3/5] Running database migrations before application rollout..."
backup_dir="/var/backups/admin_orderlist/deploy-$(date -u +%Y%m%dT%H%M%SZ)"
umask 077
mkdir -p "$backup_dir"
git rev-parse HEAD > "$backup_dir/revision.txt"
docker inspect admin_orderlist-backend admin_orderlist-frontend > "$backup_dir/containers.json"
cp -p .env backend/.env.docker "$backup_dir/"
printf 'services:\n' > "$backup_dir/rollback.yml"
for service in backend frontend warehouse-browser; do
  container=$("${DC[@]}" -f docker-compose.yml ps -q "$service")
  test -n "$container"
  image=$(docker inspect --format '{{.Image}}' "$container")
  printf '  %s:\n    image: %s\n' "$service" "$image" >> "$backup_dir/rollback.yml"
done
maintenance_started=false
backup_ready=false
migration_started=false
application_rollout_started=false
rollback_deploy() {
  failure=$?
  trap - ERR
  set +e
  echo "Deployment failed. Backup: $backup_dir"
  if [ "$maintenance_started" = true ]; then
    "${DC[@]}" -f docker-compose.yml stop backend
    if [ "$application_rollout_started" = true ]; then
      echo "Application rollout began; refusing automatic database restore that could discard new writes. Backend remains stopped for recovery."
      exit "$failure"
    fi
    if [ "$migration_started" = true ] && [ "$backup_ready" = true ]; then
      # Restore while all application writers are stopped. Never use irreversible down migrations.
      docker exec -i admin_orderlist-postgres sh -ec \
        'case "$POSTGRES_DB" in ""|postgres|template0|template1) exit 1;; esac
         dropdb -U "$POSTGRES_USER" --force "$POSTGRES_DB"
         createdb -U "$POSTGRES_USER" -O "$POSTGRES_USER" -T template0 "$POSTGRES_DB"
         exec pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges --single-transaction --exit-on-error' \
        < "$backup_dir/database.dump"
      if [ "$?" != 0 ]; then
        echo "Database restore failed; backend remains stopped. Manual recovery required."
        exit "$failure"
      fi
    fi
    "${DC[@]}" -f docker-compose.yml -f "$backup_dir/rollback.yml" up -d --no-build --wait --wait-timeout 120 backend frontend warehouse-browser
  fi
  exit "$failure"
}
trap rollback_deploy ERR
# Build completes while the old app serves traffic; pause writers only for backup/migration.
maintenance_started=true
"${DC[@]}" -f docker-compose.yml stop backend warehouse-browser
docker exec admin_orderlist-postgres sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-privileges' > "$backup_dir/database.dump"
docker exec -i admin_orderlist-postgres pg_restore --list < "$backup_dir/database.dump" > "$backup_dir/database-list.txt"
backup_ready=true
profiles=$(docker volume inspect --format '{{.Mountpoint}}' admin_orderlist_warehouse_browser_profiles)
tar -czf "$backup_dir/browser-profiles.tar.gz" -C "$profiles" .
"${DC[@]}" -f docker-compose.yml run --rm --no-deps -e BACKGROUND_SERVICES_ENABLED=false \
  -v "$backup_dir:/deploy-backup" backend node scripts/deployDataCheck.js before /deploy-backup/data-before.json
echo "Verified database backup: $backup_dir"
migration_started=true
"${DC[@]}" -f docker-compose.yml run --rm --no-deps backend npx knex migrate:latest
"${DC[@]}" -f docker-compose.yml run --rm --no-deps -e BACKGROUND_SERVICES_ENABLED=false \
  -v "$backup_dir:/deploy-backup" backend node scripts/deployDataCheck.js after /deploy-backup/data-before.json

if command -v nginx >/dev/null 2>&1 || [ -x /usr/sbin/nginx ]; then
  echo ""
  echo "Validating and reloading Host Nginx..."
  (sudo nginx -t && sudo nginx -s reload) 2>/dev/null && echo "Host Nginx reloaded successfully." || echo "Notice: Host Nginx reload skipped or failed."
fi

echo ""
echo "[4/5] Starting updated application containers without tearing down healthy services..."
application_rollout_started=true
"${DC[@]}" -f docker-compose.yml up -d --wait --wait-timeout 120 --remove-orphans

echo ""
echo "[5/5] Checking container status..."
"${DC[@]}" ps
curl --fail --silent --show-error --retry 5 --retry-all-errors --max-time 10 \
  https://admin.mavrykpremium.com/api/health
trap - ERR
echo ""

echo ""
echo "======================================"
echo "  Deployment completed!"
echo "======================================"
echo ""
echo "Logs: ${DC[*]} logs -f"
