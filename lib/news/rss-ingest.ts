import crypto from 'crypto'
import prisma from '@/lib/db'
import { normalizeNewsCategory, type NewsCategory } from './areas'
import { fingerprintNews } from './service'

type RssItem = {
  title: string
  link: string | null
  guid: string | null
  description: string
  pubDate: Date | null
}

export type NewsIngestResult = {
  ok: boolean
  dryRun: boolean
  sourcesChecked: number
  created: number
  duplicates: number
  skipped: number
  errors: Array<{ source: string; error: string }>
}

const AREA_PATTERNS: Array<{ category: NewsCategory; patterns: RegExp[] }> = [
  { category: 'boro_park', patterns: [/boro(?:ugh)? park/i, /\bbp\b/i, /13th ave/i, /16th ave/i] },
  { category: 'williamsburg', patterns: [/williamsburg/i, /\bwmsbg\b/i, /lee ave/i, /bedford ave/i, /flushing ave/i] },
  { category: 'crown_heights', patterns: [/crown heights/i, /kingston ave/i, /eastern parkway/i, /770/i] },
  { category: 'brooklyn', patterns: [/flatbush/i, /midwood/i, /avenue j/i, /avenue m/i, /ocean p(?:ark)?w(?:ay)?/i, /brooklyn/i] },
  { category: 'queens', patterns: [/queens/i, /kew gardens/i, /forest hills/i, /hillcrest/i, /far rockaway/i] },
  { category: 'five_towns', patterns: [/five towns/i, /cedarhurst/i, /lawrence/i, /woodmere/i, /inwood/i, /hewlett/i] },
  { category: 'staten_island', patterns: [/staten island/i] },
  { category: 'bronx', patterns: [/bronx/i, /riverdale/i] },
  { category: 'israel', patterns: [/israel/i, /jerusalem/i, /yerushalayim/i, /idf/i, /gaza/i, /hamas/i, /hezbollah/i] },
]

const SKIP_PATTERNS = [
  /sponsored/i,
  /advertorial/i,
  /paid post/i,
  /coupon/i,
  /sale ends/i,
  /discount code/i,
  /subscribe to our newsletter/i,
]

function decodeEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
}

function stripHtml(input: string): string {
  return decodeEntities(input)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tag(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, 'i'))
  return m ? decodeEntities(m[1]).trim() : null
}

function parseRss(xml: string): RssItem[] {
  const itemBlocks = Array.from(xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)).map(m => m[1])
  const entryBlocks = itemBlocks.length ? [] : Array.from(xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi)).map(m => m[1])
  const blocks = itemBlocks.length ? itemBlocks : entryBlocks

  return blocks.map(block => {
    const atomLink = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i)?.[1] || null
    const rawDate = tag(block, 'pubDate') || tag(block, 'updated') || tag(block, 'published')
    const date = rawDate ? new Date(rawDate) : null
    return {
      title: stripHtml(tag(block, 'title') || ''),
      link: stripHtml(tag(block, 'link') || '') || atomLink,
      guid: stripHtml(tag(block, 'guid') || tag(block, 'id') || '') || null,
      description: stripHtml(tag(block, 'description') || tag(block, 'summary') || tag(block, 'content:encoded') || ''),
      pubDate: date && !Number.isNaN(date.getTime()) ? date : null,
    }
  }).filter(item => item.title || item.description)
}

function classify(defaultCategory: string | null | undefined, title: string, description: string): NewsCategory {
  const text = `${title}\n${description}`
  for (const rule of AREA_PATTERNS) {
    if (rule.patterns.some(pattern => pattern.test(text))) return rule.category
  }
  return normalizeNewsCategory(defaultCategory || '') || 'world'
}

function summarize(title: string, description: string): string {
  const titleText = title.replace(/\s+/g, ' ').trim()
  const body = description.replace(/\s+/g, ' ').trim()
  const text = body && body.length > titleText.length + 20 ? `${titleText}: ${body}` : titleText || body
  return text.length <= 220 ? text : text.slice(0, 219).trimEnd() + '…'
}

function externalId(sourceHandle: string | null, item: RssItem): string {
  const stable = item.guid || item.link || `${item.title}|${item.pubDate?.toISOString() || ''}`
  return crypto.createHash('sha256').update(`${sourceHandle || 'rss'}|${stable}`).digest('hex')
}

export async function ingestRssNews(options?: { dryRun?: boolean; limitPerSource?: number; includeDisabled?: boolean }): Promise<NewsIngestResult> {
  const dryRun = Boolean(options?.dryRun)
  const limitPerSource = Math.max(1, Math.min(options?.limitPerSource || 5, 25))
  const result: NewsIngestResult = { ok: true, dryRun, sourcesChecked: 0, created: 0, duplicates: 0, skipped: 0, errors: [] }

  const sources = await prisma.newsSource.findMany({
    where: { type: 'rss' as any, ...(options?.includeDisabled ? {} : { enabled: true }) },
    orderBy: { label: 'asc' },
  })

  for (const source of sources) {
    if (!source.url) continue
    result.sourcesChecked++
    try {
      const response = await fetch(source.url, { headers: { 'user-agent': 'Connect2Kehilla NewsBot/1.0 (+https://connect2kehilla.org)' } })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const xml = await response.text()
      const items = parseRss(xml).slice(0, limitPerSource)
      for (const item of items) {
        const summary = summarize(item.title, item.description)
        if (!summary || summary.length < 20 || SKIP_PATTERNS.some(pattern => pattern.test(summary))) {
          result.skipped++
          continue
        }
        const category = classify(source.defaultCategory, item.title, item.description)
        const sourceExternalId = externalId(source.handle, item)
        const fingerprint = fingerprintNews(summary, source.label)
        const existing = await prisma.newsItem.findFirst({
          where: { OR: [{ sourceId: source.id, sourceExternalId }, { contentFingerprint: fingerprint }] },
          select: { id: true },
        })
        if (existing) {
          result.duplicates++
          continue
        }
        if (dryRun) {
          result.created++
          continue
        }
        const now = new Date()
        await prisma.newsItem.create({
          data: {
            sourceId: source.id,
            sourceLabel: source.label,
            sourceType: 'rss',
            sourceUrl: item.link,
            sourceExternalId,
            sourcePublishedAt: item.pubDate,
            category,
            area: category,
            title: item.title || null,
            summary,
            contentFingerprint: fingerprint,
            status: 'pending_review',
            needsConfirmation: source.requiresConfirmation,
            confirmedBy: source.requiresConfirmation ? [] : [source.label],
            publicAttribution: source.url ? `Source: ${source.label}` : null,
            internalSources: [{ type: 'rss', label: source.label, url: source.url, itemUrl: item.link }],
            visibleFrom: null,
            expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
            moderationFlags: [],
            telegramStatus: 'pending',
            mediaPolicy: 'text_only',
          },
        })
        result.created++
      }
    } catch (error: any) {
      result.ok = false
      result.errors.push({ source: source.label, error: error?.message || 'unknown_error' })
    }
  }

  return result
}
