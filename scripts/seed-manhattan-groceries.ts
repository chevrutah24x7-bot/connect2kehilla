#!/usr/bin/env npx tsx
// scripts/seed-manhattan-groceries.ts
// Seeds Manhattan kosher groceries that were missing from the directory.
// User-reported: "Grocery 10024" returned the wrong borough because there
// were no Manhattan groceries in the DB.
//
// Each entry is name+address+phone+area=Manhattan; we tag with grocery +
// supermarket + kosher + kosher-supermarket so any "supermarket / grocery /
// kosher market / kosher supermarket" search picks them up.
//
// Run: npx tsx scripts/seed-manhattan-groceries.ts [--dry-run]

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');

interface Grocery {
  name: string;
  address: string;
  zipCode: string;
  phone: string;
  area: string;
  website?: string;
  certs?: string[];
}

const GROCERIES: Grocery[] = [
  // Upper West Side
  {
    name: 'Six 60 One — Kosher on Amsterdam',
    address: '661 Amsterdam Ave, New York, NY 10025',
    zipCode: '10025',
    phone: '(212) 222-6332',
    area: 'Manhattan',
    website: 'https://six60one.com',
    certs: ['cert:ou'],
  },
  {
    name: 'The Kosher Marketplace',
    address: '2442 Broadway, New York, NY 10024',
    zipCode: '10024',
    phone: '(212) 580-6378',
    area: 'Manhattan',
    website: 'https://thekmp.com',
    certs: ['cert:ou'],
  },
  // Upper East Side
  {
    name: "Ouri's Market",
    address: '1160 Third Avenue, New York, NY 10065',
    zipCode: '10065',
    phone: '(212) 794-9500',
    area: 'Manhattan',
    certs: ['cert:ou'],
  },
  {
    name: "Tomer's Gourmet Market",
    address: '1201 Lexington Ave, New York, NY 10028',
    zipCode: '10028',
    phone: '(212) 961-1933',
    area: 'Manhattan',
    certs: ['cert:ou'],
  },
];

async function main() {
  console.log(`📥 Manhattan groceries seed${DRY_RUN ? ' [DRY RUN]' : ''}\n`);
  let created = 0, updated = 0;

  for (const g of GROCERIES) {
    const existing = await prisma.business.findFirst({
      where: { name: { equals: g.name, mode: 'insensitive' } },
    });

    const baseCategories = ['kosher', 'grocery', 'supermarket', 'kosher-supermarket', ...(g.certs ?? [])];

    if (existing) {
      const merged = Array.from(new Set([...(existing.categories || []), ...baseCategories]));
      if (DRY_RUN) {
        console.log(`  ↻ ${g.name} exists — will refresh fields + tags`);
      } else {
        await prisma.business.update({
          where: { id: existing.id },
          data: {
            address: g.address,
            zipCode: g.zipCode,
            phone: g.phone,
            area: g.area,
            city: 'New York',
            state: 'NY',
            website: g.website ?? existing.website,
            categories: merged,
            isActive: true,
          },
        });
      }
      updated++;
      continue;
    }

    if (DRY_RUN) {
      console.log(`  + ${g.name} → ${g.address}`);
    } else {
      await prisma.business.create({
        data: {
          name: g.name,
          phone: g.phone,
          address: g.address,
          area: g.area,
          zipCode: g.zipCode,
          city: 'New York',
          state: 'NY',
          website: g.website ?? null,
          categories: baseCategories,
          categoryRaw: 'Kosher Grocery',
          listingType: 'BUSINESS',
          status: 'FREE',
          approvalStatus: 'APPROVED',
          submittedVia: 'manual:manhattan-groceries',
          isActive: true,
        },
      });
      console.log(`  ✓ ${g.name} → created`);
    }
    created++;
  }

  console.log(`\n✅ Done: ${created} created, ${updated} updated`);
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
