import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Request Tzedaka Help — Community Charity by SMS',
  description: 'Submit a moderated tzedaka or charity help request for the Jewish community. Approved requests can be found by SMS through Connect2Kehilla.',
  alternates: { canonical: 'https://www.connect2kehilla.com/add-charity' },
  openGraph: {
    title: 'Request Tzedaka Help — Connect2Kehilla',
    description: 'Submit a moderated charity help request for the Jewish community.',
    url: 'https://www.connect2kehilla.com/add-charity',
    type: 'website',
  },
}

export default function AddCharityLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
