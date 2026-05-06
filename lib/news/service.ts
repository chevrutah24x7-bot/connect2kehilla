import crypto from 'crypto'
import prisma from '@/lib/db'
import { isShabbatNow } from '@/lib/is-shabbat'
import { NEWS_MENU, formatNewsList, validateTelegramNewsItem } from './format'
import { NEWS_ZIP_TO_CATEGORY, categoryLabel, normalizeNewsCategory, scopeKeyForNews, type NewsCategory } from './areas'

export type NewsSmsIntent =
  | { type: 'menu' | 'help' }
  | { type: 'list'; category: NewsCategory; zip?: string | null; unknownZip?: string | null }
  | { type: 'subscribe'; category: NewsCategory; zip?: string | null }
  | { type: 'unsubscribe'; category?: NewsCategory | null; zip?: string | null; allNews: boolean }

function tokensWithoutNewsPrefix(body: string): string[] {
  return body.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean)
}

export function parseNewsSms(body: string): NewsSmsIntent | null {
  const trimmed = body.trim()
  const upper = trimmed.toUpperCase().replace(/\s+/g, ' ')
  if (upper === 'NEWS' || upper === 'N') return { type: 'list', category: 'new_york' }
  if (upper === 'NEWS ?' || upper === 'N ?' || upper === 'NEWS HELP' || upper === 'N HELP' || upper === 'HELP NEWS') return { type: 'help' }
  if (/^(?:NEWS|N) (?:STOP|UNSUB|UNSUBSCRIBE|CANCEL)$/.test(upper)) return { type: 'unsubscribe', allNews: true }

  let m = upper.match(/^(?:UNSUB|UNSUBSCRIBE|CANCEL|STOP) NEWS(?: (.+))?$/)
  if (m) {
    const arg = m[1]?.trim()
    if (!arg || arg === 'ALL') return { type: 'unsubscribe', allNews: true }
    const zip = /^\d{5}$/.test(arg) ? arg : null
    const category = normalizeNewsCategory(arg)
    return { type: 'unsubscribe', category, zip, allNews: false }
  }

  m = upper.match(/^(?:SUB|SUBSCRIBE) NEWS(?: (.+))?$/)
  if (m) {
    const arg = m[1]?.trim()
    if (!arg) return { type: 'menu' }
    const zip = /^\d{5}$/.test(arg) ? arg : null
    const category = normalizeNewsCategory(arg)
    return category ? { type: 'subscribe', category, zip } : { type: 'menu' }
  }

  if (/^(?:NEWS|N)\b/.test(upper)) {
    const parts = tokensWithoutNewsPrefix(upper)
    parts.shift()
    const isSub = parts[parts.length - 1] === 'SUB' || parts[parts.length - 1] === 'SUBSCRIBE'
    const isUnsub = ['STOP', 'UNSUB', 'UNSUBSCRIBE', 'CANCEL'].includes(parts[parts.length - 1] || '')
    if (isSub) parts.pop()
    if (isUnsub) parts.pop()
    const arg = parts.join(' ').trim()
    if (!arg) return isUnsub ? { type: 'unsubscribe', allNews: true } : { type: 'list', category: 'new_york' }
    if (isUnsub && arg === 'ALL') return { type: 'unsubscribe', allNews: true }
    const zip = /^\d{5}$/.test(arg) ? arg : null
    const category = normalizeNewsCategory(arg)
    if (isUnsub) return { type: 'unsubscribe', category, zip, allNews: false }
    if (category) return isSub ? { type: 'subscribe', category, zip } : { type: 'list', category, zip }
    if (zip) return { type: 'list', category: 'world', unknownZip: zip }
    return { type: 'menu' }
  }

  return null
}

export async function handleNewsSms(intent: NewsSmsIntent, userId: string): Promise<string> {
  if (intent.type === 'menu' || intent.type === 'help') return NEWS_MENU

  if (intent.type === 'unsubscribe') {
    const where: any = { userId, topic: 'news', isActive: true }
    if (!intent.allNews && intent.category) where.scopeKey = scopeKeyForNews(intent.category, intent.zip)
    if (!intent.allNews && !intent.category) return '❓ Which News subscription? Try UNSUB NEWS, or UNSUB NEWS BP.'
    const updated = await prisma.subscription.updateMany({ where, data: { isActive: false } })
    if (updated.count === 0) return intent.allNews ? "You weren't subscribed to News." : `You weren't subscribed to News: ${categoryLabel(intent.category)}.`
    return intent.allNews ? '✅ Unsubscribed from all News updates.' : `✅ Unsubscribed from News: ${categoryLabel(intent.category)}.`
  }

  if (intent.type === 'subscribe') {
    const label = categoryLabel(intent.category)
    await prisma.subscription.upsert({
      where: { userId_topic_scopeKey: { userId, topic: 'news', scopeKey: scopeKeyForNews(intent.category, intent.zip) } },
      create: { userId, topic: 'news', scopeKey: scopeKeyForNews(intent.category, intent.zip), zipCode: intent.zip || null, area: intent.category, isActive: true },
      update: { isActive: true, zipCode: intent.zip || null, area: intent.category },
    })
    const loc = intent.zip ? `${label} (${intent.zip})` : label
    const replyTarget = intent.zip || intent.category.toUpperCase().replace(/_/g, ' ')
    return `✅ Subscribed to News: ${loc}\nYou will receive approved local news digests, never on Shabbos.\nReply NEWS ${replyTarget} anytime for latest 10.\nReply UNSUB NEWS to cancel.`
  }

  if (intent.type === 'list' && intent.unknownZip) {
    return `📰 JEWISH NEWS\n\nWe don't have a local news area for ZIP ${intent.unknownZip} yet.\nTry NEWS WORLD, NEWS ISRAEL, NEWS BK, or reply NEWS for the menu.`
  }

  if (intent.type === 'list') {
    const now = new Date()
    const localNyCategories = ['boro_park', 'williamsburg', 'crown_heights', 'brooklyn', 'staten_island', 'queens', 'five_towns', 'bronx']
    const categoryWhere = intent.category === 'new_york' ? { in: localNyCategories } : intent.category
    const items = await prisma.newsItem.findMany({
      where: {
        status: 'approved',
        category: categoryWhere,
        expiresAt: { gt: now },
        OR: [{ visibleFrom: null }, { visibleFrom: { lte: now } }],
      },
      orderBy: [{ sourcePublishedAt: 'desc' }, { approvedAt: 'desc' }, { createdAt: 'desc' }],
      take: 10,
    })
    return formatNewsList(intent.category, items, { zip: intent.zip })
  }

  return NEWS_MENU
}

