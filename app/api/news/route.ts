import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'
import { normalizeNewsCategory } from '@/lib/news/areas'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const category = normalizeNewsCategory(searchParams.get('category') || 'world') || 'world'
  const now = new Date()
  const items = await prisma.newsItem.findMany({
    where: { status: 'approved', category, expiresAt: { gt: now }, OR: [{ visibleFrom: null }, { visibleFrom: { lte: now } }] },
    orderBy: [{ sourcePublishedAt: 'desc' }, { approvedAt: 'desc' }, { createdAt: 'desc' }],
    take: Math.min(Number(searchParams.get('limit') || 10), 25),
    select: { id: true, category: true, title: true, summary: true, sourceLabel: true, sourceUrl: true, publicAttribution: true, mediaCredit: true, sourcePublishedAt: true, approvedAt: true, createdAt: true },
  })
  return NextResponse.json({ category, items })
}
