// lib/torah-class.ts
// Torah Class (shiur) feature: list classes by audience+ZIP, multi-step
// wizard for adding a new class, subscribe/unsubscribe to per-class
// 1-hour-before reminders. New submissions go to PENDING and are reviewed
// by an admin (Telegram bridge will be wired in Phase 2).

import prisma from './db'
import { getAreaByZip } from './specials'

// ─────────────────────────────────────────────
// Types & constants
// ─────────────────────────────────────────────

export type TorahAudience = 'MEN' | 'WOMEN' | 'TEENS'

const AUDIENCE_LABEL: Record<TorahAudience, string> = {
  MEN: 'Men',
  WOMEN: 'Women',
  TEENS: 'Bochurim (Teens)',
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const DAY_ALIASES: Record<string, number> = {
  // English
  'sun': 0, 'sunday': 0,
  'mon': 1, 'monday': 1,
  'tue': 2, 'tues': 2, 'tuesday': 2,
  'wed': 3, 'wednesday': 3,
  'thu': 4, 'thur': 4, 'thurs': 4, 'thursday': 4,
  'fri': 5, 'friday': 5,
  'sat': 6, 'saturday': 6, 'shabbos': 6, 'shabbat': 6,
  // Yiddish/Hebrew transliterations
  'zuntog': 0, 'montog': 1, 'dinstog': 2, 'mitvoch': 3, 'donershtog': 4, 'fraytog': 5,
  // Russian
  'вс': 0, 'воскр': 0, 'воскресенье': 0,
  'пн': 1, 'пон': 1, 'понедельник': 1,
  'вт': 2, 'вторник': 2,
  'ср': 3, 'сред': 3, 'среда': 3,
  'чт': 4, 'четв': 4, 'четверг': 4,
  'пт': 5, 'пят': 5, 'пятница': 5,
  'сб': 6, 'суб': 6, 'суббота': 6, 'шабос': 6, 'шабат': 6,
  // Numeric (also handled below)
}

// ─────────────────────────────────────────────
// Marker helpers — DB-backed multi-step state via Query.rawMessage
// ─────────────────────────────────────────────

const SESSION_WINDOW_MS = 15 * 60 * 1000 // 15 min

export const MARKERS = {
  MENU: '__TORAH_MENU__',
  AUDIENCE: '__TORAH_AUDIENCE__',  // followed by audience code, awaiting ZIP
  LIST: '__TORAH_LIST__',          // followed by JSON of class IDs shown
  CATEGORY: '__TORAH_CATEGORY__',  // followed by JSON category filters shown
  WIZARD: '__TORAH_WIZARD__',      // followed by JSON state (step + collected fields)
}

interface WizardState {
  step: number
  rabbiName?: string
  synagogueName?: string
  address?: string
  zipCode?: string
  area?: string | null
  daysOfWeek?: number[]
  startTime?: string
  audience?: TorahAudience
  language?: string
  topic?: string
  contactEmail?: string
}

function packWizardMarker(state: WizardState, originalBody: string): string {
  return `${MARKERS.WIZARD}${JSON.stringify(state)}__BODY:${originalBody}`
}

function unpackWizardMarker(rawMessage: string): WizardState | null {
  if (!rawMessage.startsWith(MARKERS.WIZARD)) return null
  const afterPrefix = rawMessage.slice(MARKERS.WIZARD.length)
  const sepIdx = afterPrefix.indexOf('__BODY:')
  const json = sepIdx >= 0 ? afterPrefix.slice(0, sepIdx) : afterPrefix
  try {
    return JSON.parse(json) as WizardState
  } catch {
    return null
  }
}

function packListMarker(classIds: string[], originalBody: string): string {
  return `${MARKERS.LIST}${JSON.stringify(classIds)}__BODY:${originalBody}`
}

function unpackListMarker(rawMessage: string): string[] | null {
  if (!rawMessage.startsWith(MARKERS.LIST)) return null
  const afterPrefix = rawMessage.slice(MARKERS.LIST.length)
  const sepIdx = afterPrefix.indexOf('__BODY:')
  const json = sepIdx >= 0 ? afterPrefix.slice(0, sepIdx) : afterPrefix
  try {
    const arr = JSON.parse(json)
    return Array.isArray(arr) ? arr : null
  } catch {
    return null
  }
}

interface CategoryOption {
  zip: string
  topic: string | null
  audience: TorahAudience
}

function packCategoryMarker(options: CategoryOption[], originalBody: string): string {
  return `${MARKERS.CATEGORY}${JSON.stringify(options)}__BODY:${originalBody}`
}

function unpackCategoryMarker(rawMessage: string): CategoryOption[] | null {
  if (!rawMessage.startsWith(MARKERS.CATEGORY)) return null
  const afterPrefix = rawMessage.slice(MARKERS.CATEGORY.length)
  const sepIdx = afterPrefix.indexOf('__BODY:')
  const json = sepIdx >= 0 ? afterPrefix.slice(0, sepIdx) : afterPrefix
  try {
    const arr = JSON.parse(json)
    return Array.isArray(arr) ? arr : null
  } catch {
    return null
  }
}

function topicLabel(topic: string | null | undefined): string {
  const t = (topic || 'General Torah').trim()
  return t || 'General Torah'
}

function audienceShort(audience: TorahAudience): string {
  if (audience === 'MEN') return 'men'
  if (audience === 'WOMEN') return 'women'
  return 'bochurim'
}

async function findClassesForZipOrArea(zip: string) {
  let classes = await prisma.torahClass.findMany({
    where: { zipCode: zip, approvalStatus: 'APPROVED', isActive: true },
    orderBy: [{ audience: 'asc' }, { startTime: 'asc' }],
  })
  if (classes.length === 0) {
    const area = getAreaByZip(zip)
    if (area) {
      classes = await prisma.torahClass.findMany({
        where: { area, approvalStatus: 'APPROVED', isActive: true },
        orderBy: [{ audience: 'asc' }, { startTime: 'asc' }],
      })
    }
  }
  return classes
}

export async function formatTorahCategoryMenu(zip: string): Promise<{ text: string; options: CategoryOption[] }> {
  const classes = await findClassesForZipOrArea(zip)
  if (classes.length === 0) {
    return {
      text: [
        `📖 No Torah classes registered near ${zip} yet.`,
        '',
        '4 — Add a new class',
        '8 — Report an error',
      ].join('\n'),
      options: [],
    }
  }

  const counts = new Map<string, { option: CategoryOption; count: number }>()
  for (const c of classes) {
    const option: CategoryOption = { zip, topic: c.topic || null, audience: c.audience as TorahAudience }
    const key = `${topicLabel(option.topic).toLowerCase()}__${option.audience}`
    const prev = counts.get(key)
    if (prev) prev.count++
    else counts.set(key, { option, count: 1 })
  }

  const rows = Array.from(counts.values()).sort((a, b) =>
    topicLabel(a.option.topic).localeCompare(topicLabel(b.option.topic)) || a.option.audience.localeCompare(b.option.audience)
  )
  const options = rows.map(r => r.option)
  const lines = [`📖 Torah classes near ${zip}`, '', 'Reply with a number:']
  rows.forEach((row, i) => {
    lines.push(`${i + 1} — ${topicLabel(row.option.topic)} — ${audienceShort(row.option.audience)} (${row.count})`)
  })
  lines.push('')
  lines.push('5 — Classes today')
  lines.push('8 — Report an error')
  lines.push('')
  lines.push('Counts in parentheses are registered classes, not attendees.')
  return { text: lines.join('\n'), options }
}

async function listClassesByCategory(option: CategoryOption): Promise<{ text: string; classIds: string[] }> {
  const baseWhere: any = {
    audience: option.audience as any,
    approvalStatus: 'APPROVED',
    isActive: true,
  }
  if (option.topic) baseWhere.topic = option.topic
  else baseWhere.OR = [{ topic: null }, { topic: '' }]

  let classes = await prisma.torahClass.findMany({
    where: { ...baseWhere, zipCode: option.zip },
    orderBy: [{ daysOfWeek: 'asc' }, { startTime: 'asc' }],
    take: 10,
  })
  if (classes.length === 0) {
    const area = getAreaByZip(option.zip)
    if (area) {
      classes = await prisma.torahClass.findMany({
        where: { ...baseWhere, area },
        orderBy: [{ daysOfWeek: 'asc' }, { startTime: 'asc' }],
        take: 10,
      })
    }
  }
  if (classes.length === 0) return { text: 'No matching classes found now.', classIds: [] }

  const lines = [`📖 ${topicLabel(option.topic)} — ${audienceShort(option.audience)} (${classes.length})`, '']
  classes.forEach((c, i) => {
    lines.push(`${i + 1}. ${c.rabbiName}`)
    lines.push(`   🕍 ${c.synagogueName}`)
    lines.push(`   📅 ${formatDays(c.daysOfWeek)} ${formatTimeRange(c.startTime)}`)
    lines.push(`   🗣 ${c.language}`)
    lines.push(`   📍 ${c.address}`)
    lines.push('')
  })
  lines.push('Reminder: reply SUB <number> (example SUB 1)')
  lines.push('Report an error: reply 8')
  return { text: lines.join('\n'), classIds: classes.map(c => c.id) }
}

export async function formatTodayClasses(zip?: string): Promise<{ text: string; classIds: string[] }> {
  const nowDay = new Date().toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/New_York' })
  const day = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(nowDay)
  const where: any = { approvalStatus: 'APPROVED', isActive: true, daysOfWeek: { has: day } }
  if (zip) where.zipCode = zip
  const classes = await prisma.torahClass.findMany({ where, orderBy: [{ startTime: 'asc' }], take: 10 })
  if (classes.length === 0) return { text: zip ? `📖 No registered Torah classes today in ${zip}.` : '📖 No registered Torah classes today.', classIds: [] }
  const lines = [zip ? `📖 Torah classes today in ${zip}:` : '📖 Torah classes today:', '']
  classes.forEach((c, i) => {
    lines.push(`${i + 1}. ${c.startTime} — ${c.rabbiName}`)
    if (c.topic) lines.push(`   📜 ${c.topic}`)
    lines.push(`   🕍 ${c.synagogueName}`)
    lines.push(`   📍 ${c.address}`)
    lines.push('')
  })
  lines.push('Reminder: reply SUB <number>')
  return { text: lines.join('\n'), classIds: classes.map(c => c.id) }
}

async function findRecentMarker(userId: string, prefixes: string[]) {
  return prisma.query.findFirst({
    where: {
      userId,
      OR: prefixes.map(p => ({ rawMessage: { startsWith: p } })),
      createdAt: { gte: new Date(Date.now() - SESSION_WINDOW_MS) },
    },
    orderBy: { createdAt: 'desc' },
  })
}

// ─────────────────────────────────────────────
// Top-level menu detection
// ─────────────────────────────────────────────

const TORAH_TRIGGERS = [
  'torah', 'torah class', 'torah classes', 'torah lesson', 'torah lessons',
  'shiur', 'shiurim', 'shiyur', 'shir',
  'tora', 'класс торы', 'урок торы',
]

/** Returns true if the bare body is a top-level "torah class" trigger. */
export function isTorahTrigger(body: string): boolean {
  const t = body.trim().toLowerCase()
  if (!t) return false
  if (TORAH_TRIGGERS.includes(t)) return true
  // Hebrew/Yiddish — case-sensitive
  const trimmed = body.trim()
  if (trimmed === 'שיעור' || trimmed === 'שיעורים') return true
  if (trimmed === 'דף יומי') return true
  return false
}

// ─────────────────────────────────────────────
// Top-level menu rendering
// ─────────────────────────────────────────────

export function formatTorahMenu(): string {
  return [
    '📖 TORAH CLASSES',
    '',
    'Reply with a number:',
    '1 — for Men + ZIP',
    '2 — for Women + ZIP',
    '3 — for Bochurim (Teens) + ZIP',
    '4 — Add a new class',
    '5 — Classes today',
    '8 — Report an error',
    '',
    'Example: "1 11225" or "TORAH 11213"',
    '— or just reply "1" then send your ZIP.',
  ].join('\n')
}

// ─────────────────────────────────────────────
// Listing classes
// ─────────────────────────────────────────────

function audienceFromMenuChoice(choice: string): TorahAudience | null {
  const t = choice.trim()
  if (t === '1') return 'MEN'
  if (t === '2') return 'WOMEN'
  if (t === '3') return 'TEENS'
  return null
}

function formatTimeRange(startTime: string): string {
  return startTime // already HH:MM
}

function formatDays(days: number[]): string {
  if (!days || days.length === 0) return '?'
  if (days.length === 7) return 'daily'
  return days.slice().sort((a, b) => a - b).map(d => DAY_NAMES[d] ?? '?').join('/')
}

export async function listClassesByAudienceZip(
  audience: TorahAudience,
  zip: string,
): Promise<{ text: string; classIds: string[] }> {
  // Try same-zip first
  let classes = await prisma.torahClass.findMany({
    where: {
      audience: audience as any,
      zipCode: zip,
      approvalStatus: 'APPROVED',
      isActive: true,
    },
    orderBy: [{ daysOfWeek: 'asc' }, { startTime: 'asc' }],
    take: 8,
  })

  // Expand to area if no same-zip results
  if (classes.length === 0) {
    const area = getAreaByZip(zip)
    if (area) {
      classes = await prisma.torahClass.findMany({
        where: {
          audience: audience as any,
          area,
          approvalStatus: 'APPROVED',
          isActive: true,
        },
        orderBy: [{ daysOfWeek: 'asc' }, { startTime: 'asc' }],
        take: 8,
      })
    }
  }

  if (classes.length === 0) {
    return {
      text: [
        `📖 No ${AUDIENCE_LABEL[audience]} classes found in ${zip} yet.`,
        '',
        'Be the first — reply 4 to add a Torah class.',
        'Reply MENU for other options.',
      ].join('\n'),
      classIds: [],
    }
  }

  const lines: string[] = [`📖 ${AUDIENCE_LABEL[audience]} — Torah Classes near ${zip}:`, '']
  classes.forEach((c, i) => {
    lines.push(`${i + 1}. ${c.rabbiName}`)
    lines.push(`   🕍 ${c.synagogueName}`)
    lines.push(`   📅 ${formatDays(c.daysOfWeek)} ${formatTimeRange(c.startTime)}`)
    if (c.topic) lines.push(`   📜 ${c.topic}`)
    lines.push(`   🗣 ${c.language}`)
    lines.push(`   📍 ${c.address}`)
    lines.push('')
  })
  lines.push('To get a 1-hour-before reminder:')
  lines.push('  Reply  SUB <number>   (e.g. SUB 1)')
  lines.push('To stop reminders:')
  lines.push('  Reply  STOP <number>  (e.g. STOP 2)')
  lines.push('To report an error: reply 8')

  return { text: lines.join('\n'), classIds: classes.map(c => c.id) }
}

// ─────────────────────────────────────────────
// Wizard — adding a new class
// ─────────────────────────────────────────────

const TOTAL_STEPS = 9

export function formatAddInstructions(): string {
  return [
    '📖 ADD A TORAH CLASS',
    '',
    "We'll ask 9 quick questions. Reply CANCEL anytime to abort.",
    '',
    'Step 1 of 9:',
    "What is the Rabbi's full name?",
    '(e.g. "Rabbi Mendel Shemtov")',
  ].join('\n')
}

function stepPrompt(step: number, state: WizardState): string {
  switch (step) {
    case 2:
      return [
        `Got it: ${state.rabbiName}`,
        '',
        'Step 2 of 9:',
        'What is the name of the synagogue / shul?',
        '(e.g. "Beis Menachem")',
      ].join('\n')
    case 3:
      return [
        `🕍 ${state.synagogueName}`,
        '',
        'Step 3 of 9:',
        'What is the full street address?',
        '(e.g. "770 Eastern Pkwy, Brooklyn NY")',
      ].join('\n')
    case 4:
      return [
        `📍 ${state.address}`,
        '',
        'Step 4 of 9:',
        'ZIP code? (5 digits)',
      ].join('\n')
    case 5:
      return [
        `ZIP: ${state.zipCode}`,
        '',
        'Step 5 of 9:',
        'Which days does the class meet?',
        'Reply with day names separated by space or comma:',
        '  Mon Wed Fri',
        '  Sun, Tue, Thu',
        '  Daily',
      ].join('\n')
    case 6:
      return [
        `📅 ${formatDays(state.daysOfWeek!)}`,
        '',
        'Step 6 of 9:',
        'Start time? (24-hour HH:MM, local NY time)',
        '  Examples: 08:00, 13:30, 20:00',
      ].join('\n')
    case 7:
      return [
        `🕗 ${state.startTime}`,
        '',
        'Step 7 of 9:',
        'Who is this class for?',
        '  1 — Men',
        '  2 — Women',
        '  3 — Bochurim (Teens)',
      ].join('\n')
    case 8:
      return [
        `👥 ${AUDIENCE_LABEL[state.audience!]}`,
        '',
        'Step 8 of 9:',
        'What language is the class in?',
        '(e.g. Yiddish, Hebrew, English, Russian, or other)',
      ].join('\n')
    case 9:
      return [
        `🗣 ${state.language}`,
        '',
        'Step 9 of 9 (final):',
        'Email for admin contact (verification + updates).',
        'This is private — never shown publicly.',
        '(or reply SKIP if you have no email)',
      ].join('\n')
    default:
      return formatAddInstructions()
  }
}

function parseDays(input: string): number[] | null {
  const t = input.trim().toLowerCase()
  if (!t) return null
  if (t === 'daily' || t === 'every day' || t === 'каждый день') return [0, 1, 2, 3, 4, 5, 6]

  const parts = t.split(/[\s,;/+]+/).filter(Boolean)
  const days = new Set<number>()
  for (const p of parts) {
    if (/^\d+$/.test(p)) {
      const n = parseInt(p, 10)
      if (n >= 0 && n <= 6) days.add(n)
      continue
    }
    const code = DAY_ALIASES[p]
    if (code !== undefined) days.add(code)
  }
  if (days.size === 0) return null
  return Array.from(days).sort((a, b) => a - b)
}

function parseTime(input: string): string | null {
  const t = input.trim()
  // Accept "8", "8pm", "8:30", "8:30pm", "20:00"
  let m = t.match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i)
  if (m) {
    let h = parseInt(m[1], 10)
    const min = parseInt(m[2], 10)
    if (h < 0 || h > 23 || min < 0 || min > 59) return null
    if (m[3]) {
      const ampm = m[3].toLowerCase()
      if (ampm === 'pm' && h < 12) h += 12
      if (ampm === 'am' && h === 12) h = 0
    }
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
  }
  m = t.match(/^(\d{1,2})\s*(am|pm)$/i)
  if (m) {
    let h = parseInt(m[1], 10)
    const ampm = m[2].toLowerCase()
    if (ampm === 'pm' && h < 12) h += 12
    if (ampm === 'am' && h === 12) h = 0
    if (h < 0 || h > 23) return null
    return `${String(h).padStart(2, '0')}:00`
  }
  return null
}

