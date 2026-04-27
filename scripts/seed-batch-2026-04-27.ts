#!/usr/bin/env npx tsx
// scripts/seed-batch-2026-04-27.ts
// User batch 2026-04-27: Matza, Free Loans, Hotel
// Run: npx tsx scripts/seed-batch-2026-04-27.ts

import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()

interface Entry {
  name: string
  phone: string
  altPhones?: string[]
  area: string
  zipCode?: string
  email?: string
  categories: string[]
}

const ENTRIES: Entry[] = [
  // Matza (Pesach matzo) — Williamsburg
  { name: 'Duvid Greenwald — Matza',          phone: '+16463722541',                                      area: 'Williamsburg',  zipCode: '11211', categories: ['matza','matzah','passover','pesach','bakeries'] },

  // Hebrew Free Loan Society — Manhattan-based, serves all NY-area Jews
  { name: 'Hebrew Free Loan Society',         phone: '+12126870188', email: 'info@hfls.org',              area: 'Manhattan',     zipCode: '10038', categories: ['gmach','free_loans','organizations','financing','community'] },

  // Eshel Hotel — Crown Heights guest house / hotel
  { name: 'Eshel Hotel',                      phone: '+13472437578', altPhones: ['+17187751824','+13477700670'], area: 'Crown Heights', zipCode: '11213', categories: ['hotel','hotels','lodging','guest_house'] },
]

async function main() {
  let added = 0, updated = 0
  for (const e of ENTRIES) {
    const existing = await prisma.business.findFirst({ where: { phone: e.phone } })
    if (existing) {
      await prisma.business.update({
        where: { id: existing.id },
        data: {
          name: e.name, area: e.area, zipCode: e.zipCode, email: e.email,
          categories: { set: Array.from(new Set([...existing.categories, ...e.categories])) },
          isActive: true, approvalStatus: 'APPROVED',
        }
      })
      console.log('  ↻ updated:', e.name); updated++
    } else {
      await prisma.business.create({
        data: {
          name: e.name, phone: e.phone, area: e.area, zipCode: e.zipCode, email: e.email,
          categories: e.categories, isActive: true, approvalStatus: 'APPROVED', status: 'FREE',
        }
      })
      console.log('  ✓ added:', e.name); added++
    }
  }
  console.log(`\n✅ done: ${added} added, ${updated} updated, total ${ENTRIES.length}`)
}

main().catch(e => { console.error(e); process.exit(1) }).finally(() => prisma.$disconnect())
