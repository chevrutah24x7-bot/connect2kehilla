// Import COLlive Classifieds → Short Term Rent into Connect2Kehilla Business listings.
// Usage:
//   npm run import:collive-short-rent -- --dry-run
//   npm run import:collive-short-rent
//
// Notes:
// - Pulls approved category_id=3 ("Short Term Rent") from COLlive's public Supabase API.
// - Imports only Crown Heights-relevant listings, visible for Crown Heights ZIP searches.
// - If Connect2Kehilla has its own active approved short-rent listings, COLlive mirror rows are disabled.

import 'dotenv/config'
import prisma from '../lib/db'

const SUPABASE_URL = 'https://collive.supabase.co'
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZta2RqdGFuaWdwd2FpZGZmdXN0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3MDczODE3NDksImV4cCI6MjAyMjk1Nzc0OX0.WXLmBOY2MMTB6LZIJYhlXtWsPSNvDqdTbQ5QAhXqPdo'
const SOURCE_PAGE = 'https://collive.com/classifieds/categories/3/?pg=1'
const SOURCE_PREFIX = 'COLlive Classifieds Short Rent'
const SUBMITTED_VIA = 'collive-classifieds'
const CATEGORY_ID = 3
const CROWN_HEIGHTS_LOCATION_ID = 1
const CH_ZIP = '11213'
const CH_AREA = 'Crown Heights'
const CH_CATEGORIES = ['short_term_rent', 'short_rent', 'rent', 'rental', 'real_estate', 'collive_short_rent']

const args = new Set(process.argv.slice(2))
const dryRun = args.has('--dry-run')
const forceCollive = args.has('--force-collive')
const limitArg = [...args].find(a => a.startsWith('--limit='))
const importLimit = limitArg ? Number(limitArg.split('=')[1]) : 1000

interface ColliveClassified {
  id: number
  created_at: string
  updated_at?: string | null
  category_id: number
  title: string
  description?: string | null
  email?: string | null
  phone?: string | null
  whatsapp?: string | null
  status: string
  properties?: any
  location_id?: number | null
}

function sourceToken(id: number): string {
  return `collive-classified:${id}`
}

function sourceUrl(id: number): string {
  return `https://collive.com/classifieds/listing/${id}`
}

function stripHtml(html?: string | null): string {
  if (!html) return ''
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizePhone(input?: string | null): string | null {
  if (!input) return null
  const digits = input.replace(/\D/g, '')
  if (digits.length === 10) return digits.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3')
  if (digits.length === 11 && digits.startsWith('1')) return digits.replace(/1(\d{3})(\d{3})(\d{4})/, '$1-$2-$3')
  return input.trim() || null
}

function addressFromProperties(props: any): string | null {
  const fields = props?.address_fields || {}
  const parts = [fields.address, fields.cross_street1, fields.cross_street2, fields.cross_street3]
    .filter(Boolean)
    .map((s: string) => String(s).trim())
    .filter(Boolean)
  return parts.length ? parts.join(' / ') : null
}

function priceLine(props: any): string | null {
  const price = props?.price ? `$${props.price}` : null
  const type = props?.price_type ? String(props.price_type).replace(/^Per /i, '/') : null
  const min = props?.min_nights ? `min ${props.min_nights} nights` : null
  const bits = [price && type ? `${price}${type}` : price, min].filter(Boolean)
  return bits.length ? bits.join(', ') : null
}

function looksLikeCrownHeights(item: ColliveClassified): boolean {
  if (item.location_id === CROWN_HEIGHTS_LOCATION_ID) return true

  const addr = addressFromProperties(item.properties) || ''
  const haystack = `${item.title || ''} ${stripHtml(item.description)} ${addr}`.toLowerCase()
  const chSignals = [
    'crown heights', 'kingston', '770', 'montgomery', 'president', 'union', 'crown street',
    'carroll', 'eastern parkway', 'empire boulevard', 'brooklyn avenue', 'albany avenue',
    'troy avenue', 'schenectady', 'utica avenue', 'st. johns', 'st johns', 'lefferts',
  ]
  return chSignals.some(sig => haystack.includes(sig))
}

function buildDescription(item: ColliveClassified): string {
  const lines: string[] = []
  const price = priceLine(item.properties)
  const text = stripHtml(item.description)
  if (price) lines.push(price)
  if (item.email) lines.push(`Email: ${item.email}`)
  if (item.whatsapp && item.whatsapp !== item.phone) lines.push(`WhatsApp: ${normalizePhone(item.whatsapp)}`)
  if (text) lines.push(text.slice(0, 700))
  lines.push(`Source: COLlive Classifieds #${item.id}`)
  return lines.join('\n')
}

async function fetchClassifieds(): Promise<ColliveClassified[]> {
  const rows: ColliveClassified[] = []
  const pageSize = 100
  for (let offset = 0; offset < importLimit; offset += pageSize) {
    const to = Math.min(offset + pageSize - 1, importLimit - 1)
    const url = new URL('/rest/v1/classifieds', SUPABASE_URL)
    url.searchParams.set('select', 'id,created_at,updated_at,category_id,title,description,email,phone,whatsapp,status,properties,location_id')
    url.searchParams.set('category_id', `eq.${CATEGORY_ID}`)
    url.searchParams.set('status', 'in.(approved)')
    url.searchParams.set('order', 'created_at.desc')
    const res = await fetch(url, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        Range: `${offset}-${to}`,
        Prefer: 'count=exact',
      },
    })
    if (!res.ok) throw new Error(`COLlive Supabase fetch failed: ${res.status} ${await res.text()}`)
    const batch = await res.json() as ColliveClassified[]
    rows.push(...batch)
    if (batch.length < pageSize) break
  }
  return rows
}