function parseAudience(input: string): TorahAudience | null {
  const t = input.trim().toLowerCase()
  if (t === '1' || t === 'men' || t === 'm' || t === 'мужчины' || t === 'мужчин') return 'MEN'
  if (t === '2' || t === 'women' || t === 'w' || t === 'женщины' || t === 'женщин') return 'WOMEN'
  if (t === '3' || t === 'teens' || t === 'bochur' || t === 'bochurim' || t === 'teen' || t === 'подростки' || t === 'бохер' || t === 'бохерим') return 'TEENS'
  return null
}

export interface WizardOutcome {
  reply: string
  newMarker?: string         // rawMessage marker to store on this Query (for next step)
  submitted?: boolean        // true if final submit happened
}

/**
 * Process a wizard input. `state.step` is the step the user is currently
 * answering. Returns the next prompt + the marker to persist.
 */
export async function handleWizardInput(
  state: WizardState,
  body: string,
  submittedByPhone: string,
): Promise<WizardOutcome> {
  const trimmed = body.trim()
  if (trimmed.toLowerCase() === 'cancel' || trimmed.toLowerCase() === 'отмена') {
    return { reply: '❌ Cancelled. Reply TORAH to start over, or MENU for options.' }
  }

  const next: WizardState = { ...state }

  switch (state.step) {
    case 1: {
      if (trimmed.length < 2 || trimmed.length > 80) {
        return { reply: 'Please enter the rabbi name (2-80 characters).', newMarker: packWizardMarker(state, body) }
      }
      next.rabbiName = trimmed
      next.step = 2
      return { reply: stepPrompt(2, next), newMarker: packWizardMarker(next, body) }
    }
    case 2: {
      if (trimmed.length < 2 || trimmed.length > 100) {
        return { reply: 'Please enter the synagogue name (2-100 characters).', newMarker: packWizardMarker(state, body) }
      }
      next.synagogueName = trimmed
      next.step = 3
      return { reply: stepPrompt(3, next), newMarker: packWizardMarker(next, body) }
    }
    case 3: {
      if (trimmed.length < 5 || trimmed.length > 200) {
        return { reply: 'Please enter the full address (5-200 characters).', newMarker: packWizardMarker(state, body) }
      }
      next.address = trimmed
      next.step = 4
      // If ZIP is already in the address, prefill
      const zipMatch = trimmed.match(/\b(\d{5})\b/)
      if (zipMatch) {
        next.zipCode = zipMatch[1]
        next.area = getAreaByZip(zipMatch[1])
        next.step = 5
        return { reply: stepPrompt(5, next), newMarker: packWizardMarker(next, body) }
      }
      return { reply: stepPrompt(4, next), newMarker: packWizardMarker(next, body) }
    }
    case 4: {
      const zipMatch = trimmed.match(/^\d{5}$/)
      if (!zipMatch) {
        return { reply: 'Please send a 5-digit ZIP code (e.g. 11225).', newMarker: packWizardMarker(state, body) }
      }
      next.zipCode = zipMatch[0]
      next.area = getAreaByZip(zipMatch[0])
      next.step = 5
      return { reply: stepPrompt(5, next), newMarker: packWizardMarker(next, body) }
    }
    case 5: {
      const days = parseDays(trimmed)
      if (!days) {
        return { reply: 'Could not parse days. Reply with day names like: Mon Wed Fri', newMarker: packWizardMarker(state, body) }
      }
      next.daysOfWeek = days
      next.step = 6
      return { reply: stepPrompt(6, next), newMarker: packWizardMarker(next, body) }
    }
    case 6: {
      const time = parseTime(trimmed)
      if (!time) {
        return { reply: 'Could not parse time. Use HH:MM 24-hour format (e.g. 08:00, 20:00) or "8pm".', newMarker: packWizardMarker(state, body) }
      }
      next.startTime = time
      next.step = 7
      return { reply: stepPrompt(7, next), newMarker: packWizardMarker(next, body) }
    }
    case 7: {
      const aud = parseAudience(trimmed)
      if (!aud) {
        return { reply: 'Reply 1 (Men), 2 (Women), or 3 (Bochurim/Teens).', newMarker: packWizardMarker(state, body) }
      }
      next.audience = aud
      next.step = 8
      return { reply: stepPrompt(8, next), newMarker: packWizardMarker(next, body) }
    }
    case 8: {
      if (trimmed.length < 2 || trimmed.length > 40) {
        return { reply: 'Please enter the language (2-40 characters).', newMarker: packWizardMarker(state, body) }
      }
      next.language = trimmed
      next.step = 9
      return { reply: stepPrompt(9, next), newMarker: packWizardMarker(next, body) }
    }
    case 9: {
      const isSkip = /^(skip|пропустить|нет)$/i.test(trimmed)
      if (!isSkip) {
        // crude email check
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
          return { reply: 'Please send a valid email like name@example.com — or reply SKIP.', newMarker: packWizardMarker(state, body) }
        }
        next.contactEmail = trimmed
      }
      // ── Final submit ──
      try {
        await submitClass(next, submittedByPhone)
      } catch (err: any) {
        console.error('TorahClass submit error:', err)
        return { reply: '⚠️ Could not save the class right now. Please try again in a moment.' }
      }
      const summary = [
        '🎉 Thank you! Your Torah class is pending admin review.',
        '',
        `👨‍🏫 ${next.rabbiName}`,
        `🕍 ${next.synagogueName}`,
        `📍 ${next.address}`,
        `📅 ${formatDays(next.daysOfWeek!)} at ${next.startTime}`,
        `👥 ${AUDIENCE_LABEL[next.audience!]} • 🗣 ${next.language}`,
        '',
        'Once approved, it will appear in search results.',
        'Reply MENU for other options.',
      ].join('\n')
      return { reply: summary, submitted: true }
    }
    default:
      return { reply: 'Something went wrong with the form. Reply TORAH to start over.' }
  }
}

