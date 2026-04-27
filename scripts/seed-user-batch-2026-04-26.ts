#!/usr/bin/env npx tsx
// scripts/seed-user-batch-2026-04-26.ts
// Manual batch seeded from user list — CH/BP service businesses
// (plumbers, handymen, contractors, doctors, etc.) that were missing.
// Run: npx tsx scripts/seed-user-batch-2026-04-26.ts

import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

interface Entry {
  name: string
  phone: string  // first/primary phone
  altPhones?: string[]
  area: string
  zipCode?: string
  address?: string
  categories: string[]
}

const ENTRIES: Entry[] = [
  // ── Plumbers ──
  { name: 'Mendy Dahan Plumbing',                phone: '+19175785857',                                      area: 'Crown Heights', zipCode: '11213', categories: ['plumber','plumbing'] },
  { name: 'Yossi Ghourmandi Plumbing & Sewer',   phone: '+13474515550',                                      area: 'Crown Heights', zipCode: '11213', categories: ['plumber','plumbing','sewer'] },

  // ── Handymen ──
  { name: 'Mr Fix It — Simon Liberov',           phone: '+13474102650',                                      area: 'Crown Heights', zipCode: '11213', categories: ['handyman','handymen'] },
  { name: 'Ariye Diamond Handyman',              phone: '+17702874869',                                      area: 'Crown Heights', zipCode: '11213', categories: ['handyman','handymen'] },

  // ── Phones / SIM ──
  { name: 'Eli Goldstein — Phones & SIM',        phone: '+19173318811',                                      area: 'Crown Heights', zipCode: '11213', categories: ['cellular_phones','phones','sim_cards','electronics'] },

  // ── Car rental ──
  { name: 'Aaron Car Rental',                    phone: '+17183002727',                                      area: 'Crown Heights', zipCode: '11213', categories: ['car_rentals','car_rental','car_service'] },
  { name: 'Buggy TLC Car Rental',                phone: '+17187054480',                                      area: 'Crown Heights', zipCode: '11213', categories: ['car_rentals','car_rental','tlc_rental','car_service'] },

  // ── Glass ──
  { name: 'Gony Agron Glass',                    phone: '+19175318737',                                      area: 'Borough Park',  zipCode: '11219', categories: ['glass_mirror','glass','glazier'] },

  // ── Auto / Mechanics ──
  { name: 'Auto Clinic',                         phone: '+19175013825',  altPhones: ['+17186335863'],        area: 'Borough Park',  zipCode: '11218', address: '1371 36th St, Brooklyn, NY 11218', categories: ['auto_repair','car_service','mechanics'] },

  // ── Auto loans ──
  { name: 'Shaya Gross Auto Loans',              phone: '+18452302770',  altPhones: ['+19177955468','+18452020889'], area: 'Monsey', zipCode: '10952', categories: ['auto_loans','auto_finance','financing'] },

  // ── Notary ──
  { name: 'Rebecca Backman Notary',              phone: '+13478190912',                                      area: 'Crown Heights', zipCode: '11213', categories: ['notary','notaries','notary_public'] },

  // ── Music ──
  { name: 'Benshimon Music',                     phone: '+17183108080',                                      area: 'Crown Heights', zipCode: '11213', categories: ['orchestras_singers','music','musicians'] },

  // ── Chaverim (community emergency) ──
  { name: 'Crown Heights Chaverim',              phone: '+17182221800',                                      area: 'Crown Heights', zipCode: '11213', categories: ['chaverim','community_emergency','organizations','blue_pages'] },

  // ── Barber ──
  { name: 'Alex Barber',                         phone: '+13476539919',                                      area: 'Borough Park',  zipCode: '11219', categories: ['barber_shops','barber_shop','haircuts_and_hair_styling'] },

  // ── Religious organizations ──
  { name: 'Rabbi Minsky — Chovevei Torah',       phone: '+13473863402',  altPhones: ['+17187356601'],        area: 'Crown Heights', zipCode: '11213', categories: ['rabbi','rabbis','organizations','schools','religious'] },

  // ── Contractor ──
  { name: 'Itzchak Schwartz Contractor',         phone: '+19292406244',                                      area: 'Borough Park',  zipCode: '11219', categories: ['contractors','contractor','general_contractors','construction'] },

  // ── Dentist ──
  { name: 'Dr Fazuliev DDS',                     phone: '+17187740144',                                      area: 'Crown Heights', zipCode: '11213', categories: ['dentists','dentist','dental'] },

  // ── Exterminator ──
  { name: 'Dominic Exterminator',                phone: '+19174161308',                                      area: 'Crown Heights', zipCode: '11213', categories: ['exterminating','exterminator','pest_control'] },

  // ── Chiropractor ──
  { name: 'Dr Lang Chiropractor',                phone: '+17187731121',                                      area: 'Crown Heights', zipCode: '11213', address: '783 Montgomery St, Brooklyn, NY 11213', categories: ['chiropractor','chiropractors','health'] },

  // ── Doctor ──
  { name: 'Dr Rafael Ilyayev',                   phone: '+13476141717',                                      area: 'Crown Heights', zipCode: '11213', address: '499 Crown St, Brooklyn, NY 11213', categories: ['doctors','doctor','physician'] },

  // ── Driving Teacher ──
  { name: 'Mark Driving Teacher',                phone: '+19174066767',                                      area: 'Crown Heights', zipCode: '11213', categories: ['driving_school','driving_instructor','schools'] },

  // ── Roofing / Demo / Painting ──
  { name: 'Fatmir — Demo / Painting / Roofing',  phone: '+19172940044',                                      area: 'Crown Heights', zipCode: '11213', categories: ['roofing','painters','painter','demolition','siding','basement_waterproofing','cement','contractors'] },
]

async function main() {
  let added = 0, updated = 0
  for (const e of ENTRIES) {
    const existing = await prisma.business.findFirst({ where: { phone: e.phone } })
    if (existing) {
      await prisma.business.update({
        where: { id: existing.id },
        data: {
          name: e.name,
          area: e.area,
          zipCode: e.zipCode,
          address: e.address,
          categories: { set: Array.from(new Set([...existing.categories, ...e.categories])) },
          isActive: true,
          approvalStatus: 'APPROVED',
        }
      })
      console.log(`  ↻ updated: ${e.name}`)
      updated++
    } else {
      await prisma.business.create({
        data: {
          name: e.name,
          phone: e.phone,
          area: e.area,
          zipCode: e.zipCode,
          address: e.address,
          categories: e.categories,
          isActive: true,
          approvalStatus: 'APPROVED',
          status: 'FREE',
        }
      })
      console.log(`  ✓ added: ${e.name}`)
      added++
    }
  }
  console.log(`\n✅ done: ${added} added, ${updated} updated, total ${ENTRIES.length}`)
}

main()
  .catch(e => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())
