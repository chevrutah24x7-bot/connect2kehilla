import { createHash } from 'crypto'

export function normalizeClassifiedText(input: string | null | undefined): string {
  return (input || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[^\p{L}\p{N}@$+.#\s-]/gu, ' ')
    .replace(/\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/g, ' PHONE ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex')
}

export function classifiedFingerprint(parts: {
  text: string
  category?: string | null
  sourceGroupName?: string | null
  phone?: string | null
}): string {
  const normalized = normalizeClassifiedText(parts.text)
  const category = (parts.category || '').toLowerCase().trim()
  const group = (parts.sourceGroupName || '').toLowerCase().trim()
  const phone = (parts.phone || '').replace(/\D/g, '')
  return sha256([category, group, phone, normalized].join('|'))
}

export function mediaFingerprint(parts: {
  sourceUrl?: string | null
  localPath?: string | null
  caption?: string | null
  fileHash?: string | null
}): string {
  return sha256([
    parts.fileHash || '',
    parts.sourceUrl || '',
    parts.localPath || '',
    normalizeClassifiedText(parts.caption || ''),
  ].join('|'))
}
