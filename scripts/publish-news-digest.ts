import { publishApprovedNewsDigest } from '@/lib/news/publisher'
import { normalizeNewsCategory, type NewsCategory } from '@/lib/news/areas'
import prisma from '@/lib/db'

async function main() {
  const category = normalizeNewsCategory(process.argv[2] || 'world') as NewsCategory | null
  if (!category) throw new Error('Usage: npm run news:publish -- <category|alias>')
  const dryRun = process.argv.includes('--dry-run')
  const result = await publishApprovedNewsDigest(category, { dryRun })
  console.log(result)
}
main().finally(() => prisma.$disconnect())
