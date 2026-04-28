// Admin: Sync NYS Kosher Registry → Business table
//
// Reads data/nys-kosher-registry.json (committed by scrape-nys-kosher.py)
// and tags matching Business rows with `verified:NYS` + `cert:<agency>`.
//
// Usage:
//   GET /api/admin/sync-nys-kosher?dry=1                     — DRY RUN (default)
//   GET /api/admin/sync-nys-kosher                           — APPLY tags
//   GET /api/admin/sync-nys-kosher?create=1                  — APPLY tags + CREATE missing
//
// Auth: Bearer <CRON_SECRET> or <ADMIN_PASSWORD>
//
//   curl -L -H "Authorization: Bearer $CRON_SECRET" \
//     "https://www.connect2kehilla.com/api/admin/sync-nys-kosher?dry=1"

import { NextRequest, NextResponse } from 'next/server'
import { readFileSync } from 'fs'
import { join } from 'path'
import prisma from '@/lib/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

interface NysRecord {
  name: string | null
  address: string | null
  city: string | null
  state: string | null
  zip: string | null
  phone: string | null
  email: string | null
  cert_name: string | null
}

interface NysFile {
  source: string
  scrapedAt: string
  count: number
  establishments: NysRecord[]
}

// ============================================
// Agency normalization
// ============================================
const AGENCY_MAP: Array<[RegExp, string]> = [
  [/central rabbinical congress|crc(?!\w)/i, 'cert:CRC'],
  [/orthodox union|oukosher|\bou\b(?! kosher certification)/i, 'cert:OU'],
  [/vaad harabanim of queens|vhq(?!\w)/i, 'cert:VAAD-Q'],
  [/vaad hakashrus of the five towns|vaad of the five towns/i, 'cert:VAAD-5T'],
  [/vaad hakashrus of crown heights|crown heights kashrus|chk(?!\w)/i, 'cert:CHK'],
  [/vaad hakashrus of monsey|vaad of monsey/i, 'cert:VAAD-MONSEY'],
  [/vaad hakashrus of kiryas joel|kj kosher/i, 'cert:KJ'],
  [/ok kosher certification|ok laboratories/i, 'cert:OK'],
  [/kof[- ]?k/i, 'cert:KOFK'],
  [/star[- ]?k/i, 'cert:STAR-K'],
  [/tartikov beth din|tartikov/i, 'cert:TARTIKOV'],
  [/kehilah kashrus/i, 'cert:KEHILAH'],
  [/national kosher supervision|nks(?!\w)/i, 'cert:NKS'],
  [/khal adath jeshurun|kaj(?!\w)/i, 'cert:KAJ'],
  [/international kosher council|rabbi zev schwarcz/i, 'cert:IKC'],
  [/cong\.? kahal tarnipol|rabbi naftali bab/i, 'cert:TARNIPOL'],
  [/rabbi yechiel babad/i, 'cert:BABAD'],
  [/rabbi yechiel steinmetz/i, 'cert:STEINMETZ'],
  [/rabbi israel m\.? steinberg|rabbi israel steinberg/i, 'cert:STEINBERG'],
  [/rabbi yisroel gornish/i, 'cert:GORNISH'],
  [/chicago rabbinical council/i, 'cert:CRCC'],
  [/montreal kosher|mk(?!\w)/i, 'cert:MK'],
  [/scroll[- ]?k/i, 'cert:SCROLL-K'],
]

function tagAgency(certName: string | null): string {
  if (!certName) return 'cert:OTHER'
  for (const [re, tag] of AGENCY_MAP) {
    if (re.test(certName)) return tag
  }
  return 'cert:OTHER'
}

function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 10) return '+1' + digits
  if (digits.length === 11 && digits.startsWith('1')) return '+' + digits
  return null
}

