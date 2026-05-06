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

export function parseClassifiedsCommand(input: string): { category: ClassifiedCategory, query?: string } | null {
  const raw = input.trim()
  const lower = raw.toLowerCase().replace(/\s+/g, ' ')
  if (!lower) return null

  const m = lower.match(/^(?:classifieds?|ads?)\b(?:\s+(.+))?$/)
  if (m) {
    const rest = (m[1] || '').trim()
    return { category: CATEGORY_ALIASES[rest] || 'all', query: rest && !CATEGORY_ALIASES[rest] ? rest : undefined }
  }

  for (const [alias, category] of Object.entries(CATEGORY_ALIASES)) {
    if (lower === alias || lower.startsWith(`${alias} `)) {
      // Avoid stealing the existing broad HELP command.
      if (alias === 'help' && lower === 'help') return null
      const query = lower.length > alias.length ? lower.slice(alias.length).trim() : undefined
      return { category, query }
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

export async function listApprovedClassifieds(options: { category?: ClassifiedCategory, query?: string, area?: string, zipCode?: string, limit?: number } = {}) {
  const category = options.category || 'all'
  const query = options.query?.trim()
  const now = new Date()
  const where: any = {
    status: 'approved',
    destinations: { some: { kind: 'connect2kehilla', status: { in: ['approved', 'published'] }, mediaPolicy: 'text_only' } },
    OR: [
      { expiresAt: null },
      { expiresAt: { gt: now } },
    ],
  }
  const cat = categoryWhere(category)
  if (cat) where.category = cat
  if (options.zipCode) where.zipCode = options.zipCode
  if (options.area) where.area = { contains: options.area, mode: 'insensitive' }
  if (query) {
    where.AND = [{
      OR: [
        { title: { contains: query, mode: 'insensitive' } },
        { publicText: { contains: query, mode: 'insensitive' } },
        { originalText: { contains: query, mode: 'insensitive' } },
        { area: { contains: query, mode: 'insensitive' } },
        { zipCode: { contains: query, mode: 'insensitive' } },
        { contactPhone: { contains: query } },
      ],
    }]
  }

  return (prisma as any).classifiedItem.findMany({
    where,
    orderBy: [{ sourceMessageAt: 'desc' }, { createdAt: 'desc' }],
    take: options.limit || 10,
    select: {
      id: true,
      title: true,
      category: true,
      publicText: true,
      contactPhone: true,
      contactName: true,
      price: true,
      area: true,
      zipCode: true,
      state: true,
      sourceMessageAt: true,
      createdAt: true,
    },
  })
}

export function formatClassifiedsForSms(items: any[], label = 'Classifieds') {
  if (!items.length) return `📌 ${label}\n\nNo current approved listings found yet.`
  const blocks = items.slice(0, 5).map((item, i) => {
    const lines = [`${i + 1}. ${item.title || item.category}`]
    if (item.area || item.zipCode) lines.push(`📍 ${[item.area, item.zipCode].filter(Boolean).join(' ')}`)
    const text = String(item.publicText || '').replace(/\s+/g, ' ').trim()
    if (text) lines.push(text.length > 220 ? `${text.slice(0, 217)}...` : text)
    if (item.contactPhone && !text.includes(item.contactPhone)) lines.push(`☎️ ${item.contactPhone}`)
    return lines.join('\n')
  })
  return [`📌 ${label}`, ...blocks].join('\n\n')
}
