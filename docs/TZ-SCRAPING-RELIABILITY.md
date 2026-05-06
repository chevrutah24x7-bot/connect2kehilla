# ТЗ: Reliability системы скрейпинга цен (для Mac Mini agent)

**Дата:** 2026-05-04
**Адресат:** Levi OpenClaw Bot (или другой агент, работающий на Mac Mini)
**Цель:** довести систему скрейпинга специалов до состояния «как часики» — с per-store SLA, точечными алертами и предсказуемой деградацией.

---

## §0. Контекст

Сейчас 3 пайплайна:
- **Vercel Cron** — лёгкие задачи, MCG-API prefetch (`/api/cron/specials` daily 7 UTC)
- **GitHub Actions** — `scripts/scrape-store-specials.py` для localexpress.io (Sun 21 ET / Wed 9:30 ET)
- **Mac Mini (вы)** — `daily-scrape.ts` для MCG API + watsonsale PDF + Kahan's; ручные seeders (Klein's, Bingo)

База данных: Postgres (Neon), таблица `StoreSpecial` (поля: id, storeId, storeName, area, name, price, oldPrice, category, scrapedAt, expiresAt). Endpoint записи: `POST /api/admin/upsert-specials` с `Authorization: Bearer ${CRON_SECRET}`.

---

## §1. Что УЖЕ сделано на production-стороне (НЕ дублировать)

Все правки — в основном checkout, deployед в production. Не трогать:

### 1.1. `~/Documents/connect2kehilla/.env` создан с production-секретами
**Заполнено автоматически из Vercel:**
- `CRON_SECRET`, `SCRAPER_SECRET` (одно значение, два алиаса) — токен для `/api/admin/upsert-specials`
- `API_URL=https://www.connect2kehilla.com`
- `DATABASE_URL` — прямой Neon Postgres коннект (для скриптов с Prisma)
- `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` — для Claude Vision (PDF-флаеры)