export function fingerprintNews(summary: string, sourceLabel: string): string {
  return crypto.createHash('sha256').update(`${sourceLabel}|${summary}`.toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex')
}

export async function createManualNewsCandidate(input: {
  sourceLabel: string
  category: NewsCategory | string
  summary: string
  sourceUrl?: string | null
  sourceExternalId?: string | null
  sourcePublishedAt?: Date | null
  zipCode?: string | null
  title?: string | null
  status?: 'candidate' | 'needs_confirmation' | 'pending_review' | 'approved'
  approvedBy?: string | null
  publicAttribution?: string | null
  internalSources?: unknown
  mediaCredit?: string | null
  confirmedBy?: string[]
  mediaPolicy?: 'text_only' | 'media_allowed' | 'manual_review' | null
  moderationFlags?: string[]
  media?: Array<{
    type: 'image' | 'video' | 'link_preview'
    sourceUrl?: string | null
    localPath?: string | null
    telegramFileId?: string | null
    caption?: string | null
    credit?: string | null
    originSourceId?: string | null
    originSourceLabel?: string | null
    isAd?: boolean
    approved?: boolean
  }>
}) {
  if (isShabbatNow() && input.status === 'approved') {
    throw new Error('News cannot be approved/published during Shabbos window')
  }
  const category = normalizeNewsCategory(input.category) || 'world'
  const now = new Date()
  const status = input.status || 'pending_review'
  if (status === 'approved') {
    const validationErrors = validateTelegramNewsItem({
      category,
      summary: input.summary,
      sourceLabel: input.sourceLabel,
      sourceType: 'manual',
      sourceUrl: input.sourceUrl || null,
      publicAttribution: input.publicAttribution || null,
      internalSources: input.internalSources,
      confirmedBy: input.confirmedBy || [],
      mediaCredit: input.mediaCredit || null,
      mediaPolicy: input.mediaPolicy || 'text_only',
      media: input.media || [],
    })
    if (validationErrors.length) throw new Error(`Cannot approve news for Telegram: ${validationErrors.join(', ')}`)
  }
  return prisma.newsItem.create({
    data: {
      sourceLabel: input.sourceLabel,
      sourceType: 'manual',
      sourceUrl: input.sourceUrl || null,
      sourceExternalId: input.sourceExternalId || null,
      sourcePublishedAt: input.sourcePublishedAt || null,
      category,
      zipCode: input.zipCode || null,
      area: categoryLabel(category),
      title: input.title || null,
      summary: input.summary,
      contentFingerprint: fingerprintNews(input.summary, input.sourceLabel),
      status,
      visibleFrom: status === 'approved' ? now : null,
      expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      approvedAt: status === 'approved' ? now : null,
      approvedBy: status === 'approved' ? input.approvedBy || 'admin' : null,
      reviewedAt: status === 'approved' ? now : null,
      reviewedBy: status === 'approved' ? input.approvedBy || 'admin' : null,
      publicAttribution: input.publicAttribution || null,
      internalSources: input.internalSources === undefined ? undefined : (input.internalSources as any),
      mediaCredit: input.mediaCredit || null,
      confirmedBy: input.confirmedBy || [],
      moderationFlags: input.moderationFlags || [],
      mediaPolicy: input.mediaPolicy || 'text_only',
      telegramStatus: 'pending',
      media: input.media?.length ? {
        create: input.media.map(media => ({
          type: media.type,
          sourceUrl: media.sourceUrl || null,
          localPath: media.localPath || null,
          telegramFileId: media.telegramFileId || null,
          caption: media.caption || null,
          credit: media.credit || null,
          originSourceId: media.originSourceId || null,
          originSourceLabel: media.originSourceLabel || null,
          isAd: Boolean(media.isAd),
          approved: Boolean(media.approved) && !media.isAd,
        })),
      } : undefined,
    },
  })
}

export { NEWS_ZIP_TO_CATEGORY }
