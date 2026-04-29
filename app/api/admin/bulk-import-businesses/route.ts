// Admin: bulk import / upsert Business records.
//
// POST /api/admin/bulk-import-businesses
// Body:
//   {
//     "source": "import:ch-research",      // tag stored in submittedVia
//     "businesses": [
//       {
//         "name": "Mendel's Pizza",
//         "phone": "+17184937777",         // E.164 — required
//         "address": "503 Kingston Ave, Brooklyn, NY 11225",
//         "city": "Brooklyn",
//         "zipCode": "11225",
//         "area": "Crown Heights",
//         "categories": ["pizza", "restaurant", "kosher_restaurant"],
//         "hashgacha": "CHK",              // optional — converted to cert:<TAG>
//         "hoursOfWork": "Sun-Thu 10am-11pm, Fri 10am-3pm",
//         "website": "https://...",
//         "email": "...",
//         "isActive": true,                // optional — default true
//         "notes": "..."                   // optional — for ops, not stored
//       },
//       ...
//     ]
//   }
//
// Behavior:
//   - Idempotent on (phone, name) — re-running won't create duplicates.
//   - Adds `cert:<TAG>` to categories from hashgacha field.
//   - Adds `verified:research` to indicate manual research source.
//   - Adds `kosher` and `kosher_restaurant` (where applicable) for SMS search.
//   - Sets submittedVia from `source` field for audit trail.
//   - approvalStatus = APPROVED (community service trusts the import).
//
// Auth: Bearer SCRAPER_SECRET / ADMIN_PASSWORD / CRON_SECRET.

import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

function checkAuth(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization')
  const token = authHeader?.replace('Bearer ', '')
  const accepted = [
    process.env.SCRAPER_SECRET,
    process.env.ADMIN_PASSWORD,
    process.env.CRON_SECRET,
  ].filter(Boolean)
  return Boolean(token && accepted.some((s) => s === token))
}

interface IncomingBusiness {
  name: string
  phone: string
  address?: string | null
  city?: string | null
  zipCode?: string | null
  area?: string | null
  state?: string | null
  categories?: string[]
  hashgacha?: string | null
  hoursOfWork?: string | null
  website?: string | null
  email?: string | null
  isActive?: boolean
}

function normalizePhone(raw: string): string | null {
  if (!raw) return null
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 10) return '+1' + digits
  if (digits.length === 11 && digits.startsWith('1')) return '+' + digits
  return null
}

function uniq<T>(arr: T[]): T[] {
  return Array.from(new Set(arr))
}

// Map free-text hashgacha label → cert:<TAG>
const HASHGACHA_MAP: Array<[RegExp, string]> = [
  [/^chk$|crown heights kashrus|vaad hakashrus crown heights/i, 'cert:CHK'],
  [/^ou$|orthodox union/i, 'cert:OU'],
  [/^ok$|ok kosher/i, 'cert:OK'],
  [/star.?k/i, 'cert:STAR-K'],
  [/kof.?k/i, 'cert:KOFK'],
  [/^crc$|central rabbinical congress/i, 'cert:CRC'],
  [/^kaj$|khal adath jeshurun/i, 'cert:KAJ'],
  [/vaad.q|vaad harabanim of queens|vhq/i, 'cert:VAAD-Q'],
  [/vaad.5t|vaad hakashrus.*five towns/i, 'cert:VAAD-5T'],
  [/tartikov/i, 'cert:TARTIKOV'],
]

function tagHashgacha(h: string | null | undefined): string | null {
  if (!h) return null
  for (const [re, tag] of HASHGACHA_MAP) {
    if (re.test(h)) return tag
  }
  // Unknown agency — store the raw text in a slug-like form
  const slug = h.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30)
  return slug ? `cert:${slug}` : null
}

export async function POST(request: NextRequest) {
  if (!checkAuth(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: { source?: string; businesses?: IncomingBusiness[] }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const source = (body.source || 'import:bulk').trim()
  const businesses = body.businesses
  if (!Array.isArray(businesses) || businesses.length === 0) {
    return NextResponse.json(
      { error: 'businesses[] required and non-empty' },
      { status: 400 }
    )
  }

  let created = 0
  let updated = 0
  let skipped = 0
  let invalid = 0
  const errors: Array<{ name?: string; reason: string }> = []
  const samples: Array<{ name: string; action: string; id?: string }> = []

  for (const b of businesses) {
    if (!b.name || typeof b.name !== 'string') {
      invalid++
      errors.push({ reason: 'missing name' })
      continue
    }

    const phone = normalizePhone(b.phone || '')
    if (!phone) {
      invalid++
      errors.push({ name: b.name, reason: 'missing or invalid phone (E.164 required)' })
      continue
    }

    // Build canonical category list with tags
    const baseCats = (b.categories || []).map((c) => c.toLowerCase().trim()).filter(Boolean)
    const certTag = tagHashgacha(b.hashgacha)
    const allCats = uniq([
      ...baseCats,
      'kosher',
      ...(certTag ? [certTag, 'verified:research'] : ['verified:research']),
    ])

    const data: any = {
      name: b.name.trim(),
      phone,
      categoryRaw: baseCats[0] || 'kosher_food',
      categories: allCats,
      address: b.address?.trim() || null,
      city: b.city?.trim() || 'Brooklyn',
      zipCode: b.zipCode?.trim() || null,
      area: b.area?.trim() || 'Crown Heights',
      state: b.state?.trim() || 'NY',
      hoursOfWork: b.hoursOfWork?.trim() || null,
      website: b.website?.trim() || null,
      email: b.email?.trim() || null,
      isActive: b.isActive ?? true,
      submittedVia: source,
      approvalStatus: 'APPROVED',
    }

    // Idempotency: match by (phone, name)
    const existing = await prisma.business.findFirst({
      where: { phone, name: data.name },
      select: { id: true, categories: true },
    })

    try {
      if (existing) {
        // Merge categories — union with existing
        const mergedCats = uniq([...(existing.categories || []), ...allCats])
        await prisma.business.update({
          where: { id: existing.id },
          data: { ...data, categories: mergedCats },
        })
        updated++
        if (samples.length < 10) {
          samples.push({ name: data.name, action: 'updated', id: existing.id })
        }
      } else {
        const result = await prisma.business.create({ data })
        created++
        if (samples.length < 10) {
          samples.push({ name: data.name, action: 'created', id: result.id })
        }
      }
    } catch (e: any) {
      invalid++
      errors.push({ name: data.name, reason: e.message?.slice(0, 200) || 'unknown' })
    }
  }

  return NextResponse.json({
    source,
    timestamp: new Date().toISOString(),
    received: businesses.length,
    created,
    updated,
    skipped,
    invalid,
    samples,
    errors: errors.slice(0, 20),
  })
}
