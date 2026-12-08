/**
 * Utilitários puros para Hipóteses de Pesquisa na Análise de Conteúdo de Bardin
 * (formulação na Pré-Análise, acompanhamento na Exploração e inferência no Tratamento dos Resultados).
 * Sem dependências de DOM — testável diretamente via `node --test`.
 */

export const HYPOTHESIS_STATUSES = [
  {
    id: 'formulacao',
    label: 'Em formulação (Pré-análise)',
    shortLabel: 'Formulação',
    badgeBg: '#e0f2fe',
    badgeColor: '#0369a1'
  },
  {
    id: 'em_analise',
    label: 'Em verificação nos dados',
    shortLabel: 'Em verificação',
    badgeBg: '#fef3c7',
    badgeColor: '#92400e'
  },
  {
    id: 'corroborada',
    label: 'Confirmada / Corroborada',
    shortLabel: 'Corroborada',
    badgeBg: '#dcfce7',
    badgeColor: '#166534'
  },
  {
    id: 'parcial',
    label: 'Parcialmente corroborada',
    shortLabel: 'Parcial',
    badgeBg: '#e0e7ff',
    badgeColor: '#3730a3'
  },
  {
    id: 'refutada',
    label: 'Infirmada / Reformulada',
    shortLabel: 'Infirmada',
    badgeBg: '#fee2e2',
    badgeColor: '#b91c1c'
  }
]

const STATUS_MAP = new Map(HYPOTHESIS_STATUSES.map((s) => [s.id, s]))

/**
 * Retorna metadados visuais e metodológicos de um status de hipótese.
 */
export function getHypothesisStatusMeta(status) {
  const key = String(status || '').trim().toLowerCase()
  return STATUS_MAP.get(key) || HYPOTHESIS_STATUSES[0]
}

/**
 * Converte HTML rico de uma hipótese para texto simples normalizado
 * (para buscas, resumos, pré-visualizações e validação de conteúdo).
 */
