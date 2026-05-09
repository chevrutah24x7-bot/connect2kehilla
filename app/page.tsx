// app/page.tsx
// Landing page for Connect2Kehilla — Kosher Phone SMS Directory
'use client'

import { useEffect, useState } from 'react'
import WhitepaperDownload from '@/components/WhitepaperDownload'

type IconName =
  | 'message'
  | 'search'
  | 'phone'
  | 'briefcase'
  | 'clock'
  | 'store'
  | 'wrench'
  | 'shield'
  | 'chart'
  | 'star'
  | 'mail'
  | 'help'
  | 'dollar'
  | 'users'

function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  const common = {
    className,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }

  const paths: Record<IconName, JSX.Element> = {
    message: <><path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" /><path d="M8 9h8M8 13h5" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
    phone: <><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.5 2.1L8 9.6a16 16 0 0 0 6.4 6.4l1.2-1.2a2 2 0 0 1 2.1-.5c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2z" /></>,
    briefcase: <><path d="M10 6V5a2 2 0 0 1 2-2h0a2 2 0 0 1 2 2v1" /><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M3 12h18" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    store: <><path d="M4 10h16l-1.4-6H5.4L4 10z" /><path d="M5 10v9h14v-9" /><path d="M9 19v-5h6v5" /></>,
    wrench: <><path d="M14.7 6.3a4 4 0 0 0-5 5L3 18l3 3 6.7-6.7a4 4 0 0 0 5-5l-2.4 2.4-3-3 2.4-2.4z" /></>,
    shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-5" /></>,
    chart: <><path d="M4 19V5" /><path d="M4 19h16" /><rect x="7" y="11" width="3" height="5" rx="1" /><rect x="12" y="8" width="3" height="8" rx="1" /><rect x="17" y="5" width="3" height="11" rx="1" /></>,
    star: <><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3z" /></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.7 2.7 0 0 1 5.1 1.3c0 1.8-2.6 2-2.6 3.7" /><path d="M12 17h.01" /></>,
    dollar: <><path d="M12 2v20" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7H14a3.5 3.5 0 0 1 0 7H6" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.9" /><path d="M16 3.1a4 4 0 0 1 0 7.8" /></>,
  }

  return <svg {...common}>{paths[name]}</svg>
}

