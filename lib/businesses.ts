// lib/businesses.ts
// Поиск бизнесов и учёт лидов

import prisma from './db'
import { BusinessStatus } from '@prisma/client'

// ============================================
// Expand spelling variants for Hebrew transliterations
// (beis/bais/beth/bet/beit) etc.
// ============================================
function expandSpellingVariants(term: string): string[] {
  if (!term) return []
  const lower = term.toLowerCase().trim()
  const variants = new Set<string>([lower])

  // Beis/Bais/Beth/Bet/Beit interchange (Hebrew ב transliteration)
  if (/\b(beis|bais|beth|bet|beit|beys)\b/i.test(lower)) {
    for (const v of ['beis', 'bais', 'beth', 'bet', 'beit']) {
      variants.add(lower.replace(/\b(beis|bais|beth|bet|beit|beys)\b/gi, v))
    }
    // "beis din" → add "rabbinical court" as synonym if "din" present
    if (/\bdin\b/i.test(lower)) {
      variants.add('rabbinical court')
      variants.add('rabbinic court')
    }
  }

  // Shul / shull / shule
  if (/\bshul\b/i.test(lower)) {
    for (const v of ['shul', 'shull', 'shule']) {
      variants.add(lower.replace(/\bshul\b/gi, v))
    }
  }

  return Array.from(variants)
}

// ============================================
// Sponsored listings — always show first for specific keywords
// ============================================
interface SponsoredListing {
  businessName: string    // exact name match in DB
  keywords: string[]      // search terms that trigger this listing
}

const SPONSORED_LISTINGS: SponsoredListing[] = [
  {
    businessName: 'Lemofet Glass',
    keywords: [
      'plexi glass', 'plexiglass', 'shower door', 'shower doors',
      'table top', 'tabletop', 'custom glass', 'antique mirror',
      'bronze mirror', 'gray mirror', 'grey mirror', 'starphire glass',
      'starfire glass', 'shower panel', 'shower panels',
      'glass', 'mirror', 'glazer', 'glazier', 'glass_mirror',
    ],
  },
]

/**
 * Check if a search term matches a sponsored listing
 * Returns the sponsored business name or null
 */
export function getSponsoredBusiness(searchTerm: string): string | null {
  const lower = (searchTerm || '').toLowerCase().trim()
  for (const listing of SPONSORED_LISTINGS) {
    for (const keyword of listing.keywords) {
      if (lower.includes(keyword) || keyword.includes(lower)) {
        return listing.businessName
      }
    }
  }
  return null
}

// ============================================
// Типы
// ============================================
interface SearchParams {
  category?: string | null
  zipCode?: string | null
  area?: string | null
  businessName?: string | null
  limit?: number
}

interface SearchResult {
  id: string
  name: string
  phone: string
  area: string | null
  address?: string | null
  website?: string | null
  categories: string[]
  status: BusinessStatus
}

