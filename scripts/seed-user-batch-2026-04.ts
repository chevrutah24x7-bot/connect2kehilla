#!/usr/bin/env npx tsx
// scripts/seed-user-batch-2026-04.ts
// Seeds the user-supplied list of stores + restaurants from 2026-04-26.
// Each entry is name + address + phone + area + cert tag(s). Idempotent —
// re-running on already-active rows updates the tags / address / area
// rather than duplicating.
//
// Run: npx tsx scripts/seed-user-batch-2026-04.ts [--dry-run]

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');

interface Entry {
  name: string;
  address: string;
  zipCode: string;
  city?: string;
  state?: string;
  phone: string;
  area: string;
  kind: 'grocery' | 'restaurant' | 'bakery' | 'pizza' | 'sushi' | 'steakhouse' | 'cafe' | 'bagels' | 'deli';
  certs: string[];
}

const ENTRIES: Entry[] = [
  // ── Brooklyn groceries ─────────────────────────────────────────────
  { name: 'Pomegranate Supermarket', address: '1507 Coney Island Ave', zipCode: '11230', phone: '(718) 951-7112', area: 'Flatbush', kind: 'grocery', certs: ['cert:ou', 'cert:kof-k'] },
  // (Bingo, Kosher Food Depot, Kosher Discount already exist — script idempotent)
  { name: 'Kosher Family', address: '589 East New York Ave', zipCode: '11225', phone: '(718) 363-1300', area: 'Crown Heights', kind: 'grocery', certs: ['cert:beis-din-ch'] },

  // ── Queens / Long Island groceries ─────────────────────────────────
  { name: "Aron's Kissena Farms", address: '72-15 Kissena Blvd', zipCode: '11367', phone: '(718) 380-7300', area: 'Queens', city: 'Flushing', kind: 'grocery', certs: ['cert:vaad-queens'] },
  { name: "Wasserman's Supermarket", address: '72-51 Main Street', zipCode: '11367', phone: '(718) 544-7448', area: 'Queens', city: 'Flushing', kind: 'grocery', certs: ['cert:vaad-queens'] },

  // ── Manhattan / Bronx / SI groceries ───────────────────────────────
  { name: 'Fischer Bros. & Leslie', address: '230 W 72nd St', zipCode: '10023', phone: '(212) 787-1715', area: 'Manhattan', kind: 'grocery', certs: ['cert:ou'] },
  { name: 'East Side Glatt', address: '500 Grand Street', zipCode: '10002', phone: '(212) 475-6915', area: 'Manhattan', kind: 'grocery', certs: ['cert:r-fishelis'] },
  { name: 'SuperFresh Kosher', address: '778 Manor Road', zipCode: '10314', phone: '(929) 415-7166', area: 'Staten Island', city: 'Staten Island', kind: 'grocery', certs: ['cert:vaad-si'] },
  { name: 'Riverdale Kosher Market', address: '5683 Riverdale Ave', zipCode: '10463', phone: '(718) 884-2222', area: 'Riverdale', city: 'Bronx', kind: 'grocery', certs: ['cert:vaad-riverdale'] },

  // ── Steakhouses ────────────────────────────────────────────────────
  { name: "Talia's Steakhouse", address: '668 Amsterdam Ave', zipCode: '10024', phone: '(212) 580-3770', area: 'Manhattan', kind: 'steakhouse', certs: [] },
  { name: 'Bordeaux', address: '1922 Coney Island Ave', zipCode: '11219', phone: '(718) 942-4040', area: 'Borough Park', kind: 'steakhouse', certs: ['cert:tartikov'] },

  // ── Pizza / Cafe / Bagels ──────────────────────────────────────────
  { name: 'Basil Pizza & Wine', address: '270 Kingston Ave', zipCode: '11213', phone: '(718) 221-8800', area: 'Crown Heights', kind: 'pizza', certs: ['cert:beis-din-ch'] },
  { name: 'Cafe Renaissance', address: '802 Kings Hwy', zipCode: '11230', phone: '(718) 338-5109', area: 'Flatbush', kind: 'cafe', certs: ['cert:kehilah-kashrus'] },
  { name: 'Bagel Buffet', address: '4005 13th Ave', zipCode: '11219', phone: '(718) 438-4333', area: 'Borough Park', kind: 'bagels', certs: ['cert:crc-williamsburg'] },
  { name: 'Modern Bread & Bagel', address: '472 Columbus Ave', zipCode: '10024', phone: '(646) 774-2584', area: 'Manhattan', kind: 'bagels', certs: ['cert:ikc'] },
  { name: "Saba's Pizza", address: '1217 Lexington Ave', zipCode: '10028', phone: '(212) 426-8000', area: 'Manhattan', kind: 'pizza', certs: ['cert:ok'] },

  // ── Sushi / Asian ──────────────────────────────────────────────────
  { name: 'Sushi Tokyo (Kings Hwy)', address: '627 Kings Hwy', zipCode: '11229', phone: '(718) 336-6444', area: 'Flatbush', kind: 'sushi', certs: ['cert:kehilah-kashrus'] },
  { name: 'Eden Wok (Midtown)', address: '43 E 34th St', zipCode: '10016', phone: '(212) 725-8100', area: 'Manhattan', kind: 'restaurant', certs: ['cert:ou'] },
  { name: 'Cho-Sen Village', address: '505 Middle Neck Rd', zipCode: '11021', phone: '(516) 829-6859', area: 'Great Neck', city: 'Great Neck', kind: 'restaurant', certs: ['cert:vaad-queens'] },
  { name: 'Azabu', address: '4422 13th Ave', zipCode: '11219', phone: '(718) 438-3400', area: 'Borough Park', kind: 'restaurant', certs: ['cert:crc-williamsburg'] },

  // ── Bakeries ───────────────────────────────────────────────────────
  { name: "Beigel's Bakery", address: '3110 Avenue D', zipCode: '11236', phone: '(718) 722-1441', area: 'Canarsie', kind: 'bakery', certs: ['cert:ok', 'cert:crc-williamsburg'] },
  { name: "Gombo's Heimishe Bakery", address: '328 Kingston Ave', zipCode: '11213', phone: '(718) 363-3600', area: 'Crown Heights', kind: 'bakery', certs: ['cert:beis-din-ch'] },
  { name: "Presser's Bakery", address: '1720 Avenue M', zipCode: '11230', phone: '(718) 375-5088', area: 'Flatbush', kind: 'bakery', certs: ['cert:kehilah-kashrus'] },
  { name: 'William Greenberg Jr.', address: '1100 Madison Ave', zipCode: '10028', phone: '(212) 861-1340', area: 'Manhattan', kind: 'bakery', certs: ['cert:ou'] },

  // ── Other ──────────────────────────────────────────────────────────
  { name: 'Lido Kosher Deli', address: '641 E Park Ave', zipCode: '11561', phone: '(516) 431-5054', area: 'Long Beach', city: 'Long Beach', kind: 'deli', certs: ['cert:vaad-south-shore'] },
  { name: 'Slice of Life', address: '59 Route 59', zipCode: '10952', phone: '(845) 425-4422', area: 'Monsey', city: 'Monsey', kind: 'pizza', certs: ['cert:r-gordan'] },
];

