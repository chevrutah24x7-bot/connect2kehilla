export type NewsCategory =
  | 'new_york'
  | 'boro_park'
  | 'williamsburg'
  | 'crown_heights'
  | 'brooklyn'
  | 'staten_island'
  | 'queens'
  | 'five_towns'
  | 'bronx'
  | 'israel'
  | 'world'

export const NEWS_CATEGORY_LABELS: Record<NewsCategory, string> = {
  new_york: 'New York Jewish News',
  boro_park: 'Boro Park',
  williamsburg: 'Williamsburg',
  crown_heights: 'Crown Heights',
  brooklyn: 'Brooklyn',
  staten_island: 'Staten Island',
  queens: 'Queens',
  five_towns: '5 Towns',
  bronx: 'Bronx',
  israel: 'Israel',
  world: 'World Jewish News',
}

export const NEWS_ZIP_TO_CATEGORY: Record<string, NewsCategory> = {
  '11204': 'boro_park', '11219': 'boro_park', '11220': 'boro_park', '11230': 'boro_park',
  '11205': 'williamsburg', '11206': 'williamsburg', '11211': 'williamsburg', '11249': 'williamsburg',
  '11213': 'crown_heights', '11216': 'crown_heights', '11225': 'crown_heights', '11233': 'crown_heights', '11238': 'crown_heights',
  '11210': 'brooklyn', '11218': 'brooklyn', '11223': 'brooklyn', '11229': 'brooklyn', '11234': 'brooklyn', '11235': 'brooklyn',
  '10301': 'staten_island', '10304': 'staten_island', '10305': 'staten_island', '10306': 'staten_island', '10309': 'staten_island', '10314': 'staten_island',
  '11367': 'queens', '11375': 'queens', '11415': 'queens', '11418': 'queens', '11435': 'queens', '11691': 'queens',
  '11096': 'five_towns', '11516': 'five_towns', '11557': 'five_towns', '11559': 'five_towns', '11598': 'five_towns',
  '10463': 'bronx', '10471': 'bronx',
}

const ALIASES: Record<string, NewsCategory> = {
  NY: 'new_york', NYC: 'new_york', 'NEW YORK': 'new_york', 'NEW YORK CITY': 'new_york', LOCAL: 'new_york',
  BP: 'boro_park', BORO: 'boro_park', BOROPARK: 'boro_park', 'BORO PARK': 'boro_park',
  WB: 'williamsburg', WMSBG: 'williamsburg', WILLI: 'williamsburg', WILLIAMSBURG: 'williamsburg',
  CH: 'crown_heights', CROWN: 'crown_heights', 'CROWN HEIGHTS': 'crown_heights',
  BK: 'brooklyn', BROOKLYN: 'brooklyn', BROOKNEWS: 'brooklyn',
  SI: 'staten_island', STATEN: 'staten_island', 'STATEN ISLAND': 'staten_island',
  QNS: 'queens', QUEENS: 'queens', 'FAR ROCKAWAY': 'queens',
  '5T': 'five_towns', '5 TOWNS': 'five_towns', 'FIVE TOWNS': 'five_towns', CEDARHURST: 'five_towns', LAWRENCE: 'five_towns',
  BX: 'bronx', BRONX: 'bronx', RIVERDALE: 'bronx',
  IL: 'israel', ISRAEL: 'israel', JERUSALEM: 'israel', YERUSHALAYIM: 'israel',
  WORLD: 'world', GLOBAL: 'world', 'JEWISH WORLD': 'world', JBN: 'world',
}

export function normalizeNewsCategory(input: string | null | undefined): NewsCategory | null {
  if (!input) return null
  const raw = input.trim()
  const upper = raw.toUpperCase().replace(/\s+/g, ' ')
  if (/^\d{5}$/.test(raw)) return NEWS_ZIP_TO_CATEGORY[raw] || null
  const byAlias = ALIASES[upper]
  if (byAlias) return byAlias
  const slug = raw.toLowerCase().replace(/[\s-]+/g, '_') as NewsCategory
  return Object.prototype.hasOwnProperty.call(NEWS_CATEGORY_LABELS, slug) ? slug : null
}

export function categoryLabel(category: string | null | undefined): string {
  return category && category in NEWS_CATEGORY_LABELS ? NEWS_CATEGORY_LABELS[category as NewsCategory] : 'Jewish News'
}

export function scopeKeyForNews(category: NewsCategory, zip?: string | null): string {
  return zip ? `news:zip:${zip}` : `news:${category}`
}
