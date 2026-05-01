// lib/telegram.ts
// Telegram Bot API client for admin moderation.
//
// Flow:
//   1. New PENDING submission (e.g. Torah class) → sendApprovalMessage()
//      posts a formatted message + inline keyboard [Approve | Reject] to
//      the moderation group (TELEGRAM_ADMIN_CHAT_ID).
//   2. Admin taps a button → Telegram POSTs a callback_query to our
//      /api/telegram/webhook → we update the DB row + edit the message
//      to remove the buttons and append the decision.

const TELEGRAM_API = 'https://api.telegram.org'

function token(): string {
  const t = process.env.TELEGRAM_BOT_TOKEN
  if (!t) throw new Error('TELEGRAM_BOT_TOKEN not set')
  return t
}

function adminChatId(): string {
  const id = process.env.TELEGRAM_ADMIN_CHAT_ID
  if (!id) throw new Error('TELEGRAM_ADMIN_CHAT_ID not set')
  return id
}

// ─────────────────────────────────────────────
// Inline keyboard types
// ─────────────────────────────────────────────

export interface InlineKeyboardButton {
  text: string
  callback_data: string
}

export type InlineKeyboard = InlineKeyboardButton[][]

interface SendMessageOptions {
  chatId?: string
  parseMode?: 'HTML' | 'MarkdownV2'
  disablePreview?: boolean
  replyMarkup?: { inline_keyboard: InlineKeyboard }
}

interface TelegramResponse<T = any> {
  ok: boolean
  result?: T
  description?: string
  error_code?: number
}

// ─────────────────────────────────────────────
// Core API helpers
// ─────────────────────────────────────────────

async function call<T = any>(method: string, body: Record<string, any>): Promise<TelegramResponse<T>> {
  const url = `${TELEGRAM_API}/bot${token()}/${method}`
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    if (!data.ok) {
      console.error(`Telegram ${method} failed:`, data.description)
    }
    return data
  } catch (err: any) {
    console.error(`Telegram ${method} error:`, err?.message)
    return { ok: false, description: err?.message }
  }
}

export async function sendMessage(text: string, opts: SendMessageOptions = {}): Promise<TelegramResponse> {
  return call('sendMessage', {
    chat_id: opts.chatId ?? adminChatId(),
    text,
    parse_mode: opts.parseMode ?? 'HTML',
    disable_web_page_preview: opts.disablePreview ?? true,
    reply_markup: opts.replyMarkup,
  })
}

export async function editMessageText(
  chatId: string | number,
  messageId: number,
  text: string,
  opts: { parseMode?: 'HTML' | 'MarkdownV2'; clearKeyboard?: boolean } = {},
): Promise<TelegramResponse> {
  const body: Record<string, any> = {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: opts.parseMode ?? 'HTML',
    disable_web_page_preview: true,
  }
  // Telegram quirk: omitting reply_markup leaves the existing inline
  // keyboard intact. To remove buttons, send an empty inline_keyboard.
  if (opts.clearKeyboard !== false) {
    body.reply_markup = { inline_keyboard: [] }
  }
  return call('editMessageText', body)
}

export async function answerCallbackQuery(
  callbackQueryId: string,
  text?: string,
  showAlert = false,
): Promise<TelegramResponse> {
  return call('answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    text,
    show_alert: showAlert,
  })
}

// ─────────────────────────────────────────────
// HTML escape — Telegram HTML mode
// ─────────────────────────────────────────────

