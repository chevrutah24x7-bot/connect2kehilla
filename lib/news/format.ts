import { categoryLabel } from './areas'

export const NEWS_MENU = `📰 JEWISH NEWS
Get short Jewish news by area.

NEWS - all New York local news
NEWS 11213 - ZIP / neighborhood only
NEWS BP - Boro Park only
NEWS CH - Crown Heights only
NEWS ISRAEL
NEWS WORLD

Subscribe:
NEWS 11213 SUB
SUB NEWS BP
SUB NEWS WORLD

Shows latest 10 approved items.
No news sent on Shabbos.`

export const NEWS_HELP = NEWS_MENU

type Item = {
  summary: string
  sourceLabel: string
  sourcePublishedAt?: Date | null
  approvedAt?: Date | null
  createdAt: Date
}

export type TelegramNewsMedia = {
  type?: string | null
  approved?: boolean | null
  isAd?: boolean | null
  credit?: string | null
  originSourceLabel?: string | null
}

export type TelegramNewsItem = {
  category: string
  summary: string
  sourceLabel: string
  sourceType?: string | null
  sourceUrl?: string | null
  publicAttribution?: string | null
  internalSources?: unknown
  confirmedBy?: string[] | null
  mediaCredit?: string | null
  mediaPolicy?: string | null
  media?: TelegramNewsMedia[] | null
}

function truncate(input: string, max = 120): string {
  const oneLine = input.replace(/\s+/g, ' ').trim()
  return oneLine.length <= max ? oneLine : oneLine.slice(0, max - 1).trimEnd() + '…'
}

function timeLabel(d: Date): string {
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }).format(d)
}

function cleanAttribution(input: string): string {
  return input.replace(/\s+/g, ' ').trim()
}

function ensureXHandle(label: string): string {
  const cleaned = cleanAttribution(label).replace(/^(?:source:\s*)?/i, '')
  if (cleaned.includes('@')) return cleaned
  const compact = cleaned.replace(/^x\/?twitter[:\s-]*/i, '').replace(/\s+/g, '')
  return compact ? `@${compact}` : cleaned
}

function internalSourcesList(internalSources: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(internalSources)) return internalSources.filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
  if (internalSources && typeof internalSources === 'object') {
    const maybeSources = (internalSources as Record<string, unknown>).sources
    if (Array.isArray(maybeSources)) return maybeSources.filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
  }
  return []
}

function sourceStringValue(source: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return null
}

function isXBased(item: TelegramNewsItem): boolean {
  if ((item.sourceType || '').toLowerCase() === 'x_account') return true
  if ((item.sourceUrl || '').match(/(?:^|\.)x\.com|(?:^|\.)twitter\.com/i)) return true
  return internalSourcesList(item.internalSources).some(source => {
    const type = sourceStringValue(source, ['type', 'sourceType', 'platform'])?.toLowerCase()
    const url = sourceStringValue(source, ['url', 'sourceUrl'])
    return type === 'x_account' || type === 'x' || type === 'twitter' || Boolean(url?.match(/(?:^|\.)x\.com|(?:^|\.)twitter\.com/i))
  })
}

function xAttribution(item: TelegramNewsItem): string | null {
  const internalX = internalSourcesList(item.internalSources).find(source => {
    const type = sourceStringValue(source, ['type', 'sourceType', 'platform'])?.toLowerCase()
    const url = sourceStringValue(source, ['url', 'sourceUrl'])
    return type === 'x_account' || type === 'x' || type === 'twitter' || Boolean(url?.match(/(?:^|\.)x\.com|(?:^|\.)twitter\.com/i))
  })
  const handle = internalX ? sourceStringValue(internalX, ['handle', 'account', 'label', 'sourceLabel', 'name']) : null
  const label = handle || item.sourceLabel
  if (!label?.trim()) return null
  return `Source: ${ensureXHandle(label)} on X`
}

function publicSourceAttribution(item: TelegramNewsItem): string {
  const trimmedPublic = item.publicAttribution?.trim()
  if (isXBased(item)) {
    return xAttribution(item) || (trimmedPublic ? cleanAttribution(trimmedPublic) : `Source: ${item.sourceLabel}`)
  }
  if (trimmedPublic) {
    const cleaned = cleanAttribution(trimmedPublic)
    return /^(source|sources|confirmed by|photo|video):/i.test(cleaned) ? cleaned : `Source: ${cleaned}`
  }
  if (item.confirmedBy?.length) return `Sources: ${item.confirmedBy.map(cleanAttribution).filter(Boolean).join(', ')}`
  return item.sourceUrl ? `Source: ${item.sourceLabel}\n${item.sourceUrl}` : `Source: ${item.sourceLabel}`
}

export function approvedPublishableMedia(item: TelegramNewsItem): TelegramNewsMedia[] {
  if (item.mediaPolicy !== 'media_allowed') return []
  return (item.media || []).filter(media => Boolean(media.approved) && !media.isAd && ['image', 'video'].includes(String(media.type || '')))
}

export function visibleMediaCredit(item: TelegramNewsItem): string | null {
  const direct = item.mediaCredit?.trim()
  if (direct) return cleanAttribution(direct)
  const creditedMedia = approvedPublishableMedia(item).find(media => media.credit?.trim() || media.originSourceLabel?.trim())
  if (!creditedMedia) return null
  const label = (creditedMedia.credit || creditedMedia.originSourceLabel || '').trim()
  if (!label) return null
  if (/^(photo|video|photo\/video):/i.test(label)) return cleanAttribution(label)
  const prefix = creditedMedia.type === 'video' ? 'Video' : creditedMedia.type === 'image' ? 'Photo' : 'Photo/video'
  return `${prefix}: ${cleanAttribution(label)}`
}

export function validateTelegramNewsItem(item: TelegramNewsItem): string[] {
  const errors: string[] = []
  if (!item.summary?.trim()) errors.push('telegram_news_summary_required')
  if (isXBased(item) && !xAttribution(item)) errors.push('x_twitter_source_attribution_required')
  if (approvedPublishableMedia(item).length > 0 && !visibleMediaCredit(item)) errors.push('media_credit_required')
  return errors
}

export function formatNewsList(category: string, items: Item[], options?: { zip?: string | null }): string {
  const label = categoryLabel(category)
  if (items.length === 0) {
    return `${label} News\n\nNo approved recent items yet.\nTry NEWS WORLD, NEWS ISRAEL, NEWS BK.`
  }
  const shown = items.slice(0, 4)
  const lines = [`${label} News (${shown.length})`, '']
  shown.forEach((item, i) => {
    const when = item.sourcePublishedAt || item.approvedAt || item.createdAt
    lines.push(`${i + 1}. ${truncate(item.summary, 105)}`)
    lines.push(`Source: ${item.sourceLabel}, ${timeLabel(when)}`)
    if (i < shown.length - 1) lines.push('')
  })
  const subTarget = options?.zip || category.toUpperCase().replace(/_/g, ' ')
  lines.push('')
  lines.push(`Subscribe: NEWS ${subTarget} SUB`)
  lines.push('Menu: NEWS ?')
  return lines.join('\n').trim()
}

export function formatTelegramNewsPost(item: TelegramNewsItem): string {
  const validationErrors = validateTelegramNewsItem(item)
  if (validationErrors.length) throw new Error(`Cannot format Telegram news post: ${validationErrors.join(', ')}`)
  const mediaCredit = visibleMediaCredit(item)
  const footer = [publicSourceAttribution(item), mediaCredit].filter(Boolean).join('\n')
  return [`📰 ${categoryLabel(item.category)}`, truncate(item.summary, 800), '', footer].join('\n').trim()
}
