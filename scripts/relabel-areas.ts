#!/usr/bin/env npx tsx
// scripts/relabel-areas.ts
// One-shot DB cleanup: standardize the `area` column on the Business table
// so SMS area-search hits actually match. Imports were inconsistent —
// the OU JSON used "New York" for Manhattan, OK Kosher used a city like
// "Brooklyn" without a kosher-neighborhood, etc. This pass relabels the
// most ambiguous values to their canonical kosher hub.
//
// Run: npx tsx scripts/relabel-areas.ts [--dry-run]

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes('--dry-run');

interface Rule {
  description: string;
  match: { area?: { contains?: string; equals?: string }; zipPrefix?: string; zips?: string[] };
  newArea: string;
}

const RULES: Rule[] = [
  // Manhattan: any active business with a 100xx/101xx/102xx ZIP whose area
  // is currently "New York" (or null) becomes "Manhattan".
  { description: 'Manhattan from 100xx ZIPs', match: { zipPrefix: '100' }, newArea: 'Manhattan' },
  { description: 'Manhattan from 101xx ZIPs', match: { zipPrefix: '101' }, newArea: 'Manhattan' },
  { description: 'Manhattan from 102xx ZIPs', match: { zipPrefix: '102' }, newArea: 'Manhattan' },

  // Borough Park spelling cleanup
  { description: 'Boro Park → Borough Park', match: { area: { equals: 'Boro Park' } }, newArea: 'Borough Park' },

  // Crown Heights ZIPs
  { description: 'Crown Heights from 11213', match: { zips: ['11213'] }, newArea: 'Crown Heights' },
  { description: 'Crown Heights from 11225', match: { zips: ['11225'] }, newArea: 'Crown Heights' },
  { description: 'Crown Heights from 11238', match: { zips: ['11238'] }, newArea: 'Crown Heights' },

  // Williamsburg ZIPs
  { description: 'Williamsburg from 11211', match: { zips: ['11211'] }, newArea: 'Williamsburg' },
  { description: 'Williamsburg from 11206', match: { zips: ['11206'] }, newArea: 'Williamsburg' },
  { description: 'Williamsburg from 11249', match: { zips: ['11249'] }, newArea: 'Williamsburg' },

  // Borough Park ZIPs
  { description: 'Borough Park from 11219', match: { zips: ['11219'] }, newArea: 'Borough Park' },
  { description: 'Borough Park from 11204', match: { zips: ['11204'] }, newArea: 'Borough Park' },
  { description: 'Borough Park from 11218', match: { zips: ['11218'] }, newArea: 'Borough Park' },
];

async function main() {
  console.log(`📥 Area relabel${DRY_RUN ? ' [DRY RUN]' : ''}\n`);
  let totalUpdated = 0;

  for (const rule of RULES) {
    const where: any = { isActive: true, NOT: { area: rule.newArea } };
    if (rule.match.area?.contains) where.area = { contains: rule.match.area.contains, mode: 'insensitive' };
    if (rule.match.area?.equals) where.area = rule.match.area.equals;
    if (rule.match.zipPrefix) where.zipCode = { startsWith: rule.match.zipPrefix };
    if (rule.match.zips) where.zipCode = { in: rule.match.zips };

    const candidates = await prisma.business.count({ where });
    console.log(`  ${rule.description.padEnd(45)} → ${candidates} rows`);
    if (DRY_RUN) {
      totalUpdated += candidates;
      continue;
    }
    if (candidates > 0) {
      const r = await prisma.business.updateMany({ where, data: { area: rule.newArea } });
      totalUpdated += r.count;
    }
  }

  console.log(`\n✅ Done: ${totalUpdated} rows ${DRY_RUN ? 'would be' : 'were'} updated`);
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