function normalizeName(s: string | null): string {
  if (!s) return ''
  return s
    .toLowerCase()
    .replace(/['"`.,]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function uniq<T>(arr: T[]): T[] {
  return Array.from(new Set(arr))
}

function checkAuth(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization')
  const token = authHeader?.replace('Bearer ', '')
  const adminPass = process.env.ADMIN_PASSWORD || process.env.CRON_SECRET
  return Boolean(adminPass && token === adminPass)
}

// ============================================
// GET handler
// ============================================
export async function GET(request: NextRequest) {
  if (!checkAuth(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const dry = request.nextUrl.searchParams.get('dry') === '1'
  const createMissing = request.nextUrl.searchParams.get('create') === '1'

  // Load registry JSON (deployed via repo)
  let file: NysFile
  try {
    const raw = readFileSync(
      join(process.cwd(), 'data', 'nys-kosher-registry.json'),
      'utf-8'
    )
    file = JSON.parse(raw)
  } catch (e: any) {
    return NextResponse.json(
      { error: 'Registry file missing or unreadable', detail: e.message },
      { status: 500 }
    )
  }

  // ============================================
  // Pre-load all phones + zip-grouped names for fast in-memory matching
  // (avoids 1303 individual DB queries in the loop)
  // ============================================
  const allBiz = await prisma.business.findMany({
    select: { id: true, name: true, phone: true, zipCode: true, categories: true },
  })

  const byPhone = new Map<string, typeof allBiz[number]>()
  const byZipName = new Map<string, typeof allBiz[number]>()
  for (const b of allBiz) {
    if (b.phone) byPhone.set(b.phone, b)
    if (b.zipCode && b.name) {
      byZipName.set(`${b.zipCode}|${normalizeName(b.name)}`, b)
    }
  }

  // ============================================
  // Counters and update lists
  // ============================================
  let matchedByPhone = 0
  let matchedByNameZip = 0
  let unmatched = 0
  let alreadyTagged = 0
  let willTag = 0
  const tagDistribution: Record<string, number> = {}
  const tagUpdates: Array<{ id: string; categories: string[] }> = []
  const newBusinesses: any[] = []
  const samples = {
    matchedPhone: [] as any[],
    matchedNameZip: [] as any[],
    unmatched: [] as string[],
  }

  for (const r of file.establishments) {
    const certTag = tagAgency(r.cert_name)
    const tagsToAdd = ['verified:NYS', certTag]
    tagDistribution[certTag] = (tagDistribution[certTag] || 0) + 1

    const phone = normalizePhone(r.phone)
    let match: typeof allBiz[number] | null = null
    let matchType = ''

    if (phone) {
      match = byPhone.get(phone) || null
      if (match) matchType = 'phone'
    }
    if (!match && r.name && r.zip) {
      const key = `${r.zip}|${normalizeName(r.name)}`
      match = byZipName.get(key) || null
      if (match) matchType = 'name+zip'
    }

    if (match) {
      const existing = match.categories || []
      const missing = tagsToAdd.filter((t) => !existing.includes(t))
      if (missing.length === 0) {
        alreadyTagged++
      } else {
        willTag++
        const newCats = uniq([...existing, ...missing])
        tagUpdates.push({ id: match.id, categories: newCats })
        if (matchType === 'phone') {
          matchedByPhone++
          if (samples.matchedPhone.length < 10) {
            samples.matchedPhone.push({
              nys: r.name,
              biz: match.name,
              tagsAdded: missing,
            })
          }
        } else {
          matchedByNameZip++
          if (samples.matchedNameZip.length < 10) {
            samples.matchedNameZip.push({
              nys: r.name,
              biz: match.name,
              tagsAdded: missing,
            })
          }
        }
      }
    } else {
      unmatched++
      if (samples.unmatched.length < 15) {
        samples.unmatched.push(`${r.name} (${r.city}, ${r.zip}) [${certTag}]`)
      }
      if (createMissing && phone && r.name) {
        newBusinesses.push({
          name: r.name,
          phone,
          categoryRaw: 'kosher_food',
          categories: ['kosher_food', 'restaurant', ...tagsToAdd],
          zipCode: r.zip,
          city: r.city,
          state: r.state?.match(/^(NY|N\.Y\.|New York)$/i) ? 'NY' : r.state || 'NY',
          address: r.address,
          email: r.email,
          submittedVia: 'import:nys-kosher',
        })
      }
    }
  }

  const summary = {
    mode: dry ? 'DRY RUN — no changes' : createMissing ? 'APPLY + CREATE' : 'APPLY (tags only)',
    nysSource: file.source,
    nysScrapedAt: file.scrapedAt,
    nysRecords: file.count,
    dbBusinessCount: allBiz.length,
    matchedByPhone,
    matchedByNameZip,
    alreadyTagged,
    unmatched,
    willTag: tagUpdates.length,
    willCreate: newBusinesses.length,
    agencyDistribution: Object.fromEntries(
      Object.entries(tagDistribution).sort((a, b) => b[1] - a[1])
    ),
    samples,
  }

  if (dry) {
    return NextResponse.json(summary)
  }

  // ============================================
  // APPLY: tag updates + creates
  // ============================================
  const BATCH = 100
  let tagged = 0
  for (let i = 0; i < tagUpdates.length; i += BATCH) {
    const chunk = tagUpdates.slice(i, i + BATCH)
    await prisma.$transaction(
      chunk.map((u) =>
        prisma.business.update({
          where: { id: u.id },
          data: { categories: u.categories },
        })
      )
    )
    tagged += chunk.length
  }

  let created = 0
  if (createMissing && newBusinesses.length > 0) {
    const result = await prisma.business.createMany({
      data: newBusinesses,
      skipDuplicates: true,
    })
    created = result.count
  }

  return NextResponse.json({
    ...summary,
    appliedTaggedRows: tagged,
    appliedCreatedRows: created,
  })
}
