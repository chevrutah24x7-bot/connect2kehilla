import prisma from './db'
import { normalizeArea, normalizeCity } from './fuzzy'

const CATEGORY_REPLY_TTL_MS = 10 * 60 * 1000
const TORAH_REMINDER_TOPIC_PREFIX = 'torah_class:'

export type TorahIntent =
  | { type: 'list'; zip: string | null; area: string | null }
  | { type: 'today'; zip: string | null; area: string | null }
  | { type: 'detail'; index: number }
  | { type: 'remind'; index: number | null }
  | { type: 'add_menu' }
  | { type: 'add_submit'; raw: string }
  | { type: 'report_error' }
  | { type: 'unsubscribe_all' }

function titleCase(s: string) {
  return s.replace(/\w\S*/g, t => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase())
}

function normalizeTopic(topic: string | null | undefined): string {
  const t = (topic || 'General Torah').trim()
  return titleCase(t.replace(/[_-]+/g, ' '))
}

function normalizeAudience(a: string | null | undefined): string {
  const x = (a || 'all').toLowerCase().trim()
  if (['m', 'man', 'men', 'male', 'boys', 'boy'].includes(x)) return 'men'
  if (['w', 'woman', 'women', 'female', 'girls', 'girl', 'ladies'].includes(x)) return 'women'
  if (['all', 'everyone', 'mixed', 'family', 'families'].includes(x)) return 'all'
  return x || 'all'
}

function audienceLabel(a: string | null | undefined): string {
  const n = normalizeAudience(a)
  if (n === 'men') return 'men'
  if (n === 'women') return 'women'
  if (n === 'all') return 'all'
  return n
}

function extractZip(input: string): string | null {
  return input.match(/\b(\d{5})\b/)?.[1] || null
}

function extractArea(input: string): string | null {
  const cleaned = input
    .replace(/\b\d{5}\b/g, ' ')
    .replace(/torah\s*class(?:es)?|torah|class(?:es)?|shiur(?:im)?|lesson(?:s)?|урок(?:и|ов)?|тора|сегодня|today/gi, ' ')
    .trim()
  if (!cleaned) return null
  return normalizeArea(cleaned) || normalizeCity(cleaned) || titleCase(cleaned)
}

export function detectTorahClassIntent(body: string): TorahIntent | null {
  const raw = body.trim()
  const lower = raw.toLowerCase()
  const upper = raw.toUpperCase()

  if (/^(?:ADD|POST|NEW)\s+(?:TORAH\s+)?(?:CLASS|SHIUR)\b/i.test(raw) || /^(?:ДОБАВИТЬ|НОВЫЙ)\s+(?:УРОК|ШИУР)\b/i.test(raw)) {
    const rest = raw.replace(/^(?:ADD|POST|NEW)\s+(?:TORAH\s+)?(?:CLASS|SHIUR)\b:?\s*/i, '').replace(/^(?:ДОБАВИТЬ|НОВЫЙ)\s+(?:УРОК|ШИУР)\b:?\s*/i, '').trim()
    if (rest.length > 25 && /rabbi|раввин|topic|тема|schedule|время|zip|address|адрес/i.test(rest)) {
      return { type: 'add_submit', raw: rest }
    }
    return { type: 'add_menu' }
  }

  if (/^(?:TORAH|CLASS|SHIUR|УРОК|ТОРА)\s+(?:ERROR|REPORT|ОШИБКА|ИСПРАВИТЬ)$/i.test(raw) || /^[Ee8]$/.test(raw)) {
    return { type: 'report_error' }
  }

  const hasTorah = /torah\s*class|torah|shiur|shiurim|class|lesson|урок|тора|шиур/i.test(raw)
  if (!hasTorah) return null

  if (/today|сегодня/i.test(raw)) return { type: 'today', zip: extractZip(raw), area: extractArea(raw) }
  if (/remind|reminder|напом|уведом/i.test(raw)) return { type: 'remind', index: null }
  if (/stop|unsubscribe|отпис/i.test(raw)) return { type: 'unsubscribe_all' }

  const num = raw.match(/^\s*(\d{1,2})\s*$/)?.[1]
  if (num) return { type: 'detail', index: parseInt(num, 10) }

  return { type: 'list', zip: extractZip(raw), area: extractArea(raw) }
}

