import type { PrismaClient } from '@prisma/client'

export function mazelTovDuplicateKey(text: string): string {
  return text
    .split('\n')
    .filter(line => !/^\s*(Source|Event):/i.test(line))
    .filter(line => !/L[’'`]\s*Chaim|Lchaim|Shalom Zachor/i.test(line))
    .join(' ')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&nbsp;/g, ' ')
    .replace(/\b(ben|bas|reb|r|rabbi|mrs|mr)\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export async function findMazelTovDuplicate(
  prisma: PrismaClient,
  duplicateKey: string,
  sourceUrl: string,
) {
  const rows = await prisma.announcement.findMany({
    where: {
      approvalStatus: 'APPROVED',
      OR: [
        { submittedByName: 'COLlive' },
        { submittedByName: 'ChabadInfo' },
        { rejectionReason: { contains: '"source":"collive"' } },
        { rejectionReason: { contains: '"source":"chabadinfo"' } },
      ],
    },
    orderBy: { sentAt: 'asc' },
    take: 200,
  })

  return rows.find(row => {
    if (row.rejectionReason?.includes(sourceUrl)) return false
    try {
      const meta = row.rejectionReason ? JSON.parse(row.rejectionReason) : null
      if (meta?.duplicateKey && meta.duplicateKey === duplicateKey) return true
      if (meta?.sourceUrl === sourceUrl) return false
    } catch {}
    return mazelTovDuplicateKey(row.text) === duplicateKey
  }) || null
}