**Пустые поля — заполнить вручную перед запуском health-check:**
- `ADMIN_PHONE` — куда слать SMS-алерты
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`
- `REPORT_EMAIL` (default есть), `RESEND_API_KEY`
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (опционально)

**Проверка работоспособности:**
```bash
source ~/Documents/connect2kehilla/.env
curl -s -X POST "$API_URL/api/admin/upsert-specials" \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"storeId":"_smoke_test","storeName":"_test","specials":[]}'
# Ожидаем: HTTP 200, JSON с "mode":"PRESERVE..."
# Если 401 Unauthorized — CRON_SECRET не тот
```

### 1.2. SMS-баг: «Specials Williamsburg» возвращал 1 магазин — ИСПРАВЛЕНО
**Файл:** `app/api/sms/route.ts:680-690`

Было: AI парсер классифицировал «Specials Williamsburg» как `intent='search', category='specials'` → handleSearch искал в таблице `Business` записи с категорией specials → возвращал только Foodoo Kosher (единственный бизнес с такой меткой). Ожидаемо — список из 8 Williamsburg-магазинов.

Стало: после `parseQuery()` нормализация — если `intent ∈ ['search','unknown']` AND `category ∈ ['specials','deals','sales']`, апгрейд до `intent='specials'` → попадает в правильный handler.

### 1.3. SMS-баг: Reply 4 крал выбор магазина из specials-списка — ИСПРАВЛЕНО
**Файл:** `app/api/sms/route.ts:211-277`

Было: handler `Reply 4 = problem report` стоял до проверки активной specials-сессии. После «Specials 11205 → 1.-8.» reply «4» уходил в feedback flow, а не выбирал магазин #4.

Стало: в начале блока `if (trimmed === '4')` — pre-check на `__SPECIALS_LIST__` Query за 10 минут. Если есть → fall through к specials-session handler. Если нет → существующий feedback flow.

### 1.4. Политика TTL: только свежие данные, никакого extend-on-empty
**Файл:** `app/api/admin/upsert-specials/route.ts:92-104`

**Политика пользователя:** старые цены (даже двухнедельной давности) — НЕ нужны. Только current week. Лучше пусто чем ввести в заблуждение.

**Поведение:**
- TTL = **8 дней** от scrapedAt. После этого `expiresAt < now()` → SMS не показывает.
- Scraper успешен с данными → INSERT/UPDATE для items в payload, DELETE для тех что больше нет (стандартный diff-sync).
- Scraper вернул empty + `preserveOnEmpty=true` (default) → **NO-OP**, expiresAt НЕ продлевается. Данные умрут естественно через 8 дней если скрейпер так и не выполнит успешный прогон.

**Что значит для health-check (вы):**
- Если store stale > 7 дней — это **тревога высокой важности** (через 24-48 часов SMS станет пустой).
- Если store stale 1-3 дня — это норма (между Sunday и Wednesday прогонами скрейпера).
- Per-store SLA в EXPECTED_STORES (§2.2) задаёт когда поднимать алерт. Для browser-stores: 8*24=192h как graceful, но реально 7-дневный лимит важнее.

**Конкретный кейс Chestnut:** записи от 12 апреля просрочились 20 апреля. Scraper 22 дня возвращает 0 (broken selectors). Данных нет — это **правильно** по политике (старые не показывать). Решение: починить скрейпер (отдельная задача GitHub Actions, не Mac Mini).

### 1.5. Известное состояние БД на 2026-05-04
| Магазин | Записей | Активных | Последний скрейп |
|---|---|---|---|
| Chestnut Supermarket | 2 | 0 (просрочено, старше 21д — не вытащить) | 2026-04-12 |
| Hatzlacha, Foodoo, Rosemary и пр. WB | 0 | 0 | NEVER |

**Корневая причина пустоты:** селекторы `LE_CARD/LE_TITLE/LE_PRICE/LE_OLD_PRICE` в `scripts/scrape-store-specials.py:201-205` сломаны (DOM на localexpress.io поменялся). **Это GitHub Actions, не Mac Mini.** Зафиксировано как отдельная задача, не входит в ваш скоуп.

---

## §2. Что должны сделать ВЫ (Mac Mini agent)

Реализация 7-пунктового плана из вашего собственного предложения + интеграция с production.

### 2.1. Файл `scripts/expected-stores.ts` — жёсткий список ожидаемых магазинов

Без этого health-check видит только то, что уже есть в БД, и не заметит когда `kahans` целиком пропал.

```typescript
// scripts/expected-stores.ts
export type ExpectedStoreType = 'mcg_api' | 'watsonsale' | 'browser' | 'manual';

export interface ExpectedStore {
  id: string;
  name: string;
  type: ExpectedStoreType;
  /** Часы свежести; если scrapedAt старше — alert */
  staleAfterHours: number;
}