function categoriesFor(kind: Entry['kind'], certs: string[]): string[] {
  const base = ['kosher'];
  switch (kind) {
    case 'grocery':    base.push('grocery', 'supermarket', 'kosher-supermarket'); break;
    case 'restaurant': base.push('restaurant', 'eatery'); break;
    case 'steakhouse': base.push('restaurant', 'steakhouse', 'meat'); break;
    case 'pizza':      base.push('restaurant', 'pizza', 'dairy'); break;
    case 'sushi':      base.push('restaurant', 'sushi', 'pareve'); break;
    case 'cafe':       base.push('restaurant', 'cafe', 'dairy'); break;
    case 'bakery':     base.push('bakery'); break;
    case 'bagels':     base.push('restaurant', 'bagels', 'bakery'); break;
    case 'deli':       base.push('restaurant', 'deli', 'meat'); break;
  }
  return Array.from(new Set([...base, ...certs]));
}

async function main() {
  console.log(`📥 User-batch seed (${ENTRIES.length} entries)${DRY_RUN ? ' [DRY RUN]' : ''}\n`);
  let created = 0, updated = 0;

  for (const e of ENTRIES) {
    const cats = categoriesFor(e.kind, e.certs);

    // Try to find existing by name (loose) + matching ZIP — avoids touching
    // unrelated locations of the same chain.
    const existing = await prisma.business.findFirst({
      where: {
        name: { contains: e.name.split(' ')[0], mode: 'insensitive' },
        OR: [
          { name: { equals: e.name, mode: 'insensitive' } },
          { AND: [{ name: { contains: e.name.split(' ')[0], mode: 'insensitive' } }, { zipCode: e.zipCode }] },
        ],
      },
    });

    const data = {
      name: e.name,
      phone: e.phone,
      address: e.address,
      zipCode: e.zipCode,
      city: e.city ?? 'Brooklyn',
      state: e.state ?? 'NY',
      area: e.area,
      categories: cats,
      isActive: true,
      approvalStatus: 'APPROVED' as const,
      submittedVia: 'manual:user-batch-2026-04-26',
    };

    if (existing) {
      const merged = Array.from(new Set([...(existing.categories || []), ...cats]));
      if (DRY_RUN) {
        console.log(`  ↻ ${e.name} (refresh tags + ensure address)`);
      } else {
        await prisma.business.update({
          where: { id: existing.id },
          data: {
            ...data,
            categories: merged,
          },
        });
      }
      updated++;
      continue;
    }

    if (DRY_RUN) {
      console.log(`  + ${e.name} @ ${e.address}, ${e.zipCode} | ${e.area}`);
    } else {
      await prisma.business.create({
        data: {
          ...data,
          categoryRaw: e.kind,
          listingType: 'BUSINESS',
          status: 'FREE',
        },
      });
      console.log(`  ✓ ${e.name}`);
    }
    created++;
  }

  console.log(`\n✅ Done: ${created} created, ${updated} updated`);
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