// ============================================
// Category synonym expansion — many DB rows use plural / variant tags
// (plumber vs plumbing, doctor vs doctors). Expand the user's category
// into all DB tag variants so one query finds them all.
// ============================================
const CATEGORY_SYNONYMS: Record<string, string[]> = {
  plumber: ['plumber', 'plumbing', 'plumbing_and_heating', 'plumbing_heating'],
  electrician: ['electrician', 'electricians', 'electrical'],
  doctors: ['doctor', 'doctors'],
  dentists: ['dentist', 'dentists'],
  podiatrist: ['podiatrist', 'podiatrists', 'foot_doctor'],
  chiropractor: ['chiropractor', 'chiropractors'],
  pediatrician: ['pediatrician', 'pediatricians', 'pediatrics', 'pediatric'],
  mikvah: ['mikvah', 'mikveh', 'womens_mikvah', 'mens_mikvah'],
  auto_repair: ['auto_repair', 'mechanics', 'car_service'],
  painters: ['painter', 'painters'],
  carpenters: ['carpenter', 'carpenters'],
  contractors: ['contractor', 'contractors', 'general_contractors'],
  movers: ['movers', 'moving'],
  flowers: ['flowers', 'florist', 'florists'],
  cleaning_service: ['cleaning_service', 'cleaners'],
  real_estate: ['real_estate', 'real_estate_management'],
  short_term_rent: ['short_term_rent', 'short_rent', 'rent', 'rental'],
  short_rent: ['short_term_rent', 'short_rent', 'rent', 'rental'],
  rent: ['short_term_rent', 'short_rent', 'rent', 'rental'],
  rental: ['short_term_rent', 'short_rent', 'rent', 'rental'],
  mortgages: ['mortgages', 'mortgage'],
  lawyers: ['lawyers', 'lawyer', 'attorneys'],
  accountants: ['accountants', 'accountant', 'cpa'],
  jewelry: ['jewelry', 'jewelry_repair'],
  hair_salon: ['hair_salon', 'beauty_salon', 'haircuts_and_hair_styling'],
  barber_shops: ['barber_shops', 'barber_shop'],
  shoe_repair: ['shoe_repair'],
  shoe_stores: ['shoe_stores', 'shoes'],
  hotels: ['hotel', 'hotels', 'lodging'],
  car_rentals: ['car_rentals', 'car_rental'],
  car_service: ['car_service', 'car_services', 'limo', 'limousine'],
  travel: ['travel', 'travel_agencies', 'travel_agency'],
  insurance: ['insurance'],
  tutoring: ['tutoring', 'tutor', 'tutors'],
  synagogue: ['synagogue', 'synagogues', 'shul', 'shuls', 'minyan', 'minyanim', 'chabad_center'],
  synagogues: ['synagogue', 'synagogues', 'shul', 'shuls', 'minyan', 'minyanim', 'chabad_center'],
  shul: ['synagogue', 'synagogues', 'shul', 'shuls', 'minyan', 'minyanim', 'chabad_center'],
  shuls: ['synagogue', 'synagogues', 'shul', 'shuls', 'minyan', 'minyanim', 'chabad_center'],
  minyan: ['synagogue', 'synagogues', 'shul', 'shuls', 'minyan', 'minyanim', 'chabad_center'],
  'синагога': ['synagogue', 'synagogues', 'shul', 'shuls', 'minyan', 'minyanim', 'chabad_center'],
  'синагоги': ['synagogue', 'synagogues', 'shul', 'shuls', 'minyan', 'minyanim', 'chabad_center'],
  wigs: ['wigs', 'sheitels'],
  optical: ['optical', 'optometrist', 'opticians'],
  pharmacies: ['pharmacies'],
  tailoring: ['tailoring', 'tailors', 'tailor'],
  photography: ['photography', 'photographer', 'photographers'],
}
function expandCategory(category: string): string[] {
  const c = category.toLowerCase()
  return CATEGORY_SYNONYMS[c] || [c]
}