async function submitClass(state: WizardState, submittedByPhone: string): Promise<void> {
  const created = await prisma.torahClass.create({
    data: {
      rabbiName: state.rabbiName!,
      synagogueName: state.synagogueName!,
      address: state.address!,
      zipCode: state.zipCode!,
      area: state.area ?? null,
      daysOfWeek: state.daysOfWeek!,
      startTime: state.startTime!,
      audience: state.audience! as any,
      language: state.language!,
      topic: state.topic ?? null,
      contactEmail: state.contactEmail ?? null,
      submittedByPhone,
      approvalStatus: 'PENDING',
    },
  })

  // ── Telegram moderation bridge ──
  // Best-effort — never blocks the SMS reply if Telegram is misconfigured.
  try {
    const { sendTorahApprovalMessage } = await import('./telegram')
    const tgRes = await sendTorahApprovalMessage(created)
    if (tgRes.ok && tgRes.result?.message_id) {
      await prisma.torahClass.update({
        where: { id: created.id },
        data: { telegramMessageId: tgRes.result.message_id },
      })
    }
  } catch (err: any) {
    console.error('Telegram notify failed (non-fatal):', err?.message)
  }
}

// ─────────────────────────────────────────────
// Subscribe / Unsubscribe to a per-class reminder
// ─────────────────────────────────────────────

