import fs from 'fs'
import prisma from '@/lib/db'
import { isShabbatNow } from '@/lib/is-shabbat'
import { formatTelegramNewsPost } from './format'

type PublishResult = {
  ok: boolean
  id: string
  status: 'published' | 'skipped' | 'failed'
  messageId?: string
  reason?: string
  dryRun?: boolean
}

type TelegramResponse = {
  ok: boolean
  result?: { message_id?: number }
  description?: string
}

const SENSITIVE_MEDIA_FLAGS = new Set([
  'ad',
  'advertising',
  'promotion',
  'sponsored',
  'flyer',
  'coupon',
  'graphic',
  'privacy',
  'private',
  'minor',
  'minors',
  'victim',
  'victims',
  'medical_scene',
  'license_plate',
  'lashon_hara',
  'unverified_clip',
])

function hasAdFlag(flags: string[]): boolean {
  return flags.some(flag => ['ad', 'advertising', 'promotion', 'sponsored', 'flyer', 'coupon', 'marketing'].includes(flag.toLowerCase()))
}

function requiresManualMediaReview(flags: string[]): boolean {
  return flags.some(flag => SENSITIVE_MEDIA_FLAGS.has(flag.toLowerCase()))
}

function telegramConfig() {
  const token = process.env.TELEGRAM_BOT_TOKEN || process.env.NEWS_TELEGRAM_BOT_TOKEN
  const chatId = process.env.TELEGRAM_NEWS_CHANNEL_ID || process.env.NEWS_TELEGRAM_CHANNEL_ID
  return { token, chatId }
}

async function callTelegram(method: string, body: FormData | Record<string, unknown>): Promise<TelegramResponse> {
  const { token } = telegramConfig()
  if (!token) throw new Error('Missing TELEGRAM_BOT_TOKEN/NEWS_TELEGRAM_BOT_TOKEN')
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    body: body instanceof FormData ? body : JSON.stringify(body),
    headers: body instanceof FormData ? undefined : { 'content-type': 'application/json' },
  })
  const json = await res.json().catch(() => null) as TelegramResponse | null
  if (!res.ok || !json?.ok) throw new Error(json?.description || `Telegram ${method} failed with HTTP ${res.status}`)
  return json
}

function appendMedia(form: FormData, media: { telegramFileId: string | null; sourceUrl: string | null; localPath: string | null }) {
  if (media.telegramFileId) {
    form.append('media', media.telegramFileId)
  } else if (media.localPath) {
    const blob = new Blob([fs.readFileSync(media.localPath)])
    form.append('media', blob, media.localPath.split('/').pop() || 'news-media')
  } else if (media.sourceUrl) {
    form.append('media', media.sourceUrl)
  }
}

async function publishTelegramItem(item: any, dryRun: boolean): Promise<PublishResult> {
  if (item.telegramMessageId || item.telegramStatus === 'published') {
    return { ok: true, id: item.id, status: 'skipped', reason: 'already_published' }
  }
  if (hasAdFlag(item.moderationFlags || [])) {
    await prisma.newsItem.update({ where: { id: item.id }, data: { telegramStatus: 'skipped' } })
    return { ok: true, id: item.id, status: 'skipped', reason: 'ad_or_promotion' }
  }
  if (item.mediaPolicy === 'manual_review' || requiresManualMediaReview(item.moderationFlags || [])) {
    await prisma.newsItem.update({ where: { id: item.id }, data: { telegramStatus: 'needs_manual_review' } })
    return { ok: true, id: item.id, status: 'skipped', reason: 'manual_media_review_required' }
  }

  const text = formatTelegramNewsPost(item)
  const approvedMedia = (item.media || []).filter((m: any) => m.approved && !m.isAd && ['image', 'video'].includes(m.type))
  const media = item.mediaPolicy === 'media_allowed' ? approvedMedia[0] : null

  if (dryRun) return { ok: true, id: item.id, status: 'published', dryRun: true }

  const { chatId } = telegramConfig()
  if (!chatId) throw new Error('Missing TELEGRAM_NEWS_CHANNEL_ID/NEWS_TELEGRAM_CHANNEL_ID')

  let messageId: string | undefined
  if (media) {
    const form = new FormData()
    form.append('chat_id', chatId)
    form.append('caption', text)
    appendMedia(form, media)
    const response = await callTelegram(media.type === 'video' ? 'sendVideo' : 'sendPhoto', form)
    messageId = response.result?.message_id?.toString()
  } else {
    const response = await callTelegram('sendMessage', {
      chat_id: chatId,
      text,
      disable_web_page_preview: false,
    })
    messageId = response.result?.message_id?.toString()
  }

  await prisma.newsItem.update({
    where: { id: item.id },
    data: { telegramStatus: 'published', telegramMessageId: messageId || null, telegramPublishedAt: new Date() },
  })
  return { ok: true, id: item.id, status: 'published', messageId }
}

export async function publishApprovedNewsToTelegram(options?: { limit?: number; dryRun?: boolean }): Promise<{ ok: boolean; skipped?: string; results: PublishResult[] }> {
  if (isShabbatNow()) return { ok: true, skipped: 'shabbat', results: [] }

  const now = new Date()
  const items = await prisma.newsItem.findMany({
    where: {
      status: 'approved',
      telegramMessageId: null,
      NOT: { telegramStatus: 'published' },
      expiresAt: { gt: now },
      OR: [{ visibleFrom: null }, { visibleFrom: { lte: now } }],
    },
    include: { media: true },
    orderBy: [{ sourcePublishedAt: 'asc' }, { approvedAt: 'asc' }, { createdAt: 'asc' }],
    take: options?.limit || 25,
  })

  const results: PublishResult[] = []
  for (const item of items) {
    try {
      results.push(await publishTelegramItem(item, Boolean(options?.dryRun)))
    } catch (error: any) {
      await prisma.newsItem.update({ where: { id: item.id }, data: { telegramStatus: 'failed' } }).catch(() => null)
      results.push({ ok: false, id: item.id, status: 'failed', reason: error?.message || 'unknown_error' })
    }
  }
  return { ok: true, results }
}