export const EXPECTED_STORES: ExpectedStore[] = [
  // MCG API — Vercel cron + Mac Mini daily-scrape
  { id: 'rosemary',       name: 'Rosemary Kosher',       type: 'mcg_api', staleAfterHours: 36 },
  { id: 'breadberry',     name: 'Breadberry',            type: 'mcg_api', staleAfterHours: 36 },
  { id: 'koshertown',     name: 'KosherTown',            type: 'mcg_api', staleAfterHours: 36 },
  { id: 'kosher_family',  name: 'Kosher Family',         type: 'mcg_api', staleAfterHours: 36 },
  { id: 'mountain_fruit', name: 'Mountain Fruit',        type: 'mcg_api', staleAfterHours: 36 },
  { id: 'empire',         name: 'Empire Kosher',         type: 'mcg_api', staleAfterHours: 36 },

  // Watsonsale PDF — daily-scrape
  { id: 'moishas',        name: "Moisha's Discount",     type: 'watsonsale', staleAfterHours: 8*24 },
  { id: 'goldbergs',      name: "Goldberg's Freshmarket",type: 'watsonsale', staleAfterHours: 8*24 },
  { id: 'krm',            name: 'KRM Kollel',            type: 'watsonsale', staleAfterHours: 8*24 },
  { id: 'circus_fruits',  name: 'Circus Fruits',         type: 'watsonsale', staleAfterHours: 8*24 },

  // Browser scrape — GitHub Actions (Sun+Wed); если broken N дней — отдельный сигнал
  { id: 'chestnut',       name: 'Chestnut Supermarket',  type: 'browser', staleAfterHours: 8*24 },
  { id: 'hatzlacha',      name: 'Hatzlacha Kosher',      type: 'browser', staleAfterHours: 8*24 },
  { id: 'foodoo',         name: 'Foodoo Kosher',         type: 'browser', staleAfterHours: 8*24 },
  { id: 'kahans',         name: "Kahan's Superette",     type: 'browser', staleAfterHours: 8*24 },
  { id: 'glattmart',      name: 'Glatt Mart',            type: 'browser', staleAfterHours: 8*24 },

  // Manual seeders (Klein's печатный, Bingo PDF, Torah Times import)
  { id: 'kleins_ch',      name: "Klein's Food Market",   type: 'manual', staleAfterHours: 9*24 },
  { id: 'bingo_bp',       name: 'Bingo Wholesale (BP)',  type: 'manual', staleAfterHours: 9*24 },
  { id: 'bingo_lw',       name: 'Bingo Wholesale (LW)',  type: 'manual', staleAfterHours: 9*24 },
  { id: 'bingo_msy',      name: 'Bingo Wholesale (Monsey)', type: 'manual', staleAfterHours: 9*24 },
  { id: 'bingo_inwood',   name: 'Bingo Wholesale (Inwood)', type: 'manual', staleAfterHours: 9*24 },
  { id: 'paperific_ci',   name: 'Paperific (Coney Is)',  type: 'manual', staleAfterHours: 9*24 },
  { id: 'paperific_bp',   name: 'Paperific (Boro Park)', type: 'manual', staleAfterHours: 9*24 },
  { id: 'appetizing_plus',name: 'Appetizing Plus',       type: 'manual', staleAfterHours: 9*24 },
];
```

**Важно:** список должен совпадать со `STORES` массивом в `lib/specials.ts`. Перед коммитом — проверьте, что все ID существуют (script для проверки можно сделать).

### 2.2. Файл `scripts/health-check.ts` — per-store SLA с точечными alerts

**Запуск:** каждый час в `:00` (launchd; уже есть .plist в `setup-mac-mini.sh`).

**Логика (псевдокод):**
```typescript
import { EXPECTED_STORES } from './expected-stores';
import { PrismaClient } from '@prisma/client';
import { sendAlertSMS } from './lib/alert';  // обёртка над Twilio

const prisma = new PrismaClient();
const ALERT_DIR = `${process.env.HOME}/.connect2kehilla`;
const ALERT_THROTTLE_MS = 4 * 60 * 60 * 1000; // 4 часа

(async () => {
  fs.mkdirSync(ALERT_DIR, { recursive: true });
  const issues: string[] = [];

  for (const store of EXPECTED_STORES) {
    const newest = await prisma.storeSpecial.findFirst({
      where: { storeId: store.id, expiresAt: { gt: new Date() } },
      orderBy: { scrapedAt: 'desc' },
      select: { scrapedAt: true },
    });

    if (!newest) {
      issues.push(`${store.id} MISSING (no active rows)`);
      await maybeAlert(store.id, `[C2K] ${store.name} MISSING — нет активных записей в БД`);
      continue;
    }

    const ageMs = Date.now() - newest.scrapedAt.getTime();
    const ageHours = Math.round(ageMs / 3.6e6);
    if (ageHours > store.staleAfterHours) {
      issues.push(`${store.id} STALE ${ageHours}h (threshold ${store.staleAfterHours}h)`);
      await maybeAlert(store.id,
        `[C2K] ${store.name} stale ${ageHours}h, threshold ${store.staleAfterHours}h. Type=${store.type}`
      );
    }
  }

  if (issues.length === 0) {
    console.log(`[${new Date().toISOString()}] all stores healthy`);
  } else {
    console.log(`[${new Date().toISOString()}] issues:\n  ` + issues.join('\n  '));
  }
  await prisma.$disconnect();
})();

