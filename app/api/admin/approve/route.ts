// Admin approve/reject API
// POST /api/admin/approve { type: "business" | "charity", id: string, action: "approve" | "reject", reason?: string }

import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'

function checkAuth(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization')
  const token = authHeader?.replace('Bearer ', '')
  const adminPass = process.env.ADMIN_PASSWORD || process.env.CRON_SECRET
  return Boolean(adminPass && token === adminPass)
}

export async function POST(request: NextRequest) {
  if (!checkAuth(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: any
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { type, id, action, reason } = body

  if (!type || !id || !action) {
    return NextResponse.json({ error: 'Missing required fields: type, id, action' }, { status: 400 })
  }
  if (!['business', 'charity', 'announcement', 'torah_class'].includes(type)) {
    return NextResponse.json({ error: 'Invalid type' }, { status: 400 })
  }
  if (!['approve', 'reject'].includes(action)) {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  }

  const newStatus = action === 'approve' ? 'APPROVED' : 'REJECTED'
  const updateData: any = {
    approvalStatus: newStatus,
    reviewedAt: new Date(),
    reviewedBy: 'admin',
  }
  if (action === 'reject' && reason) {
    updateData.rejectionReason = reason
  }

  try {
    if (type === 'business') {
      const updated = await prisma.business.update({
        where: { id },
        data: updateData,
      })
      return NextResponse.json({ ok: true, id: updated.id, approvalStatus: updated.approvalStatus })
    } else if (type === 'charity') {
      const updated = await prisma.charityRequest.update({
        where: { id },
        data: updateData,
      })
      return NextResponse.json({ ok: true, id: updated.id, approvalStatus: updated.approvalStatus })
    } else if (type === 'torah_class') {
      const updated = await prisma.torahClass.update({
        where: { id },
        data: updateData,
      })
      // Notify submitter via SMS — best-effort (don't break the API response)
      if (updated.submittedByPhone) {
        const { sendSMS } = await import('@/lib/twilio')
        const text = action === 'approve'
          ? `✅ Connect2Kehilla:\nYour Torah class submission for ${updated.rabbiName} at ${updated.synagogueName} has been approved! It's now visible in search results.\n\nReply MENU for options, STOP to opt out.`
          : `Connect2Kehilla:\nYour Torah class submission was not approved at this time.${reason ? ` Reason: ${reason}` : ''} You can resubmit by texting TORAH and choosing option 4.\n\nReply MENU for options, STOP to opt out.`
        sendSMS(updated.submittedByPhone, text).catch((e: any) => console.error('SMS notify failed:', e?.message))
      }
      // Edit Telegram message if it was posted there
      if (updated.telegramMessageId && process.env.TELEGRAM_ADMIN_CHAT_ID) {
        const { markMessageDecided, formatTorahApprovalMessage } = await import('@/lib/telegram')
        markMessageDecided(
          process.env.TELEGRAM_ADMIN_CHAT_ID,
          updated.telegramMessageId,
          formatTorahApprovalMessage(updated),
          newStatus as 'APPROVED' | 'REJECTED',
          'admin (web)',
        ).catch((e: any) => console.error('Telegram edit failed:', e?.message))
      }
      return NextResponse.json({ ok: true, id: updated.id, approvalStatus: updated.approvalStatus })
    } else {
      // announcement (mazel tov / simcha)
      if (action === 'approve') {
        // Approval triggers broadcast
        const { approveAndBroadcast } = await import('@/lib/mazel-tov')
        const result = await approveAndBroadcast(id, 'admin')
        return NextResponse.json({ ok: true, id, approvalStatus: 'APPROVED', sent: result.sent, failed: result.failed })
      } else {
        const { rejectAnnouncement } = await import('@/lib/mazel-tov')
        await rejectAnnouncement(id, reason, 'admin')
        return NextResponse.json({ ok: true, id, approvalStatus: 'REJECTED' })
      }
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
