#!/usr/bin/env bash
# scripts/setup-mac-mini.sh
# One-shot bootstrap for connect2kehilla scraper host on Mac Mini.
# See docs/HANDOFF-MAC-MINI.md §13 for full documentation.
#
# Usage:
#   curl -O https://raw.githubusercontent.com/<owner>/connect2kehilla/main/scripts/setup-mac-mini.sh
#   chmod +x setup-mac-mini.sh
#   ./setup-mac-mini.sh
#
# Will prompt for sudo password for system-level settings (pmset, timezone, newsyslog).

set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/REPLACE_WITH_OWNER/connect2kehilla.git}"
INSTALL_DIR="$HOME/Documents/connect2kehilla"
LOG_DIR="$INSTALL_DIR/logs"
ENV_FILE="$HOME/.connect2kehilla.env"
LAUNCHD_DIR="$HOME/Library/LaunchAgents"

color()   { printf "\033[1;36m%s\033[0m\n" "$*"; }
success() { printf "\033[1;32m✓ %s\033[0m\n" "$*"; }
warn()    { printf "\033[1;33m⚠ %s\033[0m\n" "$*"; }
fail()    { printf "\033[1;31m✗ %s\033[0m\n" "$*" >&2; exit 1; }

# ────────────────────────────────────────────────────────────────────────
# Step 1 — system requirements
# ────────────────────────────────────────────────────────────────────────
color "[1/10] Проверка системных требований…"

[ "$(uname)" = "Darwin" ] || fail "Этот скрипт только для macOS."

if ! command -v brew >/dev/null; then
  color "  Устанавливаю Homebrew…"
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
fi
success "Homebrew: $(brew --version | head -1)"

# Node 18+
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 18 ]; then
  color "  Устанавливаю Node 20…"
  brew install node@20
  brew link --overwrite node@20
fi
success "Node: $(node -v)"

# Python 3.11+ (для GH Actions скриптов)
if ! command -v python3 >/dev/null; then
  color "  Устанавливаю Python 3.11…"
  brew install python@3.11
fi
success "Python: $(python3 --version)"

# coreutils для timeout (см. ТЗ §12.7)
if ! command -v gtimeout >/dev/null; then
  brew install coreutils
fi
success "coreutils установлены"

# git
command -v git >/dev/null || brew install git
success "git: $(git --version)"

# ────────────────────────────────────────────────────────────────────────
# Step 2 — clone repo
# ────────────────────────────────────────────────────────────────────────
color "[2/10] Клонирование репозитория…"

if [ -d "$INSTALL_DIR/.git" ]; then
  warn "Репо уже существует в $INSTALL_DIR — пробую git pull"
  if ! (cd "$INSTALL_DIR" && git pull --ff-only origin main); then
    warn "git pull не прошёл — продолжаю с текущей рабочей копией. Проверьте .git/worktree вручную."
  fi
else
  if [ -d "$INSTALL_DIR" ] && [ -f "$INSTALL_DIR/package.json" ]; then
    warn "$INSTALL_DIR уже существует и похож на рабочую копию без нормального .git — использую как есть"
  else
    if [ -d "$INSTALL_DIR" ]; then
      fail "$INSTALL_DIR существует, но не похож на connect2kehilla repo. Удалите/переименуйте вручную."
    fi
    if [[ "$REPO_URL" == *REPLACE_WITH_OWNER* ]]; then
      fail "Укажите настоящий REPO_URL, например: REPO_URL=https://github.com/<owner>/connect2kehilla.git ./scripts/setup-mac-mini.sh"
    fi
    git clone "$REPO_URL" "$INSTALL_DIR"
  fi
fi
success "Рабочая копия в $INSTALL_DIR"

cd "$INSTALL_DIR"

# ────────────────────────────────────────────────────────────────────────
# Step 3 — npm install
# ────────────────────────────────────────────────────────────────────────
color "[3/10] npm install (~2 мин)…"
npm install
success "npm-зависимости установлены"

color "  Установка Chromium для Puppeteer…"
npx puppeteer browsers install chrome
success "Chromium установлен"