// ============================================
// Поиск бизнесов
// ============================================
export async function searchBusinesses(params: SearchParams): Promise<SearchResult[]> {
  const { category, zipCode, area, businessName, limit = 3 } = params

  // ── Check for sponsored listing ──
  const searchTerm = category || businessName || ''
  const sponsoredName = getSponsoredBusiness(searchTerm)
  if (sponsoredName) {
    const sponsored = await prisma.business.findFirst({
      where: { isActive: true, approvalStatus: 'APPROVED' as const, name: { contains: sponsoredName, mode: 'insensitive' } },
      select: { id: true, name: true, phone: true, area: true, categories: true, status: true, address: true, website: true },
    })
    if (sponsored) {
      // Only show other businesses if we have a category filter (avoid random results)
      if (category) {
        const others = await prisma.business.findMany({
          where: {
            isActive: true, approvalStatus: 'APPROVED' as const,
            id: { not: sponsored.id },
            categories: { hasSome: expandCategory(category.toLowerCase()) },
            ...(zipCode ? { zipCode } : area ? { area: { contains: area, mode: 'insensitive' } } : {}),
          },
          take: limit - 1,
          orderBy: [{ status: 'desc' }, { leadCount: 'asc' }],
          select: { id: true, name: true, phone: true, area: true, categories: true, status: true, address: true, website: true },
        })
        return [sponsored, ...others]
      }
      // No category → return only sponsored (don't mix in random businesses)
      return [sponsored]
    }
  }

  // Если ищут по имени бизнеса (с expansion по вариантам написания)
  if (businessName) {
    const variants = expandSpellingVariants(businessName)
    const ZIP_TO_AREA: Record<string, string> = {
      '11211': 'Williamsburg', '11249': 'Williamsburg', '11206': 'Williamsburg', '11205': 'Williamsburg',
      '11219': 'Borough Park', '11204': 'Borough Park', '11218': 'Borough Park',
      '11230': 'Flatbush', '11210': 'Flatbush',
      '11213': 'Crown Heights', '11225': 'Crown Heights', '11203': 'Crown Heights',
      '10952': 'Monsey', '08701': 'Lakewood',
    }
    const nameClause = {
      OR: variants.map(v => ({
        name: { contains: v, mode: 'insensitive' as const }
      }))
    }
    const areaFromZip = zipCode ? ZIP_TO_AREA[zipCode] : null

    // Step 1: name match + user's area/ZIP
    let businesses: SearchResult[] = []
    if (zipCode || area) {
      const locationFilter: any[] = []
      if (zipCode) locationFilter.push({ zipCode })
      if (areaFromZip) locationFilter.push({ area: { contains: areaFromZip, mode: 'insensitive' as const } })
      if (area) locationFilter.push({ area: { contains: area, mode: 'insensitive' as const } })

      businesses = await prisma.business.findMany({
        where: {
          isActive: true, approvalStatus: 'APPROVED' as const,
          AND: [nameClause, { OR: locationFilter }]
        },
        take: limit,
        orderBy: [{ status: 'desc' }, { leadCount: 'asc' }],
        select: {
          id: true, name: true, phone: true, area: true,
          categories: true, status: true, address: true, website: true,
        }
      })
    }

    // Step 2: if no results in user's area AND location was specified,
    // DO NOT fallback to everywhere — better to return empty than mislead user.
    // Only fallback to anywhere if user didn't specify location at all.
    if (businesses.length === 0 && !zipCode && !area) {
      businesses = await prisma.business.findMany({
        where: { isActive: true, approvalStatus: 'APPROVED' as const, ...nameClause },
        take: limit,
        orderBy: [{ status: 'desc' }, { leadCount: 'asc' }],
        select: {
          id: true, name: true, phone: true, area: true,
          categories: true, status: true, address: true, website: true,
        }
      })
    }

    return businesses
  }

  // Формируем условия поиска
  const where: any = {
    isActive: true, approvalStatus: 'APPROVED' as const,
  }

  // Поиск по категории (через массив тегов) — expand to synonyms
  if (category) {
    where.categories = {
      hasSome: expandCategory(category.toLowerCase())
    }
  }

  // Поиск по локации
  if (zipCode) {
    where.zipCode = zipCode
  } else if (area) {
    // Some imports use different area-string conventions for the same kosher
    // neighborhood — Manhattan businesses came in as area="New York", and
    // Borough Park rows are sometimes spelled "Boro Park". Expand the
    // user's requested area into all known synonyms + matching ZIP prefixes.
    const variants = areaSearchVariants(area)
    if (variants.areaContains.length === 1 && variants.zipPrefixes.length === 0) {
      where.area = { contains: variants.areaContains[0], mode: 'insensitive' }
    } else {
      where.OR = [
        ...variants.areaContains.map(v => ({ area: { contains: v, mode: 'insensitive' as const } })),
        ...variants.zipPrefixes.map(p => ({ zipCode: { startsWith: p } })),
      ]
    }
  }

  // Search with priority: PREMIUM > STANDARD > AD_BOOST > FREE
  let businesses = await prisma.business.findMany({
    where,
    take: limit,
    orderBy: [
      { status: 'desc' }, // PAID > TRIAL > FREE
      { leadCount: 'asc' } // Ротация: меньше лидов = выше
    ],
    select: {
      id: true,
      name: true,
      phone: true,
      area: true,
      categories: true,
      status: true,
      address: true,
      website: true,
    }
  })

  // If ZIP search gave 0 results, retry with area match (many businesses have null zipCode)
  if (businesses.length === 0 && zipCode && category) {
    const ZIP_TO_AREA: Record<string, string> = {
      '11211': 'Williamsburg', '11249': 'Williamsburg', '11206': 'Williamsburg', '11205': 'Williamsburg',
      '11219': 'Borough Park', '11204': 'Borough Park', '11218': 'Borough Park',
      '11230': 'Flatbush', '11210': 'Flatbush',
      '11213': 'Crown Heights', '11225': 'Crown Heights',
      '10952': 'Monsey', '08701': 'Lakewood',
    }
    const areaFromZip = ZIP_TO_AREA[zipCode]
    if (areaFromZip) {
      businesses = await prisma.business.findMany({
        where: {
          isActive: true, approvalStatus: 'APPROVED' as const,
          categories: { hasSome: expandCategory(category.toLowerCase()) },
          area: { contains: areaFromZip, mode: 'insensitive' },
        },
        take: limit,
        orderBy: [{ status: 'desc' }, { leadCount: 'asc' }],
        select: { id: true, name: true, phone: true, area: true, categories: true, status: true, address: true, website: true },
      })
    }
  }

  return businesses
}

