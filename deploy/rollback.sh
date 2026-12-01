#!/usr/bin/env bash
# 回滚到上一个 release：sudo bash deploy/rollback.sh
set -euo pipefail

APP_DIR="${APP_DIR:-/www/wwwroot/zhiyue}"
SERVICE="${SERVICE:-zhijian-bff}"

current_target="$(readlink -f "$APP_DIR/current")"
previous=""
for dir in $(ls -1dt "$APP_DIR"/releases/*/ 2>/dev/null || true); do
  target="$(readlink -f "$dir")"
  if [[ "$target" != "$current_target" ]]; then
    previous="$target"
    break
  fi
done

if [[ -z "$previous" ]]; then
  echo "[rollback] 没有可用的上一个 release"
  exit 1
fi

echo "[rollback] $current_target -> $previous"
ln -sfn "$previous" "$APP_DIR/current"
systemctl restart "$SERVICE"

healthy=0
for _ in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:8787/healthz >/dev/null 2>&1; then healthy=1; break; fi
  sleep 1
done
if [[ "$healthy" != "1" ]]; then
  echo "[rollback] 回滚后健康检查仍失败，请检查 journalctl -u $SERVICE"
  exit 1
fi

echo "[rollback] OK: $previous"