#!/usr/bin/env npx tsx
// scripts/health-check.ts
// Lightweight Mac Mini scraper watchdog for Connect2Kehilla.
// Checks whether StoreSpecial data is fresh and optionally sends an alert.
// Usage: npx tsx scripts/health-check.ts

import prisma from '../lib/db'

const MAX_STALE_HOURS = Number(process.env.SPECIALS_MAX_STALE_HOURS || 36)
const MIN_ACTIVE_SPECIALS = Number(process.env.SPECIALS_MIN_ACTIVE_COUNT || 20)
const API_URL = process.env.API_URL || 'https://www.connect2kehilla.com'
const now = new Date()
const STORE_SPECIAL_TTL_HOURS = Number(process.env.SPECIALS_TTL_HOURS || 8 * 24)

interface ExpectedStore {
  name: string
  staleAfterHours: number
  minActive: number
}

// Stores where Connect2Kehilla is expected to collect/display prices.
// Thresholds are intentionally per-store/platform: API feeds should be fresh
// daily; flyer/PDF/OCR stores may update weekly; browser/localexpress stores
// get a little more tolerance because the source sites are more brittle.
const EXPECTED_STORES: Record<string, ExpectedStore> = {
  // MCG/API stores — daily freshness expected
  koshertown: { name: 'KosherTown', staleAfterHours: 36, minActive: 10 },
  empire: { name: 'Empire Kosher', staleAfterHours: 36, minActive: 10 },
  kosherfamily: { name: 'Kosher Family', staleAfterHours: 36, minActive: 10 },
  rosemary: { name: 'Rosemary Kosher', staleAfterHours: 36, minActive: 10 },
  mountainfruit: { name: 'Mountain Fruit', staleAfterHours: 36, minActive: 10 },
  breadberry: { name: 'Breadberry', staleAfterHours: 36, minActive: 10 },

  // Browser/localexpress/custom stores — should not sit stale for days
  chestnut: { name: 'Chestnut Supermarket', staleAfterHours: 48, minActive: 1 },
  hatzlacha: { name: 'Hatzlacha Kosher', staleAfterHours: 48, minActive: 1 },
  foodoo: { name: 'Foodoo Kosher', staleAfterHours: 48, minActive: 1 },
  kahans: { name: "Kahan's Superette", staleAfterHours: 48, minActive: 1 },
  glattmart: { name: 'Glatt Mart', staleAfterHours: 48, minActive: 1 },
  foodex: { name: 'Foodex Kosher Supermarket', staleAfterHours: 48, minActive: 1 },

  // Weekly flyer / OCR / PDF style stores
  moishas: { name: "Moisha's Discount", staleAfterHours: 8 * 24, minActive: 1 },
  goldbergs: { name: "Goldberg's Freshmarket", staleAfterHours: 8 * 24, minActive: 1 },
  krm: { name: 'KRM Kollel Supermarket', staleAfterHours: 8 * 24, minActive: 1 },
  circus_fruits: { name: 'Circus Fruits', staleAfterHours: 8 * 24, minActive: 1 },
  satmar_bp: { name: 'Satmar Meats (Boro Park)', staleAfterHours: 8 * 24, minActive: 1 },
  landaus: { name: "Landau's Supermarket", staleAfterHours: 8 * 24, minActive: 1 },
}

function hoursAgo(date: Date): number {
  return (now.getTime() - date.getTime()) / (1000 * 60 * 60)
}

async function sendTelegram(message: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const chatId = process.env.TELEGRAM_CHAT_ID
  if (!token || !chatId) return false

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: message }),
  })

  if (!res.ok) throw new Error(`Telegram alert failed: ${res.status} ${await res.text()}`)
  return true
}

async function sendResend(message: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY
  const to = process.env.REPORT_EMAIL
  if (!apiKey || !to) return false

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || 'Connect2Kehilla Alerts <alerts@connect2kehilla.com>',
      to,
      subject: 'Connect2Kehilla scraper health alert',
      text: message,
    }),
  })

  if (!res.ok) throw new Error(`Resend alert failed: ${res.status} ${await res.text()}`)
  return true
}

async function sendTwilio(message: string): Promise<boolean> {
  const sid = process.env.TWILIO_ACCOUNT_SID
  const token = process.env.TWILIO_AUTH_TOKEN
  const from = process.env.TWILIO_PHONE_NUMBER
  const to = process.env.ADMIN_PHONE
  if (!sid || !token || !from || !to) return false

  const body = new URLSearchParams({ From: from, To: to, Body: message })
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  })

  if (!res.ok) throw new Error(`Twilio alert failed: ${res.status} ${await res.text()}`)
  return true
}

