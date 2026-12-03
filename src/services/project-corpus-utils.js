/**
 * Utilitários puros para definição de Projetos e filtragem do corpus por tags.
 * Sem dependências de DOM (testável diretamente em `node --test`).
 */

export const DEFAULT_PROJECT_ID = 'proj-default'
export const DEFAULT_PROJECT_NAME = 'Meu Projeto de Pesquisa'

/**
 * Limpa um rótulo de tag para exibição e armazenamento.
 */
export function normalizeTagLabel(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 60)
}

/**
 * Chave canônica para comparação de tags (case-insensitive e sem acentos).
 */
export function tagKey(raw) {
  return normalizeTagLabel(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/**
 * Deduplica uma lista de tags mantendo o primeiro rótulo legível de cada chave.
 */
export function normalizeTagList(tags) {
  const out = []
  const seen = new Set()
  for (const raw of Array.isArray(tags) ? tags : []) {
    const label = normalizeTagLabel(raw)
    const key = tagKey(label)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(label)
  }
  return out
}

/**
 * Normaliza um registro de projeto garantindo campos padrão e `filterTags` válidas.
 */
export function normalizeProjectRecord(raw = {}, fallbackIndex = 0) {
  const createdDate =
    typeof raw?.createdDate === 'string' && raw.createdDate.trim()
      ? raw.createdDate.trim()
      : new Date().toISOString().slice(0, 10)
  return {
    id: String(raw?.id || (fallbackIndex === 0 ? DEFAULT_PROJECT_ID : `proj-${fallbackIndex + 1}`)),
    name: String(raw?.name || '').trim() || DEFAULT_PROJECT_NAME,
    description: String(raw?.description || ''),
    author: String(raw?.author || ''),
    createdDate,
    // Registros legados ou iniciais sem timestamp não devem sobrescrever edições reais de outro aparelho.
    updatedAt: typeof raw?.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : '1970-01-01T00:00:00.000Z',
    filterTags: normalizeTagList(raw?.filterTags),
    filterMode: raw?.filterMode === 'all' ? 'all' : 'any'
  }
}

/**
 * Regra de visibilidade de um documento dentro de um projeto:
 * - Se o projeto não tiver nenhuma tag configurada (`filterTags` vazio), não mostra nenhum texto.
 * - `filterMode === 'any'` (padrão, OU): mostra se o documento tiver ao menos uma das tags do projeto.
 * - `filterMode === 'all'` (E): mostra apenas se o documento tiver todas as tags do projeto.
 */
export function documentMatchesProject(doc, project) {
  if (!doc || !project) return false
  const projKeys = (Array.isArray(project.filterTags) ? project.filterTags : [])
    .map(tagKey)
    .filter(Boolean)
  if (projKeys.length === 0) return false

  const docKeys = new Set(
    (Array.isArray(doc.tags) ? doc.tags : []).map(tagKey).filter(Boolean)
  )
  if (docKeys.size === 0) return false

  if (project.filterMode === 'all') {
    return projKeys.every((k) => docKeys.has(k))
  }
  return projKeys.some((k) => docKeys.has(k))
}

/**
 * Filtra os documentos visíveis para o projeto ativo.
 */
export function filterDocumentsForProject(documents, project) {
  return (Array.isArray(documents) ? documents : []).filter((doc) =>
    documentMatchesProject(doc, project)
  )
}

/**
 * Coleta todas as tags únicas existentes nos documentos e nos projetos (ordenadas alfabeticamente).
 */
export function collectAllTags(documents = [], projects = []) {
  const combined = []
  for (const doc of Array.isArray(documents) ? documents : []) {
    if (Array.isArray(doc?.tags)) combined.push(...doc.tags)
  }
  for (const proj of Array.isArray(projects) ? projects : []) {
    if (Array.isArray(proj?.filterTags)) combined.push(...proj.filterTags)
  }
  return normalizeTagList(combined).sort((a, b) =>
    a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })
  )
}

