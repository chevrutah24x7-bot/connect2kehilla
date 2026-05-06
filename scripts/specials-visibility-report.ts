#!/usr/bin/env npx tsx
// Reports stores that should be reviewed because they are hidden from the SMS
// specials menu. The SMS menu should only show stores with active specials.

import { getAllStores, fetchStoreSpecials, Store } from '../lib/specials'

const DB_SPECIALS_STORE_IDS = new Set([
  'landaus', 'paperific_cia', 'paperific_bp',
])

// These were previously visible in the Williamsburg menu but have no live
// specials source connected. Keep them visible to Levi in scraping reports so
// he can decide whether to find/add a source.
const TRACK_UNCONNECTED_STORE_IDS = new Set([
  'southside',
  'gottlieb',
  'satmar_wb',
  'mehadrin',
])

function hasPriceSource(store: Store): boolean {
  return Boolean(store.apiBase || store.scrapeUrl || DB_SPECIALS_STORE_IDS.has(store.id))
}

async function main() {
  const stores = getAllStores()
  const hidden: string[] = []

  for (const store of stores) {
    if (!hasPriceSource(store)) {
      if (TRACK_UNCONNECTED_STORE_IDS.has(store.id)) {
        hidden.push(`${store.name} (${store.id}) — no API/scraper source connected`)
      }
      continue
    }

    const specials = await fetchStoreSpecials(store)
    if (specials.length === 0) {
      hidden.push(`${store.name} (${store.id}) — 0 active specials from connected source`)
    }
  }

  if (hidden.length === 0) {
    console.log('✅ Specials visibility OK — no connected stores are hidden for missing active specials.')
    return
  }

  console.log('⚠️ Specials hidden from SMS menu — Levi should review sources:')
  for (const line of hidden) console.log(`- ${line}`)
}

main().catch((error) => {
  console.error('❌ Specials visibility report failed:', error)
  process.exit(1)
})