async function alert(message: string) {
  const methods = [sendTelegram, sendResend, sendTwilio]
  let sent = false
  const errors: string[] = []

  for (const method of methods) {
    try {
      sent = (await method(message)) || sent
      if (sent) break
    } catch (error) {
      errors.push((error as Error).message)
    }
  }

  if (!sent) {
    console.warn('⚠️ Alert not sent — no alert env configured or all methods failed')
    for (const error of errors) console.warn(`  ${error}`)
  }
}

async function main() {
  const [activeCount, latest, expiredCount, byStore] = await Promise.all([
    prisma.storeSpecial.count({ where: { expiresAt: { gt: now } } }),
    prisma.storeSpecial.findFirst({ orderBy: { scrapedAt: 'desc' }, select: { scrapedAt: true, storeId: true, storeName: true } }),
    prisma.storeSpecial.count({ where: { expiresAt: { lte: now } } }),
    prisma.storeSpecial.groupBy({
      by: ['storeId'],
      where: { expiresAt: { gt: now } },
      _count: { _all: true },
      _max: { scrapedAt: true, expiresAt: true },
      orderBy: { storeId: 'asc' },
    }),
  ])

  const byStoreMap = new Map(byStore.map((s) => [s.storeId, s]))

  const problems: string[] = []
  if (!latest) {
    problems.push('No StoreSpecial rows found')
  } else {
    const age = hoursAgo(latest.scrapedAt)
    if (age > MAX_STALE_HOURS) {
      problems.push(`Latest StoreSpecial scrape is stale: ${age.toFixed(1)}h old (${latest.storeName || latest.storeId})`)
    }
  }

  if (activeCount < MIN_ACTIVE_SPECIALS) {
    problems.push(`Only ${activeCount} active specials found; expected at least ${MIN_ACTIVE_SPECIALS}`)
  }

  const expectedSummary: string[] = []
  for (const [storeId, expected] of Object.entries(EXPECTED_STORES)) {
    const actual = byStoreMap.get(storeId)
    if (!actual) {
      problems.push(`${expected.name} (${storeId}) has no active specials; expected at least ${expected.minActive}`)
      expectedSummary.push(`${storeId}:MISSING`)
      continue
    }

    const count = actual._count._all
    // upsert-specials intentionally keeps scrapedAt for unchanged rows, but
    // refreshes expiresAt. For health, freshness means "last successfully
    // verified", so infer verification time from expiresAt - TTL.
    const verifiedAtCandidates = [actual._max.scrapedAt]
    if (actual._max.expiresAt) {
      verifiedAtCandidates.push(new Date(actual._max.expiresAt.getTime() - STORE_SPECIAL_TTL_HOURS * 60 * 60 * 1000))
    }
    const verifiedAt = verifiedAtCandidates
      .filter((d): d is Date => Boolean(d))
      .sort((a, b) => b.getTime() - a.getTime())[0]
    const age = verifiedAt ? hoursAgo(verifiedAt) : Infinity
    expectedSummary.push(`${storeId}:${count}@${Number.isFinite(age) ? age.toFixed(0) + 'h' : 'n/a'}`)

    if (count < expected.minActive) {
      problems.push(`${expected.name} (${storeId}) has only ${count} active specials; expected at least ${expected.minActive}`)
    }
    if (!Number.isFinite(age) || age > expected.staleAfterHours) {
      problems.push(`${expected.name} (${storeId}) specials are stale/not verified: ${Number.isFinite(age) ? age.toFixed(1) + 'h old' : 'unknown age'}; threshold ${expected.staleAfterHours}h`)
    }
  }

  const summary = expectedSummary.join(', ')

  if (problems.length > 0) {
    const message = [
      '🚨 Connect2Kehilla scraper health alert',
      ...problems.map((p) => `- ${p}`),
      `Active specials: ${activeCount}`,
      `Expired specials: ${expiredCount}`,
      `API: ${API_URL}`,
      summary ? `Stores: ${summary}` : undefined,
    ].filter(Boolean).join('\n')

    console.error(message)
    await alert(message)
    process.exit(1)
  }

  console.log(`✅ Health OK — active specials=${activeCount}, expired=${expiredCount}`)
  if (latest) console.log(`Latest scrape: ${latest.storeName || latest.storeId} at ${latest.scrapedAt.toISOString()}`)
  if (summary) console.log(`Stores: ${summary}`)
}

main()
  .catch((error) => {
    console.error('❌ Health check failed:', error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
