import { publishApprovedNewsToTelegram } from '@/lib/news/telegram-publisher'
import prisma from '@/lib/db'

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const limitArg = process.argv.find(arg => arg.startsWith('--limit='))
  const limit = limitArg ? Number(limitArg.split('=')[1]) : undefined
  const result = await publishApprovedNewsToTelegram({ dryRun, limit: Number.isFinite(limit) ? limit : undefined })
  console.log(JSON.stringify(result, null, 2))
}

main().finally(() => prisma.$disconnect())
