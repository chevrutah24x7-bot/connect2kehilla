import { existsSync, readFileSync } from 'fs'

export const DEFAULT_GROUP_RULES_PATH = '/Users/connect2kehilla/.openclaw/workspace/projects/connect2kehilla/whatsapp-group-rules-2026-05-06.json'

export type ClassifiedGroupRule = {
  name: string
  category?: string
  destination?: string
  locationDefault?: string
  state?: string
  expiry?: string
  rejectSpam?: boolean
  rejectAds?: boolean
  localOnly?: boolean
  subscriptionRequired?: boolean
  visionRequired?: boolean
  [key: string]: unknown
}

export type ClassifiedRulesFile = {
  version?: string
  global?: Record<string, unknown>
  groups?: ClassifiedGroupRule[]
}

export function loadClassifiedGroupRules(path = process.env.CLASSIFIED_GROUP_RULES_PATH || DEFAULT_GROUP_RULES_PATH): ClassifiedRulesFile {
  if (!existsSync(path)) return { groups: [] }
  return JSON.parse(readFileSync(path, 'utf8')) as ClassifiedRulesFile
}

export function findClassifiedGroupRule(groupName: string | null | undefined, rules = loadClassifiedGroupRules()): ClassifiedGroupRule | null {
  const normalized = (groupName || '').toLowerCase().trim()
  if (!normalized) return null
  return rules.groups?.find(rule => rule.name.toLowerCase().trim() === normalized) || null
}

export function isRejectedByGlobalRules(text: string, rules = loadClassifiedGroupRules()): boolean {
  const haystack = text.toLowerCase()
  const rejectAlways = Array.isArray(rules.global?.rejectAlways) ? rules.global.rejectAlways : []
  return rejectAlways.some(term => typeof term === 'string' && haystack.includes(term.replace(/_/g, ' ')))
}
