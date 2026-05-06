import 'dotenv/config'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const SUPABASE_URL = 'https://collive.supabase.co/rest/v1/classifieds'
const RECENT_DAYS = 14
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZta2RqdGFuaWdwd2FpZGZmdXN0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3MDczODE3NDksImV4cCI6MjAyMjk1Nzc0OX0.WXLmBOY2MMTB6LZIJYhlXtWsPSNvDqdTbQ5QAhXqPdo'


function isRecentListing(createdAt: string): boolean {
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - RECENT_DAYS)
  return new Date(createdAt).getTime() >= cutoff.getTime()
}

function stripHtml(html: string | null | undefined): string {
  return (html || '')
    .replace(/<br\s*\/?/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizePhone(phone: string | null | undefined): string {
  const digits = (phone || '').replace(/\D/g, '')
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
  return phone?.trim() || 'N/A'
}

function inferArea(title: string, text: string, location?: string | null): string | null {
  const hay = `${title} ${text}`.toLowerCase()
  if (location) return location
  if (hay.includes('northern california')) return 'Northern California'
  if (hay.includes('san mateo') || hay.includes('north peninsula')) return 'San Mateo, CA'
  if (hay.includes('manhattan')) return 'Manhattan, NY'
  if (hay.includes('queens') || hay.includes('bayside')) return 'Queens, NY'
  if (hay.includes('florida') || hay.includes('space & treasure')) return 'Florida'
  if (hay.includes('new haven') || hay.includes('southern connecticut')) return 'New Haven, CT'
  return null
}

function extractDates(text: string): string | null {
  const patterns = [
    /Dates?:\s*([^.;\n]+)/i,
    /(June\s+\d{1,2}\s*[–-]\s*(?:July\s+)?\d{1,2})/i,
    /(June\s+\d{1,2}\s*(?:to|-)\s*July\s+\d{1,2})/i,
    /(2026[–-]2027 school year)/i,
    /(next year)/i,
    /(after Pesach[^.]*next year)/i,
  ]
  for (const re of patterns) {
    const m = text.match(re)
    if (m) return m[1].trim()
  }
  return null
}

function extractSeeking(text: string, title: string): string | null {
  const hay = `${title} ${text}`.toLowerCase()
  if (/\bsem(?:inary)?(?: age)? girls?\b/.test(hay)) return 'Seeking seminary-age girls'
  if (/\b\d+\s*(?:\(|or\s*)?\d*\)?\s*counselors?\b/.test(hay) && hay.includes('girls')) return 'Seeking 4–5 girls'
  if (hay.includes('2 head counselors')) return 'Seeking 2 head counselors'
  if (hay.includes('rebbis') || hay.includes('morahs')) return 'Seeking Rebbis, Morahs, and Preschool Director'
  if (hay.includes('principal')) return 'Seeking Kodesh Principal'
  if (hay.includes('teacher') || hay.includes('rebbi')) return 'Seeking teacher/Rebbi'
  return null
}

function extractSalary(text: string): string | null {
  const m = text.match(/(?:Pay|Salary):\s*([^.;\n]+)/i) || text.match(/\$\d+[\w/ ]*/)
  return m ? m[1]?.trim() || m[0].trim() : null
}

function summarize(item: any): { description: string; area: string | null; salary: string | null; phone: string } {
  const text = stripHtml(item.description)
  const location = item.locations?.location || null
  const area = inferArea(item.title, text, location)
  const dates = extractDates(text)
  const seeking = extractSeeking(text, item.title)
  const salary = extractSalary(text)
  const contactParts = [
    item.email ? `Email: ${item.email}` : null,
    item.phone ? `Phone: ${normalizePhone(item.phone)}` : null,
    item.whatsapp ? `WhatsApp: ${normalizePhone(item.whatsapp)}` : null,
  ].filter(Boolean)

  const summaryBits = [
    area ? `Location: ${area}` : null,
    dates ? `Dates/term: ${dates}` : null,
    seeking,
    salary ? `Pay: ${salary}` : null,
  ].filter(Boolean)

  let body = text
  if (body.length > 420) body = body.slice(0, 417).trimEnd() + '…'

  return {
    area,
    salary,
    phone: normalizePhone(item.phone),
    description: [
      ...summaryBits,
      contactParts.length ? `Contact: ${contactParts.join(' | ')}` : null,
      body ? `Details: ${body}` : null,
      `Source: COLlive Shlichus Jobs #${item.id}`,
    ].filter(Boolean).join('\n'),
  }
}

async function fetchColliveJobs() {
  const params = new URLSearchParams({
    select: 'id,created_at,title,email,phone,whatsapp,description,locations(location)',
    category_id: 'eq.8',
    status: 'in.(approved)',
    order: 'created_at.desc',
    limit: '50',
  })
  const res = await fetch(`${SUPABASE_URL}?${params}`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
  })
  if (!res.ok) throw new Error(`COLlive fetch failed: ${res.status} ${await res.text()}`)
  return await res.json()
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const allColliveJobs = await fetchColliveJobs()
  const colliveJobs = allColliveJobs.filter((item: any) => isRecentListing(item.created_at))
  const expiresAt = new Date()
  expiresAt.setDate(expiresAt.getDate() + 30)

  let created = 0
  let updated = 0
  const planned: string[] = []

  for (const item of colliveJobs) {
    const { description, area, salary, phone } = summarize(item)
    const data = {
      title: item.title.trim(),
      description,
      category: 'Shlichus',
      area,
      zipCode: null,
      phone,
      salary,
      type: 'OFFERING' as const,
      plan: 'STANDARD' as const,
      expiresAt,
      isActive: true,
    }

    if (dryRun) {
      planned.push(`UPSERT: ${data.title} — ${data.area || 'unknown location'} — expires ${expiresAt.toISOString().slice(0, 10)}`)
      continue
    }

    const existing = await prisma.job.findFirst({
      where: {
        category: 'Shlichus',
        title: data.title,
        OR: [{ phone: data.phone }, { description: { contains: `COLlive Shlichus Jobs #${item.id}` } }],
      },
    })

    if (existing) {
      await prisma.job.update({ where: { id: existing.id }, data })
      updated++
    } else {
      await prisma.job.create({ data })
      created++
    }
  }

  let deactivatedOld = 0
  if (!dryRun) {
    const keepClauses = colliveJobs.map((item: any) => ({ description: { contains: `Source: COLlive Shlichus Jobs #${item.id}` } }))
    const stale = await prisma.job.updateMany({
      where: {
        category: 'Shlichus',
        isActive: true,
        description: { contains: 'Source: COLlive Shlichus Jobs #' },
        ...(keepClauses.length ? { NOT: { OR: keepClauses } } : {}),
      },
      data: { isActive: false },
    })
    deactivatedOld = stale.count
  }

  const activeCount = dryRun ? null : await prisma.job.count({
    where: { category: 'Shlichus', isActive: true, expiresAt: { gt: new Date() } },
  })

  console.log(JSON.stringify({ dryRun, fetched: allColliveJobs.length, recentDays: RECENT_DAYS, importedRecent: colliveJobs.length, created, updated, deactivatedOld, activeShlichusJobs: activeCount, expiresAt, planned }, null, 2))
}

main().finally(async () => prisma.$disconnect())
