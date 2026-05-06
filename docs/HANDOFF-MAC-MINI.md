# ТЗ: миграция автоматизации на Mac Mini

**Проект:** connect2kehilla (kosher-каталог Бруклин/Лейквуд, SMS + веб)
**Дата:** 2026-04-30
**Цель:** перенести всю автоматизацию (скрейпинг, синхронизацию сертификатов, ручные процессы) с рабочего ноутбука пользователя на отдельный Mac Mini, чтобы разгрузить основную машину и обеспечить непрерывную работу 24/7.

---

## 0. Контекст

Сейчас автоматизация раскидана по трём местам:
- **Vercel Cron** (5 джоб) — лёгкая ежедневная работа на серверах Vercel
- **GitHub Actions** (2 workflow) — тяжёлый скрейпинг с Chromium/Claude Vision
- **Локально на ноутбуке вручную** — `daily-scrape.ts`, `sync-all-certs.ts`, `seed-bingo-week.ts` (Bingo PDF загружается руками)

После миграции:
- Vercel Cron **остаётся как есть** (лёгкие задачи, без скрейпинга)
- GitHub Actions **отключаются** (заменяются Mac Mini)
- Mac Mini берёт на себя весь скрейпинг + сертификаты + Bingo

---

## 1. Что НЕ трогать (остаётся на Vercel Cron)

Конфиг: [`vercel.json`](../vercel.json). Эти джобы **должны продолжать работать на Vercel** — они лёгкие и не требуют браузера.

| Endpoint | Cron | Что делает |
|---|---|---|
| `/api/sms` | `*/4 11-23,0-1 * * *` | Twilio webhook, входящие SMS |
| `/api/cron/specials` | `0 7 * * *` (2 AM EST) | Pre-fetch MCG-API магазинов в `StoreSpecial` |
| `/api/cron/expire-listings` | `0 0 * * *` (7 PM EST) | Деактивация просроченных листингов |
| `/api/cron/report` | `0 1 * * *` (8 PM EST) | Ежедневный отчёт по email (Resend) |
| `/api/cron/update-stats` | `0 0 * * 0` (Вс 7 PM EST) | Обновление `SystemCache.business_count` |

**Важно:** Vercel-cron `/api/cron/specials` дублирует часть работы Mac Mini (MCG-стора). Это OK — оба идемпотентны (upsert по storeId+name). Можно оставить для подстраховки.

---

## 2. Что мигрируется на Mac Mini

### 2.1. `daily-scrape.ts` — основной ежедневный скрейпер

**Файл:** [`scripts/daily-scrape.ts`](../scripts/daily-scrape.ts) (602 строки)
**Запуск:** `npx tsx scripts/daily-scrape.ts`
**Расписание:** ежедневно **08:00 EST** (через launchd / cron на Mac Mini)
**Что покрывает:**

| Тип | Магазины | Метод |
|---|---|---|
| MCG API (6) | KosherTown, Empire, Kosher Family, Rosemary, Mountain Fruit, Breadberry | POST на `{apiBase}/AjaxFilter/JsonProductsList`, парс JSON |
| watsonsale.com PDF (4) | Moisha's, Goldberg's, KRM, Circus Fruits | Puppeteer + `pdf-parse` |
| Browser scrape (1) | Kahan's Superette | Puppeteer + custom HTML parser |

**Анти-детект:** `puppeteer-extra` + `puppeteer-extra-plugin-stealth`, кастомный User-Agent (`Mozilla/5.0 (compatible; C2K-Scraper/1.0)`), таймаут 20s на магазин.

**Куда пишет:** POST на `${API_URL}/api/admin/upsert-specials` с Bearer-токеном `${CRON_SECRET}`. Сервер делает minimal-diff sync: обновляет только изменённые цены, сохраняет `scrapedAt` для неизменных позиций, удаляет позиции, которых больше нет.

**Required env:**
- `CRON_SECRET` — Bearer-токен (= `SCRAPER_SECRET`, тот же из Vercel)
- `API_URL` — по умолчанию `https://www.connect2kehilla.com`

**Зависимости:** Node 18+, `puppeteer`, `puppeteer-extra`, `puppeteer-extra-plugin-stealth`, `pdf-parse`. Chromium ставится через `npx puppeteer browsers install chrome`.

