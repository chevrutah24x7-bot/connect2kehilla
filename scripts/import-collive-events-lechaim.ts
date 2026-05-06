// Import COLlive Events Calendar L'Chaim items into Connect2Kehilla Announcement table.
// Usage:
//   npx tsx scripts/import-collive-events-lechaim.ts --dry-run
//   npx tsx scripts/import-collive-events-lechaim.ts
//
// Rules requested by Levi:
// - publish today's and future L'Chaim events
// - Crown Heights zip/area
// - hide/delete from the visible list 3 hours after event start

import 'dotenv/config'
import prisma from '../lib/db'
import { mazelTovDuplicateKey } from './mazel-tov-dedupe'

const SOURCE_URL = 'https://collive.com/events-calendar/'
const TZ = 'America/New_York'
const CROWN_HEIGHTS_ZIP = '11213'
const CROWN_HEIGHTS_AREA = 'Crown Heights'

const MONTHS: Record<string, number> = Object.fromEntries(
  'january february march april may june july august september october november december'
    .split(' ')
    .map((m, i) => [m, i + 1]),
)

const MONTH_SHORT: Record<string, number> = Object.fromEntries(
  'jan feb mar apr may jun jul aug sep oct nov dec'
    .split(' ')
    .map((m, i) => [m, i + 1]),
)

type LechaimEvent = {
  eventId: string
  sourceUrl: string
  title: string
  subtitle: string
  eventDateISO: string
  eventStartAt: Date
  deleteAt: Date
  text: string
}

function htmlText(s: string) {
  return s
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#8217;|&rsquo;/g, '’')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function attrText(s: string) {
  return htmlText(s.replace(/\\u2019/g, '’'))
}

function nyDateParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
  const parts = Object.fromEntries(fmt.formatToParts(date).map(p => [p.type, p.value]))
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) }
}

function nyOffsetForDate(isoDate: string) {
  const noonUtc = new Date(`${isoDate}T12:00:00Z`)
  const tzName = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'shortOffset' })
    .formatToParts(noonUtc)
    .find(p => p.type === 'timeZoneName')?.value || 'GMT-4'
  const m = tzName.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/)
  if (!m) return '-04:00'
  const sign = m[1]
  const hh = String(Number(m[2])).padStart(2, '0')
  const mm = String(Number(m[3] || 0)).padStart(2, '0')
  return `${sign}${hh}:${mm}`
}

function nyDateTime(isoDate: string, hour: number, minute: number) {
  return new Date(`${isoDate}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00${nyOffsetForDate(isoDate)}`)
}

function parseTimeFromSubtitle(s: string): [number, number] | null {
  const m = s.match(/(?:at|,)\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM|A\.M\.|P\.M\.|am|pm|a\.m\.|p\.m\.)\b/i)
    || s.match(/\b(\d{1,2})(?::(\d{2}))?\s*(AM|PM|A\.M\.|P\.M\.|am|pm|a\.m\.|p\.m\.)\b/i)
  if (!m) return null
  let hour = Number(m[1])
  const minute = Number(m[2] || 0)
  const ap = m[3].toLowerCase()[0]
  if (ap === 'p' && hour !== 12) hour += 12
  if (ap === 'a' && hour === 12) hour = 0
  return [hour, minute]
}