function escapeHtml(s: string | null | undefined): string {
  if (!s) return ''
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

// ─────────────────────────────────────────────
// Torah class submission notification
// ─────────────────────────────────────────────

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

interface TorahClassForApproval {
  id: string
  rabbiName: string
  synagogueName: string
  address: string
  zipCode: string
  area?: string | null
  daysOfWeek: number[]
  startTime: string
  audience: string
  language: string
  topic?: string | null
  contactEmail?: string | null
  submittedByPhone?: string | null
}

export function formatTorahApprovalMessage(c: TorahClassForApproval): string {
  const days = c.daysOfWeek.length === 7
    ? 'daily'
    : c.daysOfWeek.slice().sort((a, b) => a - b).map(d => DAY_NAMES[d] ?? '?').join('/')

  const audienceLabel =
    c.audience === 'MEN' ? 'Men' :
    c.audience === 'WOMEN' ? 'Women' :
    c.audience === 'TEENS' ? 'Bochurim (Teens)' : c.audience

  const lines = [
    '📖 <b>NEW Torah Class submission</b>',
    '',
    `👨‍🏫 <b>${escapeHtml(c.rabbiName)}</b>`,
    `🕍 ${escapeHtml(c.synagogueName)}`,
    `📍 ${escapeHtml(c.address)} — ZIP ${escapeHtml(c.zipCode)}${c.area ? ` (${escapeHtml(c.area)})` : ''}`,
    `📅 ${days} at ${escapeHtml(c.startTime)}`,
    `👥 ${audienceLabel} • 🗣 ${escapeHtml(c.language)}`,
  ]
  if (c.topic) lines.push(`📜 ${escapeHtml(c.topic)}`)
  if (c.contactEmail) lines.push(`📧 admin contact: ${escapeHtml(c.contactEmail)}`)
  if (c.submittedByPhone) lines.push(`📞 submitted by: ${escapeHtml(c.submittedByPhone)}`)
  lines.push('')
  lines.push(`<code>id: ${escapeHtml(c.id)}</code>`)

  return lines.join('\n')
}

export async function sendTorahApprovalMessage(c: TorahClassForApproval): Promise<TelegramResponse> {
  const text = formatTorahApprovalMessage(c)
  const replyMarkup: { inline_keyboard: InlineKeyboard } = {
    inline_keyboard: [
      [
        { text: '✅ Approve', callback_data: `torah_approve:${c.id}` },
        { text: '❌ Reject', callback_data: `torah_reject:${c.id}` },
      ],
    ],
  }
  return sendMessage(text, { replyMarkup })
}

// ─────────────────────────────────────────────
// Edit a moderation message after a decision
// ─────────────────────────────────────────────

export async function markMessageDecided(
  chatId: string | number,
  messageId: number,
  originalText: string,
  decision: 'APPROVED' | 'REJECTED',
  reviewer: string,
): Promise<TelegramResponse> {
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ')
  const banner = decision === 'APPROVED'
    ? `\n\n━━━━━━━━━━━━━━━\n✅ <b>APPROVED</b>\nby ${escapeHtml(reviewer)} at ${stamp} UTC`
    : `\n\n━━━━━━━━━━━━━━━\n❌ <b>REJECTED</b>\nby ${escapeHtml(reviewer)} at ${stamp} UTC`
  // 1) Edit the original message: prepend status badge + remove buttons
  const headerText = decision === 'APPROVED' ? '✅ <b>APPROVED</b>\n\n' : '❌ <b>REJECTED</b>\n\n'
  const newText = headerText + originalText + banner
  const editRes = await editMessageText(chatId, messageId, newText, { clearKeyboard: true })

  // 2) Also reply in-thread with a short confirmation, so the action shows
  //    up as a fresh chronological entry and can't be missed.
  const replyText = decision === 'APPROVED'
    ? `✅ Approved by ${escapeHtml(reviewer)}`
    : `❌ Rejected by ${escapeHtml(reviewer)}`
  await call('sendMessage', {
    chat_id: chatId,
    text: replyText,
    reply_to_message_id: messageId,
    parse_mode: 'HTML',
    allow_sending_without_reply: true,
    disable_notification: true,
  }).catch(() => {})

  return editRes
}

// ─────────────────────────────────────────────
// Webhook secret check (X-Telegram-Bot-Api-Secret-Token header)
// ─────────────────────────────────────────────

export function verifyWebhookSecret(headerValue: string | null | undefined): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET
  if (!expected) return false
  return headerValue === expected
}

// ─────────────────────────────────────────────
// Callback parsing
// ─────────────────────────────────────────────

export interface ParsedCallback {
  domain: 'torah'
  action: 'approve' | 'reject'
  id: string
}

/**
 * Parses callback_data strings like "torah_approve:<id>" or "torah_reject:<id>".
 * Returns null for unknown formats so future domains can be added without
 * breaking existing handlers.
 */
export function parseCallbackData(data: string | null | undefined): ParsedCallback | null {
  if (!data) return null
  const m = data.match(/^torah_(approve|reject):(.+)$/)
  if (!m) return null
  return { domain: 'torah', action: m[1] as 'approve' | 'reject', id: m[2] }
}