**Failure handling:** `try/catch` на каждый магазин — провал одного не валит остальные. Логи в stdout (перенаправить в файл, см. §6).

---

### 2.2. `sync-all-certs.ts` — синхронизация хашгахи

**Файл:** [`scripts/sync-all-certs.ts`](../scripts/sync-all-certs.ts)
**Запуск:** `npx tsx scripts/sync-all-certs.ts`
**Расписание:** еженедельно **Воскресенье 06:00 EST**

Запускает 6 импортёров последовательно:
1. `import-cert-vaad-queens.ts` — Vaad of Queens
2. `import-cert-vaad-5tfr.ts` — Vaad of Five Towns / Far Rockaway
3. `import-cert-ou.ts` — OU Kosher
4. `import-cert-star-k.ts` — Star-K
5. `import-cert-ok.ts` — OK Kosher
6. `import-cert-beis-din-ch.ts` — Beis Din of Crown Heights

Каждый импортёр:
- Тянет публичный список сертифицированных бизнесов с сайта/API агентства
- Fuzzy-match по name+address с записями в Prisma `Business`
- Тегирует найденное (`Business.categories[] += 'cert:ou'` и т.д.)
- Идемпотентен — отзывает тег у бизнесов, выпавших из списка

**Required env:** Prisma `DATABASE_URL` (Neon Postgres connection string)

**Failure handling:** Если падает один импортёр, скрипт продолжает остальные и выходит с кодом 1, чтобы launchd залогировал ошибку.

---

### 2.3. Bingo Wholesale — НОВАЯ автоматизация (сейчас вручную)

**Текущий процесс:** [`scripts/seed-bingo-week.ts`](../scripts/seed-bingo-week.ts) — пользователь руками каждую среду:
1. Заходит на `https://www.bingowholesale.com/weekly-specials`
2. Открывает DevTools → Network
3. Хватает URL свежего PDF из запроса `/mesamchelev`
4. Скачивает PDF, читает позиции глазами
5. Обновляет `VALID_FROM`, `VALID_TO`, массив `SPECIALS[]` в скрипте
6. Запускает `npx tsx scripts/seed-bingo-week.ts`

**Целевая автоматизация на Mac Mini:**
- Ежесредно в **09:00 EST** запускать новый скрипт `scripts/scrape-bingo-week.ts` (нужно создать), который:
  1. Через Puppeteer + Stealth заходит на `https://www.bingowholesale.com/weekly-specials`
  2. Перехватывает сетевой запрос на `*.pdf` от Wix Documents
  3. Скачивает PDF
  4. Прогоняет через Claude Vision (`claude-sonnet-4-5`) с промптом, аналогичным `scripts/import-torah-times.py`, чтобы извлечь `{name, price, oldPrice, category}`
  5. Парсит даты `VALID_FROM` / `VALID_TO` из текста PDF
  6. POST на `/api/admin/upsert-specials` для всех 4 локаций: `bingo_bp`, `bingo_lw`, `bingo_msy`, `bingo_inwood` (один и тот же набор позиций — флаер общий)

**Required env:** `CRON_SECRET`, `API_URL`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` (default `claude-sonnet-4-5`)

**Стоимость:** ~$0.50/запуск (PDF обычно 10–15 страниц)

---

### 2.4. Перенос GitHub Actions на Mac Mini

#### 2.4.1. `scrape-specials.yml` → `scripts/scrape-store-specials.py`

**Текущий триггер:** GitHub Actions, `0 1 * * 1` (Вс 9 PM ET) и `0 13 * * 3` (Ср 9 AM ET)
**Файл:** [`scripts/scrape-store-specials.py`](../scripts/scrape-store-specials.py)
**Что делает:** Скрейпит **5 магазинов на платформе localexpress.io**: Chestnut, Hatzlacha, Foodoo (Williamsburg), Kahan's (Crown Heights), Glatt Mart (Flatbush). Использует Chromium + BeautifulSoup. Опционально — Claude Vision для image-флаеров.

**На Mac Mini:**
- Перенести вызов в launchd с тем же расписанием
- Required env: `APP_URL`, `SCRAPER_SECRET`, `ANTHROPIC_API_KEY` (опционально)
- Зависимости: Python 3.11, `pip install beautifulsoup4 anthropic requests`, Chromium
- **После переноса — отключить workflow на GitHub** (закомментировать `schedule:` или удалить файл)

#### 2.4.2. `import-torah-times.yml` → `scripts/import-torah-times.py`

**Текущий триггер:** Manual workflow_dispatch, юзер вводит `week_code` (например `84-29-26`)
**Файл:** [`scripts/import-torah-times.py`](../scripts/import-torah-times.py)
**Что делает:** Скачивает многостраничный PDF-флипбук с `https://issues.torahtimes.net/grocery/<WEEK-CODE>/`, прогоняет каждую страницу через Claude Vision, fuzzy-маппит на storeId, POST на `/api/admin/upsert-specials`. Покрывает: KRM, Moisha's, Glatt Mart, Goldberg's, Landau's, Mountain Fruit, Circus Fruits, Paperific (×2), Appetizing Plus.

