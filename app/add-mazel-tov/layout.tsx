import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Share a Mazel Tov — Community Simcha SMS Announcements',
  description: 'Submit a moderated Mazel Tov or simcha announcement to Connect2Kehilla. Approved announcements can be sent to community SMS subscribers.',
  alternates: { canonical: 'https://www.connect2kehilla.com/add-mazel-tov' },
  openGraph: {
    title: 'Share a Mazel Tov — Connect2Kehilla',
    description: 'Submit a moderated simcha announcement for community SMS subscribers.',
    url: 'https://www.connect2kehilla.com/add-mazel-tov',
    type: 'website',
  },
}

export default function AddMazelTovLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
