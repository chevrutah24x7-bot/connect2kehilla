// Import COLlive Mazel Tov/L'Chaim items into Connect2Kehilla Announcement table.
// Usage:
//   npx tsx scripts/import-collive-mazel-tov.ts --date 2026-05-01
//   npx tsx scripts/import-collive-mazel-tov.ts --lookback-days 2

import 'dotenv/config'
import prisma from '../lib/db'
import { findMazelTovDuplicate, mazelTovDuplicateKey } from './mazel-tov-dedupe'

const SOURCE_URL = 'https://collive.com/mazel-tov/'
const TZ = 'America/New_York'
const MONTHS: Record<string, number> = Object.fromEntries(
  'January February March April May June July August September October November December'
    .split(' ')
    .map((m, i) => [m, i + 1]),
)
const WEEKDAYS: Record<string, number> = {
  monday: 1, mon: 1,
  tuesday: 2, tues: 2, tue: 2,
  wednesday: 3, weds: 3, wed: 3,
  thursday: 4, thurs: 4, thu: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
  sunday: 0, sun: 0,
}

type Item = {
  sourceUrl: string
  publishedDate: string
  title: string
  body: string
  eventLine: string | null
  eventStartAt: Date | null
  displayAt: Date | null
  deleteAt: Date | null
  confidence: string
  type: string
  text: string
}

function nyParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
  const parts = Object.fromEntries(fmt.formatToParts(date).map(p => [p.type, p.value]))
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) }
}

