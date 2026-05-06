import 'dotenv/config'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const SUPABASE_URL = 'https://collive.supabase.co/rest/v1/classifieds'
const RECENT_DAYS = 14
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZta2RqdGFuaWdwd2FpZGZmdXN0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3MDczODE3NDksImV4cCI6MjAyMjk1Nzc0OX0.WXLmBOY2MMTB6LZIJYhlXtWsPSNvDqdTbQ5QAhXqPdo'
const CATEGORY = 'Full Time'
const SOURCE_CATEGORY_ID = 4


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
  const raw = (phone || '').trim()
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
  if (digits.length === 11 && digits.startsWith('1')) return `${digits.slice(1, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`
  return raw || 'N/A'
}

function inferCompany(title: string, text: string, email?: string | null): string | null {
  const known = [
    'MAI Placement', 'Anchor Health', 'Camp Gan Israel Southampton', 'AJ Madison', 'Lighthouse',
    'Chai Daycare', 'Able Home Care', 'Park Slope Center for Mental Health', 'Staff Connect NY',
    'LaSante Health', 'Orlando Jewish Preschool', 'The Hire Team'
  ]
  const hay = `${title} ${text}`.toLowerCase()
  for (const name of known) if (hay.includes(name.toLowerCase())) return name
  const m = text.match(/(?:at|for|with)\s+([A-Z][A-Za-z0-9&' .-]{2,45})(?:\s+is|\s+seeks|\s+seeking|\s+in|\.|,)/)
  if (m) return m[1].trim()
  if (email) {
    const domain = email.split('@')[1]?.split('.')[0]
    if (domain && !['gmail', 'yahoo', 'hotmail', 'outlook', 'icloud'].includes(domain.toLowerCase())) {
      return domain.replace(/[-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    }
  }
  return null
}

function inferArea(title: string, text: string, location?: string | null): string | null {
  if (location) return location.trim()
  const hay = `${title} ${text}`.toLowerCase()
  const locations: Array<[string, string]> = [
    ['williamsburg', 'Williamsburg, Brooklyn'], ['boro park', 'Boro Park, Brooklyn'], ['borough park', 'Boro Park, Brooklyn'],
    ['crown heights', 'Crown Heights'], ['brooklyn', 'Brooklyn'], ['newark', 'Newark, NJ'], ['orlando', 'Orlando, FL'],
    ['hamptons', 'Hamptons'], ['southampton', 'Southampton, NY'], ['remote', 'Remote'], ['manhattan', 'Manhattan, NY'],
    ['lakewood', 'Lakewood, NJ'], ['queens', 'Queens, NY'], ['monsey', 'Monsey, NY'], ['new jersey', 'New Jersey']
  ]
  for (const [needle, area] of locations) if (hay.includes(needle)) return area
  return null
}

function extractHours(text: string): string | null {
  const patterns = [
    /Hours?:\s*([^.;\n]+)/i,
    /(?:Monday|Mon)\s*[–-]\s*(?:Friday|Fri)[^.;\n]*/i,
    /\b\d{1,2}(?::\d{2})?\s*(?:AM|PM|am|pm)?\s*[–-]\s*\d{1,2}(?::\d{2})?\s*(?:AM|PM|am|pm)\b[^.;\n]*/,
    /full[- ]time[^.;\n]*/i,
    /part[- ]time[^.;\n]*/i,
  ]
  for (const re of patterns) {
    const m = text.match(re)
    if (m) return (m[1] || m[0]).trim()
  }
  return null
}

function cleanField(value: string): string {
  const cleaned = value
    .split(/\b(?:Location|Hours|Apply|Email|e-mail|Phone|Contact|Join|We are|We’re|Seeking|Key Responsibilities|Responsibilities)\b/i)[0]
    .replace(/[•*>]+$/g, '')
    .trim()
  return cleaned.length > 80 ? cleaned.slice(0, 77).trimEnd() + '…' : cleaned
}

function extractSalary(text: string): string | null {
  const salaryLabel = text.match(/Salary:\s*([^.;\n]+)/i)
  if (salaryLabel) return cleanField(salaryLabel[1])

  const patterns = [
    /\$\s?\d{2,3}(?:,\d{3})?\s*[–-]\s*\$?\s?\d{2,3}(?:,\d{3})?\s*(?:k|K|\/hr|per hour|hour)?/,
    /\$\s?\d{2,3}(?:,\d{3})?\s*(?:k|K|\/hr|per hour|hour|per week)/,
    /\b\d{2,3}\s*[–-]\s*\d{2,3}\s*K\b/i,
    /commission only/i,
    /salary plus commission/i,
    /excellent pay/i,
    /competitive salary/i,
  ]
  for (const re of patterns) {
    const m = text.match(re)
    if (m) return cleanField(m[0])
  }
  return null
}

function summarize(item: any) {
  const text = stripHtml(item.description)
  const company = inferCompany(item.title, text, item.email)
  const area = inferArea(item.title, text, item.locations?.location || null)
  const hours = extractHours(text)
  const salary = extractSalary(text)
  const contactParts = [
    item.email ? `Email: ${item.email}` : null,
    item.phone ? `Phone: ${normalizePhone(item.phone)}` : null,
    item.whatsapp ? `WhatsApp: ${normalizePhone(item.whatsapp)}` : null,
  ].filter(Boolean)

  let body = text
  if (body.length > 480) body = body.slice(0, 477).trimEnd() + '…'

  return {
    area,
    salary,
    phone: normalizePhone(item.phone),
    description: [
      company ? `Company: ${company}` : null,
      area ? `Location: ${area}` : null,
      hours ? `Hours: ${hours}` : null,
      salary ? `Salary: ${salary}` : null,
      contactParts.length ? `Contact: ${contactParts.join(' | ')}` : null,
      body ? `Details: ${body}` : null,
      `Source: COLlive Jobs Available #${item.id}`,
    ].filter(Boolean).join('\n')
  }
}

async function fetchJobs() {
  const params = new URLSearchParams({
    select: 'id,created_at,title,email,phone,whatsapp,description,locations(location),categories(name)',
    category_id: `eq.${SOURCE_CATEGORY_ID}`,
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
  const allItems = await fetchJobs()
  const items = allItems.filter((item: any) => isRecentListing(item.created_at))
  const expiresAt = new Date()
  expiresAt.setDate(expiresAt.getDate() + 30)

  let created = 0
  let updated = 0
  const planned: string[] = []

  for (const item of items) {
    const { description, area, salary, phone } = summarize(item)
    const data = {
      title: item.title.trim(),
      description,
      category: CATEGORY,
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
      planned.push(`UPSERT: ${data.title} — ${data.area || 'unknown location'} — ${data.salary || 'salary not listed'} — expires ${expiresAt.toISOString().slice(0, 10)}`)
      continue
    }

    const existing = await prisma.job.findFirst({
      where: {
        category: CATEGORY,
        OR: [
          { description: { contains: `COLlive Jobs Available #${item.id}` } },
          { title: data.title, phone: data.phone },
        ],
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
    const keepClauses = items.map((item: any) => ({ description: { contains: `Source: COLlive Jobs Available #${item.id}` } }))
    const stale = await prisma.job.updateMany({
      where: {
        category: CATEGORY,
        isActive: true,
        description: { contains: 'Source: COLlive Jobs Available #' },
        ...(keepClauses.length ? { NOT: { OR: keepClauses } } : {}),
      },
      data: { isActive: false },
    })
    deactivatedOld = stale.count
  }

  const activeCount = dryRun ? null : await prisma.job.count({
    where: { category: CATEGORY, isActive: true, expiresAt: { gt: new Date() } },
  })

  console.log(JSON.stringify({ dryRun, fetched: allItems.length, recentDays: RECENT_DAYS, importedRecent: items.length, created, updated, deactivatedOld, activeFullTimeJobs: activeCount, expiresAt, planned }, null, 2))
}

main().finally(async () => prisma.$disconnect())