// ============================================
// Расширенный поиск (если основной не дал результатов)
// ============================================
export async function searchBusinessesExpanded(params: SearchParams): Promise<SearchResult[]> {
  const { category, limit = 3 } = params

  // Ищем только по категории в любой локации
  if (category) {
    return prisma.business.findMany({
      where: {
        isActive: true, approvalStatus: 'APPROVED' as const,
        categories: {
          hasSome: expandCategory(category.toLowerCase())
        }
      },
      take: limit,
      orderBy: [
        { status: 'desc' },
        { leadCount: 'asc' }
      ],
      select: {
        id: true,
        name: true,
        phone: true,
        area: true,
        categories: true,
        status: true,
        address: true,
        website: true,
      }
    })
  }

  return []
}

// ============================================
// Fuzzy поиск (допуск ошибок, частичное совпадение)
// ============================================
export async function searchBusinessesFuzzy(params: SearchParams): Promise<SearchResult[]> {
  const { category, businessName, zipCode, area, limit = 3 } = params

  const where: any = { isActive: true, approvalStatus: 'APPROVED' as const }

  // Location filter (if provided)
  if (zipCode) {
    where.zipCode = zipCode
  } else if (area) {
    where.area = { contains: area, mode: 'insensitive' }
  }

  // Try partial category match (any tag that CONTAINS the search term)
  // Expand spelling variants (beis/bais/beth/bet/beit → all tried)
  if (category) {
    const variants = expandSpellingVariants(category)
    where.OR = variants.flatMap(v => [
      { categoryRaw: { contains: v, mode: 'insensitive' as const } },
      { name: { contains: v, mode: 'insensitive' as const } },
    ])
  }

  if (businessName) {
    // Split name into words and search for any word match (across all spelling variants)
    const variants = expandSpellingVariants(businessName)
    const allWords = new Set<string>()
    for (const v of variants) {
      v.split(/\s+/).filter(w => w.length > 2).forEach(w => allWords.add(w))
    }
    if (allWords.size > 0) {
      where.OR = Array.from(allWords).map(word => ({
        name: { contains: word, mode: 'insensitive' as const }
      }))
    }
  }

  return prisma.business.findMany({
    where,
    take: limit,
    orderBy: [
      { status: 'desc' },
      { leadCount: 'asc' }
    ],
    select: {
      id: true,
      name: true,
      phone: true,
      area: true,
      categories: true,
      status: true,
      address: true,
      website: true,
    }
  })
}

// ============================================
// Записать выдачу лидов
// ============================================
export async function recordLeads(
  queryId: string,
  userId: string,
  businessIds: string[]
): Promise<void> {
  // Создаём записи лидов + батчим обновление счётчиков одним запросом
  const now = new Date()
  await Promise.all([
    prisma.lead.createMany({
      data: businessIds.map((businessId, index) => ({
        queryId,
        userId,
        businessId,
        position: index + 1,
      }))
    }),
    prisma.business.updateMany({
      where: { id: { in: businessIds } },
      data: {
        leadCount: { increment: 1 },
        lastLeadAt: now,
      }
    }),
  ])
}

// ============================================
// Получить статистику бизнеса
// ============================================
export async function getBusinessStats(businessId: string) {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    include: {
      _count: {
        select: { leads: true }
      }
    }
  })

  if (!business) return null

  // Лиды за последний месяц
  const monthAgo = new Date()
  monthAgo.setMonth(monthAgo.getMonth() - 1)

  const recentLeads = await prisma.lead.count({
    where: {
      businessId,
      createdAt: { gte: monthAgo }
    }
  })

  return {
    totalLeads: business._count.leads,
    recentLeads,
    status: business.status,
    lastLeadAt: business.lastLeadAt,
  }
}

