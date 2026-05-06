// Import ChabadInfo Mazal Tov/L'Chaim items into Connect2Kehilla Announcement table.
// Rules:
// - Import only items published within the last 7 days.
// - If no L'Chaim date/day is specified, show no more than 3 days from publication.
// - If an event date/time is specified, hide after the event window.

import 'dotenv/config'
import prisma from '../lib/db'
import { findMazelTovDuplicate, mazelTovDuplicateKey } from './mazel-tov-dedupe'

const puppeteer = require('puppeteer-extra')
const StealthPlugin = require('puppeteer-extra-plugin-stealth')
puppeteer.use(StealthPlugin())

const SOURCE_URL = 'https://chabadinfo.com/mazal-tov/'
const SOURCE_NAME = 'ChabadInfo'
const TZ = 'America/New_York'
const RECENT_DAYS = 7
const NO_DATE_DISPLAY_DAYS = 3
const MAX_LIST_ITEMS = 15

const WEEKDAYS: Record<string, number> = {
  monday: 1, mon: 1,
  tuesday: 2, tues: 2, tue: 2,
  wednesday: 3, weds: 3, wed: 3,
  thursday: 4, thurs: 4, thu: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
  sunday: 0, sun: 0,
}

type RawListItem = { sourceUrl: string; body: string }
type Item = RawListItem & {
  publishedDate: string
  eventLine: string | null
  eventStartAt: Date | null
  displayAt: Date
  deleteAt: Date
  confidence: string
  type: string
  text: string
}