export function stripHtmlToText(rawHtml = '') {
  if (!rawHtml || typeof rawHtml !== 'string') return ''
  return rawHtml
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<(?:\/?(?:p|div|li|tr|td|th|ul|ol|table|thead|tbody|tfoot|blockquote|h[1-6])|br)\b[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Normaliza um registro de hipótese garantindo campos canônicos.
 */
export function normalizeHypothesis(raw, index = 0) {
  const h = raw && typeof raw === 'object' ? raw : {}
  const nowIso = new Date().toISOString()
  const rawStatus = String(h.status || 'formulacao').trim().toLowerCase()
  const status = STATUS_MAP.has(rawStatus) ? rawStatus : 'formulacao'
  const createdAt =
    typeof h.createdAt === 'string' && h.createdAt
      ? h.createdAt
      : typeof h.createdDate === 'string' && h.createdDate
        ? `${h.createdDate}T00:00:00.000Z`
        : nowIso
  const updatedAt = typeof h.updatedAt === 'string' && h.updatedAt ? h.updatedAt : createdAt

  const seenCodes = new Set()
  const linkedCodeIds = []
  for (const cid of Array.isArray(h.linkedCodeIds) ? h.linkedCodeIds : []) {
    const clean = String(cid || '').trim()
    if (!clean || seenCodes.has(clean)) continue
    seenCodes.add(clean)
    linkedCodeIds.push(clean)
  }

  const normAuthor = (a) => {
    if (!a || typeof a !== 'object') return null
    const name = String(a.name || '').trim()
    const email = String(a.email || '').trim().toLowerCase()
    const role = String(a.role || '').trim()
    if (!name && !email) return null
    return { name: name || email, email, role: role || 'owner' }
  }
  const createdBy = normAuthor(h.createdBy)
  const updatedBy = normAuthor(h.updatedBy) || createdBy

  return {
    id: String(h.id || `hyp-${index + 1}`),
    code: String(h.code || `H${index + 1}`).trim() || `H${index + 1}`,
    title: String(h.title || '').trim() || `Hipótese ${index + 1}`,
    contentHtml: String(h.contentHtml ?? h.content ?? '').trim(),
    status,
    projectId: String(h.projectId || '').trim(),
    linkedCodeIds,
    ...(createdBy ? { createdBy } : {}),
    ...(updatedBy ? { updatedBy } : {}),
    createdAt,
    updatedAt
  }
}

/**
 * Normaliza marcadores de exclusão (tombstones) de hipóteses para sincronização entre dispositivos.
 */
export function normalizeDeletedHypothesisMarks(marks = []) {
  const byId = new Map()
  for (const raw of Array.isArray(marks) ? marks : []) {
    const id = String(raw?.id || '').trim()
    const deletedAt = typeof raw?.deletedAt === 'string' ? raw.deletedAt : ''
    if (!id || !deletedAt) continue
    const prev = byId.get(id)
    if (!prev || deletedAt > prev.deletedAt) {
      byId.set(id, { id, deletedAt })
    }
  }
  return Array.from(byId.values())
}

/**
 * Filtra hipóteses por escopo de projeto, status metodológico e termo de busca.
 */
export function filterHypotheses({
  hypotheses = [],
  activeProjectId = '',
  scope = 'project',
  status = 'all',
  query = '',
  codes = []
} = {}) {
  const q = String(query || '').trim().toLowerCase()
  const statusFilter = String(status || 'all').trim().toLowerCase()
  const codeNameMap = new Map(
    (Array.isArray(codes) ? codes : []).map((c) => [String(c?.id || ''), String(c?.name || '').toLowerCase()])
  )

  return (Array.isArray(hypotheses) ? hypotheses : []).filter((raw, idx) => {
    if (!raw) return false
    const item = normalizeHypothesis(raw, idx)

    if (scope === 'project' && activeProjectId) {
      if (item.projectId && item.projectId !== activeProjectId) return false
    }

    if (statusFilter !== 'all' && item.status !== statusFilter) {
      return false
    }

    if (!q) return true

    const statusLabel = getHypothesisStatusMeta(item.status).label.toLowerCase()
    const plainBody = stripHtmlToText(item.contentHtml).toLowerCase()
    const linkedNames = item.linkedCodeIds.map((id) => codeNameMap.get(id) || '').join(' ')

    return (
      item.title.toLowerCase().includes(q) ||
      item.code.toLowerCase().includes(q) ||
      statusLabel.includes(q) ||
      plainBody.includes(q) ||
      linkedNames.includes(q)
    )
  })
}

/**
 * Mescla hipóteses locais e remotas por `id` mantendo a edição mais recente (`updatedAt`)
 * e respeitando exclusões registradas (`deletedHypotheses` tombstones).
 */
export function mergeRemoteHypotheses(
  localHypotheses = [],
  remoteHypotheses = [],
  remoteDeletedMarks = [],
  localDeletedMarks = []
) {
  const deletedList = normalizeDeletedHypothesisMarks([
    ...(Array.isArray(localDeletedMarks) ? localDeletedMarks : []),
    ...(Array.isArray(remoteDeletedMarks) ? remoteDeletedMarks : [])
  ])
  const deletedMap = new Map(deletedList.map((m) => [m.id, m.deletedAt]))

  const byId = new Map()
  const order = []

  const localList = (Array.isArray(localHypotheses) ? localHypotheses : []).filter(Boolean)
  for (let i = 0; i < localList.length; i++) {
    const norm = normalizeHypothesis(localList[i], i)
    byId.set(norm.id, norm)
    order.push(norm.id)
  }

  let added = 0
  let updated = 0
  let removed = 0

  const remoteList = (Array.isArray(remoteHypotheses) ? remoteHypotheses : []).filter(Boolean)
  for (let i = 0; i < remoteList.length; i++) {
    const raw = remoteList[i]
    if (!raw?.id || (!raw.title && !raw.contentHtml && !raw.content)) continue
    const incoming = normalizeHypothesis(raw, order.length + i)
    const tombstoneAt = deletedMap.get(incoming.id)
    if (tombstoneAt && tombstoneAt >= incoming.updatedAt) {
      continue
    }

    const existing = byId.get(incoming.id)
    if (!existing) {
      byId.set(incoming.id, incoming)
      order.push(incoming.id)
      added++
    } else if (incoming.updatedAt > existing.updatedAt) {
      byId.set(incoming.id, incoming)
      updated++
    }
  }

  const kept = []
  for (const id of order) {
    const item = byId.get(id)
    if (!item) continue
    const tombstoneAt = deletedMap.get(id)
    if (tombstoneAt && tombstoneAt >= item.updatedAt) {
      removed++
      continue
    }
    kept.push(item)
  }

  return {
    hypotheses: kept,
    deletedHypotheses: deletedList,
    added,
    updated,
    removed
  }
}
