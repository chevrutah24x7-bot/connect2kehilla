import prisma from '@/lib/db'

type ClassifiedCategory =
  | 'all'
  | 'jobs'
  | 'rental'
  | 'babysitting'
  | 'free_items'
  | 'free_food'
  | 'sale_free_wanted'
  | 'resources_assistance_free_food_free_sale'
  | 'medical_supplies_giveaway'

const ZIP_TO_AREA: Record<string, string> = {
  '11213': 'Crown Heights',
  '11216': 'Crown Heights',
  '11225': 'Crown Heights',
  '11233': 'Crown Heights',
  '11238': 'Crown Heights',
  '11204': 'Boro Park',
  '11219': 'Boro Park',
  '11220': 'Boro Park',
  '11205': 'Williamsburg',
  '11206': 'Williamsburg',
  '11211': 'Williamsburg',
  '11249': 'Williamsburg',
  '11210': 'Flatbush',
  '11218': 'Flatbush',
  '11230': 'Flatbush',
}

const AREA_ALIASES: Record<string, string> = {
  ch: 'Crown Heights',
  'crown heights': 'Crown Heights',
  bp: 'Boro Park',
  'boro park': 'Boro Park',
  williamsburg: 'Williamsburg',
  wmsbg: 'Williamsburg',
  flatbush: 'Flatbush',
  brooklyn: 'Brooklyn',
  queens: 'Queens',
}

const CATEGORY_ALIASES: Record<string, ClassifiedCategory> = {
  classified: 'all',
  classifieds: 'all',
  ads: 'all',
  ad: 'all',
  jobs: 'jobs',
  job: 'jobs',
  work: 'jobs',
  rental: 'rental',
  rentals: 'rental',
  rent: 'rental',
  apartment: 'rental',
  apartments: 'rental',
  babysitting: 'babysitting',
  babysitter: 'babysitting',
  babysitters: 'babysitting',
  'baby sitter': 'babysitting',
  'baby sitters': 'babysitting',
  babysit: 'babysitting',
  nanny: 'babysitting',
  free: 'free_items',
  freebies: 'free_items',
  giveaway: 'free_items',
  giveaways: 'free_items',
  gmach: 'free_items',
  food: 'free_food',
  'free food': 'free_food',
  sale: 'sale_free_wanted',
  sell: 'sale_free_wanted',
  wanted: 'sale_free_wanted',
  buy: 'sale_free_wanted',
  resources: 'resources_assistance_free_food_free_sale',
  resource: 'resources_assistance_free_food_free_sale',
  assistance: 'resources_assistance_free_food_free_sale',
  help: 'resources_assistance_free_food_free_sale',
  medical: 'medical_supplies_giveaway',
}

function extractLocation(rest: string): { query?: string, zipCode?: string, area?: string } {
  const value = rest.trim()
  if (!value) return {}
  const zip = value.match(/\b\d{5}\b/)?.[0]
  const withoutZip = zip ? value.replace(zip, '').trim() : value
  const areaFromZip = zip ? ZIP_TO_AREA[zip] : undefined
  const areaAlias = AREA_ALIASES[withoutZip.toLowerCase()]
  return {
    query: withoutZip && !areaAlias ? withoutZip : undefined,
    zipCode: zip,
    area: areaFromZip || areaAlias,
  }
}

export function parseClassifiedsCommand(input: string): { category: ClassifiedCategory, query?: string, zipCode?: string, area?: string } | null {
  const raw = input.trim()
  const lower = raw.toLowerCase().replace(/\s+/g, ' ')
  if (!lower) return null

  const m = lower.match(/^(?:classifieds?|ads?)\b(?:\s+(.+))?$/)
  if (m) {
    const rest = (m[1] || '').trim()
    if (CATEGORY_ALIASES[rest]) return { category: CATEGORY_ALIASES[rest] }
    return { category: 'all', ...extractLocation(rest) }
  }

  for (const [alias, category] of Object.entries(CATEGORY_ALIASES).sort((a, b) => b[0].length - a[0].length)) {
    if (lower === alias || lower.startsWith(`${alias} `)) {
      // Avoid stealing the existing broad HELP command.
      if (alias === 'help' && lower === 'help') return null
      const rest = lower.length > alias.length ? lower.slice(alias.length).trim() : ''
      return { category, ...extractLocation(rest) }
    }
  }

  return null
}

function categoryWhere(category: ClassifiedCategory) {
  if (category === 'all') return undefined
  if (category === 'free_items') return { in: ['free_items', 'sale_free_wanted'] }
  if (category === 'free_food') return { in: ['free_food', 'resources_assistance_free_food_free_sale'] }
  return category
}

function dedupeClassifieds(items: any[], limit: number) {
  const seen = new Set<string>()
  const unique: any[] = []
  for (const item of items) {
    const phone = String(item.contactPhone || '').replace(/\D/g, '')
    const email = String(item.contactEmail || '').toLowerCase().trim()
    const location = String(item.zipCode || item.area || '').toLowerCase().replace(/\s+/g, ' ').trim()
    const categoryGroup = item.category === 'resources_assistance_free_food_free_sale' ? 'free_food' : item.category
    const key = [categoryGroup, phone || email, location].join('|')
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(item)
    if (unique.length >= limit) break
  }
  return unique
}

