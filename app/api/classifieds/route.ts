import { NextRequest, NextResponse } from 'next/server'
import { listApprovedClassifieds, parseClassifiedsCommand } from '@/lib/classifieds/public'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const rawCategory = searchParams.get('category') || 'classifieds'
    const parsed = parseClassifiedsCommand(rawCategory) || { category: 'all' as const }
    const items = await listApprovedClassifieds({
      category: parsed.category,
      query: searchParams.get('q') || parsed.query || undefined,
      area: searchParams.get('area') || undefined,
      zipCode: searchParams.get('zip') || undefined,
      limit: Math.min(Number(searchParams.get('limit') || 20), 50),
    })
    return NextResponse.json({ ok: true, count: items.length, items })
  } catch (error: any) {
    console.error('Classifieds API error:', error)
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 })
  }
}