**На Mac Mini:**
- **Вариант A (минимум):** оставить ручной запуск, но не из GitHub Actions, а с Mac Mini — `python scripts/import-torah-times.py <week-code>`. Юзер шлёт `week_code` через CLI / простую веб-форму.
- **Вариант B (полная автоматизация):** новый watcher-скрипт каждые 6 часов в Пн-Вт проверяет `https://torahtimes.net/grocery/` на наличие нового issue (по дате/коду), и если найден — автоматически вызывает импортёр. Это требует знания, как Torah Times публикует новые выпуски (RSS? фиксированный URL-паттерн?).
- Required env: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `SCRAPER_SECRET`, `APP_URL`
- Стоимость: ~$0.55/выпуск

---

### 2.5. Klein's Food Market — manual seeder (печатный флаер)

**Файл:** [`scripts/seed-kleins-week.ts`](../scripts/seed-kleins-week.ts) ✓ существует
**Запуск:** `npx tsx scripts/seed-kleins-week.ts`
**Расписание:** **вручную**, раз в неделю когда поступает новый флаер от Klein's

**Текущий процесс:**
- Klein's Food Market (Crown Heights, storeId `kleins_ch`) публикует только **печатный флаер** — нет сайта, нет PDF, нет API
- Пользователь раз в неделю переписывает позиции из бумажного флаера в массив `SPECIALS` внутри скрипта, обновляет `VALID_FROM` / `VALID_TO`, запускает скрипт
- Скрипт удаляет старые строки `kleins_ch` из `StoreSpecial` и вставляет новые — таблица всегда отражает текущую неделю

**Что мигрируется на Mac Mini:**
- Скрипт сам по себе **не автоматизируется** (нет источника для скрейпа)
- Mac Mini берёт на себя только **запуск** скрипта по команде — вместо того чтобы делать это с ноутбука
- Удалённый запуск через SSH: `ssh admin@mac-mini.local "cd ~/Documents/connect2kehilla && source ~/.connect2kehilla.env && npx tsx scripts/seed-kleins-week.ts"`
- Перед запуском — отредактировать SPECIALS вживую через SSH (`vim`/`nano`) либо коммитнуть с ноутбука и подождать `auto-update.sh` (см. §14.2)

**Required env:** `DATABASE_URL` (используется напрямую через Prisma)

**Будущая автоматизация:** если Klein's когда-нибудь начнёт публиковать флаер онлайн (Wix/PDF) — добавить как `scrape-kleins-week.ts` по аналогии с Bingo (§2.3).

---

## 3. Новые задачи к реализации

Статус скриптов на момент написания ТЗ:

| Скрипт | Статус | Что должен делать | Расписание | Приоритет |
|---|---|---|---|---|
| `scripts/auto-update.sh` | ✅ **существует** ([scripts/auto-update.sh](../scripts/auto-update.sh)) | git pull раз в час, npm install при изменении package.json, reload .plist при изменениях | `30 * * * *` | — |
| `scripts/scrape-bingo-week.ts` | ⚠️ **TODO** | См. §2.3 — Puppeteer + Wix PDF интерсептор + Claude Vision | Ср 09:00 EST | **Высокий** (убирает ручной труд) |
| `scripts/health-check.ts` | ⚠️ **TODO** | Раз в час: проверить, что последний `daily-scrape` отработал, что `StoreSpecial` обновляется. При тишине >36ч — алерт в email/Telegram/SMS. См. §15. | `0 * * * *` | **Высокий** (для надёжности) |
| `scripts/watch-torah-times.ts` | ⚠️ **TODO** (опционально) | Опрос Torah Times раз в 6ч (Пн–Вт), автозапуск импортёра | `0 */6 * * 1,2` | Средний (если §2.4.2 вариант B) |