export async function listApprovedClassifieds(options: { category?: ClassifiedCategory, query?: string, area?: string, zipCode?: string, limit?: number } = {}) {
  const category = options.category || 'all'
  const query = options.query?.trim()
  const now = new Date()
  const where: any = {
    status: 'approved',
    destinations: { some: { kind: 'connect2kehilla', status: { in: ['approved', 'published'] }, mediaPolicy: 'text_only' } },
    AND: [
      { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      { OR: [{ contactPhone: { not: null } }, { contactEmail: { not: null } }] },
      { OR: [{ contactPhone: { not: '' } }, { contactEmail: { not: '' } }] },
    ],
  }
  const cat = categoryWhere(category)
  if (cat) where.category = cat
  if (options.zipCode) {
    const areaFromZip = ZIP_TO_AREA[options.zipCode]
    where.AND.push({ OR: [
      { zipCode: options.zipCode },
      ...(areaFromZip ? [{ area: { contains: areaFromZip, mode: 'insensitive' } }] : []),
    ] })
  }
  if (options.area && !options.zipCode) where.AND.push({ area: { contains: options.area, mode: 'insensitive' } })
  if (query) {
    where.AND.push({
      OR: [
        { title: { contains: query, mode: 'insensitive' } },
        { publicText: { contains: query, mode: 'insensitive' } },
        { originalText: { contains: query, mode: 'insensitive' } },
        { area: { contains: query, mode: 'insensitive' } },
        { zipCode: { contains: query, mode: 'insensitive' } },
        { contactPhone: { contains: query } },
        { contactEmail: { contains: query, mode: 'insensitive' } },
      ],
    })
  }

  const limit = options.limit || 10
  const rows = await (prisma as any).classifiedItem.findMany({
    where,
    orderBy: [{ sourceMessageAt: 'desc' }, { createdAt: 'desc' }],
    take: Math.max(limit * 4, 20),
    select: {
      id: true,
      title: true,
      category: true,
      publicText: true,
      contactPhone: true,
      contactEmail: true,
      contactName: true,
      price: true,
      area: true,
      zipCode: true,
      state: true,
      sourceMessageAt: true,
      createdAt: true,
    },
  })

  let results = dedupeClassifieds(rows, limit)
  if (category === 'jobs' && options.zipCode && ZIP_TO_AREA[options.zipCode] && results.length < limit) {
    const fallbackRows = await (prisma as any).classifiedItem.findMany({
      where: {
        status: 'approved',
        category: 'jobs',
        destinations: { some: { kind: 'connect2kehilla', status: { in: ['approved', 'published'] }, mediaPolicy: 'text_only' } },
        AND: [
          { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          { OR: [{ contactPhone: { not: null } }, { contactEmail: { not: null } }] },
          { OR: [{ contactPhone: { not: '' } }, { contactEmail: { not: '' } }] },
          { OR: [{ area: { contains: 'Brooklyn', mode: 'insensitive' } }, { zipCode: { startsWith: '112' } }] },
        ],
      },
      orderBy: [{ sourceMessageAt: 'desc' }, { createdAt: 'desc' }],
      take: Math.max(limit * 4, 20),
      select: {
        id: true,
        title: true,
        category: true,
        publicText: true,
        contactPhone: true,
        contactEmail: true,
        contactName: true,
        price: true,
        area: true,
        zipCode: true,
        state: true,
        sourceMessageAt: true,
        createdAt: true,
      },
    })
    results = dedupeClassifieds([...results, ...fallbackRows], limit)
  }
  return results
}

function normalizePhone(value: string) {
  return value.replace(/\D/g, '')
}

function normalizeEmail(value: string) {
  return value.toLowerCase().trim()
}

export function formatClassifiedsForSms(items: any[], label = 'Classifieds') {
  if (!items.length) return `${label}\n\nNo current approved listings found yet.`
  const blocks = items.slice(0, 5).map((item, i) => {
    const lines = [`${i + 1}. ${item.title || item.category}`]
    if (item.area || item.zipCode) lines.push(`Area: ${[item.area, item.zipCode].filter(Boolean).join(' ')}`)
    const text = String(item.publicText || '').replace(/\s+/g, ' ').trim()
    if (text) lines.push(text.length > 220 ? `${text.slice(0, 217)}...` : text)
    const phone = String(item.contactPhone || '')
    if (phone && !normalizePhone(text).includes(normalizePhone(phone))) lines.push(`Phone: ${phone}`)
    const email = String(item.contactEmail || '')
    if (email && !normalizeEmail(text).includes(normalizeEmail(email))) lines.push(`Email: ${email}`)
    return lines.join('\n')
  })
  return [label, ...blocks].join('\n\n')
}
