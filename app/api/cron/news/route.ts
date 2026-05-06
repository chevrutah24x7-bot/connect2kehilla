import { NextRequest, NextResponse } from 'next/server'
import { ingestRssNews } from '@/lib/news/rss-ingest'

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const auth = request.headers.get('authorization') || ''
  const bearer = auth.replace(/^Bearer\s+/i, '')
  return bearer === secret || request.nextUrl.searchParams.get('secret') === secret
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const dryRun = request.nextUrl.searchParams.get('dryRun') === '1'
  const limitPerSource = Number(request.nextUrl.searchParams.get('limitPerSource') || 5)
  const result = await ingestRssNews({ dryRun, limitPerSource: Number.isFinite(limitPerSource) ? limitPerSource : 5 })
  return NextResponse.json(result, { status: result.ok ? 200 : 207 })
}

export const dynamic = 'force-dynamic'