function isoDate(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function buildText(e: Omit<LechaimEvent, 'text'>) {
  const when = e.eventStartAt.toLocaleString('en-US', {
    timeZone: TZ,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  return [`🥂 L’Chaim`, e.subtitle, `When: ${when}`, 'Area: Crown Heights', 'Source: COLlive Events Calendar'].join('\n')
}

async function fetchPage() {
  const res = await fetch(SOURCE_URL, {
    headers: {
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X) AppleWebKit/537.36 Chrome/124 Safari/537.36',
      accept: 'text/html,application/xhtml+xml',
    },
  })
  if (!res.ok) throw new Error(`COLlive events fetch failed: HTTP ${res.status}`)
  return res.text()
}

function getCalendarYearMonth(page: string) {
  const m = page.match(/class=['"]evo-data['"][^>]*data-cyear="(\d{4})"[^>]*data-cmonth="(\d{1,2})"/)
  const today = nyDateParts()
  return { year: m ? Number(m[1]) : today.year, month: m ? Number(m[2]) : today.month }
}

function parseEvents(page: string): LechaimEvent[] {
  const { year, month } = getCalendarYearMonth(page)
  const chunks = page.split(/<div id="event_/).slice(1)
  const out: LechaimEvent[] = []

  for (const raw of chunks) {
    const chunk = `<div id="event_${raw}`
    const eventId = chunk.match(/<div id="event_(\d+)"/)?.[1]
    if (!eventId) continue

    const sourceUrl = chunk.match(/<a href="(https:\/\/collive\.com\/events\/[^"]+)"/)?.[1] || SOURCE_URL
    const title = htmlText(chunk.match(/class=['"]evcal_desc2 evcal_event_title['"][^>]*>([\s\S]*?)<\/span>/)?.[1] || '')
    if (!/L[’'`]\s*Chaim|Lechaim|Lchaim/i.test(title)) continue

    const subtitle = htmlText(chunk.match(/class=['"]evcal_event_subtitle['"][^>]*>([\s\S]*?)<\/span>/)?.[1] || '')
    if (!subtitle) continue

    const cblock = chunk.match(/class='evcal_cblock[\s\S]*?<em class='evo_date'[\s\S]*?<span class="start">([\s\S]*?)<em>([^<]+)<\/em><\/span>/)
      || chunk.match(/class=['"]evcal_cblock[\s\S]*?<span class=['"]start['"]>(\d{1,2})<em>([^<]+)<\/em><\/span>/)
    const day = cblock ? Number(htmlText(cblock[1])) : null
    const monRaw = cblock ? attrText(cblock[2]).toLowerCase().slice(0, 3) : null
    const eventMonth = monRaw ? (MONTH_SHORT[monRaw] || MONTHS[monRaw]) : month
    if (!day || !eventMonth) continue

    const time = parseTimeFromSubtitle(subtitle) || [20, 0]
    const eventDateISO = isoDate(year, eventMonth, day)
    const eventStartAt = nyDateTime(eventDateISO, time[0], time[1])
    const deleteAt = new Date(eventStartAt.getTime() + 3 * 60 * 60 * 1000)
    const base = { eventId, sourceUrl, title, subtitle, eventDateISO, eventStartAt, deleteAt }
    out.push({ ...base, text: buildText(base) })
  }
  return out
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const includePast = process.argv.includes('--include-past')
  const now = new Date()
  const events = parseEvents(await fetchPage())
    .filter(e => includePast || e.deleteAt > now)
    .sort((a, b) => a.eventStartAt.getTime() - b.eventStartAt.getTime())

  if (dryRun) {
    console.log(JSON.stringify({ ok: true, dryRun, considered: events.length, events: events.map(e => ({ eventId: e.eventId, sourceUrl: e.sourceUrl, eventStartAt: e.eventStartAt.toISOString(), deleteAt: e.deleteAt.toISOString(), text: e.text })) }, null, 2))
    await prisma.$disconnect()
    return
  }

  const expired = await prisma.announcement.findMany({
    where: {
      submittedByName: 'COLlive Events',
      rejectionReason: { contains: '"source":"collive-events"' },
    },
    select: { id: true, rejectionReason: true },
  })
  const expiredIds = expired.flatMap(row => {
    try {
      const meta = JSON.parse(row.rejectionReason || '{}')
      return meta.deleteAt && new Date(meta.deleteAt).getTime() <= now.getTime() ? [row.id] : []
    } catch {
      return []
    }
  })
  let deletedExpired = 0
  if (expiredIds.length) {
    const result = await prisma.announcement.deleteMany({ where: { id: { in: expiredIds } } })
    deletedExpired = result.count
  }

  let added = 0
  let updated = 0
  let skippedDuplicates = 0
  for (const event of events) {
    const duplicateKey = mazelTovDuplicateKey(event.text)
    const metadata = JSON.stringify({
      source: 'collive-events',
      sourceUrl: event.sourceUrl,
      eventId: event.eventId,
      eventStartAt: event.eventStartAt.toISOString(),
      displayAt: new Date().toISOString(),
      deleteAt: event.deleteAt.toISOString(),
      duplicateKey,
    })

    const existing = await prisma.announcement.findFirst({
      where: {
        submittedByName: 'COLlive Events',
        rejectionReason: { contains: `"eventId":"${event.eventId}"` },
      },
    })

    const duplicate = await prisma.announcement.findFirst({
      where: {
        approvalStatus: 'APPROVED',
        rejectionReason: { contains: duplicateKey },
        NOT: existing ? { id: existing.id } : undefined,
      },
    })
    if (duplicate) {
      skippedDuplicates++
      continue
    }

    const data = {
      type: 'lechaim',
      text: event.text,
      submittedByPhone: null,
      submittedByName: 'COLlive Events',
      zipCode: CROWN_HEIGHTS_ZIP,
      area: CROWN_HEIGHTS_AREA,
      approvalStatus: 'APPROVED' as const,
      reviewedBy: 'collive-events-importer',
      reviewedAt: new Date(),
      sentAt: event.eventStartAt,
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
  console.log(JSON.stringify({ ok: true, considered: events.length, added, updated, skippedDuplicates, deletedExpired }))
}

main().catch(async err => {
  await prisma.$disconnect().catch(() => {})
  console.error(err)
  process.exit(1)
})
