// Admin: diff-and-upsert store specials into the StoreSpecial DB table.
//
// POST /api/admin/upsert-specials
// Body:
//   {
//     "storeId":   "chestnut",
//     "storeName": "Chestnut Supermarket",
//     "area":      "Williamsburg",
//     "specials": [
//       { "name": "...", "price": "$X.XX", "oldPrice": "$Y.YY", "category": "Sale" },
//       ...
//     ]
//   }
//
// Behavior — minimal-diff sync (per user request — "просто сверяешь списки и цены
// и меняешь если что то отличается"):
//   - Match by (storeId, name).
//   - Items in payload but not in DB  → INSERT.
//   - Items in both                    →
//       * fields differ (price/oldPrice/category) → UPDATE the differing fields,
//         refresh scrapedAt + expiresAt.
//       * fields identical                          → only refresh expiresAt
//         (keep the original scrapedAt — useful to see "stable since X").
//   - Items in DB but not in payload  → DELETE (no longer on sale).
//
// This way Sunday 9 PM ET pre-check + Wednesday 9 AM ET final-check both
// converge to "what the store is currently advertising", with no churn for
// items that haven't changed.
//
// Auth: Bearer <CRON_SECRET> or <ADMIN_PASSWORD>.

import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const TTL_DAYS = 8
const TTL_MS = TTL_DAYS * 24 * 60 * 60 * 1000

function checkAuth(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization')
  const token = authHeader?.replace('Bearer ', '')
  // Accept any of the configured secret env vars — historically the project
  // has used CRON_SECRET / ADMIN_PASSWORD; newer GitHub Actions workflows
  // (this scraper) use SCRAPER_SECRET. Any one matching is fine.
  const accepted = [
    process.env.SCRAPER_SECRET,
    process.env.ADMIN_PASSWORD,
    process.env.CRON_SECRET,
  ].filter(Boolean)
  return Boolean(token && accepted.some((s) => s === token))
}

interface IncomingSpecial {
  name: string
  price: string
  oldPrice?: string | null
  category?: string | null
}

interface RequestBody {
  storeId: string
  storeName: string
  area?: string | null
  specials: IncomingSpecial[]
  // If true, treat empty `specials` as a no-op (don't wipe DB rows).
  // Default true — protects against scraper failures wiping good data.
  preserveOnEmpty?: boolean
}

export async function POST(request: NextRequest) {
  if (!checkAuth(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: RequestBody
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const { storeId, storeName, area, specials, preserveOnEmpty = true } = body
  if (!storeId || !storeName || !Array.isArray(specials)) {
    return NextResponse.json(
      { error: 'Missing required fields: storeId, storeName, specials[]' },
      { status: 400 }
    )
  }

  // Safety: don't wipe everything on an empty payload.
  if (specials.length === 0 && preserveOnEmpty) {
    return NextResponse.json({
      storeId,
      mode: 'NO-OP — empty payload, preserved existing rows',
      added: 0, updated: 0, unchanged: 0, removed: 0, total: 0,
    })
  }

  const now = new Date()
  const newExpiresAt = new Date(now.getTime() + TTL_MS)

  // Load current DB rows for this store
  const existing = await prisma.storeSpecial.findMany({
    where: { storeId },
    select: {
      id: true, name: true, price: true, oldPrice: true, category: true,
    },
  })
  const existingByName = new Map(existing.map((r) => [r.name, r]))

  // Normalize incoming
  const incoming: IncomingSpecial[] = specials
    .filter((s) => s && s.name && s.price)
    .map((s) => ({
      name: s.name.trim(),
      price: s.price.trim(),
      oldPrice: s.oldPrice?.trim() || null,
      category: s.category?.trim() || null,
    }))

  // Dedup incoming (last write wins, matches scraper behavior)
  const incomingByName = new Map<string, IncomingSpecial>()
  for (const s of incoming) incomingByName.set(s.name, s)

  let added = 0
  let updated = 0
  let unchanged = 0
  let removed = 0

  const inserts: Array<{
    storeId: string; storeName: string; area: string | null;
    name: string; price: string; oldPrice: string | null;
    category: string | null; scrapedAt: Date; expiresAt: Date;
  }> = []

  const fieldUpdates: Array<{
    id: string;
    data: {
      price?: string; oldPrice?: string | null; category?: string | null;
      scrapedAt: Date; expiresAt: Date;
    };
  }> = []

  // Walk incoming → INSERT or UPDATE
  for (const [name, n] of incomingByName) {
    const e = existingByName.get(name)
    if (!e) {
      // New item — INSERT
      // Coerce undefined → null for Prisma (StoreSpecial fields are
      // `string | null`, not `string | null | undefined`).
      inserts.push({
        storeId,
        storeName,
        area: area ?? null,
        name,
        price: n.price,
        oldPrice: n.oldPrice ?? null,
        category: n.category ?? null,
        scrapedAt: now,
        expiresAt: newExpiresAt,
      })
      added++
      continue
    }

    // Exists — diff fields
    const priceChanged = e.price !== n.price
    const oldPriceChanged = (e.oldPrice ?? null) !== (n.oldPrice ?? null)
    const categoryChanged = (e.category ?? null) !== (n.category ?? null)
    const anyChanged = priceChanged || oldPriceChanged || categoryChanged

    if (anyChanged) {
      const data: any = { scrapedAt: now, expiresAt: newExpiresAt }
      if (priceChanged) data.price = n.price
      if (oldPriceChanged) data.oldPrice = n.oldPrice
      if (categoryChanged) data.category = n.category
      fieldUpdates.push({ id: e.id, data })
      updated++
    } else {
      // Same content — just extend TTL so item doesn't disappear
      fieldUpdates.push({
        id: e.id,
        data: { scrapedAt: e ? undefined as any : now, expiresAt: newExpiresAt },
      })
      unchanged++
    }
  }

  // Walk existing → DELETE if not in incoming
  const deleteIds: string[] = []
  for (const [name, e] of existingByName) {
    if (!incomingByName.has(name)) {
      deleteIds.push(e.id)
      removed++
    }
  }

  // Apply changes
  await prisma.$transaction(async (tx) => {
    if (inserts.length > 0) {
      await tx.storeSpecial.createMany({ data: inserts })
    }
    for (const u of fieldUpdates) {
      // Strip undefined keys so Prisma doesn't try to set them
      const cleaned: any = {}
      for (const [k, v] of Object.entries(u.data)) {
        if (v !== undefined) cleaned[k] = v
      }
      await tx.storeSpecial.update({ where: { id: u.id }, data: cleaned })
    }
    if (deleteIds.length > 0) {
      await tx.storeSpecial.deleteMany({ where: { id: { in: deleteIds } } })
    }
  })

  return NextResponse.json({
    storeId,
    storeName,
    area: area || null,
    timestamp: now.toISOString(),
    added,
    updated,
    unchanged,
    removed,
    total: incomingByName.size,
  })
}
