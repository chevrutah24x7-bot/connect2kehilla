#!/usr/bin/env npx tsx
// scripts/enrich-chk-stubs.ts
// Fills address/phone on the inactive CHK (Beis Din of Crown Heights)
// stubs created by `import-cert-beis-din-ch.ts`. Each entry below was
// verified manually via Google / Yelp / Tripadvisor / Great Kosher
// Restaurants on 2026-04-25. Once enriched, the script flips
// isActive=true and removes the `cert-only-stub` tag so the business
// surfaces in SMS results with its hashgacha (cert:beis-din-ch).
//
// Run: npx tsx scripts/enrich-chk-stubs.ts [--dry-run]
//
// To extend: add new entries to ENRICHMENTS keyed by exact stub name.
// The script is idempotent — re-running on already-active rows is a no-op.

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');

interface Enrichment {
  address: string;
  zipCode: string;
  city?: string;
  state?: string;
  phone?: string;
  area?: string;
  website?: string;
}

const ENRICHMENTS: Record<string, Enrichment> = {
  'Sushi Spot':                    { address: '426 Kingston Ave, Brooklyn, NY 11213',     zipCode: '11213', phone: '(718) 756-4040', area: 'Crown Heights' },
  'Pita Point':                    { address: '508 Marion St, Brooklyn, NY 11213',         zipCode: '11213', phone: '(347) 414-5570', area: 'Crown Heights' },
  "Mendy's at JCM":                { address: '792 Eastern Pkwy, Brooklyn, NY 11213',     zipCode: '11213', phone: '(718) 907-8877', area: 'Crown Heights' },
  'Holesome Bagels':               { address: '333A Kingston Ave, Brooklyn, NY 11213',    zipCode: '11213', phone: '(347) 955-5300', area: 'Crown Heights' },
  'House of Glatt':                { address: '385 Kingston Ave, Brooklyn, NY 11225',     zipCode: '11225', phone: '(718) 467-9411', area: 'Crown Heights' },
  'Boeuf & Bun':                   { address: '271 Kingston Ave, Brooklyn, NY 11213',     zipCode: '11213', phone: '(718) 221-8900', area: 'Crown Heights' },
  'Brooklyn Artisan Bakehouse':    { address: '665 Empire Blvd, Brooklyn, NY 11213',      zipCode: '11213', phone: '(718) 872-5155', area: 'Crown Heights' },
  'Albany Bake Shop':              { address: '339 Albany Ave, Brooklyn, NY 11213',        zipCode: '11213', phone: '(718) 778-1733', area: 'Crown Heights' },
  'Almah Cafe':                    { address: '87 Utica Ave, Brooklyn, NY 11213',          zipCode: '11213', phone: '(347) 533-6494', area: 'Crown Heights' },
  'Bread and Dairy':               { address: '368 Kingston Ave, Brooklyn, NY 11213',      zipCode: '11213', area: 'Crown Heights' },
  'Butcher Grill House':           { address: '411 Troy Ave, Brooklyn, NY 11213',          zipCode: '11213', area: 'Crown Heights' },
  'Chocolatte':                    { address: '800 Franklin Ave, Brooklyn, NY 11225',      zipCode: '11225', area: 'Crown Heights' },
  'Crown Heights Mozzarella':      { address: '265 Troy Ave, Brooklyn, NY 11213',          zipCode: '11213', phone: '(917) 633-6770', area: 'Crown Heights' },
  "Joseph's Dream Burger":         { address: '333 Kingston Ave, Brooklyn, NY 11213',      zipCode: '11213', phone: '(718) 840-3228', area: 'Crown Heights' },
  'Kingston Bake Shop':            { address: '380 Kingston Ave, Brooklyn, NY 11225',      zipCode: '11225', phone: '(718) 467-2047', area: 'Crown Heights' },
  'Kingston Kosher Pizza':         { address: '395 Kingston Ave, Brooklyn, NY 11225',      zipCode: '11225', phone: '(718) 773-7154', area: 'Crown Heights' },
  'Koshertown':                    { address: '457 Albany Ave, Brooklyn, NY 11213',        zipCode: '11213', phone: '(718) 778-6171', area: 'Crown Heights' },
  'Machne Yehuda':                 { address: '250 Kingston Ave, Brooklyn, NY 11213',      zipCode: '11213', area: 'Crown Heights' },
  "Mermelstein's":                 { address: '351 Kingston Ave, Brooklyn, NY 11213',      zipCode: '11213', phone: '(718) 778-3100', area: 'Crown Heights' },
  'Noribar':                       { address: '326 Kingston Ave, Brooklyn, NY 11213',      zipCode: '11213', phone: '(347) 705-8777', area: 'Crown Heights' },
  'Prime Avenue':                  { address: '377 Kingston Ave, Brooklyn, NY 11213',      zipCode: '11213', phone: '(718) 576-6665', area: 'Crown Heights' },
  'Ricotta Cafe':                  { address: '513 Albany Ave, Brooklyn, NY 11203',        zipCode: '11203', phone: '(347) 365-5177', area: 'Crown Heights' },
};

async function main() {
  console.log(`📥 CHK stub enrichment${DRY_RUN ? ' [DRY RUN]' : ''}`);
  console.log(`   ${Object.keys(ENRICHMENTS).length} enrichments queued\n`);

  let activated = 0, missing: string[] = [], alreadyActive = 0;

  for (const [name, e] of Object.entries(ENRICHMENTS)) {
    const stub = await prisma.business.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        submittedVia: 'import:beis-din-ch',
      },
    });

    if (!stub) {
      missing.push(name);
      console.log(`  ✗ ${name}: not found in DB`);
      continue;
    }

    if (stub.isActive && stub.address) {
      alreadyActive++;
      console.log(`  ⊙ ${name}: already active`);
      continue;
    }

    const newCategories = (stub.categories || []).filter(c => c !== 'cert-only-stub');

    const updateData = {
      address: e.address,
      zipCode: e.zipCode,
      city: e.city ?? 'Brooklyn',
      state: e.state ?? 'NY',
      area: e.area ?? stub.area ?? 'Crown Heights',
      ...(e.phone ? { phone: e.phone } : {}),
      ...(e.website ? { website: e.website } : {}),
      categories: newCategories,
      isActive: true,
    };

    if (DRY_RUN) {
      console.log(`  + ${name} → ${e.address}, ${e.phone ?? '(no phone)'}`);
    } else {
      await prisma.business.update({
        where: { id: stub.id },
        data: updateData,
      });
      console.log(`  ✓ ${name} → activated @ ${e.address}`);
    }
    activated++;
  }

  console.log(`\n✅ Done: ${activated} activated, ${alreadyActive} already-active, ${missing.length} not found`);
  if (missing.length > 0) {
    console.log(`   Missing names:`);
    for (const m of missing) console.log(`     • ${m}`);
  }
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
