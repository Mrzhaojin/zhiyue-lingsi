#!/usr/bin/env bash
# 在服务器上执行：sudo bash deploy/release.sh
# 约定目录：/www/wwwroot/zhiyue/{src,releases,current,shared}
set -euo pipefail

APP_DIR="${APP_DIR:-/www/wwwroot/zhiyue}"
SRC_DIR="${SRC_DIR:-$APP_DIR/src}"
BRANCH="${BRANCH:-main}"
SERVICE="${SERVICE:-zhijian-bff}"
KEEP="${KEEP:-3}"
STAMP="$(date +%Y%m%d-%H%M%S)"
RELEASE="$APP_DIR/releases/$STAMP"
FRONTEND_ENV="$APP_DIR/shared/env/frontend.env"

echo "[release] $STAMP from $SRC_DIR ($BRANCH)"
mkdir -p "$APP_DIR/releases" "$APP_DIR/shared/logs" "$APP_DIR/shared/cache"

cd "$SRC_DIR"
git fetch --prune origin "$BRANCH"
git checkout "$BRANCH"
git reset --hard "origin/$BRANCH"

if [[ -f "$FRONTEND_ENV" ]]; then
  cp "$FRONTEND_ENV" .env.production.local
  trap 'rm -f .env.production.local' EXIT
  echo "[release] loaded frontend env"
else
  echo "[release] WARN: $FRONTEND_ENV 不存在，将使用本地模式构建"
fi

npm ci
npm run verify

mkdir -p "$RELEASE"
cp -r dist "$RELEASE/dist"
cp -r server "$RELEASE/server"
rm -rf "$RELEASE/server/.cache"
cp package.json package-lock.json "$RELEASE/"

cd "$RELEASE"
npm ci --omit=dev

ln -sfn "$RELEASE" "$APP_DIR/current"
systemctl restart "$SERVICE"

healthy=0
for _ in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:8787/healthz >/dev/null 2>&1; then healthy=1; break; fi
  sleep 1
done
if [[ "$healthy" != "1" ]]; then
  echo "[release] FAILED: BFF 健康检查失败，执行 rollback"
  bash "$SRC_DIR/deploy/rollback.sh" || true
  exit 1
fi

if [[ -n "${DOMAIN_URL:-}" ]]; then
  curl -fsS "$DOMAIN_URL/healthz" >/dev/null
  echo "[release] domain health ok: $DOMAIN_URL"
fi

# 只保留最近 KEEP 个 release，且不删除当前指向
current_target="$(readlink -f "$APP_DIR/current")"
mapfile -t old_releases < <(ls -1dt "$APP_DIR"/releases/*/ 2>/dev/null || true)
index=0
for dir in "${old_releases[@]}"; do
  index=$((index + 1))
  if [[ $index -le $KEEP ]]; then continue; fi
  target="$(readlink -f "$dir")"
  if [[ "$target" == "$current_target" ]]; then continue; fi
  echo "[release] prune $target"
  rm -rf "$target"
done

echo "[release] OK: $RELEASE"