import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { isShabbatNow } from '@/lib/is-shabbat'
import { createManualNewsCandidate } from '@/lib/news/service'
import { validateTelegramNewsItem } from '@/lib/news/format'

function checkAuth(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization')
  const token = authHeader?.replace('Bearer ', '')
  const adminPass = process.env.ADMIN_PASSWORD || process.env.CRON_SECRET
  return Boolean(adminPass && token === adminPass)
}

export async function GET(request: NextRequest) {
  if (!checkAuth(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { searchParams } = new URL(request.url)
  const status = searchParams.get('status') || 'pending_review'
  const category = searchParams.get('category') || undefined
  const items = await prisma.newsItem.findMany({
    where: { status: status as any, ...(category ? { category } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: { source: true, media: true },
  })
  const sources = await prisma.newsSource.findMany({ orderBy: { label: 'asc' }, take: 200 })
  return NextResponse.json({ items, sources, shabbat: isShabbatNow() })
}

export async function POST(request: NextRequest) {
  if (!checkAuth(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await request.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })

  if (body.action === 'create_manual') {
    if (!body.sourceLabel || !body.category || !body.summary) {
      return NextResponse.json({ error: 'sourceLabel, category, summary required' }, { status: 400 })
    }
    const item = await createManualNewsCandidate({
      sourceLabel: body.sourceLabel,
      category: body.category,
      summary: body.summary,
      sourceUrl: body.sourceUrl,
      sourceExternalId: body.sourceExternalId,
      title: body.title,
      zipCode: body.zipCode,
      status: body.status || 'pending_review',
      approvedBy: 'admin',
      publicAttribution: body.publicAttribution,
      internalSources: body.internalSources,
      mediaCredit: body.mediaCredit,
      confirmedBy: Array.isArray(body.confirmedBy) ? body.confirmedBy : [],
      moderationFlags: Array.isArray(body.moderationFlags) ? body.moderationFlags : [],
      mediaPolicy: body.mediaPolicy || 'text_only',
      media: Array.isArray(body.media) ? body.media : [],
    })
    return NextResponse.json({ ok: true, item })
  }

  const { id, action } = body
  if (!id || !['approve', 'reject', 'duplicate', 'edit'].includes(action)) {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  }
  if (action === 'approve' && isShabbatNow()) {
    return NextResponse.json({ error: 'News approval/publishing is paused during Shabbos' }, { status: 409 })
  }
  if (action === 'approve') {
    const existing = await prisma.newsItem.findUnique({ where: { id }, include: { media: true } })
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (!existing.summary?.trim() || existing.summary.length > 240) return NextResponse.json({ error: 'Approved news needs a non-empty summary up to 240 chars' }, { status: 400 })
    if (!existing.sourceLabel?.trim()) return NextResponse.json({ error: 'Approved news needs source attribution' }, { status: 400 })
    const validationErrors = validateTelegramNewsItem(existing as any)
    if (validationErrors.length) {
      return NextResponse.json({ error: `Cannot approve news for Telegram: ${validationErrors.join(', ')}` }, { status: 400 })
    }
    const flags = existing.moderationFlags.map(flag => flag.toLowerCase())
    const blockedAd = flags.some(flag => ['ad', 'advertising', 'promotion', 'sponsored', 'flyer', 'coupon', 'marketing'].includes(flag)) || existing.media.some(media => media.isAd && media.approved)
    if (blockedAd && !body.overrideAdReview) return NextResponse.json({ error: 'Ad/promotional media cannot be approved without explicit override/cleanup' }, { status: 400 })
    const sensitiveMedia = flags.some(flag => ['graphic', 'privacy', 'minor', 'minors', 'victim', 'victims', 'medical_scene', 'license_plate', 'lashon_hara', 'media_only', 'image_only', 'video_only', 'unverified_clip'].includes(flag))
    if (sensitiveMedia && existing.mediaPolicy !== 'media_allowed' && !body.manualReviewConfirmed) {
      return NextResponse.json({ error: 'Sensitive/graphic/media-only items require manual media review before approval' }, { status: 400 })
    }
  }
  const now = new Date()
  const data: any = { reviewedAt: now, reviewedBy: 'admin' }
  if (action === 'approve') Object.assign(data, { status: 'approved', approvedAt: now, approvedBy: 'admin', visibleFrom: now, telegramStatus: 'pending' })
  if (action === 'reject') Object.assign(data, { status: 'rejected', rejectionReason: body.reason || null })
  if (action === 'duplicate') Object.assign(data, { status: 'duplicate', rejectionReason: body.reason || 'duplicate' })
  if (action === 'edit') {
    if (body.summary) data.summary = body.summary
    if (body.category) data.category = body.category
    if (body.title !== undefined) data.title = body.title
    if (body.moderationFlags) data.moderationFlags = body.moderationFlags
    if (body.publicAttribution !== undefined) data.publicAttribution = body.publicAttribution || null
    if (body.internalSources !== undefined) data.internalSources = body.internalSources
    if (body.mediaCredit !== undefined) data.mediaCredit = body.mediaCredit || null
    if (Array.isArray(body.confirmedBy)) data.confirmedBy = body.confirmedBy
    if (body.confirmationNotes !== undefined) data.confirmationNotes = body.confirmationNotes || null
    if (body.mediaPolicy) data.mediaPolicy = body.mediaPolicy
    if (body.telegramStatus) data.telegramStatus = body.telegramStatus
  }
  const item = await prisma.newsItem.update({ where: { id }, data })
  return NextResponse.json({ ok: true, item })
}
