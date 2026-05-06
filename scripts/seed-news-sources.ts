import prisma from '@/lib/db'

type SeedNewsSource = {
  label: string
  type: 'telegram_channel' | 'x_account' | 'rss' | 'website' | 'manual'
  handle: string
  url?: string
  defaultCategory: string
  sourceReliability: 'official' | 'community' | 'news' | 'opinion' | 'unknown'
  requiresConfirmation: boolean
  allowAutoIngest?: boolean
  enabled?: boolean
  notes?: string
}

export const sources: SeedNewsSource[] = [
  // Existing/local registry entries preserved.
  { label: 'BoroPark24', type: 'website', handle: 'boropark24', url: 'https://boropark24.com/', defaultCategory: 'boro_park', sourceReliability: 'news', requiresConfirmation: false, notes: 'Tier 1 local source. Do not ingest X/Telegram without explicit API/approval.' },
  { label: 'WMSBG / Williamsburg News', type: 'manual', handle: 'wmsbg-manual', url: 'https://williamsburg365.com/', defaultCategory: 'williamsburg', sourceReliability: 'community', requiresConfirmation: true, notes: 'Manual/source registry MVP only; social channels are discovery/attribution until approved.' },
  { label: 'Williamsburg365', type: 'website', handle: 'williamsburg365', url: 'https://williamsburg365.com/', defaultCategory: 'williamsburg', sourceReliability: 'news', requiresConfirmation: true },
  { label: 'CrownHeights.info', type: 'website', handle: 'crownheights-info', url: 'https://crownheights.info/', defaultCategory: 'crown_heights', sourceReliability: 'news', requiresConfirmation: false },
  { label: 'COLlive', type: 'website', handle: 'collive', url: 'https://collive.com/', defaultCategory: 'crown_heights', sourceReliability: 'news', requiresConfirmation: false },
  { label: 'Yeshiva World News', type: 'website', handle: 'ywn', url: 'https://www.theyeshivaworld.com/', defaultCategory: 'world', sourceReliability: 'news', requiresConfirmation: false },
  { label: 'Jewish Breaking News / JBN', type: 'website', handle: 'jbn', url: 'https://jewishbreakingnews.com/', defaultCategory: 'world', sourceReliability: 'news', requiresConfirmation: true },
  { label: 'NYC Mayor Press Office', type: 'website', handle: 'nyc-mayor-press', url: 'https://www.nyc.gov/mayors-office/news', defaultCategory: 'brooklyn', sourceReliability: 'official', requiresConfirmation: false },
  { label: 'NYPD 66th Precinct', type: 'website', handle: 'nypd-66', url: 'https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/66th-precinct.page', defaultCategory: 'boro_park', sourceReliability: 'official', requiresConfirmation: false },
  { label: 'NYPD 90th Precinct', type: 'website', handle: 'nypd-90', url: 'https://www.nyc.gov/site/nypd/bureaus/patrol/precincts/90th-precinct.page', defaultCategory: 'williamsburg', sourceReliability: 'official', requiresConfirmation: false },
  { label: 'Queens Jewish Link', type: 'website', handle: 'queens-jewish-link', url: 'https://queensjewishlink.com/', defaultCategory: 'queens', sourceReliability: 'news', requiresConfirmation: false },
  { label: 'Flatbush Jewish Journal', type: 'website', handle: 'flatbush-jewish-journal', url: 'https://www.flatbushjewishjournal.com/', defaultCategory: 'brooklyn', sourceReliability: 'news', requiresConfirmation: false },
  { label: 'Yid Info', type: 'manual', handle: 'yid-info-unconfirmed', defaultCategory: 'brooklyn', sourceReliability: 'unknown', allowAutoIngest: false, requiresConfirmation: true, enabled: false, notes: 'Blocker: exact official public URL/handle needed before ingestion.' },
  { label: 'Brooknews', type: 'manual', handle: 'brooknews-unconfirmed', defaultCategory: 'brooklyn', sourceReliability: 'unknown', allowAutoIngest: false, requiresConfirmation: true, enabled: false, notes: 'Blocker: exact official public URL/handle needed before ingestion.' },

  // TZ MVP/V1.1 RSS starter registry. Auto-ingest stays off until moderation/cron is explicitly enabled.
  { label: 'YeshivaWorld RSS', type: 'rss', handle: 'yeshivaworld-rss', url: 'https://www.theyeshivaworld.com/feed/', defaultCategory: 'world', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ MVP RSS starter. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'VosIzNeias RSS', type: 'rss', handle: 'vosizneias-rss', url: 'https://vosizneias.com/feed/', defaultCategory: 'world', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ MVP RSS starter. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'COLlive RSS', type: 'rss', handle: 'collive-rss', url: 'https://collive.com/feed/', defaultCategory: 'crown_heights', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ MVP RSS starter. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'Crown Heights Info RSS', type: 'rss', handle: 'crownheights-info-rss', url: 'https://crownheights.info/feed/', defaultCategory: 'crown_heights', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ MVP RSS starter. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'Anash.org RSS', type: 'rss', handle: 'anash-rss', url: 'https://anash.org/feed/', defaultCategory: 'crown_heights', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ MVP RSS starter. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'Five Towns Jewish Times RSS', type: 'rss', handle: '5tjt-rss', url: 'https://5tjt.com/feed/', defaultCategory: 'five_towns', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ MVP RSS starter. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'Times of Israel RSS', type: 'rss', handle: 'times-of-israel-rss', url: 'https://www.timesofisrael.com/feed/', defaultCategory: 'israel', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ MVP RSS starter. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'Jerusalem Post RSS', type: 'rss', handle: 'jerusalem-post-rss', url: 'https://www.jpost.com/Rss/RssFeedsHeadlines.aspx', defaultCategory: 'israel', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ MVP RSS starter. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'JTA RSS', type: 'rss', handle: 'jta-rss', url: 'https://www.jta.org/feed', defaultCategory: 'world', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ MVP RSS starter. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'JNS RSS', type: 'rss', handle: 'jns-rss', url: 'https://www.jns.org/feed/', defaultCategory: 'israel', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ MVP RSS starter. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'Algemeiner RSS', type: 'rss', handle: 'algemeiner-rss', url: 'https://www.algemeiner.com/feed/', defaultCategory: 'world', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ V1.1 RSS source. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'Forward RSS', type: 'rss', handle: 'forward-rss', url: 'https://forward.com/feed/', defaultCategory: 'world', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ V1.1 RSS source. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'JewishLink RSS', type: 'rss', handle: 'jewishlink-rss', url: 'https://jewishlink.news/feed/', defaultCategory: 'world', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ V1.1 RSS source. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'Brooklyn Eagle RSS', type: 'rss', handle: 'brooklyn-eagle-rss', url: 'https://brooklyneagle.com/feed/', defaultCategory: 'brooklyn', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ V1.1 RSS source. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'Ynet News RSS', type: 'rss', handle: 'ynet-news-rss', url: 'https://www.ynetnews.com/Integration/StoryRss3082.xml', defaultCategory: 'israel', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ V1.1 RSS source. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'Jewish News UK RSS', type: 'rss', handle: 'jewish-news-uk-rss', url: 'https://www.jewishnews.co.uk/feed/', defaultCategory: 'world', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ V1.1 RSS source. Safe default: seed only; ingestion creates pending_review candidates.' },
  { label: 'Arutz Sheva RSS', type: 'rss', handle: 'arutz-sheva-rss', url: 'https://www.israelnationalnews.com/Rss.aspx', defaultCategory: 'israel', sourceReliability: 'news', requiresConfirmation: false, notes: 'TZ V1.1 RSS source. Safe default: seed only; ingestion creates pending_review candidates.' },

  // Scrape candidates: registry only, disabled/confirmed manually until robots/TOS and parser rules are reviewed.
  { label: 'Boro Park 24 News Scrape Candidate', type: 'website', handle: 'boropark24-news-candidate', url: 'https://boropark24.com/news/', defaultCategory: 'boro_park', sourceReliability: 'news', allowAutoIngest: false, requiresConfirmation: true, enabled: false, notes: 'TZ scrape candidate only. Keep disabled until robots/TOS/rate limits and extraction rules are reviewed.' },
  { label: 'Hamodia News Scrape Candidate', type: 'website', handle: 'hamodia-news-candidate', url: 'https://hamodia.com/news/', defaultCategory: 'world', sourceReliability: 'news', allowAutoIngest: false, requiresConfirmation: true, enabled: false, notes: 'TZ scrape candidate only. Keep disabled until robots/TOS/rate limits and extraction rules are reviewed.' },
  { label: 'NotifyNYC Notifications Scrape Candidate', type: 'website', handle: 'notifynyc-notifications-candidate', url: 'https://a858-nycnotify.nyc.gov/notifynyc/notifications', defaultCategory: 'brooklyn', sourceReliability: 'official', allowAutoIngest: false, requiresConfirmation: true, enabled: false, notes: 'TZ scrape candidate only. Official public alerts; keep disabled until parser/rate limits are reviewed.' },
]

async function main() {
  const dryRun = process.argv.includes('--dry-run')

  if (dryRun) {
    const rssCount = sources.filter(source => source.type === 'rss').length
    const scrapeCandidateCount = sources.filter(source => source.notes?.includes('scrape candidate')).length
    console.log(`Dry run: ${sources.length} news sources (${rssCount} RSS, ${scrapeCandidateCount} scrape candidates)`)
    return
  }

  for (const s of sources) {
    const data = {
      label: s.label,
      type: s.type as any,
      handle: s.handle,
      url: s.url,
      defaultCategory: s.defaultCategory,
      sourceReliability: s.sourceReliability as any,
      allowAutoIngest: s.allowAutoIngest ?? false,
      requiresConfirmation: s.requiresConfirmation,
      disallowAds: true,
      enabled: s.enabled ?? true,
      notes: s.notes,
    }
    await prisma.newsSource.upsert({
      where: { type_handle: { type: s.type as any, handle: s.handle } },
      create: data,
      update: data,
    })
  }
  console.log(`Seeded ${sources.length} news sources`)
}

main().finally(() => prisma.$disconnect())