/**
 * Identifica documentos fora do corpus visível do projeto que possuem marcações
 * ou relações no grafo, permitindo ao pesquisador incluí-los no projeto a partir do Grafo.
 */
export function findHiddenGraphDocsForProject({
  allDocuments = [],
  visibleDocuments = [],
  graph = { relations: [] }
} = {}) {
  const visibleIds = new Set((Array.isArray(visibleDocuments) ? visibleDocuments : []).map((d) => d.id))
  const quoteToDocId = new Map()
  const hiddenDocs = []

  for (const doc of Array.isArray(allDocuments) ? allDocuments : []) {
    const quotes = Array.isArray(doc?.quotations) ? doc.quotations : []
    for (const q of quotes) {
      if (q?.id) quoteToDocId.set(q.id, doc.id)
    }
    if (!visibleIds.has(doc.id) && quotes.length > 0) {
      hiddenDocs.push({
        id: doc.id,
        title: doc.title || doc.id,
        tags: normalizeTagList(doc.tags),
        excerptsCount: quotes.length,
        relationsCount: 0
      })
    }
  }

  const hiddenById = new Map(hiddenDocs.map((d) => [d.id, d]))
  let affectedRelationsCount = 0
  for (const rel of Array.isArray(graph?.relations) ? graph.relations : []) {
    const srcDocId = quoteToDocId.get(rel.sourceId)
    const dstDocId = quoteToDocId.get(rel.targetId)
    const srcHidden = srcDocId && !visibleIds.has(srcDocId)
    const dstHidden = dstDocId && !visibleIds.has(dstDocId)
    if (srcHidden || dstHidden) {
      affectedRelationsCount++
      if (srcHidden && hiddenById.has(srcDocId)) hiddenById.get(srcDocId).relationsCount++
      if (dstHidden && dstDocId !== srcDocId && hiddenById.has(dstDocId)) {
        hiddenById.get(dstDocId).relationsCount++
      }
    }
  }

  return {
    hiddenDocs,
    hiddenExcerptsCount: hiddenDocs.reduce((acc, d) => acc + d.excerptsCount, 0),
    affectedRelationsCount
  }
}

/**
 * Retorna true se o projeto ainda estiver com o estado padrão inicial sem nenhuma edição real.
 */
export function isUntouchedDefaultProject(proj) {
  if (!proj || proj.id !== DEFAULT_PROJECT_ID) return false
  const name = String(proj.name || '').trim()
  const desc = String(proj.description || '').trim()
  const hasTags = Array.isArray(proj.filterTags) && proj.filterTags.length > 0
  return (!name || name === DEFAULT_PROJECT_NAME) && !desc && !hasTags
}

/**
 * Mescla lista de projetos locais e remotos por `id` (mantendo o `updatedAt` mais recente,
 * ou adotando alterações remotas quando o projeto padrão local nunca foi editado).
 */
export function mergeRemoteProjects(localProjects = [], remoteProjects = []) {
  const byId = new Map()
  for (const p of Array.isArray(localProjects) ? localProjects : []) {
    const norm = normalizeProjectRecord(p)
    byId.set(norm.id, norm)
  }
  let added = 0
  let updated = 0
  for (const rp of Array.isArray(remoteProjects) ? remoteProjects : []) {
    if (!rp?.id) continue
    const incoming = normalizeProjectRecord(rp)
    const existing = byId.get(incoming.id)
    if (!existing) {
      byId.set(incoming.id, incoming)
      added++
    } else if (
      String(incoming.updatedAt) > String(existing.updatedAt) ||
      (isUntouchedDefaultProject(existing) && !isUntouchedDefaultProject(incoming))
    ) {
      byId.set(incoming.id, incoming)
      updated++
    }
  }
  return {
    projects: Array.from(byId.values()),
    added,
    updated
  }
}