// ============================================
// Получить бизнесы для рассылки уведомлений
// (те, кто получил лиды, но не оплатил)
// ============================================
export async function getBusinessesForNotification(): Promise<Array<{
  id: string
  name: string
  phone: string
  leadCount: number
}>> {
  const monthAgo = new Date()
  monthAgo.setMonth(monthAgo.getMonth() - 1)

  return prisma.business.findMany({
    where: {
      status: 'FREE',
      leadCount: { gt: 0 },
      lastLeadAt: { gte: monthAgo }
    },
    select: {
      id: true,
      name: true,
      phone: true,
      leadCount: true,
    },
    orderBy: {
      leadCount: 'desc'
    }
  })
}

// ============================================
// Neighborhood ZIP groupings — used to suggest nearby ZIPs when a restaurant
// search returns thin results in a single ZIP. Each ZIP belongs to exactly
// one group (the primary kosher neighborhood it sits in).
// ============================================
export const NEIGHBORHOOD_ZIPS: Record<string, string[]> = {
  'Williamsburg':   ['11205', '11206', '11211', '11237', '11249'],
  'Crown Heights':  ['11213', '11225', '11238', '11203'],
  'Borough Park':   ['11204', '11218', '11219'],
  'Flatbush':       ['11210', '11218', '11229', '11230'],
  'Five Towns':     ['11096', '11516', '11559', '11598', '11691'],
  'Far Rockaway':   ['11691', '11096'],
  'Lakewood':       ['08701'],
  'Monsey':         ['10952', '10970', '10977'],
  'Kiryas Joel':    ['10950'],
  'Inwood':         ['11096'],
  'Manhattan':      ['10001', '10002', '10003', '10004', '10005', '10006', '10007', '10009', '10010', '10011', '10012', '10013', '10014', '10016', '10017', '10018', '10019', '10020', '10021', '10022', '10023', '10024', '10025', '10026', '10027', '10028', '10029', '10030', '10031', '10032', '10033', '10034', '10035', '10036', '10037', '10038', '10039', '10040', '10044', '10065', '10075', '10128', '10280'],
  'Queens':         ['11354', '11355', '11357', '11358', '11365', '11366', '11367', '11368', '11369', '11370', '11372', '11373', '11374', '11375', '11377', '11378', '11379', '11385', '11411', '11412', '11414', '11415', '11416', '11417', '11418', '11419', '11420', '11421', '11422', '11423', '11427', '11428', '11429', '11432', '11433', '11434', '11435', '11436'],
}

// Map a user-provided area string to all DB-stored variants we should match
// against (some imports used "New York" for Manhattan; "Boro Park" vs
// "Borough Park"; "5 Towns" etc.) plus optional zip-prefix fallbacks.
export function areaSearchVariants(input: string): { areaContains: string[]; zipPrefixes: string[] } {
  const norm = input.toLowerCase().trim()
  switch (norm) {
    case 'manhattan':
      // After scripts/relabel-areas.ts, Manhattan businesses carry area='Manhattan'.
      // Some legacy "New York" rows are upstate / suburbs and would mismatch — so
      // we trust the relabel and only fall back to ZIP-prefix.
      return { areaContains: ['Manhattan'], zipPrefixes: ['100', '101', '102'] }
    case 'borough park':
    case 'boro park':
      return { areaContains: ['Borough Park', 'Boro Park'], zipPrefixes: [] }
    case 'crown heights':
      return { areaContains: ['Crown Heights'], zipPrefixes: [] }
    case 'williamsburg':
      return { areaContains: ['Williamsburg'], zipPrefixes: [] }
    case 'flatbush':
      return { areaContains: ['Flatbush', 'Midwood'], zipPrefixes: [] }
    case 'monsey':
      return { areaContains: ['Monsey', 'Spring Valley', 'Pomona'], zipPrefixes: [] }
    case 'five towns':
      return { areaContains: ['Five Towns', 'Cedarhurst', 'Lawrence', 'Woodmere', 'Hewlett', 'Inwood'], zipPrefixes: [] }
    case 'lakewood':
      return { areaContains: ['Lakewood'], zipPrefixes: ['08701'] }
    case 'queens':
      return { areaContains: ['Queens', 'Flushing', 'Forest Hills', 'Rego Park', 'Fresh Meadows', 'Kew Gardens', 'Briarwood', 'Jamaica'], zipPrefixes: [] }
    case 'far rockaway':
      return { areaContains: ['Far Rockaway'], zipPrefixes: ['11691'] }
    default:
      return { areaContains: [input], zipPrefixes: [] }
  }
}