# ────────────────────────────────────────────────────────────────────────
# Step 4 — Python deps (для scrape-store-specials.py / import-torah-times.py)
# ────────────────────────────────────────────────────────────────────────
color "[4/10] Python-зависимости…"
pip3 install --quiet --upgrade beautifulsoup4 anthropic requests
success "Python deps установлены"

# ────────────────────────────────────────────────────────────────────────
# Step 5 — env file
# ────────────────────────────────────────────────────────────────────────
color "[5/10] Создание $ENV_FILE…"

if [ ! -f "$ENV_FILE" ]; then
  cat > "$ENV_FILE" <<'EOF'
# connect2kehilla — Mac Mini scraper host env
# Заполнить РЕАЛЬНЫМИ значениями из Vercel project settings → Environment Variables

# Auth для записи в production API
CRON_SECRET=
SCRAPER_SECRET=
API_URL=https://www.connect2kehilla.com

# Прямой доступ в БД (для sync-all-certs.ts)
DATABASE_URL=

# Claude Vision (для PDF-флаеров)
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-sonnet-4-5

# Алертинг (для health-check.ts)
ADMIN_PHONE=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_PHONE_NUMBER=
REPORT_EMAIL=contact@connect2kehilla.com
RESEND_API_KEY=

# Telegram (опционально)
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
EOF
  chmod 600 "$ENV_FILE"
  warn "Создан пустой $ENV_FILE — заполнить ВРУЧНУЮ перед запуском джоб!"
else
  success "$ENV_FILE уже существует — пропускаю"
fi

# ────────────────────────────────────────────────────────────────────────
# Step 6 — system: pmset / timezone (см. ТЗ §12.1, §12.3)
# ────────────────────────────────────────────────────────────────────────
color "[6/10] Системные настройки (потребуется sudo)…"

sudo pmset -a sleep 0 disksleep 0 powernap 0 womp 1 autorestart 1 panicrestart 15
success "pmset: запрет сна + автоперезагрузка"

sudo systemsetup -settimezone America/New_York
sudo systemsetup -setusingnetworktime on
success "Часовой пояс: America/New_York"

# ────────────────────────────────────────────────────────────────────────
# Step 7 — log dir + rotation (см. ТЗ §12.6)
# ────────────────────────────────────────────────────────────────────────
color "[7/10] Папка логов + ротация…"

mkdir -p "$LOG_DIR"
success "Папка логов: $LOG_DIR"

NEWSYSLOG_CONF="/etc/newsyslog.d/connect2kehilla.conf"
if [ ! -f "$NEWSYSLOG_CONF" ]; then
  sudo tee "$NEWSYSLOG_CONF" >/dev/null <<EOF
