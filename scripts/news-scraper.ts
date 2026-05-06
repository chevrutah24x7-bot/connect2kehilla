import { ingestRssNews } from '@/lib/news/rss-ingest'
import prisma from '@/lib/db'

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const includeDisabled = process.argv.includes('--include-disabled')
  const limitArg = process.argv.find(arg => arg.startsWith('--limit-per-source='))
  const limitPerSource = limitArg ? Number(limitArg.split('=')[1]) : undefined
  const result = await ingestRssNews({ dryRun, includeDisabled, limitPerSource: Number.isFinite(limitPerSource) ? limitPerSource : undefined })
  console.log(JSON.stringify(result, null, 2))
  if (!result.ok && result.created === 0) process.exitCode = 1
}

main().finally(() => prisma.$disconnect())