async function maybeAlert(storeId: string, message: string) {
  const flag = `${ALERT_DIR}/last-alert-${storeId}.txt`;
  try {
    const last = parseInt(fs.readFileSync(flag, 'utf-8'), 10);
    if (Date.now() - last < ALERT_THROTTLE_MS) return; // throttle
  } catch {}
  await sendAlertSMS(message);
  fs.writeFileSync(flag, String(Date.now()));
}
```

**Throttle:** 1 alert на storeId per 4 часа (флаг-файл `~/.connect2kehilla/last-alert-${storeId}.txt`). Не спамить «всё ОК» — молчать когда всё хорошо.

**Alert каналы:** Twilio SMS на `ADMIN_PHONE` (основной), Resend на `REPORT_EMAIL` (запасной), Telegram опционально.

### 2.3. Файл `scripts/digest-report.ts` — раз в день одной строкой

**Запуск:** ежедневно в `8:30 ET` (после `daily-scrape` в `8:00`).

**Формат:**
```
[2026-05-04 08:30 ET] specials digest:
  breadberry ok 5h / chestnut stale 110h / foodex MISSING / kahans ok 8h / ...
```

Шлёт email через Resend на `REPORT_EMAIL`. Логика идентична health-check, но без throttle и без точечных alerts — просто snapshot текущего состояния всех expected_stores в одну строку.

### 2.4. Логирование PRESERVE-моде в `daily-scrape.ts`

Когда POST `/api/admin/upsert-specials` возвращает `{mode: "PRESERVE..."}`:
```typescript
if (response.mode?.startsWith('PRESERVE')) {
  console.log(`⚠️  [${storeId}] PRESERVED — scraper returned 0; existing rows extended`);

  // Track consecutive empty scrapes
  const flag = `${ALERT_DIR}/empty-streak-${storeId}.txt`;
  let streak = 0;
  try { streak = parseInt(fs.readFileSync(flag, 'utf-8')) || 0; } catch {}
  streak++;
  fs.writeFileSync(flag, String(streak));

  if (streak >= 2) {
    await maybeAlert(storeId, `[C2K] ${storeId}: empty scrape ${streak} дня подряд — скрейпер сломан?`);
  }
} else {
  // Reset streak on successful non-empty scrape
  fs.unlinkSync(`${ALERT_DIR}/empty-streak-${storeId}.txt`).catch(() => {});
}
```

### 2.5. CLI-флаги в `daily-scrape.ts`

Сейчас скрипт fire-and-forget. Добавить:
- `--force` — игнорировать lock-файл (если последний прогон был меньше часа назад)
- `--store <id>` — скрейпить только один магазин (для отладки или ручного rescan)
- `--dry-run` — собрать данные, но не POST'ить (для тестирования)
- `--verbose` — детальный лог

**Lock-файл:** `~/.connect2kehilla/daily-scrape.lock` с PID и timestamp. Без `--force` — отказ если lock свежее 1 часа.

### 2.6. Обновить `scripts/setup-mac-mini.sh`

Сейчас bootstrap пропускает создание `health-check.plist` пока `health-check.ts` отсутствует (строки 277-310). После того как файл создан — повторный прогон bootstrap создаст плист и загрузит агента. **Не нужно бутстрап трогать руками** — он сам сообразит.

Добавить новый plist `digest-report` (по аналогии с `health-check`, но `StartCalendarInterval = {Hour:8, Minute:30}`).

---

## §3. Сводный список файлов

| Файл | Действие | Размер |
|---|---|---|
| `scripts/expected-stores.ts` | **создать** | ~80 строк |
| `scripts/health-check.ts` | **создать** | ~150 строк |
| `scripts/digest-report.ts` | **создать** | ~80 строк |
| `lib/alert.ts` (новый, обёртка Twilio/Resend/TG) | **создать** | ~60 строк |
| `scripts/daily-scrape.ts` | **модифицировать** (+ флаги, + PRESERVE логирование, + streak) | +50 строк |
| `scripts/setup-mac-mini.sh` | **модифицировать** (+ digest-report plist) | +30 строк |

---

## §4. launchd plist расписание

Все времена — `America/New_York`.

| Job | Schedule | Скрипт |
|---|---|---|
| `daily-scrape` | `0 8 * * *` | `tsx scripts/daily-scrape.ts` |
| `health-check` | `0 * * * *` (каждый час) | `tsx scripts/health-check.ts` |
| `digest-report` | `30 8 * * *` | `tsx scripts/digest-report.ts` |
| `sync-all-certs` | `0 6 * * 0` (Вс) | `tsx scripts/sync-all-certs.ts` |
| `auto-update` | `30 * * * *` (каждый час) | `bash scripts/auto-update.sh` |

---

## §5. Acceptance criteria — как понять что сделано

- [ ] `curl -H "Authorization: Bearer $CRON_SECRET" $API_URL/api/admin/upsert-specials -d '{...}'` возвращает 200, не 401
- [ ] `npx tsx scripts/daily-scrape.ts` отрабатывает без ошибок, в БД появляются свежие записи для всех MCG-stores
- [ ] `npx tsx scripts/health-check.ts` запускается; если искусственно состарить запись в БД (`UPDATE storeSpecial SET scrapedAt = NOW() - INTERVAL '50 hours' WHERE storeId = 'rosemary'`) — приходит SMS-alert
- [ ] `npx tsx scripts/digest-report.ts` шлёт email с одной строкой digest
- [ ] launchd-агенты загружены: `launchctl list | grep connect2kehilla` показывает 5 строк
- [ ] Через 24 часа в логе видно: `daily-scrape` отработал в 8:00, `digest-report` в 8:30, `health-check` 24 раза за сутки

---

## §6. Что **НЕ** трогать

1. **Production-код в `app/`, `lib/`, `prisma/`** — это Vercel-сторона. Mac Mini — только потребитель.
2. **`/api/admin/upsert-specials` endpoint** — только вызывайте, не правьте.
3. **`vercel.json`, `.github/workflows/*.yml`** — кроны Vercel/GitHub отдельные пайплайны.
4. **`scripts/scrape-store-specials.py`** (localexpress.io селекторы) — отдельная задача, GitHub Actions.
5. **AI parser misroute, Reply 4, TTL extend** — уже починены на production-стороне (см. §1.2-1.4). Не дублировать.

---

## §7. Координация

- Если нужны новые поля в БД — пишите запрос на миграцию в `~/Documents/connect2kehilla/MAC-MINI-NOTES.md`.
- Если нужна правка `/api/admin/upsert-specials` (новые response fields, новый endpoint) — туда же.
- При конфликте интерпретации — приоритет за прод-стороной (там SMS, юзер, deliverability).

---

## §8. Известные проблемы (для контекста, не для решения)

1. **localexpress.io скрейпер сломан** — `parsed 0 specials` для всех 5 магазинов 22 дня. Селекторы `ProductCardWrapper-/ProductTitle-/ProductPrice-/PrevPrice-` не находят элементов. Нужно открыть `chestnutsupermarket.com/sale` в браузере и обновить селекторы. **Не ваш скоуп.**

2. **Bingo Wholesale Wix PDF** — пока ручная среда. Автоматизация (`scripts/scrape-bingo-week.ts`) — отдельная задача, требует Puppeteer + Wix Documents PDF interception + Claude Vision OCR. См. `docs/HANDOFF-MAC-MINI.md §2.3`.

3. **Watson PDF магазины** (Moisha's, Goldberg's, KRM, Circus Fruits) — `daily-scrape.ts` имеет блок для них, но он НЕ ПРОВЕРЕН на актуальность. Запустите вручную и проверьте, что данные приходят. Если нет — флагните в notes.

---

**Конец ТЗ.** Версия 1.0, 2026-05-04. Обновлять по мере появления новых задач.
