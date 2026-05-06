// lib/is-shabbat.ts
// Conservative local NYC Shabbos/Yom Tov send guard.
// No network calls and no runtime dependency loading, so scripts can run safely in Node/tsx.

function nycPart(now: Date, part: Intl.DateTimeFormatPartTypes): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: 'numeric',
    hour12: false,
  }).formatToParts(now)
  return parts.find(p => p.type === part)?.value || ''
}

function nycWeekday(now: Date): string {
  return nycPart(now, 'weekday')
}

function nycHour(now: Date): number {
  return Number(nycPart(now, 'hour') || '0')
}

/**
 * Returns true during a conservative NYC Shabbos window.
 * Fallback window: Friday from 18:00 through Saturday before 22:00.
 * This intentionally errs on the side of not sending.
 */
export function isShabbatNow(now: Date = new Date()): boolean {
  const dow = nycWeekday(now)
  const hour = nycHour(now)
  if (dow === 'Fri' && hour >= 18) return true
  if (dow === 'Sat' && hour < 22) return true
  return false
}
