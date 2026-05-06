import prisma from '@/lib/db'
import { sendSMS } from '@/lib/twilio'
import { isShabbatNow } from '@/lib/is-shabbat'
import { formatNewsList } from './format'
import { type NewsCategory } from './areas'

export async function publishApprovedNewsDigest(category: NewsCategory, options?: { limit?: number; dryRun?: boolean }) {
  if (isShabbatNow()) {
    return { ok: true, skipped: 'shabbat', sent: 0, failed: 0, recipients: 0 }
  }
  const now = new Date()
  const items = await prisma.newsItem.findMany({
    where: {
      status: 'approved',
      category,
      expiresAt: { gt: now },
      OR: [{ visibleFrom: null }, { visibleFrom: { lte: now } }],
    },
    orderBy: [{ sourcePublishedAt: 'desc' }, { approvedAt: 'desc' }, { createdAt: 'desc' }],
    take: options?.limit || 10,
  })
  if (items.length === 0) return { ok: true, skipped: 'no_items', sent: 0, failed: 0, recipients: 0 }

  const subs = await prisma.subscription.findMany({
    where: { topic: 'news', area: category, isActive: true, user: { isBlocked: false, phone: { not: null } } },
    include: { user: true },
  })
  const body = formatNewsList(category, items)
  let sent = 0, failed = 0
  for (const sub of subs) {
    const phone = sub.user.phone
    if (!phone) continue
    if (options?.dryRun) { sent++; continue }
    const ok = await sendSMS(phone, body)
    if (ok) sent++; else failed++
    await prisma.newsDelivery.createMany({
      data: items.map(item => ({ newsItemId: item.id, userId: sub.userId, phone, status: ok ? 'sent' : 'failed' })),
      skipDuplicates: true,
    })
  }
  return { ok: true, sent, failed, recipients: subs.length }
}
