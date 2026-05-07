import 'dotenv/config'
import { readFileSync } from 'fs'
import { basename } from 'path'
import { PrismaClient } from '@prisma/client'
import { classifiedFingerprint } from '@/lib/classifieds/dedupe'
import { findClassifiedGroupRule, isRejectedByGlobalRules, loadClassifiedGroupRules } from '@/lib/classifieds/group-rules'

const prisma = new PrismaClient()
const db = prisma as any

type DraftMedia = {
  type?: string
  sourceUrl?: string
  localPath?: string
  fileHash?: string
  caption?: string
  width?: number
  height?: number
  sizeBytes?: number
}

type Draft = {
  id?: string
  sourceExternalId?: string
  sourceGroupName?: string
  groupName?: string
  group?: string
  category?: string
  title?: string
  text?: string
  originalText?: string
  publicText?: string
  contactPhone?: string
  phone?: string
  contactEmail?: string
  email?: string
  contactName?: string
  price?: string
  area?: string
  location?: string
  zipCode?: string
  state?: string
  language?: string
  sourceMessageAt?: string
  expiresAt?: string
  media?: DraftMedia[]
  mediaItems?: DraftMedia[]
  moderationFlags?: string[]
}

function usage(): never {
  console.error('Usage: npm run import:classified-drafts -- /path/to/review-drafts.json [--dry-run]')
  process.exit(1)
}

function parseInput(path: string): Draft[] {
  const json = JSON.parse(readFileSync(path, 'utf8'))
  const items = Array.isArray(json) ? json : (json.items || json.drafts || json.classifieds)
  if (!Array.isArray(items)) throw new Error('Input JSON must be an array or contain items/drafts/classifieds array')
  return items as Draft[]
}

function asDate(value: string | undefined): Date | undefined {
  if (!value) return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date
}

function extractPhone(text: string): string | null {
  const candidates = text.match(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g) || []
  const phone = candidates
    .map(candidate => candidate.replace(/\D/g, ''))
    .map(digits => digits.length === 10 ? `1${digits}` : digits)
    .find(digits => digits.length === 11 && digits.startsWith('1'))
  return phone || null
}

function extractEmail(text: string): string | null {
  return text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0]?.toLowerCase() || null
}

async function main() {
  const inputPath = process.argv.find(arg => arg.endsWith('.json'))
  const dryRun = process.argv.includes('--dry-run')
  if (!inputPath) usage()

  const rules = loadClassifiedGroupRules()
  const drafts = parseInput(inputPath)
  let created = 0
  let duplicates = 0
  let rejected = 0

  for (const draft of drafts) {
    const sourceGroupName = draft.sourceGroupName || draft.groupName || draft.group || 'manual-import'
    const rule = findClassifiedGroupRule(sourceGroupName, rules)
    const originalText = (draft.originalText || draft.text || '').trim()
    if (!originalText) continue

    const category = draft.category || rule?.category || 'misc'
    const contactText = `${draft.publicText || ''}\n${originalText}`
    const contactPhone = draft.contactPhone || draft.phone || extractPhone(contactText)
    const contactEmail = draft.contactEmail || draft.email || extractEmail(contactText)
    const fingerprint = classifiedFingerprint({ text: originalText, category, sourceGroupName, phone: contactPhone || contactEmail })
    const moderationFlags = [...(draft.moderationFlags || [])]
    const globallyRejected = isRejectedByGlobalRules(originalText, rules)
    const missingContact = !contactPhone && !contactEmail
    const unclear = originalText.replace(/\s+/g, ' ').trim().length < 25 && missingContact
    if (globallyRejected) moderationFlags.push('global_reject_keyword')
    if (missingContact) moderationFlags.push('auto_reject_missing_contact')
    if (unclear) moderationFlags.push('auto_reject_unclear')

    if (dryRun) {
      let existing = null
      try {
        existing = await db.classifiedItem.findUnique({ where: { contentFingerprint: fingerprint } })
      } catch (error: any) {
        if (error?.code !== 'P2021') throw error
        // Dry-run should still validate files before the classifieds tables are migrated.
      }
      if (existing) duplicates += 1
      else if (globallyRejected || missingContact || unclear) rejected += 1
      else created += 1
      continue
    }

    const sourceGroup = await db.classifiedSourceGroup.upsert({
      where: { name: sourceGroupName },
      create: {
        name: sourceGroupName,
        category: rule?.category || category,
        locationDefault: rule?.locationDefault,
        state: rule?.state,
        rules: rule || undefined,
      },
      update: {
        category: rule?.category || category,
        locationDefault: rule?.locationDefault,
        state: rule?.state,
        rules: rule || undefined,
      },
    })

    const existing = await db.classifiedItem.findUnique({ where: { contentFingerprint: fingerprint } })
    if (existing) {
      duplicates += 1
      await db.classifiedEvent.create({
        data: {
          classifiedItemId: existing.id,
          type: 'duplicate_seen',
          note: `Duplicate in ${basename(inputPath)}`,
          payload: draft,
        },
      })
      continue
    }

    const item = await db.classifiedItem.create({
      data: {
        sourceGroupId: sourceGroup.id,
        sourceGroupName,
        sourceExternalId: draft.sourceExternalId || draft.id,
        sourceMessageAt: asDate(draft.sourceMessageAt),
        importedFrom: basename(inputPath),
        category,
        title: draft.title,
        originalText,
        publicText: draft.publicText || originalText,
        contactPhone,
        contactEmail,
        contactName: draft.contactName,
        price: draft.price,
        area: draft.area || draft.location || rule?.locationDefault,
        zipCode: draft.zipCode,
        state: draft.state || rule?.state,
        language: draft.language,
        contentFingerprint: fingerprint,
        status: globallyRejected || missingContact || unclear ? 'rejected' : 'approved',
        reviewMode: false,
        moderationFlags,
        rejectionReason: globallyRejected
          ? 'Rejected by global classified group rules'
          : missingContact
            ? 'Rejected: missing phone or email'
            : unclear
              ? 'Rejected as unclear/insufficient details'
              : undefined,
        expiresAt: asDate(draft.expiresAt),
        rawPayload: draft,
        media: {
          create: (draft.media || draft.mediaItems || []).map(media => ({
            type: media.type || 'image',
            sourceUrl: media.sourceUrl,
            localPath: media.localPath,
            fileHash: media.fileHash,
            caption: media.caption,
            width: media.width,
            height: media.height,
            sizeBytes: media.sizeBytes,
            approvedForCrownHeightsGroups: false,
            blockedForConnect2Kehilla: true,
          })),
        },
        destinations: {
          create: [
            { kind: 'connect2kehilla', status: globallyRejected || missingContact || unclear ? 'skipped' : 'approved', mediaPolicy: 'text_only', destinationKey: 'sms' },
            { kind: 'crown_heights_groups', status: globallyRejected || missingContact || unclear ? 'skipped' : 'approved', mediaPolicy: 'media_after_review', destinationKey: 'whatsapp' },
          ],
        },
        events: {
          create: { type: 'imported_review_draft', note: `Imported from ${basename(inputPath)}`, payload: { rulesVersion: rules.version } },
        },
      },
    })
    if (item.status === 'rejected') rejected += 1
    else created += 1
  }

  console.log(`${dryRun ? 'Dry run' : 'Imported'} ${drafts.length} draft(s): created=${created}, duplicates=${duplicates}, rejected=${rejected}`)
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
