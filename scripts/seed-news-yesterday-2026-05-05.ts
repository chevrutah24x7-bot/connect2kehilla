import crypto from 'crypto'
import prisma from '../lib/db'

function fingerprintNews(summary: string, sourceLabel: string): string {
  return crypto.createHash('sha256').update(`${sourceLabel}|${summary}`.toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex')
}

type Item = {
  sourceLabel: string
  sourceUrl: string
  sourceExternalId: string
  sourcePublishedAt: string
  category: string
  zipCode?: string
  title: string
  summary: string
  confirmedBy: string[]
  publicAttribution?: string
  internalSources: unknown
}

const items: Item[] = [
  {
    sourceLabel: 'BoroPark24',
    sourceUrl: 'https://t.me/Boropark24news/20209',
    sourceExternalId: 'telegram:Boropark24news:20209',
    sourcePublishedAt: '2026-05-05T14:30:00-04:00',
    category: 'boro_park',
    zipCode: '11219',
    title: 'NYPD arrest in Boro Park with Shomrim assistance',
    summary: 'NYPD officers, assisted by Shomrim, arrested a suspect near 39th Street and 14th Avenue in Boro Park.',
    confirmedBy: ['BoroPark24'],
    internalSources: [{ type: 'telegram', label: 'BoroPark24', url: 'https://t.me/Boropark24news/20209' }],
  },
  {
    sourceLabel: 'BoroPark24',
    sourceUrl: 'https://t.me/Boropark24news/20214',
    sourceExternalId: 'telegram:Boropark24news:20214',
    sourcePublishedAt: '2026-05-05T15:20:00-04:00',
    category: 'boro_park',
    zipCode: '11219',
    title: 'NYPD presence at Boro Park Lag BaOmer hadlakos',
    summary: 'NYPD officers were present at several Boro Park hadlakos, working with local askanim to help keep Lag BaOmer events orderly and safe.',
    confirmedBy: ['BoroPark24'],
    internalSources: [{ type: 'telegram', label: 'BoroPark24', url: 'https://t.me/Boropark24news/20214' }],
  },
  {
    sourceLabel: 'BoroPark24',
    sourceUrl: 'https://t.me/Boropark24news/20216',
    sourceExternalId: 'telegram:Boropark24news:20216',
    sourcePublishedAt: '2026-05-05T15:45:00-04:00',
    category: 'boro_park',
    zipCode: '11219',
    title: 'Water placed out for Lag BaOmer crowds in Boro Park',
    summary: 'A Boro Park family placed water bottles on 12th Avenue between 39th and 40th Streets for passersby during the heat and Lag BaOmer crowds.',
    confirmedBy: ['BoroPark24'],
    internalSources: [{ type: 'telegram', label: 'BoroPark24', url: 'https://t.me/Boropark24news/20216' }],
  },
  {
    sourceLabel: 'BoroPark24',
    sourceUrl: 'https://t.me/Boropark24news/20222',
    sourceExternalId: 'telegram:Boropark24news:20222',
    sourcePublishedAt: '2026-05-05T16:29:58-04:00',
    category: 'boro_park',
    zipCode: '11219',
    title: 'Sanitation trucks used as safety barrier on 13th Avenue',
    summary: 'NYC sanitation trucks were positioned on 13th Avenue as a safety measure for the large Lag BaOmer children’s kinnus in Boro Park.',
    confirmedBy: ['BoroPark24'],
    internalSources: [{ type: 'telegram', label: 'BoroPark24', url: 'https://t.me/Boropark24news/20222' }],
  },
  {
    sourceLabel: 'WMSBG',
    sourceUrl: 'https://t.me/WMSBG/31380',
    sourceExternalId: 'telegram:WMSBG:31380',
    sourcePublishedAt: '2026-05-05T21:09:03-04:00',
    category: 'williamsburg',
    zipCode: '11205',
    title: 'Hatzolah members from other areas helped cover Williamsburg event',
    summary: 'Hatzolah members from outside Williamsburg helped provide coverage during the large Hachnuses Sefer Torah event.',
    confirmedBy: ['WMSBG'],
    internalSources: [{ type: 'telegram', label: 'WMSBG', url: 'https://t.me/WMSBG/31380' }],
  },
  {
    sourceLabel: 'WMSBG',
    sourceUrl: 'https://t.me/WMSBG/31383',
    sourceExternalId: 'telegram:WMSBG:31383-31396',
    sourcePublishedAt: '2026-05-05T21:47:00-04:00',
    category: 'williamsburg',
    zipCode: '11205',
    title: 'Fire reported near shul at 68 Franklin Ave',
    summary: 'FDNY responded to a fire near the shul at 68 Franklin Ave. WSPU Shomrim and Chaverim assisted, and the Sifrei Torah were safely removed.',
    confirmedBy: ['WMSBG'],
    internalSources: [
      { type: 'telegram', label: 'WMSBG', url: 'https://t.me/WMSBG/31383' },
      { type: 'telegram', label: 'WMSBG', url: 'https://t.me/WMSBG/31393' },
      { type: 'telegram', label: 'WMSBG', url: 'https://t.me/WMSBG/31396' }
    ],
  },
  {
    sourceLabel: 'Jerusalem Jane',
    sourceUrl: 'https://t.me/jerusalemjane/28957',
    sourceExternalId: 'telegram:jerusalemjane:28957',
    sourcePublishedAt: '2026-05-04T22:59:19-04:00',
    category: 'israel',
    title: 'Hezbollah mortar fire reported near IDF activity in southern Lebanon',
    summary: 'Reports said Hezbollah fired several mortar shells toward an area where IDF soldiers were operating in southern Lebanon; no IDF injuries were reported.',
    confirmedBy: ['Jerusalem Jane'],
    internalSources: [{ type: 'telegram', label: 'Jerusalem Jane', url: 'https://t.me/jerusalemjane/28957' }],
  },
  {
    sourceLabel: 'Jerusalem Jane',
    sourceUrl: 'https://t.me/jerusalemjane/28958',
    sourceExternalId: 'telegram:jerusalemjane:28958',
    sourcePublishedAt: '2026-05-05T14:21:38-04:00',
    category: 'israel',
    title: 'Omer Tishler takes command of Israel’s air force',
    summary: 'Omer Tishler assumed command of the Israeli Air Force, replacing Tomer Bar.',
    confirmedBy: ['Jerusalem Jane'],
    internalSources: [{ type: 'telegram', label: 'Jerusalem Jane', url: 'https://t.me/jerusalemjane/28958' }],
  },
  {
    sourceLabel: 'Jerusalem Jane',
    sourceUrl: 'https://t.me/jerusalemjane/28959',
    sourceExternalId: 'telegram:jerusalemjane:28959',
    sourcePublishedAt: '2026-05-05T16:37:47-04:00',
    category: 'israel',
    title: 'Israel extends nationwide state of emergency',
    summary: 'Israel’s government approved an extension of the nationwide state of emergency through May 19.',
    confirmedBy: ['Jerusalem Jane'],
    internalSources: [{ type: 'telegram', label: 'Jerusalem Jane', url: 'https://t.me/jerusalemjane/28959' }],
  },
  {
    sourceLabel: 'Jewish Breaking News / JBN',
    sourceUrl: 'https://t.me/JewishBreakingNewsTelegram/17635',
    sourceExternalId: 'telegram:JewishBreakingNewsTelegram:17635',
    sourcePublishedAt: '2026-05-05T17:35:44-04:00',
    category: 'world',
    title: 'Israeli hiker found dead after search in Japan',
    summary: 'Israeli traveler Tevel Shabtai was found dead on Mount Asahidake in northern Japan after a five-day search.',
    confirmedBy: ['Jewish Breaking News / JBN'],
    internalSources: [{ type: 'telegram', label: 'Jewish Breaking News / JBN', url: 'https://t.me/JewishBreakingNewsTelegram/17635' }],
  },
]

async function main() {
  let created = 0
  let skipped = 0
  const now = new Date()
  for (const item of items) {
    const contentFingerprint = fingerprintNews(item.summary, item.sourceLabel)
    const existing = await prisma.newsItem.findFirst({
      where: { OR: [{ sourceExternalId: item.sourceExternalId }, { contentFingerprint }] },
      select: { id: true },
    })
    if (existing) { skipped++; continue }
    await prisma.newsItem.create({
      data: {
        sourceLabel: item.sourceLabel,
        sourceType: 'telegram_channel',
        sourceUrl: item.sourceUrl,
        sourceExternalId: item.sourceExternalId,
        sourcePublishedAt: new Date(item.sourcePublishedAt),
        category: item.category as any,
        zipCode: item.zipCode || null,
        area: item.category,
        title: item.title,
        summary: item.summary,
        contentFingerprint,
        status: 'approved',
        priority: 'normal',
        confirmedBy: item.confirmedBy,
        publicAttribution: item.publicAttribution || null,
        internalSources: item.internalSources as any,
        mediaPolicy: 'text_only',
        telegramStatus: 'pending',
        visibleFrom: now,
        expiresAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
        approvedAt: now,
        approvedBy: 'openclaw-yesterday-news-seed',
        reviewedAt: now,
        reviewedBy: 'openclaw-yesterday-news-seed',
      },
    })
    created++
  }
  console.log(JSON.stringify({ created, skipped, total: items.length }, null, 2))
}

main().finally(() => prisma.$disconnect())