async function activeClasses(whereExtra: any = {}) {
  const now = new Date()
  return prisma.torahClass.findMany({
    where: {
      isActive: true,
      approvalStatus: 'APPROVED',
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      ...whereExtra,
    },
    orderBy: [{ topic: 'asc' }, { audience: 'asc' }, { schedule: 'asc' }],
  })
}

function locationWhere(zip: string | null, area: string | null): any {
  if (zip) return { zipCode: zip }
  if (area) return { area: { contains: area, mode: 'insensitive' } }
  return {}
}

function dayNames(date = new Date()) {
  const en = date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'America/New_York' })
  return [en, en.slice(0, 3)]
}

function scheduleIsToday(schedule: string): boolean {
  const s = schedule.toLowerCase()
  if (/daily|every day|ежеднев/i.test(s)) return true
  const [full, short] = dayNames()
  if (s.includes(full.toLowerCase()) || s.includes(short.toLowerCase())) return true
  const aliases: Record<string, string[]> = {
    Sunday: ['sun', 'sunday', 'воскрес'], Monday: ['mon', 'monday', 'понед'], Tuesday: ['tue', 'tues', 'tuesday', 'втор'], Wednesday: ['wed', 'wednesday', 'сред'], Thursday: ['thu', 'thur', 'thurs', 'thursday', 'четв'], Friday: ['fri', 'friday', 'пят'], Saturday: ['sat', 'shabbos', 'shabbat', 'saturday', 'субб'],
  }
  return (aliases[full] || []).some(a => s.includes(a))
}

export async function formatTorahClassMenu(userId: string, zip: string | null, area: string | null): Promise<string> {
  const classes = await activeClasses(locationWhere(zip, area))
  if (classes.length === 0) {
    const loc = zip || area || 'your area'
    return `📚 Torah Classes — ${loc}\n\nNo registered classes yet.\n\nReply 5 to add a class.\nReply TORAH CLASS 11213 for another ZIP.`
  }

  const groups = new Map<string, { topic: string; audience: string; count: number }>()
  for (const c of classes) {
    const topic = normalizeTopic(c.topic)
    const audience = audienceLabel(c.audience)
    const key = `${topic}||${audience}`
    const g = groups.get(key) || { topic, audience, count: 0 }
    g.count++
    groups.set(key, g)
  }

  const items = [...groups.values()].sort((a, b) => a.topic.localeCompare(b.topic) || a.audience.localeCompare(b.audience))
  const loc = zip || area || classes[0]?.area || 'Torah Classes'
  let msg = `📚 Torah Classes — ${loc}\n\n`
  items.slice(0, 20).forEach((g, i) => {
    msg += `${i + 1}. ${g.topic} — ${g.audience} (${g.count})\n`
  })
  msg += `\nReply number for details.\n5. Add a class\n6. Classes today\n8. Report an error`

  await prisma.query.create({
    data: {
      userId,
      rawMessage: `__TORAH_CLASS_LIST__${JSON.stringify({ zip, area, items })}`,
      parsedCategory: 'torah_class_session',
      parsedZip: zip,
      parsedArea: area,
      parsedIntent: 'INFO',
      responseText: msg,
      processedAt: new Date(),
    },
  })

  return msg
}

async function recentTorahSession(userId: string): Promise<any | null> {
  const recent = await prisma.query.findFirst({
    where: {
      userId,
      rawMessage: { startsWith: '__TORAH_CLASS_LIST__' },
      createdAt: { gte: new Date(Date.now() - CATEGORY_REPLY_TTL_MS) },
    },
    orderBy: { createdAt: 'desc' },
  })
  if (!recent) return null
  try { return JSON.parse(recent.rawMessage.replace('__TORAH_CLASS_LIST__', '')) } catch { return null }
}

export async function handleTorahNumberReply(userId: string, body: string): Promise<string | null> {
  const num = parseInt(body.trim(), 10)
  if (!num || num < 1 || num > 20) return null

  const session = await recentTorahSession(userId)
  if (!session) return null

  if (num === 5) return formatAddTorahClassInstructions()
  if (num === 6) return formatTodayTorahClasses(userId, session.zip, session.area)
  if (num === 8) return formatTorahErrorInstructions()

  const item = session.items?.[num - 1]
  if (!item) return null
  return formatTorahClassDetails(userId, item.topic, item.audience, session.zip, session.area)
}

