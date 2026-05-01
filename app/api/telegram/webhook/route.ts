// app/api/telegram/webhook/route.ts
// Telegram bot webhook — receives callback_query updates when an admin
// taps an Approve/Reject inline button on a moderation message.
//
// Flow:
//   1. Verify X-Telegram-Bot-Api-Secret-Token header (set when webhook
//      was registered via setWebhook).
//   2. Parse callback_data → "torah_approve:<id>" / "torah_reject:<id>".
//   3. Update DB row, edit the message to remove buttons, send SMS to
//      submitter.
//
// Register the webhook once with: scripts/setup-telegram-webhook.ts <PUBLIC_URL>

import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import {
  verifyWebhookSecret,
  parseCallbackData,
  answerCallbackQuery,
  markMessageDecided,
  formatTorahApprovalMessage,
} from '@/lib/telegram'
import { sendSMS } from '@/lib/twilio'

export async function POST(request: NextRequest) {
  // ── 1. Verify secret ──
  const secretHeader = request.headers.get('X-Telegram-Bot-Api-Secret-Token')
  if (!verifyWebhookSecret(secretHeader)) {
    console.warn('Telegram webhook: invalid secret')
    return new NextResponse('Forbidden', { status: 403 })
  }

  let body: any
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON' }, { status: 400 })
  }

  // We only handle callback_query (button taps). Plain text replies in the
  // moderation group are ignored — admins can talk freely without triggering
  // anything. (Future: a "/reject <id> reason..." command could be added.)
  const cb = body.callback_query
  if (!cb) {
    return NextResponse.json({ ok: true, ignored: 'not a callback_query' })
  }

  const parsed = parseCallbackData(cb.data)
  if (!parsed) {
    await answerCallbackQuery(cb.id, '❓ Unknown action')
    return NextResponse.json({ ok: true, ignored: 'unknown callback_data' })
  }

  if (parsed.domain !== 'torah') {
    await answerCallbackQuery(cb.id, '❓ Unknown domain')
    return NextResponse.json({ ok: true, ignored: 'unknown domain' })
  }

  const reviewer = cb.from?.username
    ? `@${cb.from.username}`
    : `${cb.from?.first_name ?? 'admin'}`
  const chatId = cb.message?.chat?.id
  const messageId = cb.message?.message_id

  try {
    // Idempotency — refuse double-decisions but tell the admin clearly
    const existing = await prisma.torahClass.findUnique({ where: { id: parsed.id } })
    if (!existing) {
      await answerCallbackQuery(cb.id, '⚠️ Submission not found (id mismatch)', true)
      return NextResponse.json({ ok: false, error: 'not_found' }, { status: 404 })
    }
    if (existing.approvalStatus !== 'PENDING') {
      await answerCallbackQuery(
        cb.id,
        `Already ${existing.approvalStatus.toLowerCase()} by ${existing.reviewedBy ?? 'admin'}`,
        true,
      )
      return NextResponse.json({ ok: true, alreadyDecided: existing.approvalStatus })
    }

    if (parsed.action === 'approve') {
      const cls = await prisma.torahClass.update({
        where: { id: parsed.id },
        data: {
          approvalStatus: 'APPROVED',
          reviewedAt: new Date(),
          reviewedBy: reviewer,
        },
      })

      // Edit the moderation message to remove buttons + show stamp
      if (chatId && messageId) {
        await markMessageDecided(chatId, messageId, formatTorahApprovalMessage(cls), 'APPROVED', reviewer)
      }
      await answerCallbackQuery(cb.id, '✅ Approved')

      // Notify submitter via SMS — best-effort
      if (cls.submittedByPhone) {
        const text =
          `✅ Connect2Kehilla:\n` +
          `Your Torah class submission for ${cls.rabbiName} at ${cls.synagogueName} ` +
          `has been approved! It's now visible in search results.\n\n` +
          `Reply MENU for options, STOP to opt out.`
        sendSMS(cls.submittedByPhone, text).catch(err =>
          console.error('SMS notify (approve) failed:', err?.message)
        )
      }
      return NextResponse.json({ ok: true, action: 'approve', id: parsed.id })
    }

    // ── Reject ──
    const cls = await prisma.torahClass.update({
      where: { id: parsed.id },
      data: {
        approvalStatus: 'REJECTED',
        reviewedAt: new Date(),
        reviewedBy: reviewer,
        rejectionReason: 'Rejected by admin',
      },
    })

    if (chatId && messageId) {
      await markMessageDecided(chatId, messageId, formatTorahApprovalMessage(cls), 'REJECTED', reviewer)
    }
    await answerCallbackQuery(cb.id, '❌ Rejected')

    if (cls.submittedByPhone) {
      const text =
        `Connect2Kehilla:\n` +
        `Your Torah class submission was not approved at this time. ` +
        `You can resubmit with corrections by texting TORAH and choosing option 4.\n\n` +
        `Reply MENU for options, STOP to opt out.`
      sendSMS(cls.submittedByPhone, text).catch(err =>
        console.error('SMS notify (reject) failed:', err?.message)
      )
    }
    return NextResponse.json({ ok: true, action: 'reject', id: parsed.id })
  } catch (err: any) {
    console.error('Webhook handler error:', err?.message)
    await answerCallbackQuery(cb.id, '⚠️ Error — see server logs').catch(() => {})
    return NextResponse.json({ ok: false, error: err?.message }, { status: 500 })
  }
}

// Health-check / sanity ping
export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'telegram-webhook',
    env: {
      hasToken: !!process.env.TELEGRAM_BOT_TOKEN,
      hasChatId: !!process.env.TELEGRAM_ADMIN_CHAT_ID,
      hasSecret: !!process.env.TELEGRAM_WEBHOOK_SECRET,
    },
  })
}