function dateOnly(d: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

function localDateAtNyNoon(isoDate: string) {
  return new Date(`${isoDate}T12:00:00-04:00`)
}

function addDaysISO(isoDate: string, days: number) {
  const d = localDateAtNyNoon(isoDate)
  d.setUTCDate(d.getUTCDate() + days)
  return dateOnly(d)
}

function weekdayNY(isoDate: string) {
  return localDateAtNyNoon(isoDate).getUTCDay()
}

function nextWeekdayOnOrAfter(baseISO: string, target: number) {
  const current = weekdayNY(baseISO)
  return addDaysISO(baseISO, (target - current + 7) % 7)
}

function htmlText(s: string) {
  return s
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/?p[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#8217;/g, '’')
    .replace(/&#8211;/g, '–')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}

function parsePublishedDate(s: string) {
  const m = s.match(/(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s+(\d{4})/)
  if (!m) return null
  return `${m[3]}-${String(MONTHS[m[1]]).padStart(2, '0')}-${String(Number(m[2])).padStart(2, '0')}`
}

function parseTime(s: string): [number, number] | null {
  const m = s.match(/(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?(?![a-z])/i)
  if (!m) return null
  let h = Number(m[1])
  const minute = Number(m[2] || 0)
  const ap = m[3].toLowerCase()
  if (ap === 'p' && h !== 12) h += 12
  if (ap === 'a' && h === 12) h = 0
  return [h, minute]
}

function nyDateTime(isoDate: string, hour: number, minute: number) {
  // May dates are EDT; this importer is for Crown Heights event announcements.
  return new Date(`${isoDate}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00-04:00`)
}

function inferEventDateTime(publishedDate: string, eventLine: string | null): { eventStartAt: Date | null, confidence: string } {
  if (!eventLine) return { eventStartAt: null, confidence: 'no_event_line' }
  const t = parseTime(eventLine)
  if (!t) return { eventStartAt: null, confidence: 'no_time' }
  const lower = eventLine.toLowerCase()
  let eventDate: string | null = null
  let confidence = 'parsed'

  if (lower.includes('tonight')) {
    eventDate = publishedDate
    confidence = 'tonight_pub_date'
  } else {
    const keys = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length)
    for (const key of keys) {
      if (new RegExp(`\\b${key}\\b`).test(lower)) {
        eventDate = nextWeekdayOnOrAfter(publishedDate, WEEKDAYS[key])
        confidence = `weekday_${key}`
        break
      }
    }
  }

  // Levi's rule: if no date/day is stated, assume nearest Sunday.
  if (!eventDate) {
    eventDate = nextWeekdayOnOrAfter(publishedDate, 0)
    confidence = 'assumed_nearest_sunday'
  }
  return { eventStartAt: nyDateTime(eventDate, t[0], t[1]), confidence }
}

function displayAtFor(publishedDate: string, eventStartAt: Date | null) {
  if (!eventStartAt) return null
  const wd = weekdayNY(publishedDate)
  // Friday/Saturday publications should become live after Shabbos; conservative 9:00 PM NY.
  if ((wd === 5 || wd === 6) && dateOnly(eventStartAt) > publishedDate) {
    const shabbosEndISO = wd === 5 ? addDaysISO(publishedDate, 1) : publishedDate
    return nyDateTime(shabbosEndISO, 21, 0)
  }
  return localDateAtNyNoon(publishedDate)
}

function typeFor(title: string, body: string) {
  if (/engagement/i.test(title + ' ' + body)) return 'engagement'
  if (/wedding/i.test(title + ' ' + body)) return 'wedding'
  if (/baby|boy|girl|birth/i.test(title + ' ' + body)) return 'birth'
  if (/bar mitzvah/i.test(title + ' ' + body)) return 'bar_mitzvah'
  return 'mazel_tov'
}

function buildText(item: Omit<Item, 'text'>) {
  const lines = [item.body.trim()]
  if (item.eventStartAt) {
    lines.push(`Event: ${item.eventStartAt.toLocaleString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`)
  }
  lines.push('Source: COLlive Mazel Tov')
  return lines.join('\n')
}

async function fetchPage() {
  const res = await fetch(SOURCE_URL, {
    headers: {
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X) AppleWebKit/537.36 Chrome/124 Safari/537.36',
      accept: 'text/html,application/xhtml+xml',
    },
  })
  if (!res.ok) throw new Error(`COLlive fetch failed: HTTP ${res.status}`)
  return res.text()
}

function parseItems(page: string): Item[] {
  const chunks = page.split('<div class="mazel-wrap">').slice(1)
  const out: Item[] = []
  for (const chunk of chunks) {
    const dateRaw = chunk.match(/<span class='tags-under-post'>([\s\S]*?)<\/span>/)?.[1]
    const publishedDate = dateRaw ? parsePublishedDate(htmlText(dateRaw)) : null
    if (!publishedDate) continue
    const h2 = chunk.match(/<h2>\s*<a href ="([^"]+)"[^>]*>([\s\S]*?)<\/a>/)
    const fallbackLink = chunk.match(/<a class='rmtype' href="([^"]+)"/)
    const sourceUrl = (h2?.[1] || fallbackLink?.[1] || SOURCE_URL).replace(/&amp;/g, '&')
    const title = h2 ? htmlText(h2[2]) : 'Mazel Tov'
    const mt = chunk.match(/<span class="mttext">([\s\S]*?)<\/span>/)
    const body = mt ? htmlText(mt[1]) : ''
    const eventLine = body.split('\n').find(l => /L[’'`]\s*Chaim|Lchaim|Shalom Zachor/i.test(l)) || null
    const { eventStartAt, confidence } = inferEventDateTime(publishedDate, eventLine)
    const deleteAt = eventStartAt ? new Date(eventStartAt.getTime() + 3 * 60 * 60 * 1000) : null
    const base = {
      sourceUrl, publishedDate, title, body, eventLine, eventStartAt,
      displayAt: displayAtFor(publishedDate, eventStartAt), deleteAt, confidence,
      type: typeFor(title, body),
    }
    out.push({ ...base, text: buildText(base) })
  }
  return out
}

function arg(name: string) {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

async function main() {
  const explicitDate = arg('--date')
  const lookback = Number(arg('--lookback-days') || 1)
  const todayParts = nyParts()
  const todayISO = `${todayParts.year}-${String(todayParts.month).padStart(2, '0')}-${String(todayParts.day).padStart(2, '0')}`
  const dates = explicitDate ? [explicitDate] : Array.from({ length: Math.max(0, lookback) + 1 }, (_, i) => addDaysISO(todayISO, -i))
  const includePast = process.argv.includes('--include-past')
  const now = new Date()
  const items = parseItems(await fetchPage())
    .filter(i => dates.includes(i.publishedDate))
    .filter(i => i.eventStartAt && i.deleteAt)
    .filter(i => includePast || (i.deleteAt && i.deleteAt > now))

  if (process.argv.includes('--dry-run')) {
    console.log(JSON.stringify({
      ok: true,
      dryRun: true,
      dates,
      considered: items.length,
      items: items.map(i => ({ sourceUrl: i.sourceUrl, type: i.type, eventStartAt: i.eventStartAt?.toISOString(), deleteAt: i.deleteAt?.toISOString(), text: i.text })),
    }, null, 2))
    await prisma.$disconnect()
    return
  }

  let added = 0
  let updated = 0
  let skippedDuplicates = 0
  let deletedDuplicates = 0
  for (const item of items) {
    const duplicateKey = mazelTovDuplicateKey(item.text)
    const metadata = JSON.stringify({
      source: 'collive',
      sourceUrl: item.sourceUrl,
      publishedDate: item.publishedDate,
      eventLine: item.eventLine,
      eventStartAt: item.eventStartAt?.toISOString(),
      displayAt: item.displayAt?.toISOString(),
      deleteAt: item.deleteAt?.toISOString(),
      confidence: item.confidence,
      duplicateKey,
    })

    const existing = await prisma.announcement.findFirst({
      where: {
        submittedByName: 'COLlive',
        rejectionReason: { contains: item.sourceUrl },
      },
    })

    const duplicate = await findMazelTovDuplicate(prisma, duplicateKey, item.sourceUrl)
    if (duplicate && duplicate.id !== existing?.id) {
      if (existing) {
        await prisma.announcement.delete({ where: { id: existing.id } })
        deletedDuplicates++
      }
      skippedDuplicates++
      continue
    }

    const data = {
      type: item.type,
      text: item.text,
      submittedByPhone: null,
      submittedByName: 'COLlive',
      zipCode: '11213',
      area: 'Crown Heights',
      approvalStatus: 'APPROVED' as const,
      reviewedBy: 'collive-importer',
      reviewedAt: new Date(),
      // sentAt controls ordering/listing. For Shabbos-gated posts, this is after Shabbos.
      sentAt: item.displayAt || new Date(),
      recipientCount: 0,
      rejectionReason: metadata,
    }

    if (existing) {
      await prisma.announcement.update({ where: { id: existing.id }, data })
      updated++
    } else {
      await prisma.announcement.create({ data })
      added++
    }
  }

  await prisma.$disconnect()
  console.log(JSON.stringify({ ok: true, dates, considered: items.length, added, updated, skippedDuplicates, deletedDuplicates }))
}

main().catch(async err => {
  await prisma.$disconnect().catch(() => {})
  console.error(err)
  process.exit(1)
})
