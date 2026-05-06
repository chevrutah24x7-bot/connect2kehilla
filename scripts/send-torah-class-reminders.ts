import prisma from '../lib/db'
import { sendSMS } from '../lib/twilio'

const TOPIC_PREFIX = 'torah_class:'
const WINDOW_BEFORE_MIN = 45
const WINDOW_AFTER_MIN = 75

function parseTime(s: string): { hour: number; minute: number } | null {
  const m = s.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(AM|PM)\b/i)
  if (!m) return null
  let hour = parseInt(m[1], 10)
  const minute = m[2] ? parseInt(m[2], 10) : 0
  const ap = m[3].toUpperCase()
  if (ap === 'PM' && hour !== 12) hour += 12
  if (ap === 'AM' && hour === 12) hour = 0
  return { hour, minute }
}

function dayAliases(date: Date): string[] {
  const full = date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'America/New_York' }).toLowerCase()
  const short = full.slice(0, 3)
  const map: Record<string, string[]> = {
    sunday: ['sun', 'sunday', 'воскрес'],
    monday: ['mon', 'monday', 'понед'],
    tuesday: ['tue', 'tues', 'tuesday', 'втор'],
    wednesday: ['wed', 'wednesday', 'сред'],
    thursday: ['thu', 'thur', 'thurs', 'thursday', 'четв'],
    friday: ['fri', 'friday', 'пят'],
    saturday: ['sat', 'saturday', 'shabbos', 'shabbat', 'субб'],
  }
  return map[full] || [short, full]
}

function isScheduledToday(schedule: string, now: Date): boolean {
  const s = schedule.toLowerCase()
  if (/daily|every day|ежеднев/i.test(s)) return true
  return dayAliases(now).some(a => s.includes(a))
}

function classStartToday(schedule: string, now: Date): Date | null {
  if (!isScheduledToday(schedule, now)) return null
  const t = parseTime(schedule)
  if (!t) return null
  const d = new Date(now)
  d.setHours(t.hour, t.minute, 0, 0)
  return d
}

function shouldSendReminder(schedule: string, now: Date, lastSentAt: Date | null): boolean {
  const start = classStartToday(schedule, now)
  if (!start) return false
  const minUntil = (start.getTime() - now.getTime()) / 60000
  if (minUntil < WINDOW_BEFORE_MIN || minUntil > WINDOW_AFTER_MIN) return false
  if (lastSentAt) {
    const sameLocalDay = lastSentAt.toLocaleDateString('en-US', { timeZone: 'America/New_York' }) === now.toLocaleDateString('en-US', { timeZone: 'America/New_York' })
    if (sameLocalDay) return false
  }
  return true
}

async function main() {
  const now = new Date()
  const subs = await prisma.subscription.findMany({
    where: { isActive: true, topic: { startsWith: TOPIC_PREFIX } },
    include: { user: true },
  })

  let sent = 0, skipped = 0, failed = 0
  for (const sub of subs) {
    const classId = sub.topic.slice(TOPIC_PREFIX.length)
    const torahClass = await prisma.torahClass.findFirst({
      where: { id: classId, isActive: true, approvalStatus: 'APPROVED' },
    })
    if (!torahClass || !sub.user.phone) { skipped++; continue }
    if (!shouldSendReminder(torahClass.schedule, now, sub.lastSentAt)) { skipped++; continue }

    const msg = `📚 Torah class reminder\n\n${torahClass.topic || 'Torah'} with ${torahClass.rabbi}\n${torahClass.shul ? `🕍 ${torahClass.shul}\n` : ''}${torahClass.address ? `📍 ${torahClass.address}\n` : ''}🕐 ${torahClass.schedule}\n\nReply TORAH STOP to cancel Torah reminders.`
    const ok = await sendSMS(sub.user.phone, msg)
    if (ok) {
      await prisma.subscription.update({ where: { id: sub.id }, data: { lastSentAt: now } })
      sent++
    } else failed++
  }

  console.log(JSON.stringify({ ok: failed === 0, sent, skipped, failed, checked: subs.length }))
}

main().catch(err => { console.error(err); process.exit(1) }).finally(() => prisma.$disconnect())