/**
 * Parse `SUB N` / `STOP N` / `UNSUB N` reply when the user is in a Torah-list
 * context. Returns the action + 1-based index, or null if not a match.
 */
export function parseSubFromList(body: string): { action: 'sub' | 'stop'; index: number } | null {
  const m = body.trim().match(/^(SUB|STOP|UNSUB)\s+(\d{1,2})$/i)
  if (!m) return null
  const action = m[1].toUpperCase() === 'SUB' ? 'sub' : 'stop'
  const index = parseInt(m[2], 10)
  if (index < 1 || index > 50) return null
  return { action, index }
}

export async function subscribeToClass(userId: string, classId: string): Promise<string> {
  const cls = await prisma.torahClass.findUnique({ where: { id: classId } })
  if (!cls || cls.approvalStatus !== 'APPROVED' || !cls.isActive) {
    return 'That class is no longer available.'
  }
  await prisma.torahClassSubscription.upsert({
    where: { userId_classId: { userId, classId } },
    update: { isActive: true },
    create: { userId, classId, isActive: true },
  })
  return [
    '✅ Subscribed!',
    `You'll get an SMS ~1 hour before each ${cls.rabbiName} class:`,
    `📅 ${formatDays(cls.daysOfWeek)} at ${cls.startTime}`,
    `🕍 ${cls.synagogueName}`,
    '',
    `To stop: reply STOP <list-number> after viewing the list.`,
  ].join('\n')
}

