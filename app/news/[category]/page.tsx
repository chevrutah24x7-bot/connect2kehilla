import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import prisma from '@/lib/db'
import { NEWS_CATEGORY_LABELS, categoryLabel, normalizeNewsCategory, type NewsCategory } from '@/lib/news/areas'

export const dynamic = 'force-dynamic'

const categories = Object.keys(NEWS_CATEGORY_LABELS) as NewsCategory[]

type PageProps = { params: { category: string } }

type NewsListItem = {
  id: string
  category: string
  title: string | null
  summary: string
  sourceLabel: string
  sourceUrl: string | null
  publicAttribution: string | null
  mediaCredit: string | null
  sourcePublishedAt: Date | null
  approvedAt: Date | null
  createdAt: Date
}

function categoryFromParam(param: string): NewsCategory | null {
  return normalizeNewsCategory(decodeURIComponent(param))
}

function formatDate(value: Date | null | undefined) {
  if (!value) return null
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(value)
}

export function generateStaticParams() {
  return categories.map(category => ({ category }))
}

export function generateMetadata({ params }: PageProps): Metadata {
  const category = categoryFromParam(params.category)
  if (!category) return { title: 'News — Connect2Kehilla' }
  const label = categoryLabel(category)
  return {
    title: `${label} News — Connect2Kehilla`,
    description: `Approved ${label} Jewish community news digest.`,
  }
}

function NewsCard({ item }: { item: NewsListItem }) {
  const when = formatDate(item.sourcePublishedAt || item.approvedAt || item.createdAt)
  const attribution = item.publicAttribution || item.sourceLabel
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
        {when ? `Updated ${when}` : 'Approved news'}
      </div>
      {item.title && <h2 className="mb-2 text-xl font-bold text-slate-900">{item.title}</h2>}
      <p className="whitespace-pre-line text-base leading-7 text-slate-700">{item.summary}</p>
      <div className="mt-4 flex flex-wrap gap-3 text-sm text-slate-500">
        {item.sourceUrl ? <a href={item.sourceUrl} className="text-emerald-700 hover:text-emerald-900" rel="noopener noreferrer nofollow" target="_blank">Source: {attribution}</a> : <span>Source: {attribution}</span>}
        {item.mediaCredit && <span>Media: {item.mediaCredit}</span>}
      </div>
    </article>
  )
}

async function getCategoryNews(category: NewsCategory) {
  const now = new Date()
  return prisma.newsItem.findMany({
    where: {
      status: 'approved',
      category,
      expiresAt: { gt: now },
      OR: [{ visibleFrom: null }, { visibleFrom: { lte: now } }],
    },
    orderBy: [{ sourcePublishedAt: 'desc' }, { approvedAt: 'desc' }, { createdAt: 'desc' }],
    take: 50,
    select: {
      id: true,
      category: true,
      title: true,
      summary: true,
      sourceLabel: true,
      sourceUrl: true,
      publicAttribution: true,
      mediaCredit: true,
      sourcePublishedAt: true,
      approvedAt: true,
      createdAt: true,
    },
  })
}

export default async function CategoryNewsPage({ params }: PageProps) {
  const category = categoryFromParam(params.category)
  if (!category) notFound()
  const items = await getCategoryNews(category)
  const label = categoryLabel(category)

  return (
    <main className="min-h-screen bg-slate-50">
      <nav className="border-b border-slate-800 bg-slate-900">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link href="/" className="text-xl font-black text-white">Connect<span className="text-emerald-500">2</span>Kehilla</Link>
          <Link href="/news" className="rounded-lg bg-white/10 px-4 py-2 text-sm font-bold text-white hover:bg-white/20">All News</Link>
        </div>
      </nav>

      <section className="bg-gradient-to-br from-slate-900 via-blue-950 to-emerald-950 px-4 py-10 text-white">
        <div className="mx-auto max-w-6xl">
          <p className="mb-3 text-sm font-bold uppercase tracking-[0.25em] text-emerald-300">Connect2Kehilla News</p>
          <h1 className="text-4xl font-black md:text-5xl">{label}</h1>
          <p className="mt-4 max-w-2xl text-lg text-blue-100">Text <strong>NEWS {category.toUpperCase().replace(/_/g, ' ')}</strong> to (888) 516-3399 for the latest approved SMS digest.</p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-8">
        <div className="mb-8 flex flex-wrap gap-2">
          {categories.map(c => (
            <Link key={c} href={`/news/${c}`} className={`rounded-full border px-4 py-2 text-sm font-semibold ${c === category ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-emerald-200 bg-white text-emerald-800 hover:border-emerald-500 hover:bg-emerald-50'}`}>
              {NEWS_CATEGORY_LABELS[c]}
            </Link>
          ))}
        </div>

        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className="text-2xl font-black text-slate-900">Latest in {label}</h2>
          <span className="text-sm text-slate-500">{items.length} item{items.length === 1 ? '' : 's'}</span>
        </div>

        {items.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {items.map(item => <NewsCard key={item.id} item={item} />)}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-600">
            No approved {label} news is live right now.
          </div>
        )}
      </div>
    </main>
  )
}