**Важно:** `setup-mac-mini.sh` (см. §13) **детектирует отсутствие** `health-check.ts` и пропускает создание соответствующего launchd .plist — иначе launchd ругался бы каждый час. Когда скрипт будет написан, перезапустите `./scripts/setup-mac-mini.sh` — он добавит .plist и загрузит агента.

---

## 4. Полный список env vars для Mac Mini

Сложить в `~/.connect2kehilla.env` (или launchd `EnvironmentVariables`):

```bash
# Auth для записи в продакшен API
CRON_SECRET=<тот же, что в Vercel>
SCRAPER_SECRET=<= CRON_SECRET, алиас>
API_URL=https://www.connect2kehilla.com

# Прямой доступ в БД (для sync-all-certs.ts)
DATABASE_URL=<Neon Postgres connection string>

# Claude Vision (для PDF-флаеров)
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-sonnet-4-5

# Chromium для Puppeteer (если не используется bundled)
CHROME_BIN=/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome
```

Секреты взять из: Vercel project settings → Environment Variables.

---

## 5. Расписание Mac Mini (сводная таблица)

Все времена в **EST** (Mac Mini → System Settings → General → Date & Time → America/New_York).

| Скрипт | Cron | Что делает |
|---|---|---|
| `daily-scrape.ts` | `0 8 * * *` | MCG API + watsonsale PDF + Kahan's |
| `scrape-store-specials.py` (Sun) | `0 21 * * 0` | localexpress (5 магазинов) |
| `scrape-store-specials.py` (Wed) | `30 9 * * 3` | localexpress (5 магазинов) |
| `scrape-bingo-week.ts` ⚠️ TODO | `0 9 * * 3` | Bingo PDF (4 магазина) |
| `sync-all-certs.ts` | `0 6 * * 0` | Хашгаха (6 агентств) |
| `auto-update.sh` | `30 * * * *` | git pull + npm install + reload launchd |
| `health-check.ts` ⚠️ TODO | `0 * * * *` | Мониторинг свежести данных |
| `seed-kleins-week.ts` | **вручную** | Klein's печатный флаер (см. §2.5) |
| `seed-bingo-week.ts` | **вручную, среда** (пока `scrape-bingo-week.ts` не готов) | Bingo PDF — текущий ручной процесс |
| `import-torah-times.py` | **вручную / по запросу** | Torah Times PDF (см. §2.4.2) |

**Конфликт:** `scrape-store-specials.py` и `scrape-bingo-week.ts` оба в Ср 9 AM. Развести: Bingo в 9:00, localexpress в 9:30 (`30 9 * * 3`).

---

## 6. Структура установки на Mac Mini

```
/Users/<user>/connect2kehilla/         ← git clone репо сюда
  ├─ .env.local                        ← env vars (см. §4)
  ├─ scripts/                          ← все скрипты из репо
  ├─ logs/                             ← stdout/stderr с launchd
  │   ├─ daily-scrape.log
  │   ├─ sync-certs.log
  │   └─ ...
  └─ launchd/                          ← .plist файлы (см. §7)
```

**Установка:**
```bash
# 1. Клонировать репо
git clone <repo-url> ~/connect2kehilla
cd ~/connect2kehilla

# 2. Node зависимости
npm install

# 3. Chromium для Puppeteer
npx puppeteer browsers install chrome

# 4. Python зависимости (для GH Actions скриптов)
pip3 install beautifulsoup4 anthropic requests

# 5. Прописать env vars в ~/.connect2kehilla.env

# 6. Установить launchd .plist'ы (см. §7)

# 7. Тестовый прогон каждого скрипта вручную
npx tsx scripts/daily-scrape.ts
```

---

## 7. Шаблон launchd .plist

