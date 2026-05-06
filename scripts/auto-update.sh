#!/bin/bash
# scripts/auto-update.sh
# Запускается на Mac Mini раз в час через launchd
# (см. docs/HANDOFF-MAC-MINI.md §14.2).
#
# Тянет main, если есть свежие коммиты — переустанавливает npm-зависимости
# при изменении package.json и подсказывает перезапустить bootstrap при
# изменении setup-mac-mini.sh.
set -e

cd "$(dirname "$0")/.."

git fetch origin main --quiet || {
  echo "[$(date)] git fetch failed — пропускаю update"
  exit 0
}

LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse origin/main)

if [ "$LOCAL" = "$REMOTE" ]; then
  exit 0
fi

CHANGED=$(git diff "$LOCAL" "$REMOTE" --name-only)
echo "[$(date)] обновления найдены, делаю pull…"

if ! git pull --ff-only origin main; then
  echo "[$(date)] git pull --ff-only failed (локальная дивергенция?) — нужен ручной разбор"
  exit 1
fi

if echo "$CHANGED" | grep -qE "^(package\.json|package-lock\.json)$"; then
  echo "[$(date)] package.json изменился — npm install…"
  npm install
fi

if echo "$CHANGED" | grep -q "scripts/setup-mac-mini.sh"; then
  echo "[$(date)] setup-mac-mini.sh изменился — рекомендуется руками перезапустить ./scripts/setup-mac-mini.sh"
fi

if echo "$CHANGED" | grep -qE "^scripts/.*\.plist$"; then
  echo "[$(date)] launchd .plist изменились — reload агентов…"
  launchctl unload ~/Library/LaunchAgents/com.connect2kehilla.*.plist 2>/dev/null || true
  launchctl load ~/Library/LaunchAgents/com.connect2kehilla.*.plist
fi

echo "[$(date)] update done: $LOCAL → $REMOTE"