async function hasOwnShortRentListings(): Promise<boolean> {
  const ownCount = await prisma.business.count({
    where: {
      isActive: true,
      approvalStatus: 'APPROVED',
      categories: { hasSome: ['short_term_rent', 'short_rent', 'rent'] },
      OR: [
        { zipCode: { in: ['11213', '11225', '11203'] } },
        { area: { contains: CH_AREA, mode: 'insensitive' } },
      ],
      NOT: [
        { submittedVia: SUBMITTED_VIA },
        { rejectionReason: { contains: 'collive-classified:', mode: 'insensitive' } },
      ],
    },
  })
  return ownCount > 0
}

async function main() {
  const ownExists = await hasOwnShortRentListings()
  if (ownExists && !forceCollive) {
    if (!dryRun) {
      await prisma.business.updateMany({
        where: { submittedVia: SUBMITTED_VIA, categories: { has: 'collive_short_rent' }, isActive: true },
        data: { isActive: false },
      })
    }
    console.log(JSON.stringify({ ok: true, dryRun, disabledCollive: !dryRun, reason: 'own short-rent listings exist' }))
    return
  }

  const all = await fetchClassifieds()
  const items = all
    .filter(item => looksLikeCrownHeights(item))
    .filter(item => normalizePhone(item.phone || item.whatsapp))

  let added = 0
  let updated = 0
  let skippedNoContact = all.filter(i => looksLikeCrownHeights(i) && !normalizePhone(i.phone || i.whatsapp)).length

  const liveTokens = new Set(items.map(i => sourceToken(i.id)))

  for (const item of items) {
    const token = sourceToken(item.id)
    const phone = normalizePhone(item.phone || item.whatsapp)!
    const addr = addressFromProperties(item.properties)
    const price = priceLine(item.properties)
    const name = item.title.trim().slice(0, 160)
    const categoryRaw = price ? `Short Term Rent (${price})` : 'Short Term Rent'

    const data = {
      name,
      phone,
      categoryRaw,
      categories: CH_CATEGORIES,
      listingType: 'SERVICE' as const,
      description: buildDescription(item),
      priceFrom: price,
      zipCode: CH_ZIP,
      area: CH_AREA,
      city: 'Brooklyn',
      state: 'NY',
      address: addr || undefined,
      email: item.email || undefined,
      website: sourceUrl(item.id),
      status: 'FREE' as const,
      isActive: true,
      approvalStatus: 'APPROVED' as const,
      submittedVia: SUBMITTED_VIA,
      reviewedBy: 'import-collive-short-rent',
      reviewedAt: new Date(),
      rejectionReason: `${token}; ${SOURCE_PAGE}`,
    }

    const existing = await prisma.business.findFirst({
      where: { submittedVia: SUBMITTED_VIA, rejectionReason: { contains: token } },
      select: { id: true },
    })

    if (dryRun) {
      if (existing) updated++
      else added++
      continue
    }

    if (existing) {
      await prisma.business.update({ where: { id: existing.id }, data })
      updated++
    } else {
      await prisma.business.create({ data })
      added++
    }
  }

  if (!dryRun) {
    const existingCollive = await prisma.business.findMany({
      where: { submittedVia: SUBMITTED_VIA, categories: { has: 'collive_short_rent' }, isActive: true },
      select: { id: true, rejectionReason: true },
    })
    const staleIds = existingCollive
      .filter(b => {
        const match = b.rejectionReason?.match(/collive-classified:\d+/)
        return match && !liveTokens.has(match[0])
      })
      .map(b => b.id)
    if (staleIds.length > 0) {
      await prisma.business.updateMany({ where: { id: { in: staleIds } }, data: { isActive: false } })
    }
  }

  console.log(JSON.stringify({ ok: true, dryRun, fetched: all.length, consideredCrownHeights: items.length, added, updated, skippedNoContact }))
}

main().catch(err => {
  console.error(err)
  process.exit(1)
}).finally(async () => {
  await prisma.$disconnect()
})