function htmlText(s: string) {
  return s
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#8217;|&rsquo;/g, '’')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;/g, "'")
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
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

function nyDateTime(isoDate: string, hour: number, minute: number) {
  return new Date(`${isoDate}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00-04:00`)
}

function endOfNyDay(isoDate: string) {
  return nyDateTime(isoDate, 23, 59)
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

function extractPublishedDate(detailHtml: string): string | null {
  const m = detailHtml.match(/<meta\s+property=["']article:published_time["']\s+content=["']([^"']+)["']/i)
    || detailHtml.match(/<meta\s+content=["']([^"']+)["']\s+property=["']article:published_time["']/i)
  if (!m) return null
  return dateOnly(new Date(m[1]))
}

function inferEventDateTime(publishedDate: string, eventLine: string | null): { eventStartAt: Date | null; deleteAt: Date; confidence: string } {
  const noDateDeleteAt = endOfNyDay(addDaysISO(publishedDate, NO_DATE_DISPLAY_DAYS - 1))
  if (!eventLine) return { eventStartAt: null, deleteAt: noDateDeleteAt, confidence: 'no_event_line_3_day_display' }

  const lower = eventLine.toLowerCase()
  const time = parseTime(eventLine)
  let eventDate: string | null = null
  let confidence = 'no_date_3_day_display'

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

  if (!eventDate) return { eventStartAt: null, deleteAt: noDateDeleteAt, confidence }
  const eventStartAt = time ? nyDateTime(eventDate, time[0], time[1]) : endOfNyDay(eventDate)
  const deleteAt = time ? new Date(eventStartAt.getTime() + 3 * 60 * 60 * 1000) : endOfNyDay(eventDate)
  return { eventStartAt, deleteAt, confidence: time ? confidence : `${confidence}_no_time` }
}

function typeFor(body: string) {
  if (/engagement|L[’'`]\s*Chaim|Lchaim/i.test(body)) return 'engagement'
  if (/wedding/i.test(body)) return 'wedding'
  if (/baby|boy|girl|birth/i.test(body)) return 'birth'
  if (/bar mitzvah/i.test(body)) return 'bar_mitzvah'
  return 'mazel_tov'
}

function buildText(item: Omit<Item, 'text'>) {
  const lines = [item.body.trim()]
  if (item.eventStartAt) {
    lines.push(`Event: ${item.eventStartAt.toLocaleString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`)
  }
  lines.push('Source: ChabadInfo Mazal Tov')
  return lines.join('\n')
}

function parseListItems(pageHtml: string): RawListItem[] {
  const matches = [...pageHtml.matchAll(/<a href="(https:\/\/chabadinfo\.com\/mazal_tov\/[^"]+)" class="wrapper_post_featured[^"]*"[\s\S]*?<h5 class="title_post_featured">([\s\S]*?)<\/h5>/g)]
  const seen = new Set<string>()
  const out: RawListItem[] = []
  for (const m of matches) {
    const sourceUrl = m[1].replace(/&amp;/g, '&')
    if (seen.has(sourceUrl)) continue
    seen.add(sourceUrl)
    const body = htmlText(m[2])
    if (!body) continue
    out.push({ sourceUrl, body })
    if (out.length >= MAX_LIST_ITEMS) break
  }
  return out
}

async function loadPageHtml(page: any, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 })
  await new Promise(resolve => setTimeout(resolve, 750))
  return await page.content()
}

async function fetchItems(): Promise<Item[]> {
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] })
  try {
    const page = await browser.newPage()
    await page.setRequestInterception(true)
    page.on('request', (req: any) => {
      const type = req.resourceType()
      if (['image', 'font', 'media'].includes(type)) req.abort()
      else req.continue()
    })
    await page.setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36')
    const listHtml = await loadPageHtml(page, SOURCE_URL)
    const rawItems = parseListItems(listHtml)
    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - RECENT_DAYS)

    const items: Item[] = []
    for (const raw of rawItems) {
      const detailHtml = await loadPageHtml(page, raw.sourceUrl)
      const publishedDate = extractPublishedDate(detailHtml)
      if (!publishedDate) continue
      if (localDateAtNyNoon(publishedDate).getTime() < cutoff.getTime()) continue

      const eventLine = raw.body.split('\n').find(l => /L[’'`]\s*Chaim|Lchaim|Shalom Zachor/i.test(l)) || null
      const { eventStartAt, deleteAt, confidence } = inferEventDateTime(publishedDate, eventLine)
      const base = {
        ...raw,
        publishedDate,
        eventLine,
        eventStartAt,
        displayAt: localDateAtNyNoon(publishedDate),
        deleteAt,
        confidence,
        type: typeFor(raw.body),
      }
      items.push({ ...base, text: buildText(base) })
    }
    return items
  } finally {
    await browser.close()
  }
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const includePast = process.argv.includes('--include-past')
  const now = new Date()
  const fetchedItems = await fetchItems()
  const items = fetchedItems.filter(i => includePast || i.deleteAt > now)

  if (dryRun) {
    console.log(JSON.stringify({
      ok: true,
      dryRun: true,
      recentDays: RECENT_DAYS,
      noDateDisplayDays: NO_DATE_DISPLAY_DAYS,
      fetchedRecent: fetchedItems.length,
      considered: items.length,
      items: items.map(i => ({ sourceUrl: i.sourceUrl, publishedDate: i.publishedDate, eventStartAt: i.eventStartAt?.toISOString() || null, deleteAt: i.deleteAt.toISOString(), confidence: i.confidence, text: i.text })),
    }, null, 2))
    return
  }

  let added = 0
  let updated = 0
  let skippedDuplicates = 0
  let deletedDuplicates = 0
  for (const item of items) {
    const duplicateKey = mazelTovDuplicateKey(item.text)
    const metadata = JSON.stringify({
      source: 'chabadinfo',
      sourceUrl: item.sourceUrl,
      publishedDate: item.publishedDate,
      eventLine: item.eventLine,
      eventStartAt: item.eventStartAt?.toISOString() || null,
      displayAt: item.displayAt.toISOString(),
      deleteAt: item.deleteAt.toISOString(),
      confidence: item.confidence,
      duplicateKey,
    })

    const existing = await prisma.announcement.findFirst({
      where: {
        submittedByName: SOURCE_NAME,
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
      submittedByName: SOURCE_NAME,
      zipCode: '11213',
      area: 'Crown Heights',
      approvalStatus: 'APPROVED' as const,
      reviewedBy: 'chabadinfo-importer',
      reviewedAt: new Date(),
      sentAt: item.displayAt,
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

  console.log(JSON.stringify({ ok: true, recentDays: RECENT_DAYS, noDateDisplayDays: NO_DATE_DISPLAY_DAYS, fetchedRecent: fetchedItems.length, considered: items.length, added, updated, skippedDuplicates, deletedDuplicates }))
}

main().catch(async err => {
  await prisma.$disconnect().catch(() => {})
  console.error(err)
  process.exit(1)
}).finally(async () => {
  await prisma.$disconnect().catch(() => {})
})
