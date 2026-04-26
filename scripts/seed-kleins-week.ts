#!/usr/bin/env npx tsx
// scripts/seed-kleins-week.ts
// Manual seeder for Klein's Food Market (Crown Heights) weekly specials.
// Klein's publishes a printed-only flyer; until we have a scraper, we
// transcribe each week's flyer into SPECIALS below and re-run this.
//
// Run: npx tsx scripts/seed-kleins-week.ts
//
// To update each week: edit VALID_FROM / VALID_TO / SPECIALS, run.
// Old rows for store 'kleins_ch' are deleted before insert, so the
// table always reflects the current week — no stale specials.

import { PrismaClient } from '@prisma/client';
import { getAllStores } from '../lib/specials';

const prisma = new PrismaClient();

const STORE_ID = 'kleins_ch';

// Update these every week from the new flyer:
const VALID_FROM = '2026-04-23';
const VALID_TO   = '2026-04-29';

const SPECIALS: { name: string; price: string; oldPrice: string | null; category: string }[] = [
  { name: 'Pas Par Baked Mini Baguettes',                    price: '$5.99',     oldPrice: null, category: 'Bakery' },
  { name: "Hoffman's Pizza Snaps",                           price: '$7.99',     oldPrice: null, category: 'Frozen' },
  { name: 'Mehadrin Chocolate Leben (12 pk)',                price: '$11.99',    oldPrice: null, category: 'Dairy' },
  { name: 'Shor Habor Beef Pastrami',                        price: '$4.99',     oldPrice: null, category: 'Meat & Deli' },
  { name: 'Shor Habor Cocktail Classic Franks',              price: '$2.49',     oldPrice: null, category: 'Meat & Deli' },
  { name: "Lieber's Corn Flake Crumbs",                      price: '$3.49',     oldPrice: null, category: 'Pantry' },
  { name: 'Bnei Darom Cucumbers in Brine 7-9 (20% More)',    price: '$1.99',     oldPrice: null, category: 'Pantry' },
  { name: 'Mikee Sesame Teriyaki Sauce',                     price: '$5.49',     oldPrice: null, category: 'Pantry' },
  { name: 'Lundberg Sushi Rice',                             price: '$6.99',     oldPrice: null, category: 'Pantry' },
  { name: 'Manischewitz Tam Tams Snackers',                  price: '$2.99',     oldPrice: null, category: 'Snacks' },
  { name: 'Liebers Marshmallows White',                      price: '$0.99',     oldPrice: null, category: 'Snacks' },
  { name: 'Simply Lev Chulent Mix',                          price: '$0.99',     oldPrice: null, category: 'Pantry' },
  { name: 'Sweet Potato',                                    price: '$0.59/lb',  oldPrice: null, category: 'Produce' },
  { name: 'Grape Tomato',                                    price: '$2.49',     oldPrice: null, category: 'Produce' },
  { name: 'Gefen Squeezable Apple Sauce',                    price: '$2.99',     oldPrice: null, category: 'Pantry' },
];

async function main() {
  const stores = new Map(getAllStores().map(s => [s.id, s]));
  const store = stores.get(STORE_ID);
  if (!store) throw new Error(`Store ${STORE_ID} not in lib/specials.ts STORES`);

  const scrapedAt = new Date(`${VALID_FROM}T00:00:00`);
  const expiresAt = new Date(`${VALID_TO}T23:59:59`);

  await prisma.$transaction([
    prisma.storeSpecial.deleteMany({ where: { storeId: STORE_ID } }),
    prisma.storeSpecial.createMany({
      data: SPECIALS.map(s => ({
        storeId: STORE_ID,
        storeName: store.name,
        area: store.area,
        name: s.name,
        price: s.price,
        oldPrice: s.oldPrice,
        category: s.category,
        scrapedAt,
        expiresAt,
      })),
    }),
  ]);
  console.log(`✅ ${store.name}: ${SPECIALS.length} items (valid ${VALID_FROM} → ${VALID_TO})`);
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