const ZIP_TO_NEIGHBORHOOD: Record<string, string> = (() => {
  const m: Record<string, string> = {}
  for (const [n, zips] of Object.entries(NEIGHBORHOOD_ZIPS)) {
    for (const z of zips) {
      if (!m[z]) m[z] = n
    }
  }
  return m
})()

export function neighborhoodForZip(zip: string): string | null {
  if (ZIP_TO_NEIGHBORHOOD[zip]) return ZIP_TO_NEIGHBORHOOD[zip]
  // ZIP-prefix fallback: any 100xx/101xx/102xx is Manhattan, etc.
  if (/^10[012]\d{2}$/.test(zip)) return 'Manhattan'
  return null
}

// Find the canonical neighborhood for a free-text area string, returns null if
// the area isn't a known kosher hub.
export function neighborhoodForArea(area: string): string | null {
  const variants = areaSearchVariants(area)
  for (const candidate of variants.areaContains) {
    if (NEIGHBORHOOD_ZIPS[candidate]) return candidate
  }
  // Title-case match against keys ("manhattan" → "Manhattan")
  const titled = area.replace(/\w\S*/g, w => w[0].toUpperCase() + w.slice(1).toLowerCase())
  if (NEIGHBORHOOD_ZIPS[titled]) return titled
  return null
}

// Categories that count as "food / restaurant / cafe" for the purpose of
// neighbor-ZIP counts. Kept broad so granola variants (sushi, pizza,
// dairy, meat, bakery, etc.) all roll up.
const FOOD_CATEGORIES = [
  'restaurant', 'eatery', 'takeout', 'take-out',
  'cafe', 'pizza', 'sushi', 'japanese',
  'dairy', 'meat', 'bakery', 'butcher', 'caterer',
  'icecream', 'confectionary', 'deli',
]

export interface ZipCount {
  zip: string
  count: number
}

/**
 * For a given ZIP, count active food/restaurant businesses in each ZIP of
 * the same neighborhood. Returns an array sorted by count desc, with the
 * caller's own ZIP included so they can see their starting point.
 */
export async function getRestaurantCountsByNeighborhood(zipOrArea: string): Promise<{ neighborhood: string; counts: ZipCount[] } | null> {
  const neighborhood = neighborhoodForZip(zipOrArea) ?? neighborhoodForArea(zipOrArea)
  if (!neighborhood) return null
  const zips = NEIGHBORHOOD_ZIPS[neighborhood]
  if (!zips) return null

  const rows = await prisma.business.groupBy({
    by: ['zipCode'],
    where: {
      isActive: true,
      approvalStatus: 'APPROVED' as const,
      zipCode: { in: zips },
      categories: { hasSome: FOOD_CATEGORIES },
    },
    _count: { _all: true },
  })

  const byZip = new Map<string, number>()
  for (const r of rows) {
    if (r.zipCode) byZip.set(r.zipCode, r._count._all)
  }
  const counts: ZipCount[] = zips.map(z => ({ zip: z, count: byZip.get(z) ?? 0 }))
  counts.sort((a, b) => b.count - a.count)
  return { neighborhood, counts }
}

export function isRestaurantQuery(category: string | null | undefined, businessName: string | null | undefined, raw?: string): boolean {
  const c = (category ?? '').toLowerCase()
  if (FOOD_CATEGORIES.includes(c)) return true
  const allText = `${c} ${businessName ?? ''} ${raw ?? ''}`.toLowerCase()
  // ASCII keywords with word-boundary
  if (/\b(restaurant|kosher restaurant|cafe|coffee shop|pizza|sushi|bakery|deli|delicatessen|takeout|take[- ]out|kosher food|burger|grill|kitchen|caterer|catering)\b/.test(allText)) return true
  // Cyrillic keywords — \b doesn't bound Cyrillic in default JS regex, so match without it
  if (/(ресторан|ресторан[ыоав]|кафе|пицц|сушими|суши|пекарн|бекери|кошер ресторан|закусоч)/.test(allText)) return true
  return false
}
