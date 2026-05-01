// app/api/cron/torah-reminders/route.ts
// Vercel Cron — runs every 15 minutes during waking hours (NY local).
// Sends an SMS reminder ~1 hour before each Torah class to all subscribers.
//
// Schedule (registered in vercel.json):
//   */15 5-23 * * *   (every 15 min, 5am–11:59pm ET)
//
// Logic:
//   1. Compute current NY local time (America/New_York, with DST).
//   2. Find APPROVED + active classes whose dayOfWeek matches today AND
//      whose start time is between (now+50min) and (now+70min).
//   3. For each match, fan out to active subscribers, skipping anyone
//      who already received a reminder for this subscription within
//      the last 23 hours (dedup against double-firing).
//   4. Send via Twilio sendSMS(); record lastReminderAt on success.

import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { sendSMS } from '@/lib/twilio'

export const maxDuration = 60

// ─────────────────────────────────────────────
// Time helpers — NY local time with DST
// ─────────────────────────────────────────────

interface NYTimeNow {
  dayOfWeek: number   // 0..6 (Sun..Sat)
  minutesSinceMidnight: number
  iso: string         // human-readable
}

function nyNow(): NYTimeNow {
  const now = new Date()
  // Intl.DateTimeFormat with timeZone — handles DST automatically
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts = fmt.formatToParts(now)
  const weekdayMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  }
  const weekday = parts.find(p => p.type === 'weekday')?.value ?? 'Sun'
  const hour = parseInt(parts.find(p => p.type === 'hour')?.value ?? '0', 10)
  const minute = parseInt(parts.find(p => p.type === 'minute')?.value ?? '0', 10)
  return {
    dayOfWeek: weekdayMap[weekday] ?? 0,
    minutesSinceMidnight: hour * 60 + minute,
    iso: `${weekday} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} ET`,
  }
}

function parseHHMM(t: string): number | null {
  const m = t.match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const h = parseInt(m[1], 10)
  const min = parseInt(m[2], 10)
  if (h < 0 || h > 23 || min < 0 || min > 59) return null
  return h * 60 + min
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

// ─────────────────────────────────────────────
// Auth (same pattern as other cron routes)
// ─────────────────────────────────────────────

function isAuthed(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization')
  const { searchParams } = new URL(request.url)
  const secret = searchParams.get('secret') || authHeader?.replace('Bearer ', '')
  if (secret === process.env.CRON_SECRET) return true
  if (request.headers.get('x-vercel-cron')) return true
  return false
}

// ─────────────────────────────────────────────
// Reminder body
// ─────────────────────────────────────────────

function buildReminderText(c: {
  rabbiName: string
  synagogueName: string
  address: string
  startTime: string
  topic?: string | null
  language: string
}): string {
  const lines = [
    `📖 Torah class reminder — starts in ~1 hour`,
    '',
    `👨‍🏫 ${c.rabbiName}`,
    `🕍 ${c.synagogueName}`,
    `🕗 ${c.startTime} (ET)`,
  ]
  if (c.topic) lines.push(`📜 ${c.topic}`)
  lines.push(`🗣 ${c.language}`)
  lines.push(`📍 ${c.address}`)
  lines.push('')
  lines.push('Reply STOP <number> after viewing the list to unsubscribe.')
  return lines.join('\n')
}

// ─────────────────────────────────────────────
// Main handler
// ─────────────────────────────────────────────

export async function GET(request: NextRequest) {
  if (!isAuthed(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const ny = nyNow()
  const lo = ny.minutesSinceMidnight + 50  // 50 min from now
  const hi = ny.minutesSinceMidnight + 70  // 70 min from now

  // Fetch all approved active classes for today's day-of-week.
  // (Filter by time client-side because startTime is stored as text.)
  const todays = await prisma.torahClass.findMany({
    where: {
      approvalStatus: 'APPROVED',
      isActive: true,
      daysOfWeek: { has: ny.dayOfWeek },
    },
  })

  const matching = todays.filter(c => {
    const m = parseHHMM(c.startTime)
    return m !== null && m >= lo && m <= hi
  })

  let sent = 0
  let failed = 0
  let skipped = 0
  const sentDetails: Array<{ classId: string; rabbiName: string; subscribers: number }> = []

  // Dedup window — don't reminder the same subscription twice in 23 hours
  const dedupCutoff = new Date(Date.now() - 23 * 60 * 60 * 1000)

  for (const cls of matching) {
    const subs = await prisma.torahClassSubscription.findMany({
      where: {
        classId: cls.id,
        isActive: true,
        OR: [
          { lastReminderAt: null },
          { lastReminderAt: { lt: dedupCutoff } },
        ],
      },
      include: { user: true },
    })

    let perClassSent = 0
    for (const sub of subs) {
      // Skip blocked users (STOP)
      if (sub.user.isBlocked) { skipped++; continue }
      if (!sub.user.phone) { skipped++; continue }

      const ok = await sendSMS(sub.user.phone, buildReminderText(cls))
      if (ok) {
        sent++
        perClassSent++
        await prisma.torahClassSubscription.update({
          where: { id: sub.id },
          data: { lastReminderAt: new Date() },
        })
      } else {
        failed++
      }
    }

    sentDetails.push({
      classId: cls.id,
      rabbiName: cls.rabbiName,
      subscribers: perClassSent,
    })
  }

  return NextResponse.json({
    ok: true,
    nyTime: ny.iso,
    todayDayOfWeek: DAY_NAMES[ny.dayOfWeek],
    todaysClassesTotal: todays.length,
    matchingClasses: matching.length,
    sent,
    failed,
    skipped,
    details: sentDetails,
  })
}