export async function formatTorahClassDetails(userId: string, topic: string, audience: string, zip: string | null, area: string | null): Promise<string> {
  const classes = await activeClasses({
    ...locationWhere(zip, area),
    topic: { equals: topic, mode: 'insensitive' },
  })
  const filtered = classes.filter(c => audienceLabel(c.audience) === audienceLabel(audience))
  if (filtered.length === 0) return 'No classes found for this category now. Reply TORAH CLASS 11213 to refresh.'

  let msg = `📚 ${normalizeTopic(topic)} — ${audienceLabel(audience)} (${filtered.length})\n\n`
  filtered.slice(0, 6).forEach((c, i) => {
    msg += `${i + 1}. ${c.rabbi}\n`
    if (c.shul) msg += `   🕍 ${c.shul}\n`
    if (c.address) msg += `   📍 ${c.address}\n`
    msg += `   🕐 ${c.schedule}\n`
    if (c.contactPhone) msg += `   📞 ${c.contactPhone}\n`
    if (c.contactEmail) msg += `   📧 ${c.contactEmail}\n`
    if (c.description) msg += `   ${c.description}\n`
    msg += '\n'
  })
  msg += 'Reply REMIND 1 to get a reminder 1 hour before a class.\n5. Add a class\n6. Classes today\n8. Report an error'

  await prisma.query.create({
    data: {
      userId,
      rawMessage: `__TORAH_CLASS_DETAIL__${JSON.stringify({ ids: filtered.map(c => c.id) })}`,
      parsedCategory: 'torah_class_detail_session',
      parsedZip: zip,
      parsedArea: area,
      parsedIntent: 'INFO',
      responseText: msg,
      processedAt: new Date(),
    },
  })
  return msg
}

export async function formatTodayTorahClasses(userId: string, zip: string | null, area: string | null): Promise<string> {
  const classes = (await activeClasses(locationWhere(zip, area))).filter(c => scheduleIsToday(c.schedule))
  if (classes.length === 0) return `📚 Torah Classes Today\n\nNo classes registered for today${zip ? ` in ${zip}` : area ? ` in ${area}` : ''}.\n\nReply TORAH CLASS 11213 to browse categories.`
  let msg = `📚 Torah Classes Today${zip ? ` — ${zip}` : area ? ` — ${area}` : ''}\n\n`
  classes.slice(0, 8).forEach((c, i) => {
    msg += `${i + 1}. ${normalizeTopic(c.topic)} — ${audienceLabel(c.audience)}\n`
    msg += `   ${c.rabbi}${c.shul ? ` @ ${c.shul}` : ''}\n`
    if (c.address) msg += `   📍 ${c.address}\n`
    msg += `   🕐 ${c.schedule}\n\n`
  })
  msg += 'Reply REMIND 1 for a 1-hour reminder.\n8. Report an error'
  await prisma.query.create({ data: { userId, rawMessage: `__TORAH_CLASS_DETAIL__${JSON.stringify({ ids: classes.map(c => c.id) })}`, parsedCategory: 'torah_class_today_session', parsedIntent: 'INFO', responseText: msg, processedAt: new Date() } })
  return msg
}

export function formatAddTorahClassInstructions(): string {
  return `➕ Add a Torah class\n\nReply in this format:\nADD CLASS\nRabbi: Rabbi Name\nTopic: Gemara\nAudience: men/women/all\nShul: Shul name\nAddress: 123 Kingston Ave\nZIP: 11213\nSchedule: Mondays 8:00 PM\nContact: 718-555-1234\n\nNew classes are reviewed before going live.`
}

export function formatTorahErrorInstructions(): string {
  return `⚠️ Report Torah class error\n\nPlease reply:\nTORAH ERROR\nClass/rabbi:\nWhat is wrong:\nCorrect info:\n\nWe'll review and fix it.`
}

function field(raw: string, names: string[]): string | null {
  for (const n of names) {
    const re = new RegExp(`^\\s*${n}\\s*[:=-]\\s*(.+)$`, 'im')
    const m = raw.match(re)
    if (m) return m[1].trim()
  }
  return null
}

