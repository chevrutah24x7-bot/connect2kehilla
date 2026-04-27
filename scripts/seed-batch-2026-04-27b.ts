#!/usr/bin/env npx tsx
// scripts/seed-batch-2026-04-27b.ts
// User batch 2026-04-27 (b): Glass / Catering / Plumber / Yeshiva

import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()

interface Entry {
  name: string
  phone: string
  altPhones?: string[]
  area: string
  zipCode?: string
  categories: string[]
}

const ENTRIES: Entry[] = [
  // Glass — Borough Park
  { name: 'Leo Glass',                                    phone: '+17182076274',                                                        area: 'Borough Park',  zipCode: '11219', categories: ['glass_mirror','glass','glazier'] },

  // Catering — Crown Heights
  { name: 'Shlomo Dovid Malka Catering',                  phone: '+13473862955', altPhones: ['+17187732335','+19177146117'],            area: 'Crown Heights', zipCode: '11213', categories: ['catering','caterers','event_catering','kosher_catering','restaurant'] },

  // Plumber — Borough Park / Williamsburg (serves both)
  { name: 'Nahman Plumber',                               phone: '+13473863410',                                                        area: 'Borough Park',  zipCode: '11219', categories: ['plumber','plumbing','plumbing_and_heating'] },

  // Yeshiva — Crown Heights
  { name: 'Oholei Yosef Yitzchok Lubavitch Yeshiva',      phone: '+16464504770',                                                        area: 'Crown Heights', zipCode: '11213', categories: ['yeshiva','schools','yeshivas','religious_schools','organizations'] },
]

async function main() {
  let added = 0, updated = 0
  for (const e of ENTRIES) {
    const existing = await prisma.business.findFirst({ where: { phone: e.phone } })
    if (existing) {
      await prisma.business.update({
        where: { id: existing.id },
        data: {
          name: e.name, area: e.area, zipCode: e.zipCode,
          categories: { set: Array.from(new Set([...existing.categories, ...e.categories])) },
          isActive: true, approvalStatus: 'APPROVED',
        }
      })
      console.log('  ↻ updated:', e.name); updated++
    } else {
      await prisma.business.create({
        data: {
          name: e.name, phone: e.phone, area: e.area, zipCode: e.zipCode,
          categories: e.categories, isActive: true, approvalStatus: 'APPROVED', status: 'FREE',
        }
      })
      console.log('  ✓ added:', e.name); added++
    }
  }
  console.log(`\n✅ done: ${added} added, ${updated} updated, total ${ENTRIES.length}`)
}

main().catch(e => { console.error(e); process.exit(1) }).finally(() => prisma.$disconnect())