# connect2kehilla log rotation: max 10MB, keep 7 archives, gzip
$LOG_DIR/*.log    $USER:staff    644    7    10240    *    GJN
EOF
  success "newsyslog конфиг создан"
else
  success "newsyslog конфиг уже есть"
fi

# ────────────────────────────────────────────────────────────────────────
# Step 8 — generate launchd .plist files (см. ТЗ §5, §7)
# ────────────────────────────────────────────────────────────────────────
color "[8/10] Генерация launchd .plist…"

mkdir -p "$LAUNCHD_DIR"
NPX_PATH="$(command -v npx)"
PYTHON_PATH="$(command -v python3)"

# Helper: создаёт .plist, который запускает скрипт через timeout (gtimeout)
make_plist_ts() {
  local name="$1" hour="$2" minute="$3" weekday="$4" script="$5"
  local plist="$LAUNCHD_DIR/com.connect2kehilla.${name}.plist"
  local schedule_xml=""

  if [ -n "$weekday" ]; then
    schedule_xml="<key>Weekday</key><integer>$weekday</integer>"
  fi

  cat > "$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.connect2kehilla.${name}</string>
    <key>ProgramArguments</key>
    <array>
        <string>/bin/bash</string>
        <string>-c</string>
        <string>source $ENV_FILE && cd $INSTALL_DIR && gtimeout 1800 $NPX_PATH tsx $script</string>
    </array>
    <key>StartCalendarInterval</key>
    <dict>
        <key>Hour</key><integer>$hour</integer>
        <key>Minute</key><integer>$minute</integer>
        $schedule_xml
    </dict>
    <key>WorkingDirectory</key>
    <string>$INSTALL_DIR</string>
    <key>StandardOutPath</key>
    <string>$LOG_DIR/${name}.log</string>
    <key>StandardErrorPath</key>
    <string>$LOG_DIR/${name}.err.log</string>
    <key>ExitTimeOut</key>
    <integer>1800</integer>
    <key>RunAtLoad</key>
    <false/>
</dict>
</plist>
EOF
  success "  $name → $hour:$(printf %02d $minute) (Weekday=$weekday)"
}

# Аналогично для python-скриптов
make_plist_py() {
  local name="$1" hour="$2" minute="$3" weekday="$4" script="$5"
  local plist="$LAUNCHD_DIR/com.connect2kehilla.${name}.plist"
  local schedule_xml=""

  if [ -n "$weekday" ]; then
    schedule_xml="<key>Weekday</key><integer>$weekday</integer>"
  fi

  cat > "$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.connect2kehilla.${name}</string>
    <key>ProgramArguments</key>
    <array>
        <string>/bin/bash</string>
        <string>-c</string>
        <string>source $ENV_FILE && cd $INSTALL_DIR && gtimeout 1800 $PYTHON_PATH $script</string>
    </array>
    <key>StartCalendarInterval</key>
    <dict>
        <key>Hour</key><integer>$hour</integer>
        <key>Minute</key><integer>$minute</integer>
        $schedule_xml
    </dict>
    <key>WorkingDirectory</key>
    <string>$INSTALL_DIR</string>
    <key>StandardOutPath</key>
    <string>$LOG_DIR/${name}.log</string>
    <key>StandardErrorPath</key>
    <string>$LOG_DIR/${name}.err.log</string>
    <key>ExitTimeOut</key>
    <integer>1800</integer>
</dict>
</plist>
EOF
  success "  $name → $hour:$(printf %02d $minute) (Weekday=$weekday)"
}

# Расписание из ТЗ §5
make_plist_ts "daily-scrape"     8  0 ""  "scripts/daily-scrape.ts"
make_plist_ts "sync-all-certs"   6  0 "0" "scripts/sync-all-certs.ts"
make_plist_py "scrape-localexpress-sun" 21 0 "0" "scripts/scrape-store-specials.py"
make_plist_py "scrape-localexpress-wed" 9 30 "3" "scripts/scrape-store-specials.py"
# Bingo Wednesday 9:00 — запускать только когда scripts/scrape-bingo-week.ts будет готов
# (см. ТЗ §2.3 — пока скрипт не существует)

# Health check — каждый час в :00 (см. ТЗ §15.3)
# Skip until scripts/health-check.ts is implemented (см. ТЗ §3 — TODO).
if [ -f "$INSTALL_DIR/scripts/health-check.ts" ]; then
  HEALTH_PLIST="$LAUNCHD_DIR/com.connect2kehilla.health-check.plist"
  cat > "$HEALTH_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.connect2kehilla.health-check</string>
    <key>ProgramArguments</key>
    <array>
        <string>/bin/bash</string>
        <string>-c</string>
        <string>source $ENV_FILE && cd $INSTALL_DIR && gtimeout 300 $NPX_PATH tsx scripts/health-check.ts</string>
    </array>
    <key>StartCalendarInterval</key>
    <dict>
        <key>Minute</key><integer>0</integer>
    </dict>
    <key>WorkingDirectory</key>
    <string>$INSTALL_DIR</string>
    <key>StandardOutPath</key>
    <string>$LOG_DIR/health-check.log</string>
    <key>StandardErrorPath</key>
    <string>$LOG_DIR/health-check.err.log</string>
</dict>
</plist>
EOF
  success "  health-check → каждый час в :00"
else
  warn "  health-check.ts ещё не написан — пропускаю plist (см. ТЗ §3 TODO)"
fi

# Auto-update — каждый час в :30 (см. ТЗ §14.2)
UPDATE_PLIST="$LAUNCHD_DIR/com.connect2kehilla.auto-update.plist"
cat > "$UPDATE_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.connect2kehilla.auto-update</string>
    <key>ProgramArguments</key>
    <array>
        <string>/bin/bash</string>
        <string>$INSTALL_DIR/scripts/auto-update.sh</string>
    </array>
    <key>StartCalendarInterval</key>
    <dict>
        <key>Minute</key><integer>30</integer>
    </dict>
    <key>WorkingDirectory</key>
    <string>$INSTALL_DIR</string>
    <key>StandardOutPath</key>
    <string>$LOG_DIR/auto-update.log</string>
    <key>StandardErrorPath</key>
    <string>$LOG_DIR/auto-update.err.log</string>
</dict>
</plist>
EOF
success "  auto-update → каждый час в :30"

# auto-update.sh лежит в репо: scripts/auto-update.sh (см. ТЗ §14.2).
# Если файла нет (например, ещё не закоммичен в main) — создаём inline-фоллбек.
AUTO_UPDATE_SH="$INSTALL_DIR/scripts/auto-update.sh"
if [ ! -f "$AUTO_UPDATE_SH" ]; then
  warn "$AUTO_UPDATE_SH отсутствует в репо — создаю inline-фоллбек"
  cat > "$AUTO_UPDATE_SH" <<'EOF'
#!/bin/bash
# Auto-pull from main + reinstall on package.json change (inline fallback).
# See docs/HANDOFF-MAC-MINI.md §14.2
set -e
cd "$(dirname "$0")/.."
git fetch origin main --quiet || exit 0
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse origin/main)
[ "$LOCAL" = "$REMOTE" ] && exit 0
CHANGED=$(git diff "$LOCAL" "$REMOTE" --name-only)
git pull --ff-only origin main || exit 1
if echo "$CHANGED" | grep -qE "^(package\.json|package-lock\.json)$"; then
  echo "[$(date)] package.json changed — npm install…"
  npm install
fi
if echo "$CHANGED" | grep -qE "^scripts/.*\.plist$"; then
  launchctl unload ~/Library/LaunchAgents/com.connect2kehilla.*.plist 2>/dev/null || true
  launchctl load ~/Library/LaunchAgents/com.connect2kehilla.*.plist
fi
EOF
fi
chmod +x "$AUTO_UPDATE_SH"

# ────────────────────────────────────────────────────────────────────────
# Step 9 — load launchd
# ────────────────────────────────────────────────────────────────────────
color "[9/10] Загрузка launchd-агентов…"

for plist in "$LAUNCHD_DIR"/com.connect2kehilla.*.plist; do
  launchctl unload "$plist" 2>/dev/null || true
  launchctl load "$plist"
done

LOADED=$(launchctl list | grep -c "com.connect2kehilla" || true)
success "Загружено агентов: $LOADED"

# ────────────────────────────────────────────────────────────────────────
# Step 10 — финальный чеклист
# ────────────────────────────────────────────────────────────────────────
color "[10/10] Готово!"

cat <<EOF

═══════════════════════════════════════════════════════════════════════
✓ Установка завершена.

ОСТАЛОСЬ СДЕЛАТЬ ВРУЧНУЮ:

1. Заполнить секреты в $ENV_FILE
   (хотя бы CRON_SECRET, DATABASE_URL, ANTHROPIC_API_KEY)

2. После заполнения — перезагрузить агенты:
   launchctl unload ~/Library/LaunchAgents/com.connect2kehilla.*.plist
   launchctl load ~/Library/LaunchAgents/com.connect2kehilla.*.plist

3. Включить автологин (System Settings → Users & Groups)
   — иначе после ребута launchd не запустится

4. Включить SSH (System Settings → General → Sharing → Remote Login)

5. Прогнать каждый скрипт ВРУЧНУЮ для проверки:
   cd $INSTALL_DIR
   source $ENV_FILE
   npx tsx scripts/daily-scrape.ts

6. Проверить расписание launchd:
   launchctl list | grep connect2kehilla

7. Через сутки — посмотреть логи:
   tail -100 $LOG_DIR/daily-scrape.log

Документация: $INSTALL_DIR/docs/HANDOFF-MAC-MINI.md
═══════════════════════════════════════════════════════════════════════
EOF