Файл: `~/Library/LaunchAgents/com.connect2kehilla.daily-scrape.plist`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.connect2kehilla.daily-scrape</string>
    <key>ProgramArguments</key>
    <array>
        <string>/usr/local/bin/npx</string>
        <string>tsx</string>
        <string>/Users/<user>/connect2kehilla/scripts/daily-scrape.ts</string>
    </array>
    <key>EnvironmentVariables</key>
    <dict>
        <key>CRON_SECRET</key>
        <string><value></string>
        <key>API_URL</key>
        <string>https://www.connect2kehilla.com</string>
    </dict>
    <key>StartCalendarInterval</key>
    <dict>
        <key>Hour</key><integer>8</integer>
        <key>Minute</key><integer>0</integer>
    </dict>
    <key>WorkingDirectory</key>
    <string>/Users/<user>/connect2kehilla</string>
    <key>StandardOutPath</key>
    <string>/Users/<user>/connect2kehilla/logs/daily-scrape.log</string>
    <key>StandardErrorPath</key>
    <string>/Users/<user>/connect2kehilla/logs/daily-scrape.err.log</string>
</dict>
</plist>
```

Загрузить: `launchctl load ~/Library/LaunchAgents/com.connect2kehilla.daily-scrape.plist`
Тест: `launchctl start com.connect2kehilla.daily-scrape`

Аналогичные .plist для каждого скрипта из §5.

---

## 8. Мониторинг и алертинг

**Минимум (день 1):**
- Все скрипты пишут в `logs/*.log` (см. §7)
- Daily report cron на Vercel ([app/api/cron/report](../app/api/cron/report/route.ts)) уже шлёт email в `REPORT_EMAIL` со сводкой за сутки — там видно, обновились ли специалы
- Если в отчёте магазин показывает 0 позиций — значит скрейпер упал

**Желательно (день 2):**
- `health-check.ts` (новый, см. §3) — раз в час смотрит `MAX(scrapedAt)` по `StoreSpecial`. Если последний апдейт >36ч — шлёт SMS администратору через Twilio
- Sentry / Logtail для централизованных логов
- Telegram-бот для критических алертов (опционально)

---

## 9. Контрольный список миграции

- [ ] Mac Mini получен, macOS обновлён
- [ ] Node 18+, Python 3.11, Chromium установлены
- [ ] Репо клонирован, `npm install` прошёл
- [ ] env vars прописаны (см. §4)
- [ ] Каждый скрипт вручную прогнан и работает (см. §6 шаг 7)
- [ ] launchd .plist'ы установлены (см. §5, §7)
- [ ] Логи пишутся в `logs/`
- [ ] **Через 2 дня:** проверен ежедневный email-отчёт — все магазины обновляются
- [ ] **Через 1 неделю:** GitHub Actions workflows отключены (`schedule:` закомментирован в `.github/workflows/scrape-specials.yml`)
- [ ] **Через 2 недели:** написан и развёрнут `scrape-bingo-week.ts` — ручная работа по средам прекращена
- [ ] **Через 1 месяц:** написан `health-check.ts`, алерт-механизм работает

---

## 10. Подводные камни и предупреждения

1. **MCG API дублирование.** Vercel cron `/api/cron/specials` и `daily-scrape.ts` оба тянут MCG-магазины. Это OK (идемпотентно), но если хочется убрать дубль — удалить MCG-блок из `daily-scrape.ts` ИЛИ убрать `/api/cron/specials` из `vercel.json`. Рекомендую оставить оба для надёжности.

2. **Anti-bot эскалация.** Сейчас сайты не блокируют наш UA. Если начнут — добавить rotating UA, residential proxy (Bright Data/Oxylabs), или перейти на headful Chrome с display через `xvfb-run` (на Mac Mini — реальный display всегда есть).

3. **Wix Documents (Bingo).** PDF-URL динамические, генерируются с подписью. Stealth Plugin должен справляться, но если Bingo поднимет защиту — нужен будет Cloudflare-bypass (например `cloudscraper` для Python или `puppeteer-extra-plugin-recaptcha`).

4. **Williamsburg / Beis Din endorsement.** В SMS-ответах для района Williamsburg URL-ы магазинов СКРЫТЫ (см. `HIDE_WEB_AREAS` в [lib/specials.ts:282](../lib/specials.ts:282)). Скрейпинг по этим URL продолжается — это касается только пользовательского вывода. **Не удалять `webUrl`/`scrapeUrl` из STORES** — иначе Hatzlacha, Chestnut, Foodoo перестанут скрейпиться.

5. **Flyer-only магазины (10+).** Satmar Meats Williamsburg, Mehadrin, Organic Circle, Kosher Palace, Center Fresh, Food Spot, Gourmet Glatt, Kosher Discount, Landau's, Satmar Meats BP — у них только статичные флаеры на weeklylink.com/watsonsale.com без структурированных данных. Сейчас НЕ скрейпятся. Можно добавить отдельный скрейпер на Claude Vision (~$0.05 на магазин/неделю).

6. **DATABASE_URL для sync-all-certs.** Этот скрипт ходит **напрямую в Neon Postgres**, минуя API. Убедиться, что Mac Mini IP не блокируется Neon (по умолчанию Neon разрешает все IP).

7. **Часовой пояс.** Все cron-расписания в EST (America/New_York). Mac Mini должен быть в этом часовом поясе, иначе всё съедет на 3 часа (если стоит UTC) или больше.

---

## 11. Контактные точки в коде

- Список магазинов: [lib/specials.ts](../lib/specials.ts) `STORES` массив (строки 28–250)
- Структура `Store`: [lib/specials.ts:6-19](../lib/specials.ts:6)
- Endpoint для записи специалов: `POST /api/admin/upsert-specials` (требует `Authorization: Bearer ${CRON_SECRET}`)
- Prisma schema: `prisma/schema.prisma` (таблицы `StoreSpecial`, `Business`, `Subscription` и т.д.)
- Williamsburg-ограничения: [lib/specials.ts:282](../lib/specials.ts:282) `HIDE_WEB_AREAS`

---

## 12. Операционная надёжность (24/7 production)

**Без этого Mac Mini рано или поздно встанет — проверять при первичной настройке.**

### 12.1. Запрет сна и автоперезагрузка

Mac Mini по дефолту уходит в сон → launchd-джобы не выполняются. Включить «всегда работать»:

```bash
# Запретить сон системы и диска, отключить Power Nap
sudo pmset -a sleep 0 disksleep 0 powernap 0

# Включить wake-on-LAN (для удалённого пробуждения, если что)
sudo pmset -a womp 1

# Автоперезагрузка после отключения питания
sudo pmset -a autorestart 1

# Перезагрузка при kernel panic
sudo pmset -a panicrestart 15

# Проверить итоговый конфиг
pmset -g
```

### 12.2. Автологин при загрузке

LaunchAgents запускаются только после входа пользователя. Если Mac Mini перезагрузится (обновление, отключение света) — без автологина джобы не стартуют.

**System Settings → Users & Groups → нажать `Automatic login as` → выбрать пользователя → ввести пароль.**

⚠️ Это снижает физическую безопасность. Если Mac Mini стоит в публичном месте — лучше использовать **LaunchDaemons** вместо LaunchAgents (требуют root, но работают без логина). См. §13.

### 12.3. Часовой пояс

```bash
sudo systemsetup -settimezone America/New_York
sudo systemsetup -setusingnetworktime on
```

Проверка: `date` должна показать EST/EDT.

### 12.4. Автообновление macOS — отключить мажорные апдейты

Major macOS-обновления могут сломать Node, Chromium, Puppeteer. Оставить только security-патчи:

**System Settings → General → Software Update → Automatic updates → ⓘ:**
- ✅ Check for updates
- ✅ Download new updates when available
- ❌ Install macOS updates (отключить)
- ✅ Install Security Responses and system files

Major upgrade → раз в полгода руками с тестированием скрейперов после.

### 12.5. Удалённый доступ

**System Settings → General → Sharing:**
- ✅ Remote Login (SSH) — для CLI-доступа
- ✅ Screen Sharing — для GUI-диагностики

После включения SSH — с ноутбука:
```bash
ssh admin@<mac-mini-ip>
# или, если в одной сети по Bonjour:
ssh admin@mac-mini.local
```

Узнать IP Mac Mini: `ipconfig getifaddr en0` (Ethernet) или `en1` (WiFi). Лучше Ethernet с зарезервированным IP в роутере.

### 12.6. Ротация логов

Без ротации `logs/*.log` забьют диск через несколько месяцев. Использовать встроенный `newsyslog`:

Файл: `/etc/newsyslog.d/connect2kehilla.conf`
```
# logfilename                                                    [owner:group]    mode count size when  flags
/Users/<user>/connect2kehilla/logs/*.log                          admin:staff       644  7     10240 *     GJN
```

Это значит: ротация при 10 MB, хранить 7 архивов, gzip (`G`), `J` — игнорировать missing, `N` — без HUP-сигнала.

Проверить: `sudo newsyslog -nv` (dry run).

### 12.7. Timeout per script

launchd сам не убивает зависшие процессы. Добавить в каждый `.plist`:

```xml
<key>ExitTimeOut</key>
<integer>1800</integer>   <!-- 30 минут -->
```

И на уровне скрипта обернуть в `timeout`:
```bash
timeout 1800 npx tsx scripts/daily-scrape.ts
```

(`brew install coreutils` если `timeout` отсутствует — он там как `gtimeout` или установить через `brew install coreutils && alias timeout=gtimeout`.)

### 12.8. Контроль свободного места

Cron раз в сутки проверяет, что на диске >20% свободно — иначе шлёт алерт. Добавить в `health-check.ts` (см. §15).

### 12.9. Time Machine на отдельный диск

Если Mac Mini — единственная машина с актуальными логами, подключить внешний диск под Time Machine. Бэкап раз в час по умолчанию, восстановление при сбое.

---

## 13. Bootstrap-скрипт (один прогон — всё установлено)

Готовый скрипт лежит в репо: [`scripts/setup-mac-mini.sh`](../scripts/setup-mac-mini.sh) (414 строк, **полностью реализован**).

**Однократный запуск на Mac Mini после первой загрузки:**

```bash
# 1. Открыть Terminal на Mac Mini (System Settings → General → Sharing → Remote Login для SSH с ноутбука)

# 2. Скачать скрипт напрямую (если ещё нет git):
cd ~/Documents
curl -O https://raw.githubusercontent.com/<owner>/connect2kehilla/main/scripts/setup-mac-mini.sh
chmod +x setup-mac-mini.sh

# 3. Запустить (попросит sudo для системных настроек)
./setup-mac-mini.sh
```

Скрипт делает:
1. Проверяет / устанавливает Homebrew, Node 18+, Python 3.11
2. Клонирует репо в `~/Documents/connect2kehilla` (если не существует)
3. `npm install` + `npx puppeteer browsers install chrome`
4. `pip3 install beautifulsoup4 anthropic requests`
5. Создаёт `~/.connect2kehilla.env` из шаблона (нужно вручную вписать секреты)
6. Применяет настройки `pmset` (см. §12.1)
7. Настраивает часовой пояс EST
8. Создаёт папку `logs/` + конфиг newsyslog
9. Генерирует `.plist` файлы для всех cron-джоб (см. §5)
10. Загружает их через `launchctl load`

После прогона — отредактировать `~/.connect2kehilla.env` (вписать `CRON_SECRET`, `DATABASE_URL`, `ANTHROPIC_API_KEY`) и перезагрузить агенты:

```bash
launchctl unload ~/Library/LaunchAgents/com.connect2kehilla.*.plist
launchctl load ~/Library/LaunchAgents/com.connect2kehilla.*.plist
```

---

## 14. Workflow обновления кода на Mac Mini

В ТЗ изначально не было прописано — здесь правильный путь.

### 14.1. Принцип

**Mac Mini не редактирует код.** Вся разработка — на ноутбуке. Mac Mini только тянет апдейты из git.

### 14.2. Авто-pull раз в час

Cron на Mac Mini проверяет обновления `main` каждый час. Если есть — pull + reinstall если изменился `package.json`.

Файл: `scripts/auto-update.sh` (создать как часть bootstrap):

```bash
#!/bin/bash
cd ~/Documents/connect2kehilla
git fetch origin main --quiet
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse origin/main)
if [ "$LOCAL" != "$REMOTE" ]; then
  echo "[$(date)] Updates found, pulling..."
  git pull --ff-only origin main
  if git diff "$LOCAL" "$REMOTE" --name-only | grep -q "package.json\|package-lock.json"; then
    echo "[$(date)] package.json changed, running npm install..."
    npm install
  fi
  if git diff "$LOCAL" "$REMOTE" --name-only | grep -q "\.plist$"; then
    echo "[$(date)] .plist files changed, reloading launchd..."
    launchctl unload ~/Library/LaunchAgents/com.connect2kehilla.*.plist
    launchctl load ~/Library/LaunchAgents/com.connect2kehilla.*.plist
  fi
fi
```

launchd-расписание: `0 * * * *` (каждый час).

### 14.3. Срочный апдейт

Если нужно немедленно:
```bash
ssh admin@mac-mini.local "cd ~/Documents/connect2kehilla && git pull && npm install"
```

### 14.4. Не использовать общую папку

⚠️ **Не редактировать файлы Mac Mini напрямую через подключённый внешний диск** — это создаст конфликты с git pull. Все изменения только через push в `main`.

---

## 15. Health-check + алертинг

Скелет: [`scripts/health-check.ts`](../scripts/health-check.ts).

### 15.1. Что проверяет (запуск каждый час)

| Проверка | Что считается провалом | Алерт |
|---|---|---|
| `MAX(scrapedAt)` по `StoreSpecial` | >36 часов | SMS админу |
| Свободное место на диске | <20% | SMS админу |
| Каждый launchd-агент | `launchctl list` показывает `Status` ≠ 0 для последнего запуска | SMS админу |
| Доступность production API | `GET https://www.connect2kehilla.com/api/health` ≠ 200 | SMS + email |

### 15.2. Каналы алертинга

**Twilio SMS** (используется тот же production-аккаунт):
- Env: `ADMIN_PHONE` — номер админа в формате `+1XXXXXXXXXX`
- Throttle: один SMS на проблему в 4 часа (чтобы не спамить — флаг в `~/.connect2kehilla/last-alert-{problem}.txt`)

**Email через Resend** (запасной канал):
- Env: `REPORT_EMAIL` (уже есть в Vercel-конфиге)

**Telegram-бот** (опционально):
- Env: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`
- Удобно для мобильных push'ей без расхода SMS-кредитов

### 15.3. Расписание

```xml
<key>StartCalendarInterval</key>
<dict>
    <key>Minute</key><integer>0</integer>
</dict>
```

Каждый час в `:00`. Если есть проблема — алерт. Если нет — молчание (не спамить «всё ОК»).

---

## 16. Обновлённый контрольный список миграции (заменяет §9)

**День 1 — базовая установка:**
- [ ] Mac Mini получен, macOS обновлён
- [ ] Часовой пояс America/New_York (§12.3)
- [ ] `pmset` настроен — нет сна, автоперезагрузка (§12.1)
- [ ] Автологин включён (§12.2)
- [ ] SSH + Screen Sharing включены (§12.5)
- [ ] Bootstrap-скрипт прогнан без ошибок (§13)
- [ ] `~/.connect2kehilla.env` заполнен реальными секретами
- [ ] launchd .plist'ы загружены (`launchctl list | grep connect2kehilla`)

**День 2 — проверка работы:**
- [ ] `daily-scrape.ts` отработал в 08:00 EST (проверить `logs/daily-scrape.log`)
- [ ] В Vercel daily report email магазины обновляются (не нули)
- [ ] `sync-all-certs.ts` отработал в воскресенье 06:00 EST

**Неделя 1 — стабилизация:**
- [ ] Newsyslog ротация работает (`ls logs/` показывает .gz архивы)
- [ ] Auto-update cron тянет коммиты (§14.2) — проверить `git log` на Mac Mini после push
- [ ] GitHub Actions workflows отключены (`.github/workflows/scrape-specials.yml` — закомментирован `schedule:`)

**Месяц 1 — полная автоматизация:**
- [ ] `scripts/scrape-bingo-week.ts` написан и развёрнут — ручная среда отменена
- [ ] `scripts/health-check.ts` развёрнут, алерт-канал работает (тестовый алерт пришёл)
- [ ] Time Machine на внешний диск настроен (§12.9)

---

**Конец ТЗ.** При вопросах — конкретные файлы и номера строк указаны выше как ссылки.