export async function submitTorahClass(from: string, raw: string): Promise<string> {
  const rabbi = field(raw, ['Rabbi', 'Rav', 'Teacher', 'Раввин', 'Рав'])
  const topic = field(raw, ['Topic', 'Subject', 'Тема'])
  const schedule = field(raw, ['Schedule', 'Time', 'When', 'Время', 'Расписание'])
  const contact = field(raw, ['Contact', 'Phone', 'Телефон', 'Контакт'])
  if (!rabbi || !topic || !schedule || !contact) return formatAddTorahClassInstructions()

  await prisma.torahClass.create({
    data: {
      rabbi,
      topic,
      schedule,
      contactPhone: contact,
      shul: field(raw, ['Shul', 'Synagogue', 'Синагога', 'Шул']),
      address: field(raw, ['Address', 'Адрес']),
      zipCode: field(raw, ['ZIP', 'Zip', 'ZipCode', 'Индекс']) || extractZip(raw),
      area: field(raw, ['Area', 'Neighborhood', 'Район']) || extractArea(raw),
      audience: normalizeAudience(field(raw, ['Audience', 'For', 'Для', 'Аудитория'])),
      language: field(raw, ['Language', 'Lang', 'Язык']),
      description: field(raw, ['Description', 'Note', 'Описание', 'Примечание']),
      submittedVia: `sms:${from}`,
      approvalStatus: 'PENDING',
      isActive: false,
    },
  })

  return '✅ Thank you. The Torah class was submitted for review.\n\nAfter approval it will appear in Torah Class search.'
}

export async function subscribeToTorahReminder(userId: string, classIndex: number | null): Promise<string> {
  const recent = await prisma.query.findFirst({
    where: { userId, rawMessage: { startsWith: '__TORAH_CLASS_DETAIL__' }, createdAt: { gte: new Date(Date.now() - CATEGORY_REPLY_TTL_MS) } },
    orderBy: { createdAt: 'desc' },
  })
  if (!recent) return 'Reply TORAH CLASS 11213, choose a class category, then reply REMIND 1.'
  let ids: string[] = []
  try { ids = JSON.parse(recent.rawMessage.replace('__TORAH_CLASS_DETAIL__', '')).ids || [] } catch {}
  const id = ids[(classIndex || 1) - 1]
  if (!id) return 'I could not find that class number. Reply REMIND 1, REMIND 2, etc.'

  const c = await prisma.torahClass.findUnique({ where: { id } })
  if (!c) return 'That class is no longer available.'

  const topic = `${TORAH_REMINDER_TOPIC_PREFIX}${id}`
  await prisma.subscription.upsert({
    where: { userId_topic_scopeKey: { userId, topic, scopeKey: 'global' } },
    create: { userId, topic, scopeKey: 'global', zipCode: c.zipCode, area: c.area, isActive: true },
    update: { isActive: true, zipCode: c.zipCode || undefined, area: c.area || undefined },
  })
  return `✅ Reminder set for ${normalizeTopic(c.topic)} with ${c.rabbi}.\n\nWe'll remind you about 1 hour before the class. Reply TORAH STOP to cancel Torah reminders.`
}

export async function unsubscribeTorahReminders(userId: string): Promise<string> {
  const updated = await prisma.subscription.updateMany({ where: { userId, topic: { startsWith: TORAH_REMINDER_TOPIC_PREFIX }, isActive: true }, data: { isActive: false } })
  if (updated.count === 0) return 'You do not have active Torah class reminders.'
  return `✅ Torah class reminders cancelled (${updated.count}).`
}

export async function handleTorahClassIntent(intent: TorahIntent, userId: string, from: string): Promise<string> {
  if (intent.type === 'list') return formatTorahClassMenu(userId, intent.zip, intent.area)
  if (intent.type === 'today') return formatTodayTorahClasses(userId, intent.zip, intent.area)
  if (intent.type === 'add_menu') return formatAddTorahClassInstructions()
  if (intent.type === 'add_submit') return submitTorahClass(from, intent.raw)
  if (intent.type === 'report_error') return formatTorahErrorInstructions()
  if (intent.type === 'unsubscribe_all') return unsubscribeTorahReminders(userId)
  if (intent.type === 'remind') return subscribeToTorahReminder(userId, intent.index)
  if (intent.type === 'detail') return (await handleTorahNumberReply(userId, String(intent.index))) || 'Reply TORAH CLASS 11213 to see current Torah classes.'
  return 'Reply TORAH CLASS 11213 to see current Torah classes.'
}

export function parseTorahReminderNumber(body: string): number | null {
  const m = body.trim().match(/^(?:REMIND|REMINDER|НАПОМНИТЬ|НАПОМНИ)\s+(\d{1,2})$/i)
  return m ? parseInt(m[1], 10) : null
}