function PhoneMockup() {
  return (
    <div className="phone-wrap relative mx-auto w-[230px] sm:w-[260px]" aria-label="Kosher phone SMS example showing Connect2Kehilla menu interaction">
      <div className="absolute -inset-6 rounded-[3rem] bg-emerald-400/20 blur-3xl" aria-hidden="true" />
      <div className="relative rounded-[2.25rem] border border-slate-600 bg-slate-950 p-3 shadow-2xl shadow-slate-950/40">
        <div className="rounded-[1.8rem] border border-slate-700 bg-slate-900 p-2">
          <div className="overflow-hidden rounded-[1.35rem] border border-slate-700 bg-black">
            <div className="flex items-center justify-between bg-slate-950 px-3 py-2 text-[10px] font-semibold text-slate-300">
              <span>SMS</span>
              <span className="text-emerald-300">Connect2Kehilla</span>
              <span>100%</span>
            </div>
            <div className="border-y border-emerald-500/30 bg-emerald-700 px-3 py-2 text-center text-xs font-black text-white">
              (888) 516-3399
            </div>
            <div className="space-y-2 bg-[radial-gradient(circle_at_top,_rgba(16,185,129,0.12),_transparent_40%),#030712] p-3 text-[11px] leading-snug text-white">
              <div className="ml-auto max-w-[72%] rounded-2xl rounded-br-sm bg-emerald-500 px-3 py-2 font-bold shadow-lg shadow-emerald-950/30 phone-message-one">
                MENU
              </div>
              <div className="max-w-[90%] rounded-2xl rounded-bl-sm border border-slate-700 bg-slate-800 px-3 py-2 text-slate-100 phone-message-two">
                <p className="mb-1 font-bold text-emerald-200">Connect2Kehilla Menu:</p>
                <p className="whitespace-pre-line font-mono text-[10px] text-slate-200">{`1. Business Search\n2. Store Specials\n3. Minyan Times\n4. Jobs\n5. Zmanim\nReply with number or keyword.`}</p>
              </div>
              <div className="ml-auto max-w-[80%] rounded-2xl rounded-br-sm bg-emerald-500 px-3 py-2 font-bold phone-message-three">
                plumber 11205
              </div>
              <div className="max-w-[88%] rounded-2xl rounded-bl-sm border border-slate-700 bg-slate-800 px-3 py-2 text-slate-200 phone-message-four">
                Found local options. Reply with a number to call or get details.
              </div>
            </div>
          </div>
          <div className="mx-auto my-3 h-2 w-24 rounded-full bg-slate-700" />
          <div className="grid grid-cols-3 gap-2 px-2 pb-2 text-center text-[11px] font-bold text-slate-200">
            {['1','2 ABC','3 DEF','4 GHI','5 JKL','6 MNO','7 PQRS','8 TUV','9 WXYZ','*','0','#'].map((key) => (
              <div key={key} className="rounded-xl border border-slate-700 bg-slate-800 py-2 shadow-inner shadow-black/20">{key}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

const navLinks = [
  { href: '/services', label: 'Our Service' },
  { href: '/research', label: 'Research' },
  { href: '/investors', label: 'Investors' },
  { href: '/faq', label: 'FAQ' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/add-business', label: 'Add Business' },
]

export default function Home() {
  const [counts, setCounts] = useState<{ businesses: number; shuls: number; total: number } | null>(null)
  useEffect(() => {
    fetch('/api/stats/count')
      .then(r => r.json())
      .then(d => setCounts({ businesses: d.businesses || 0, shuls: d.shuls || 0, total: d.total || 0 }))
      .catch(() => {})
  }, [])
  const businessesLabel = counts ? counts.businesses.toLocaleString() : '9,000'
  const totalLabel = counts ? counts.total.toLocaleString() : '9,000'

  return (
    <main id="main-content" className="min-h-screen bg-[var(--c2k-muted)] text-slate-900">
      {/* TOP NAVIGATION */}
      <nav className="sticky top-0 z-50 border-b border-white/10 bg-slate-950/95 backdrop-blur supports-[backdrop-filter]:bg-slate-950/85">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <a href="/" className="min-h-11 rounded-lg pr-2 text-xl font-black tracking-tight text-white focus-visible:outline-emerald-300">
            Connect<span className="text-emerald-400">2</span>Kehilla
          </a>
          <div className="hidden items-center gap-1 lg:flex">
            {navLinks.map(link => (
              <a key={link.href} href={link.href} className="rounded-full px-3 py-2 text-sm font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white">
                {link.label}
              </a>
            ))}
          </div>
          <a href="sms:+18885163399" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-500 px-4 py-2 text-sm font-black text-white shadow-lg shadow-emerald-950/30 transition hover:bg-emerald-400">
            <Icon name="message" className="h-4 w-4" /> Text Us
          </a>
        </div>
        <div className="border-t border-white/10 px-4 py-2 lg:hidden">
          <div className="mx-auto flex max-w-7xl gap-2 overflow-x-auto pb-1 text-sm">
            {navLinks.map(link => (
              <a key={link.href} href={link.href} className="shrink-0 rounded-full border border-white/10 px-3 py-2 font-semibold text-slate-300">
                {link.label}
              </a>
            ))}
          </div>
        </div>
      </nav>

      {/* HERO */}
      <section className="relative overflow-hidden bg-[linear-gradient(135deg,#0f172a_0%,#102a43_48%,#064e3b_100%)]">
        <div className="absolute right-[-8rem] top-[-8rem] h-96 w-96 rounded-full bg-emerald-400/20 blur-3xl" aria-hidden="true" />
        <div className="absolute bottom-[-10rem] left-[-8rem] h-96 w-96 rounded-full bg-amber-300/10 blur-3xl" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.1fr_0.9fr] md:items-center md:py-16 lg:py-20">
          <div className="max-w-2xl text-center md:text-left">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-400/10 px-4 py-2 text-sm font-black uppercase tracking-[0.18em] text-emerald-200">
              <Icon name="shield" className="h-4 w-4" /> Kosher phone compatible
            </div>
            <h1 className="text-4xl font-black leading-[1.02] tracking-tight text-white sm:text-5xl lg:text-7xl">
              The kehilla directory that works without internet.
            </h1>
            <p className="mt-5 text-lg leading-8 text-slate-200 sm:text-xl">
              Search {businessesLabel}+ businesses, store specials, minyan times, jobs, and zmanim by simple SMS — no app, browser, or smartphone needed.
            </p>
            <div className="mt-7 flex flex-col items-center gap-3 sm:flex-row md:items-start">
              <a href="sms:+18885163399" aria-label="Send SMS to Connect2Kehilla at (888) 516-3399" className="pulse-btn inline-flex min-h-14 w-full items-center justify-center rounded-2xl bg-emerald-500 px-7 py-4 text-lg font-black text-white shadow-xl shadow-emerald-950/30 transition hover:bg-emerald-400 sm:w-auto">
                Text (888) 516-3399
              </a>
              <a href="tel:+18885163399" className="inline-flex min-h-14 w-full items-center justify-center rounded-2xl border border-white/20 bg-white/10 px-7 py-4 text-lg font-black text-white transition hover:bg-white/15 sm:w-auto">
                Call the number
              </a>
            </div>
            <p className="mt-4 text-sm font-semibold text-slate-300">English • עברית • אידיש</p>
          </div>
          <div className="flex justify-center md:justify-end">
            <PhoneMockup />
          </div>
        </div>
      </section>

      {/* QUICK LINKS */}
      <section className="border-b border-slate-200 bg-white px-4 py-8 sm:px-6">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-3 md:grid-cols-5">
          {[
            { href: '/faq', icon: 'help' as IconName, title: 'FAQ', desc: 'How to use' },
            { href: '/pricing', icon: 'dollar' as IconName, title: 'Pricing', desc: '5 plans' },
            { href: '/jobs', icon: 'briefcase' as IconName, title: 'Jobs Board', desc: 'Hire & work' },
            { href: '/add-business', icon: 'store' as IconName, title: 'Add Business', desc: 'Store/office' },
            { href: '/add-service', icon: 'wrench' as IconName, title: 'Add Service', desc: 'Individual' },
          ].map(item => (
            <a key={item.href} href={item.href} className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-lg">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white">
                <Icon name={item.icon} />
              </div>
              <div className="font-black text-slate-900">{item.title}</div>
              <div className="mt-1 text-sm text-slate-500">{item.desc}</div>
            </a>
          ))}
        </div>
      </section>

      {/* RABBINICAL APPROVAL */}
      <section className="px-4 py-14 sm:px-6" aria-labelledby="rabbinical-approval-heading">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'Organization',
              '@id': 'https://www.connect2kehilla.com/#organization',
              award: 'Recognized by the Beis Din of Crown Heights as a valuable and appropriate service for the community',
              hasCredential: {
                '@type': 'EducationalOccupationalCredential',
                credentialCategory: 'Rabbinical Approval',
                name: 'Recognition by the Beis Din of Crown Heights',
                description:
                  'Connect2Kehilla is recognized by the Beis Din of Crown Heights as a valuable and appropriate service for the Jewish community, maintaining the highest standards of technology use as outlined by our Rabbonim.',
                recognizedBy: {
                  '@type': 'Organization',
                  name: 'Beis Din of Crown Heights',
                  alternateName: ['Beth Din of Crown Heights', 'Vaad Hakashrus of Crown Heights'],
                  areaServed: { '@type': 'Place', name: 'Crown Heights, Brooklyn' },
                },
              },
            }),
          }}
        />
        <div className="mx-auto max-w-5xl overflow-hidden rounded-[2rem] border border-amber-200 bg-white shadow-xl shadow-amber-950/5">
          <div className="grid gap-0 md:grid-cols-[0.9fr_1.4fr]">
            <div className="bg-[linear-gradient(135deg,#92400e,#b7791f)] p-8 text-white">
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15">
                <Icon name="shield" className="h-7 w-7" />
              </div>
              <p className="text-sm font-black uppercase tracking-[0.22em] text-amber-100">Community trust</p>
              <h2 id="rabbinical-approval-heading" className="mt-3 text-3xl font-black tracking-tight">Rabbinical Approval</h2>
            </div>
            <div className="p-7 md:p-10">
              <p className="text-lg font-semibold leading-8 text-slate-800 md:text-xl">
                Connect2Kehilla is proud to be recognized by the <strong className="text-amber-900">Beis Din of Crown Heights</strong> as a valuable and appropriate service for the community.
              </p>
              <p className="mt-4 text-base leading-7 text-slate-600 md:text-lg">
                We maintain the highest standards of technology use as outlined by our Rabbonim.
              </p>
              <p className="mt-6 text-sm italic text-slate-500">Official signed certificate to be displayed here once received.</p>
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="bg-white px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-black uppercase tracking-[0.2em] text-emerald-700">Simple SMS flow</p>
            <h2 className="mt-3 text-3xl font-black tracking-tight text-slate-950 md:text-5xl">How It Works</h2>
            <p className="mt-4 text-lg text-slate-600">No menus to learn. Text what you need and get a useful answer back.</p>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              { icon: 'message' as IconName, title: '1. Text what you need', desc: 'Send MENU, plumber 11205, specials, mincha, jobs, or any keyword.' },
              { icon: 'search' as IconName, title: '2. Get matching results', desc: 'Connect2Kehilla replies with relevant businesses, times, deals, or options.' },
              { icon: 'phone' as IconName, title: '3. Call or connect directly', desc: 'Use the reply to call, choose an option, or keep searching by SMS.' },
            ].map(step => (
              <div key={step.title} className="rounded-3xl border border-slate-200 bg-slate-50 p-6">
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-white"><Icon name={step.icon} /></div>
                <h3 className="text-xl font-black text-slate-950">{step.title}</h3>
                <p className="mt-3 leading-7 text-slate-600">{step.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: 'wrench' as IconName, cmd: 'plumber 11205', result: 'Find plumbers in Williamsburg' },
              { icon: 'store' as IconName, cmd: 'specials williamsburg', result: 'Grocery store deals & prices' },
              { icon: 'clock' as IconName, cmd: 'mincha 11225', result: 'Minyan times near you' },
              { icon: 'search' as IconName, cmd: 'rent a car', result: 'Car rental options instantly' },
            ].map(ex => (
              <div key={ex.cmd} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><Icon name={ex.icon} /></div>
                <div className="rounded-xl bg-slate-950 px-3 py-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">TXT</p>
                  <p className="mt-1 font-mono text-sm font-bold text-white">&quot;{ex.cmd}&quot;</p>
                </div>
                <p className="mt-4 text-sm leading-6 text-slate-600">{ex.result}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* STATS BAR */}
      <section className="bg-[linear-gradient(135deg,#102a43,#0f172a)] px-4 py-10 sm:px-6">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-4 text-center md:grid-cols-4">
          {[
            { val: `${totalLabel}+`, lbl: 'Businesses Listed' },
            { val: 'Store', lbl: 'Store Specials' },
            { val: 'Minyan', lbl: 'Minyan Times' },
            { val: 'SMS', lbl: 'Works on Any Kosher Phone' },
          ].map(s => (
            <div key={s.lbl} className="rounded-2xl border border-white/10 bg-white/5 p-5">
              <p className="text-2xl font-black text-amber-300 md:text-3xl">{s.val}</p>
              <p className="mt-2 text-sm font-semibold text-blue-100">{s.lbl}</p>
            </div>
          ))}
        </div>
      </section>

      {/* A2P COMPLIANCE + CTA */}
      <section className="bg-white px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <div className="rounded-[2rem] border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-6 shadow-xl shadow-emerald-950/5 md:p-8">
            <p className="mb-4 text-lg text-slate-600">Find local businesses instantly — just send a text!</p>
            <div className="mb-6 rounded-3xl bg-[linear-gradient(135deg,#059669,#047857)] p-6">
              <p className="mb-1 text-xs font-black uppercase tracking-widest text-emerald-100">Text us at:</p>
              <a href="sms:+18885163399" aria-label="Send SMS to Connect2Kehilla at (888) 516-3399" className="block text-3xl font-black text-white transition hover:text-emerald-100 md:text-5xl">
                (888) 516-3399
              </a>
            </div>
            <div className="mx-auto mb-6 max-w-sm rounded-2xl bg-slate-950 p-4 text-left">
              <p className="mb-1 font-mono text-xs text-emerald-300">Example message:</p>
              <p className="font-mono text-lg font-bold text-white">&quot;plumber 11211&quot;</p>
              <p className="mt-1 text-sm text-emerald-200/80">→ Get plumbers near Williamsburg</p>
            </div>
            <div className="mt-4 border-t border-slate-200 pt-4">
              <p className="mb-2 text-sm text-slate-600"><strong>By texting this number, you consent to receive SMS replies</strong> with business contact information.</p>
              <p className="mb-2 text-sm text-slate-500">Msg &amp; Data rates may apply. Message frequency varies.</p>
              <p className="mb-3 text-sm text-slate-500">Reply <span className="font-bold text-slate-700">STOP</span> to opt out. Reply <span className="font-bold text-slate-700">HELP</span> for assistance.</p>
              <p className="text-xs text-slate-400"><a href="/privacy" className="underline hover:text-slate-600">Privacy Policy</a> • <a href="/terms" className="underline hover:text-slate-600">Terms of Service</a></p>
            </div>
          </div>
        </div>
      </section>

      {/* WHITE PAPER DOWNLOAD */}
      <WhitepaperDownload variant="banner" source="homepage" />

      {/* USER REVIEWS */}
      <section className="bg-gradient-to-br from-amber-50 via-white to-emerald-50 px-4 py-16 sm:px-6" aria-labelledby="reviews-heading">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'LocalBusiness',
              '@id': 'https://www.connect2kehilla.com/#business',
              name: 'Connect2Kehilla SMS Directory',
              image: 'https://www.connect2kehilla.com/opengraph-image',
              telephone: '+1-888-516-3399',
              priceRange: 'Free',
              address: {
                '@type': 'PostalAddress',
                addressLocality: 'Brooklyn',
                addressRegion: 'NY',
                addressCountry: 'US',
              },
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: '5',
                bestRating: '5',
                worstRating: '5',
                ratingCount: '4',
                reviewCount: '4',
              },
              review: [
                { '@type': 'Review', author: { '@type': 'Person', name: 'Luzy S.' }, reviewRating: { '@type': 'Rating', ratingValue: '5', bestRating: '5' }, reviewBody: "Keeping track of the latest specials and discounts at local stores has become much easier with this service. I used to rely on paper flyers that weren't always around, but now all the info comes straight to my phone via SMS. It's a real baleboosteh's dream for saving time and money." },
                { '@type': 'Review', author: { '@type': 'Person', name: 'Duvid G.' }, reviewRating: { '@type': 'Rating', ratingValue: '5', bestRating: '5' }, reviewBody: "Finding a specific business or service within the kehilla has become significantly simpler. Whether I'm looking for a job or a gmach, everything is available through a single request. The database is impressive; I'd just love to see more user reviews integrated so we can share our experiences with different local vendors." },
                { '@type': 'Review', author: { '@type': 'Person', name: 'Yoel H.' }, reviewRating: { '@type': 'Rating', ratingValue: '5', bestRating: '5' }, reviewBody: "This is an essential tool for anyone who travels. When you're in an unfamiliar area, you can easily find a kosher restaurant or a cafe with the specific hechsher you trust. It gives you peace of mind knowing you can find a place to eat that meets your standards, no matter where you are." },
                { '@type': 'Review', author: { '@type': 'Person', name: 'Ari K.' }, reviewRating: { '@type': 'Rating', ratingValue: '5', bestRating: '5' }, reviewBody: "The ability to verify the active kashrus status of a product or establishment via a simple SMS is nothing short of incredible! For a kosher phone user with no internet access, having this information available mamesh on the spot is a game-changer." },
              ],
            }),
          }}
        />
        <div className="mx-auto max-w-6xl">
          <div className="mb-10 text-center">
            <p className="mb-2 text-sm font-black uppercase tracking-[0.2em] text-emerald-700">What users say</p>
            <h2 id="reviews-heading" className="mb-3 text-3xl font-black tracking-tight text-slate-950 md:text-5xl">Trusted by the Kehilla</h2>
            <div className="text-2xl text-amber-500" aria-label="5 out of 5 stars">★★★★★</div>
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            {[
              { name: 'Luzy S.', initials: 'LS', quote: "Keeping track of the latest specials and discounts at local stores has become much easier with this service. I used to rely on paper flyers that weren't always around, but now all the info comes straight to my phone via SMS. It's a real baleboosteh's dream for saving time and money." },
              { name: 'Duvid G.', initials: 'DG', quote: "Finding a specific business or service within the kehilla has become significantly simpler. Whether I'm looking for a job or a gmach, everything is available through a single request. The database is impressive; I'd just love to see more user reviews integrated so we can share our experiences with different local vendors." },
              { name: 'Yoel H.', initials: 'YH', quote: "This is an essential tool for anyone who travels. When you're in an unfamiliar area, you can easily find a kosher restaurant or a cafe with the specific hechsher you trust. It gives you peace of mind knowing you can find a place to eat that meets your standards, no matter where you are." },
              { name: 'Ari K.', initials: 'AK', quote: "The ability to verify the active kashrus status of a product or establishment via a simple SMS is nothing short of incredible! For a kosher phone user with no internet access, having this information available mamesh on the spot is a game-changer." },
            ].map(r => (
              <figure key={r.name} className="flex flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition hover:shadow-lg">
                <div className="mb-4 flex items-center gap-2 text-amber-500"><span aria-label="5 out of 5 stars">★★★★★</span></div>
                <blockquote className="flex-grow text-base leading-7 text-slate-700">“{r.quote}”</blockquote>
                <figcaption className="mt-6 flex items-center gap-3 border-t border-slate-100 pt-4">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-700 text-sm font-black text-white">{r.initials}</div>
                  <div><p className="font-black text-slate-950">{r.name}</p><p className="text-xs text-slate-500">Verified user</p></div>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* FOR BUSINESSES */}
      <section className="bg-[linear-gradient(135deg,#0f172a,#102a43)] px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-5xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-400/10 px-4 py-2 text-sm font-black uppercase tracking-[0.16em] text-emerald-200">
            <Icon name="briefcase" className="h-4 w-4" /> For business owners
          </div>
          <h2 className="text-3xl font-black tracking-tight text-white md:text-5xl">Reach Customers Who <span className="text-amber-300">CAN&apos;T</span> Google You</h2>
          <p className="mx-auto mt-4 max-w-2xl text-lg leading-8 text-blue-100">Thousands of kosher phone users search for services every day. Make sure they find YOUR business.</p>
          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {[
              { icon: 'message' as IconName, title: 'SMS Results', desc: 'Customers text a keyword — your business shows up' },
              { icon: 'star' as IconName, title: 'Premium Listing', desc: 'Always appear FIRST above free listings' },
              { icon: 'chart' as IconName, title: 'Lead Tracking', desc: 'See how many customers found you' },
            ].map(b => (
              <div key={b.title} className="rounded-3xl border border-white/10 bg-white/10 p-6 text-left backdrop-blur">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-emerald-200"><Icon name={b.icon} /></div>
                <h3 className="text-xl font-black text-white">{b.title}</h3>
                <p className="mt-2 leading-7 text-blue-100">{b.desc}</p>
              </div>
            ))}
          </div>
          <div className="mt-9 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <a href="tel:+18885163399" className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-8 py-4 text-lg font-black text-white transition hover:bg-emerald-400 sm:w-auto"><Icon name="phone" /> Call (888) 516-3399</a>
            <a href="mailto:list@connect2kehilla.com" className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-8 py-4 text-lg font-black text-white transition hover:bg-white/15 sm:w-auto"><Icon name="mail" /> list@connect2kehilla.com</a>
          </div>
          <p className="mt-4 text-sm font-bold text-emerald-300">Free Basic Listing • Premium Plans Available</p>
        </div>
      </section>

      {/* TAGLINE */}
      <section className="bg-[linear-gradient(135deg,#059669,#047857)] px-4 py-9 text-center sm:px-6">
        <p className="text-3xl font-black tracking-wide text-white md:text-4xl">Text. Find. Connect.</p>
        <p className="mt-2 text-emerald-100">Works on any kosher phone — no internet required</p>
      </section>

      {/* FOOTER */}
      <footer className="bg-slate-950 px-4 py-8 text-center text-sm text-slate-400 sm:px-6">
        <p className="mb-2 font-semibold text-white">Connect2Kehilla — Kosher Phone SMS Directory</p>
        <p className="mb-1">Phone: <a href="tel:+18885163399" className="underline hover:text-white">(888) 516-3399</a></p>
        <p className="mb-4"><a href="mailto:info@connect2kehilla.com" className="underline hover:text-white">info@connect2kehilla.com</a></p>
        <p className="text-slate-500">© 2026 Connect2Kehilla. All rights reserved.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-3 text-sm">
          <a href="/services" className="underline hover:text-white">Services</a><span>•</span>
          <a href="/research" className="underline hover:text-white">Research</a><span>•</span>
          <a href="/investors" className="underline hover:text-white">Investors</a><span>•</span>
          <a href="/faq" className="underline hover:text-white">FAQ</a><span>•</span>
          <a href="/pricing" className="underline hover:text-white">Pricing</a><span>•</span>
          <a href="/jobs" className="underline hover:text-white">Jobs</a><span>•</span>
          <a href="/add-business" className="underline hover:text-white">Add Business</a><span>•</span>
          <a href="/add-service" className="underline hover:text-white">Add Service</a><span>•</span>
          <a href="/privacy" className="underline hover:text-white">Privacy</a><span>•</span>
          <a href="/terms" className="underline hover:text-white">Terms</a>
        </div>
        <p className="mt-4 text-slate-500">SMS: (888) 516-3399 • Reply STOP to unsubscribe • Reply HELP for support</p>
      </footer>
    </main>
  )
}
