#!/usr/bin/env npx tsx
// scripts/seed-usa-kosher-directory.ts
// Seeds the user-supplied USA Kosher Business Directory (32 establishments
// across NY, NJ, FL, CA, IL, MD, OH, PA). Idempotent: existing rows refresh
// tags + address; new rows get full record.
//
// Run: npx tsx scripts/seed-usa-kosher-directory.ts [--dry-run]

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');

interface Entry {
  name: string;
  city: string;
  state: string;
  zipCode: string;
  phone: string;
  address: string;
  kind: 'grocery' | 'restaurant' | 'bakery';
  hashgacha: string; // free-form label from source — turned into cert: tag
  area?: string;     // overrides city for kosher-neighborhood label
}

// Map free-form hashgacha label → cert: tag (and a friendlier display label
// via lib/twilio's HASHGACHA_LABELS where possible).
function certForLabel(label: string): string[] {
  const l = label.toLowerCase().trim();
  if (l.includes('badatz igud')) return ['cert:badatz-igud'];
  if (l === 'chk') return ['cert:beis-din-ch'];
  if (l === 'vhq') return ['cert:vaad-queens'];
  if (l === 'ou') return ['cert:ou'];
  if (l.includes('kof-k')) return ['cert:kof-k'];
  if (l.includes('ou') && l.includes('kof-k')) return ['cert:ou', 'cert:kof-k'];
  if (l === 'kcl') return ['cert:kcl-lakewood'];
  if (l === 'rcbc') return ['cert:rcbc'];
  if (l === 'pck') return ['cert:pck'];
  if (l === 'km') return ['cert:km-miami'];
  if (l === 'orb') return ['cert:orb'];
  if (l === 'ovo') return ['cert:ovo'];
  if (l === 'rcc') return ['cert:rcc'];
  if (l === 'crc' || l === 'crc/local rabbinate') return ['cert:crc-williamsburg'];
  if (l === 'star-k') return ['cert:star-k'];
  if (l.startsWith('cleveland')) return ['cert:cleveland-kosher'];
  if (l.includes('keystone')) return ['cert:keystone-k'];
  if (l.includes('vaad of pittsburgh')) return ['cert:vaad-pittsburgh'];
  if (l.includes('vaad of staten')) return ['cert:vaad-si'];
  if (l.includes('vaad of south shore')) return ['cert:vaad-south-shore'];
  if (l.includes('riverdale')) return ['cert:vaad-riverdale'];
  return ['cert:' + l.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')];
}

function categoriesFor(kind: Entry['kind']): string[] {
  switch (kind) {
    case 'grocery':    return ['kosher', 'grocery', 'supermarket', 'kosher-supermarket'];
    case 'restaurant': return ['kosher', 'restaurant', 'eatery'];
    case 'bakery':     return ['kosher', 'bakery'];
  }
}

const ENTRIES: Entry[] = [
  // — NY —
  { name: 'Bingo Wholesale',          city: 'Brooklyn',          state: 'NY', zipCode: '11219', phone: '(718) 436-7777', address: '1245 61st St',           kind: 'grocery',    hashgacha: 'Badatz Igud Rabbonim', area: 'Borough Park' },
  { name: 'Pomegranate',              city: 'Brooklyn',          state: 'NY', zipCode: '11230', phone: '(718) 951-7112', address: '1507 Coney Island Ave',  kind: 'grocery',    hashgacha: 'OU / Kof-K',            area: 'Flatbush' },
  { name: "Gombo's Heimishe Bakery",  city: 'Brooklyn',          state: 'NY', zipCode: '11213', phone: '(718) 363-3600', address: '328 Kingston Ave',       kind: 'bakery',     hashgacha: 'CHK',                   area: 'Crown Heights' },
  { name: 'Basil Pizza & Wine',       city: 'Brooklyn',          state: 'NY', zipCode: '11213', phone: '(718) 221-8800', address: '270 Kingston Ave',       kind: 'restaurant', hashgacha: 'CHK',                   area: 'Crown Heights' },
  { name: "Aron's Kissena Farms",     city: 'Flushing',          state: 'NY', zipCode: '11367', phone: '(718) 380-7300', address: '72-15 Kissena Blvd',     kind: 'grocery',    hashgacha: 'VHQ',                   area: 'Queens' },
  { name: 'Kosher Family',            city: 'Brooklyn',          state: 'NY', zipCode: '11225', phone: '(718) 363-1300', address: '589 East New York Ave',  kind: 'grocery',    hashgacha: 'CHK',                   area: 'Crown Heights' },
  { name: 'Reserve Cut',              city: 'New York',          state: 'NY', zipCode: '10004', phone: '(212) 747-0300', address: '40 Broad St',            kind: 'restaurant', hashgacha: 'OU',                    area: 'Manhattan' },
  // — NJ —
  { name: 'Evergreen Kosher Market (Lakewood)', city: 'Lakewood',          state: 'NJ', zipCode: '08701', phone: '(732) 333-3000', address: '750 Chestnut St',  kind: 'grocery',    hashgacha: 'KCL', area: 'Lakewood' },
  { name: "Dougie's BBQ Teaneck",     city: 'Teaneck',           state: 'NJ', zipCode: '07666', phone: '(201) 833-6000', address: '184 W Englewood Ave',    kind: 'restaurant', hashgacha: 'RCBC',                  area: 'Teaneck' },
  { name: 'Teaneck Doghouse',         city: 'Teaneck',           state: 'NJ', zipCode: '07666', phone: '(201) 530-7733', address: '1415 Palisade Ave',      kind: 'restaurant', hashgacha: 'RCBC',                  area: 'Teaneck' },
  { name: 'Main Ingredient',          city: 'Passaic',           state: 'NJ', zipCode: '07055', phone: '(973) 614-8111', address: '215 Main Ave',           kind: 'restaurant', hashgacha: 'PCK',                   area: 'Passaic' },
  { name: "Gelbstein's Bakery",       city: 'Lakewood',          state: 'NJ', zipCode: '08701', phone: '(732) 363-3450', address: '800 River Ave',          kind: 'bakery',     hashgacha: 'KCL',                   area: 'Lakewood' },
  // — FL —
  { name: 'Krudo Fish Market',        city: 'Miami',             state: 'FL', zipCode: '33160', phone: '(305) 974-2902', address: '17092 W Dixie Hwy',      kind: 'grocery',    hashgacha: 'KM',                    area: 'Miami' },
  { name: 'The Grove Kosher Market',  city: 'Boca Raton',        state: 'FL', zipCode: '33433', phone: '(561) 620-7999', address: '22191 Powerline Rd',     kind: 'grocery',    hashgacha: 'ORB',                   area: 'Boca Raton' },
  { name: 'Kosher Grill',             city: 'Miami Beach',       state: 'FL', zipCode: '33139', phone: '(305) 538-2345', address: '1266 Washington Ave',    kind: 'restaurant', hashgacha: 'KM',                    area: 'Miami Beach' },
  { name: 'Kosher Pizza NYC (Orlando)', city: 'Orlando',         state: 'FL', zipCode: '32819', phone: '(407) 440-2353', address: '5612 International Dr',  kind: 'restaurant', hashgacha: 'OVO',                   area: 'Orlando' },
  { name: 'Winn-Dixie Kosher',        city: 'Miami',             state: 'FL', zipCode: '33179', phone: '(305) 932-5140', address: '20417 Biscayne Blvd',    kind: 'grocery',    hashgacha: 'KM',                    area: 'Miami' },
  // — CA —
  { name: 'Western Kosher',           city: 'Los Angeles',       state: 'CA', zipCode: '90036', phone: '(323) 933-8283', address: '444 N La Brea Ave',      kind: 'grocery',    hashgacha: 'RCC',                   area: 'Los Angeles' },
  { name: "Jeff's Gourmet Sausage",   city: 'Los Angeles',       state: 'CA', zipCode: '90035', phone: '(310) 858-8447', address: '8930 W Pico Blvd',       kind: 'restaurant', hashgacha: 'RCC',                   area: 'Los Angeles' },
  { name: "Schwartz's Marketplace",   city: 'Los Angeles',       state: 'CA', zipCode: '90035', phone: '(310) 777-7565', address: '8622 W Pico Blvd',       kind: 'grocery',    hashgacha: 'RCC',                   area: 'Los Angeles' },
  { name: 'Eilat Bakery',             city: 'Los Angeles',       state: 'CA', zipCode: '90035', phone: '(310) 205-5555', address: '8516 W Pico Blvd',       kind: 'bakery',     hashgacha: 'RCC',                   area: 'Los Angeles' },
  // — IL —
  { name: 'Shallots Bistro',          city: 'Skokie',            state: 'IL', zipCode: '60077', phone: '(847) 677-3463', address: '7016 Carpenter Rd',      kind: 'restaurant', hashgacha: 'cRc',                   area: 'Skokie' },
  { name: 'Jewel-Osco Kosher',        city: 'Skokie',            state: 'IL', zipCode: '60076', phone: '(847) 677-1000', address: '2485 Howard St',         kind: 'grocery',    hashgacha: 'cRc',                   area: 'Skokie' },
  { name: 'Hungarian Kosher Foods',   city: 'Skokie',            state: 'IL', zipCode: '60077', phone: '(847) 674-8005', address: '4020 Oakton St',         kind: 'grocery',    hashgacha: 'cRc',                   area: 'Skokie' },
  // — MD —
  { name: 'Seven Mile Market',        city: 'Pikesville',        state: 'MD', zipCode: '21208', phone: '(410) 653-2000', address: '201 Reisterstown Rd',    kind: 'grocery',    hashgacha: 'Star-K',                area: 'Baltimore' },
  { name: 'Kosher Bite',              city: 'Baltimore',         state: 'MD', zipCode: '21215', phone: '(410) 358-6349', address: '6309 Reisterstown Rd',   kind: 'restaurant', hashgacha: 'Star-K',                area: 'Baltimore' },
  { name: 'Shalom Kosher',            city: 'Silver Spring',     state: 'MD', zipCode: '20902', phone: '(301) 946-6500', address: '1361 Lamberton Dr',      kind: 'grocery',    hashgacha: 'Star-K',                area: 'Silver Spring' },
  // — OH —
  { name: 'Boris Kosher Meats',       city: 'Cleveland',         state: 'OH', zipCode: '44121', phone: '(216) 382-5333', address: '14406 Cedar Rd',         kind: 'grocery',    hashgacha: 'Cleveland Kosher',      area: 'Cleveland' },
  { name: 'Kantina',                  city: 'Cleveland',         state: 'OH', zipCode: '44106', phone: '(216) 231-1079', address: '11303 Euclid Ave',       kind: 'restaurant', hashgacha: 'Cleveland Kosher',      area: 'Cleveland' },
  { name: "Ungar's Bakery",           city: 'Cleveland Heights', state: 'OH', zipCode: '44118', phone: '(216) 321-7176', address: '1831 S Taylor Rd',       kind: 'bakery',     hashgacha: 'Cleveland Kosher',      area: 'Cleveland' },
  // — PA —
  { name: 'Giant Kosher',             city: 'Huntingdon Valley', state: 'PA', zipCode: '19006', phone: '(215) 947-6010', address: '737 Huntingdon Pike',    kind: 'grocery',    hashgacha: 'Keystone K',            area: 'Philadelphia' },
  { name: 'Murray Avenue Kosher',     city: 'Pittsburgh',        state: 'PA', zipCode: '15217', phone: '(412) 422-8457', address: '1908 Murray Ave',        kind: 'grocery',    hashgacha: 'Vaad of Pittsburgh',    area: 'Pittsburgh' },
];

async function main() {
  console.log(`📥 USA Kosher Directory seed (${ENTRIES.length} entries)${DRY_RUN ? ' [DRY RUN]' : ''}\n`);
  let created = 0, updated = 0;

  for (const e of ENTRIES) {
    const certs = certForLabel(e.hashgacha);
    const cats = Array.from(new Set([...categoriesFor(e.kind), ...certs]));

    const existing = await prisma.business.findFirst({
      where: {
        name: { equals: e.name, mode: 'insensitive' },
        zipCode: e.zipCode,
      },
    });

    const data = {
      name: e.name,
      phone: e.phone,
      address: e.address,
      zipCode: e.zipCode,
      city: e.city,
      state: e.state,
      area: e.area ?? e.city,
      categories: cats,
      isActive: true,
      approvalStatus: 'APPROVED' as const,
      submittedVia: 'manual:usa-kosher-directory-2026-04',
    };

    if (existing) {
      const merged = Array.from(new Set([...(existing.categories || []), ...cats]));
      if (DRY_RUN) {
        console.log(`  ↻ ${e.name} (${e.zipCode}) — refresh tags`);
      } else {
        await prisma.business.update({
          where: { id: existing.id },
          data: { ...data, categories: merged },
        });
      }
      updated++;
      continue;
    }

    if (DRY_RUN) {
      console.log(`  + ${e.name} → ${e.address}, ${e.city} ${e.state} ${e.zipCode}`);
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