export async function unsubscribeFromClass(userId: string, classId: string): Promise<string> {
  const cls = await prisma.torahClass.findUnique({ where: { id: classId } })
  await prisma.torahClassSubscription.updateMany({
    where: { userId, classId },
    data: { isActive: false },
  })
  return cls
    ? `🛑 Unsubscribed from reminders for ${cls.rabbiName}'s class.`
    : '🛑 Unsubscribed.'
}

// ─────────────────────────────────────────────
// Top-level dispatch — called from app/api/sms/route.ts
// ─────────────────────────────────────────────

export interface TorahDispatchResult {
  reply: string
  /** Marker to store as Query.rawMessage so the next reply can resume state. */
  rawMessageMarker?: string
}

/**
 * Resolve a Torah-class flow message into a reply.
 * Returns null if the message is not torah-related at all.
 */
export async function dispatchTorahMessage(
  userId: string,
  phone: string,
  body: string,
): Promise<TorahDispatchResult | null> {
  const trimmed = body.trim()

  // ── 1. Wizard in progress? ──
  const wizardMarker = await findRecentMarker(userId, [MARKERS.WIZARD])
  if (wizardMarker) {
    const state = unpackWizardMarker(wizardMarker.rawMessage)
    if (state) {
      const out = await handleWizardInput(state, trimmed, phone)
      return { reply: out.reply, rawMessageMarker: out.newMarker }
    }
  }

  // ── 2. Awaiting ZIP after audience pick? ──
  const audienceMarker = await findRecentMarker(userId, [MARKERS.AUDIENCE])
  if (audienceMarker) {
    const audCode = audienceMarker.rawMessage.slice(MARKERS.AUDIENCE.length).split('__')[0] as TorahAudience
    const zipMatch = trimmed.match(/^\d{5}$/)
    if (zipMatch && (audCode === 'MEN' || audCode === 'WOMEN' || audCode === 'TEENS')) {
      const result = await listClassesByAudienceZip(audCode, zipMatch[0])
      const marker = result.classIds.length > 0
        ? packListMarker(result.classIds, body)
        : undefined
      return { reply: result.text, rawMessageMarker: marker }
    }
    // Not a ZIP — fall through to other handlers
  }

  // ── 3. SUB/STOP <N> after a list? ──
  const subFromList = parseSubFromList(trimmed)
  if (subFromList) {
    const listMarker = await findRecentMarker(userId, [MARKERS.LIST])
    if (listMarker) {
      const ids = unpackListMarker(listMarker.rawMessage)
      if (ids && subFromList.index >= 1 && subFromList.index <= ids.length) {
        const classId = ids[subFromList.index - 1]
        const reply = subFromList.action === 'sub'
          ? await subscribeToClass(userId, classId)
          : await unsubscribeFromClass(userId, classId)
        return { reply }
      }
    }
    // No active list — return null so the caller can fall through to the
    // general SUB-topic handler (mazel_tov, jobs, etc.).
    return null
  }

  // ── 4. Category number reply after "TORAH 11213"? ──
  const categoryMarker = await findRecentMarker(userId, [MARKERS.CATEGORY])
  if (categoryMarker && /^\d{1,2}$/.test(trimmed)) {
    if (trimmed === '5') {
      const options = unpackCategoryMarker(categoryMarker.rawMessage)
      const zip = options?.[0]?.zip
      const today = await formatTodayClasses(zip)
      const marker = today.classIds.length > 0 ? packListMarker(today.classIds, body) : undefined
      return { reply: today.text, rawMessageMarker: marker }
    }
    if (trimmed === '8') {
      return { reply: 'Please reply: TORAH ERROR + what is wrong. Example: TORAH ERROR Rabbi/time/address is incorrect.' }
    }
    const options = unpackCategoryMarker(categoryMarker.rawMessage)
    const idx = parseInt(trimmed, 10) - 1
    if (options && options[idx]) {
      const result = await listClassesByCategory(options[idx])
      const marker = result.classIds.length > 0 ? packListMarker(result.classIds, body) : undefined
      return { reply: result.text, rawMessageMarker: marker }
    }
  }

  // ── 5. Error report shortcut ──
  if (/^(TORAH\s+)?(ERROR|REPORT|BUG)\b/i.test(trimmed)) {
    return { reply: '✅ Thank you — we received your Torah class correction. An admin will review it.' }
  }

  // ── 6. Bare TORAH trigger → main menu ──
  if (isTorahTrigger(trimmed)) {
    return { reply: formatTorahMenu(), rawMessageMarker: `${MARKERS.MENU}${body}` }
  }

  // ── 7. Numeric reply 1-5/8 after the main menu? ──
  const menuMarker = await findRecentMarker(userId, [MARKERS.MENU])
  if (menuMarker) {
    const n = trimmed
    if (n === '4') {
      // Start the wizard
      const state: WizardState = { step: 1 }
      return {
        reply: formatAddInstructions(),
        rawMessageMarker: packWizardMarker(state, body),
      }
    }
    if (n === '5') {
      const today = await formatTodayClasses()
      const marker = today.classIds.length > 0 ? packListMarker(today.classIds, body) : undefined
      return { reply: today.text, rawMessageMarker: marker }
    }
    if (n === '8') {
      return { reply: 'Please reply: TORAH ERROR + what is wrong. Example: TORAH ERROR Rabbi/time/address is incorrect.' }
    }
    const aud = audienceFromMenuChoice(n)
    if (aud) {
      // "1 11225" combo or just "1" alone
      const combo = trimmed.match(/^([123])\s+(\d{5})$/)
      if (combo) {
        const result = await listClassesByAudienceZip(aud, combo[2])
        const marker = result.classIds.length > 0
          ? packListMarker(result.classIds, body)
          : undefined
        return { reply: result.text, rawMessageMarker: marker }
      }
      return {
        reply: `📍 What's your ZIP code? (5 digits, e.g. 11225)`,
        rawMessageMarker: `${MARKERS.AUDIENCE}${aud}__${body}`,
      }
    }
    // Unrecognised menu reply — let other handlers try
    return null
  }

  // ── 8. Direct compound: "TORAH MEN 11225" / "SHIUR WOMEN 11211" ──
  const compound = trimmed.toLowerCase().match(/^(torah(?:\s+class)?|shiur|shiurim)\s+(men|women|teens|bochur|bochurim)\s+(\d{5})$/)
  if (compound) {
    const audWord = compound[2]
    const aud =
      audWord === 'men' ? 'MEN' :
      audWord === 'women' ? 'WOMEN' :
      'TEENS'
    const result = await listClassesByAudienceZip(aud as TorahAudience, compound[3])
    const marker = result.classIds.length > 0
      ? packListMarker(result.classIds, body)
      : undefined
    return { reply: result.text, rawMessageMarker: marker }
  }

  // ── 9. "TORAH 11225" — show live topic/audience categories for that ZIP/area ──
  const torahZip = trimmed.toLowerCase().match(/^(torah(?:\s+class(?:es)?)?|shiur|shiurim)\s+(\d{5})$/)
  if (torahZip) {
    const menu = await formatTorahCategoryMenu(torahZip[2])
    const marker = menu.options.length > 0 ? packCategoryMarker(menu.options, body) : `${MARKERS.MENU}${body}`
    return { reply: menu.text, rawMessageMarker: marker }
  }

  return null
}

// ─────────────────────────────────────────────
// Help message (linked from help-commands.ts)
// ─────────────────────────────────────────────

export const TORAH_HELP = [
  '📖 TORAH CLASSES — daily shiurim by area',
  '',
  'Reply TORAH to see the menu:',
  '  1 — for Men + ZIP',
  '  2 — for Women + ZIP',
  '  3 — for Bochurim (Teens) + ZIP',
  '  4 — Add a new class',
  '  5 — Classes today',
  '  8 — Report an error',
  '',
  'After viewing a list:',
  '  SUB <number>   — get 1-hour-before reminder',
  '  STOP <number>  — stop reminders',
  '',
  'Adding a class is a 9-step form.',
  'New classes go through admin review.',
].join('\n')
