// Admin pending items API — returns all PENDING businesses + charity requests for review
// GET /api/admin/pending

import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/db'

function checkAuth(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization')
  const token = authHeader?.replace('Bearer ', '')
  const adminPass = process.env.ADMIN_PASSWORD || process.env.CRON_SECRET
  return Boolean(adminPass && token === adminPass)
}

export async function GET(request: NextRequest) {
  if (!checkAuth(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
  const businesses = await prisma.business.findMany({
    where: { approvalStatus: 'PENDING' },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      phone: true,
      listingType: true,
      categories: true,
      categoryRaw: true,
      description: true,
      address: true,
      area: true,
      city: true,
      zipCode: true,
      email: true,
      website: true,
      hoursOfWork: true,
      priceFrom: true,
      status: true,
      submittedVia: true,
      createdAt: true,
    },
    take: 100,
  })

  const charityRequests = await prisma.charityRequest.findMany({
    where: { approvalStatus: 'PENDING' },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })

  const announcements = await prisma.announcement.findMany({
    where: { approvalStatus: 'PENDING' },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })

  const newsItems = await prisma.newsItem.findMany({
    where: { status: { in: ['candidate', 'needs_confirmation', 'pending_review'] } },
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: { source: true },
  })

  return NextResponse.json({
    businesses,
    charityRequests,
    announcements,
    newsItems,
    counts: {
      businesses: businesses.length,
      charityRequests: charityRequests.length,
      announcements: announcements.length,
      newsItems: newsItems.length,
      total: businesses.length + charityRequests.length + announcements.length + newsItems.length,
    },
  })
  } catch (err: any) {
    console.error('Pending route error:', err?.message, err?.stack)
    return NextResponse.json({
      error: 'Server error',
      message: err?.message || String(err),
      code: err?.code,
    }, { status: 500 })
  }
}
