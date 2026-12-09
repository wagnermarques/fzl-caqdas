/**
 * Utilitários puros para compartilhamento de projetos e documentos+grifos,
 * papéis de pesquisa (RBAC — incluindo Prof(a). Orientador(a)) e sincronização JSON.
 * Sem dependências de DOM — testável diretamente via `node --test`.
 */

export const SHARE_POLICY_SCHEMA = 'caqdas-compartilhamento/v1'
export const SHARED_DOCUMENT_SCHEMA = 'caqdas-documento-grifos/v1'

export const SHARE_VISIBILITY_MODES = [
  {
    id: 'private',
    label: 'Privado (apenas convidados)',
    description: 'Apenas o pesquisador titular e pessoas explicitamente convidadas têm acesso.'
  },
  {
    id: 'link_readonly',
    label: 'Qualquer pessoa com o link (somente leitura)',
    description: 'Quem receber o link pode visualizar diretamente no app sem login, em modo somente leitura.'
  },
  {
    id: 'public',
    label: 'Totalmente público (somente leitura)',
    description: 'Visível sem login no app para qualquer pessoa (recomendado apenas após revisão ética CEP/LGPD).'
  }
]

const VISIBILITY_SET = new Set(SHARE_VISIBILITY_MODES.map((m) => m.id))

export const DEFAULT_SHARE_ROLES = [
  {
    id: 'owner',
    label: 'Pesquisador(a) Titular',
    shortLabel: 'Titular',
    description: 'Controle total do projeto, corpus, grifos, hipóteses, membros e links de compartilhamento.',
    badgeBg: '#ccfbf1',
    badgeColor: '#0f766e',
    canEdit: true,
    isolated: false,
    permissions: [
      'view_all',
      'edit_corpus',
      'delete_corpus',
      'edit_excerpts',
      'edit_codebook',
      'edit_hypotheses',
      'edit_memos',
      'edit_graph',
      'add_advisor_notes',
      'manage_members',
      'manage_links'
    ]
  },
  {
    id: 'advisor',
    label: 'Prof(a). Orientador(a)',
    shortLabel: 'Orientador(a)',
    description:
      'Acompanha todo o estudo, registra notas de orientação, memos, revisões em hipóteses/códigos e sincroniza diretamente com o pesquisador titular.',
    badgeBg: '#ede9fe',
    badgeColor: '#5b21b6',
    canEdit: true,
    isolated: false,
    permissions: [
      'view_all',
      'edit_codebook',
      'edit_hypotheses',
      'edit_memos',
      'edit_graph',
      'add_advisor_notes'
    ]
  },
  {
    id: 'co_researcher',
    label: 'Co-pesquisador(a)',
    shortLabel: 'Co-pesquisador(a)',
    description:
      'Colabora ativamente na codificação, grifos, hipóteses, memos e grafo, sincronizando alterações bidirecionalmente com o pesquisador titular.',
    badgeBg: '#dbeafe',
    badgeColor: '#1d4ed8',
    canEdit: true,
    isolated: false,
    permissions: [
      'view_all',
      'edit_corpus',
      'edit_excerpts',
      'edit_codebook',
      'edit_hypotheses',
      'edit_memos',
      'edit_graph'
    ]
  },
  {
    id: 'viewer',
    label: 'Somente leitura',
    shortLabel: 'Leitura',
    description: 'Explora documentos, grifos, códigos, hipóteses e grafo dentro do app em modo isolado, sem alterar os dados originais.',
    badgeBg: '#f1f5f9',
    badgeColor: '#334155',
    canEdit: false,
    isolated: true,
    permissions: ['view_all']
  }
]

function buildRoleMap(roles = DEFAULT_SHARE_ROLES) {
  const list = Array.isArray(roles) && roles.length > 0 ? roles : DEFAULT_SHARE_ROLES
  return new Map(list.map((r) => [String(r.id).trim().toLowerCase(), r]))
}

/**
 * Retorna os metadados de um papel de compartilhamento (fallback seguro para `viewer`).
 */
export function getShareRoleMeta(roleId, roles = DEFAULT_SHARE_ROLES) {
  const map = buildRoleMap(roles)
  const key = String(roleId || '').trim().toLowerCase()
  return map.get(key) || map.get('viewer') || DEFAULT_SHARE_ROLES[DEFAULT_SHARE_ROLES.length - 1]
}

/**
 * Verifica se um papel possui determinada permissão (`canRolePerform('advisor', 'add_advisor_notes')`).
 */
export function canRolePerform(roleId, permission, roles = DEFAULT_SHARE_ROLES) {
  if (!permission) return false
  const role = getShareRoleMeta(roleId, roles)
  return Array.isArray(role?.permissions) && role.permissions.includes(String(permission))
}

/**
 * Normaliza um membro convidado na política de compartilhamento.
 */
export function normalizeShareMember(raw, index = 0) {
  const m = raw && typeof raw === 'object' ? raw : {}
  const now = new Date().toISOString()
  const email = String(m.email || '').trim().toLowerCase()
  const githubLogin = String(m.githubLogin || '').trim().replace(/^@+/, '').toLowerCase()
  const role = getShareRoleMeta(m.role || 'viewer').id
  const statusRaw = String(m.status || 'pending').trim().toLowerCase()
  const status = ['pending', 'active'].includes(statusRaw) ? statusRaw : 'pending'
  const invitedAt = typeof m.invitedAt === 'string' && m.invitedAt ? m.invitedAt : now
  const updatedAt = typeof m.updatedAt === 'string' && m.updatedAt ? m.updatedAt : invitedAt

  return {
    id: String(m.id || `member-${index + 1}`).trim(),
    name: String(m.name || email || githubLogin || `Convidado ${index + 1}`).trim(),
    email,
    githubLogin,
    role,
    status,
    invitedAt,
    updatedAt
  }
}

/**
 * Normaliza um link de compartilhamento (de projeto inteiro ou de um documento+grifos específico).
 */
export function normalizeShareLink(raw, index = 0) {
  const l = raw && typeof raw === 'object' ? raw : {}
  const now = new Date().toISOString()
  const targetType = l.targetType === 'document' ? 'document' : 'project'
  const visibilityRaw = String(l.visibility || 'link_readonly').trim().toLowerCase()
  const visibility = VISIBILITY_SET.has(visibilityRaw) ? visibilityRaw : 'link_readonly'
  const role = getShareRoleMeta(l.role || 'viewer').id
  const createdAt = typeof l.createdAt === 'string' && l.createdAt ? l.createdAt : now
  const updatedAt = typeof l.updatedAt === 'string' && l.updatedAt ? l.updatedAt : createdAt

  return {
    id: String(l.id || `link-${index + 1}`).trim(),
    targetType,
    targetId: String(l.targetId || '').trim(),
    targetTitle: String(l.targetTitle || '').trim(),
    visibility,
    role,
    provider: String(l.provider || 'github').trim(),
    externalId: String(l.externalId || '').trim(),
    url: String(l.url || '').trim(),
    requiresLogin: Boolean(l.requiresLogin ?? (visibility === 'private')),
    createdAt,
    updatedAt
  }
}

function normalizeRevocationMarks(marks = []) {
  const byId = new Map()
  for (const raw of Array.isArray(marks) ? marks : []) {
    const id = String(raw?.id || '').trim()
    const revokedAt = typeof raw?.revokedAt === 'string' ? raw.revokedAt : ''
    if (!id || !revokedAt) continue
    const prev = byId.get(id)
    if (!prev || revokedAt > prev.revokedAt) {
      byId.set(id, { id, revokedAt })
    }
  }
  return Array.from(byId.values())
}

/**
 * Normaliza a política completa de compartilhamento de um projeto (`compartilhamento`).
 */
export function normalizeSharePolicy(raw) {
  const p = raw && typeof raw === 'object' ? raw : {}
  const visibilityRaw = String(p.visibility || 'private').trim().toLowerCase()
  const visibility = VISIBILITY_SET.has(visibilityRaw) ? visibilityRaw : 'private'
  const updatedAt = typeof p.updatedAt === 'string' && p.updatedAt ? p.updatedAt : '1970-01-01T00:00:00.000Z'

  const members = (Array.isArray(p.members) ? p.members : [])
    .filter(Boolean)
    .map((m, i) => normalizeShareMember(m, i))

  const links = (Array.isArray(p.links) ? p.links : [])
    .filter(Boolean)
    .map((l, i) => normalizeShareLink(l, i))

  return {
    schema: SHARE_POLICY_SCHEMA,
    visibility,
    ownerEmail: String(p.ownerEmail || '').trim().toLowerCase(),
    ownerName: String(p.ownerName || '').trim(),
    updatedAt,
    members,
    links,
    revokedMembers: normalizeRevocationMarks(p.revokedMembers),
    revokedLinks: normalizeRevocationMarks(p.revokedLinks)
  }
}

/**
 * Resolve o papel efetivo de um usuário autenticado (ou visitante anônimo) dentro de uma política.
 */
export function resolveUserRoleInPolicy(policy, identity = null) {
  const norm = normalizeSharePolicy(policy)
  const email = String(identity?.email || '').trim().toLowerCase()
  const githubLogin = String(identity?.githubLogin || '').trim().replace(/^@+/, '').toLowerCase()

  if (email && norm.ownerEmail && email === norm.ownerEmail) {
    return getShareRoleMeta('owner')
  }

  if (email || githubLogin) {
    const matched = norm.members.find(
      (m) => (email && m.email && m.email === email) || (githubLogin && m.githubLogin && m.githubLogin === githubLogin)
    )
    if (matched) {
      return getShareRoleMeta(matched.role)
    }
  }

  if (norm.visibility === 'public' || norm.visibility === 'link_readonly') {
    return getShareRoleMeta('viewer')
  }

  return null
}

function mergeVersionedCollection(localItems, remoteItems, revokedList, normalizeFn) {
  const revokedMap = new Map(revokedList.map((r) => [r.id, r.revokedAt]))
  const byId = new Map()
  const order = []

  for (let i = 0; i < localItems.length; i++) {
    const item = normalizeFn(localItems[i], i)
    byId.set(item.id, item)
    order.push(item.id)
  }

  let added = 0
  let updated = 0
  let removed = 0

  for (let i = 0; i < remoteItems.length; i++) {
    const incoming = normalizeFn(remoteItems[i], order.length + i)
    const revAt = revokedMap.get(incoming.id)
    if (revAt && revAt >= incoming.updatedAt) continue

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
    const revAt = revokedMap.get(id)
    if (revAt && revAt >= item.updatedAt) {
      removed++
      continue
    }
    kept.push(item)
  }

  return { items: kept, added, updated, removed }
}

/**
 * Mescla a política de compartilhamento local com a remota (GitHub push/pull),
 * mantendo edições mais recentes por `updatedAt` e respeitando revogações.
 */
export function mergeRemoteSharePolicy(localRaw, remoteRaw) {
  const local = normalizeSharePolicy(localRaw)
  const remote = normalizeSharePolicy(remoteRaw)

  const revokedMembers = normalizeRevocationMarks([...local.revokedMembers, ...remote.revokedMembers])
  const revokedLinks = normalizeRevocationMarks([...local.revokedLinks, ...remote.revokedLinks])

  const membersRes = mergeVersionedCollection(local.members, remote.members, revokedMembers, normalizeShareMember)
  const linksRes = mergeVersionedCollection(local.links, remote.links, revokedLinks, normalizeShareLink)

  const remoteMetaNewer = remote.updatedAt > local.updatedAt
  const visibility = remoteMetaNewer ? remote.visibility : local.visibility
  const ownerEmail = remote.ownerEmail && (!local.ownerEmail || remoteMetaNewer) ? remote.ownerEmail : local.ownerEmail
  const ownerName = remote.ownerName && (!local.ownerName || remoteMetaNewer) ? remote.ownerName : local.ownerName
  const updatedAt = remoteMetaNewer ? remote.updatedAt : local.updatedAt

  const changed =
    remoteMetaNewer ||
    membersRes.added > 0 ||
    membersRes.updated > 0 ||
    membersRes.removed > 0 ||
    linksRes.added > 0 ||
    linksRes.updated > 0 ||
    linksRes.removed > 0 ||
    revokedMembers.length !== local.revokedMembers.length ||
    revokedLinks.length !== local.revokedLinks.length

  return {
    policy: {
      schema: SHARE_POLICY_SCHEMA,
      visibility,
      ownerEmail,
      ownerName,
      updatedAt,
      members: membersRes.items,
      links: linksRes.items,
      revokedMembers,
      revokedLinks
    },
    changed,
    membersAdded: membersRes.added,
    membersUpdated: membersRes.updated,
    membersRemoved: membersRes.removed,
    linksAdded: linksRes.added,
    linksUpdated: linksRes.updated,
    linksRemoved: linksRes.removed
  }
}

/**
 * Empacota um único documento e todos os seus grifos (`quotations`), incluindo apenas
 * os códigos/categorias referenciados e as relações internas do grafo para visualização
 * pública sem login (ou importação no app).
 */
export function buildSharedDocumentPayload({
  doc,
  codes = [],
  categories = [],
  graph = null,
  sharedBy = null,
  visibility = 'public',
  note = '',
  projectName = '',
  hidePrivateNotes = false
} = {}) {
  if (!doc || typeof doc !== 'object') {
    throw new Error('Documento inválido para compartilhamento.')
  }

  const rawQuotations = Array.isArray(doc.quotations) ? doc.quotations.filter(Boolean) : []
  const quotations = hidePrivateNotes
    ? rawQuotations.map((q) => {
        const clean = { ...q }
        delete clean.note
        delete clean.memo
        return clean
      })
    : rawQuotations
  const quoteIds = new Set(quotations.map((q) => String(q.id || '')).filter(Boolean))
  const usedCodeIds = new Set(quotations.map((q) => String(q.codeId || '')).filter(Boolean))

  const referencedCodes = (Array.isArray(codes) ? codes : [])
    .filter((c) => c?.id && usedCodeIds.has(String(c.id)))
    .map((c) => ({
      id: String(c.id),
      name: String(c.name || ''),
      color: String(c.color || '#006a6a'),
      categoryId: c.categoryId ? String(c.categoryId) : null
    }))

  const usedCategoryIds = new Set(referencedCodes.map((c) => c.categoryId).filter(Boolean))
  const referencedCategories = (Array.isArray(categories) ? categories : [])
    .filter((cat) => cat?.id && usedCategoryIds.has(String(cat.id)))
    .map((cat) => ({
      id: String(cat.id),
      name: String(cat.name || ''),
      color: String(cat.color || '#006a6a'),
      description: String(cat.description || '')
    }))

  const internalRelations = (Array.isArray(graph?.relations) ? graph.relations : []).filter(
    (r) => r && quoteIds.has(String(r.sourceId || '')) && quoteIds.has(String(r.targetId || ''))
  )

  const visibilityClean = VISIBILITY_SET.has(String(visibility || '').toLowerCase())
    ? String(visibility).toLowerCase()
    : 'public'

  return {
    schema: SHARED_DOCUMENT_SCHEMA,
    sharedAt: new Date().toISOString(),
    visibility: visibilityClean,
    requiresLogin: visibilityClean === 'private',
    sharedBy: {
      name: String(sharedBy?.name || '').trim(),
      role: getShareRoleMeta(sharedBy?.role || 'owner').id
    },
    projectName: String(projectName || '').trim(),
    note: String(note || '').trim(),
    privacy: {
      hidePrivateNotes: Boolean(hidePrivateNotes)
    },
    document: {
      id: String(doc.id || ''),
      title: String(doc.title || 'Documento compartilhado').trim(),
      type: String(doc.type || 'text'),
      extension: String(doc.extension || ''),
      mimeType: String(doc.mimeType || ''),
      participant: String(doc.participant || ''),
      tags: Array.isArray(doc.tags) ? [...doc.tags] : [],
      content: String(doc.content || ''),
      ...(Array.isArray(doc.docxBlocks) && doc.docxBlocks.length > 0 ? { docxBlocks: doc.docxBlocks } : {}),
      ...(doc.legislation ? { legislation: doc.legislation } : {}),
      ...(doc.googleDriveFileId
        ? {
            remote: {
              provider: doc.storageProvider === 'onedrive' ? 'onedrive' : 'google-drive',
              fileId: String(doc.googleDriveFileId),
              url: String(doc.externalViewerUrl || '')
            }
          }
        : {})
    },
    quotations,
    codes: referencedCodes,
    categories: referencedCategories,
    relations: internalRelations
  }
}

/**
 * Valida e normaliza um pacote `caqdas-documento-grifos/v1` recebido via link público ou arquivo.
 */
export function parseSharedDocumentPayload(raw) {
  if (!raw || typeof raw !== 'object' || raw.schema !== SHARED_DOCUMENT_SCHEMA || !raw.document) {
    throw new Error(`Pacote inválido: esperado esquema "${SHARED_DOCUMENT_SCHEMA}".`)
  }
  const doc = raw.document
  if (!doc.id && !doc.title) {
    throw new Error('Documento compartilhado sem identificador ou título.')
  }
  return {
    schema: SHARED_DOCUMENT_SCHEMA,
    sharedAt: String(raw.sharedAt || ''),
    visibility: VISIBILITY_SET.has(String(raw.visibility || '')) ? String(raw.visibility) : 'public',
    requiresLogin: Boolean(raw.requiresLogin),
    sharedBy: {
      name: String(raw.sharedBy?.name || '').trim(),
      role: getShareRoleMeta(raw.sharedBy?.role || 'owner').id
    },
    projectName: String(raw.projectName || '').trim(),
    note: String(raw.note || '').trim(),
    document: {
      ...doc,
      id: String(doc.id || `shared-doc-${Date.now()}`),
      title: String(doc.title || 'Documento compartilhado').trim(),
      content: String(doc.content || ''),
      tags: Array.isArray(doc.tags) ? doc.tags : []
    },
    quotations: Array.isArray(raw.quotations) ? raw.quotations.filter(Boolean) : [],
    codes: Array.isArray(raw.codes) ? raw.codes.filter((c) => c?.id) : [],
    categories: Array.isArray(raw.categories) ? raw.categories.filter((c) => c?.id) : [],
    relations: Array.isArray(raw.relations) ? raw.relations.filter(Boolean) : []
  }
}

/**
 * Monta a URL direta do aplicativo para visualização pública de documento + grifos sem login.
 */
export function buildSharedDocumentUrl({ baseUrl = '', source = 'inline', id = '', data = '', apiKey = '', url = '' } = {}) {
  const params = new URLSearchParams()
  params.set('source', String(source || 'inline').trim())
  if (id) params.set('id', String(id).trim())
  if (data) params.set('data', String(data).trim())
  if (apiKey) params.set('k', String(apiKey).trim())
  if (url) params.set('url', String(url).trim())
  const cleanBase = String(baseUrl || '').split('#')[0]
  return `${cleanBase}#/compartilhado/doc?${params.toString()}`
}

/**
 * Extrai parâmetros de `#/compartilhado/doc?source=...&id=...`.
 */
export function parseSharedDocumentHashParams(hashOrSearch = '') {
  const raw = String(hashOrSearch || '')
  const qIndex = raw.indexOf('?')
  const query = qIndex >= 0 ? raw.slice(qIndex + 1) : raw.replace(/^[#?]+/, '')
  const params = new URLSearchParams(query)
  return {
    source: (params.get('source') || '').trim().toLowerCase(),
    id: (params.get('id') || '').trim(),
    data: (params.get('data') || '').trim(),
    apiKey: (params.get('k') || params.get('key') || '').trim(),
    url: (params.get('url') || '').trim()
  }
}

function bytesToBase64Url(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64UrlToBytes(str) {
  const padded = String(str || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(String(str || '').length / 4) * 4, '=')
  const binary = atob(padded)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}

async function streamTransformBytes(bytes, StreamCtor) {
  const stream = new Blob([bytes]).stream().pipeThrough(new StreamCtor('deflate-raw'))
  const buf = await new Response(stream).arrayBuffer()
  return new Uint8Array(buf)
}

/**
 * Codifica um pacote `caqdas-documento-grifos/v1` em string compacta URL-safe (`z.` comprimido ou `u.` UTF-8).
 */
export async function encodeInlineSharePayload(payload) {
  const json = JSON.stringify(payload)
  const utf8 = new TextEncoder().encode(json)
  if (typeof CompressionStream === 'function' && typeof Blob === 'function' && typeof Response === 'function') {
    try {
      const compressed = await streamTransformBytes(utf8, CompressionStream)
      return `z.${bytesToBase64Url(compressed)}`
    } catch {
      // Fallback para UTF-8 sem compressão
    }
  }
  return `u.${bytesToBase64Url(utf8)}`
}

/**
 * Decodifica uma string gerada por `encodeInlineSharePayload` e valida o pacote.
 */
export async function decodeInlineSharePayload(encoded) {
  const raw = String(encoded || '').trim()
  if (!raw) throw new Error('Link compartilhado vazio ou incompleto.')
  let jsonText = ''
  if (raw.startsWith('z.')) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('Este navegador não suporta descompressão de links compactados (DecompressionStream).')
    }
    const bytes = base64UrlToBytes(raw.slice(2))
    const plain = await streamTransformBytes(bytes, DecompressionStream)
    jsonText = new TextDecoder().decode(plain)
  } else {
    const body = raw.startsWith('u.') ? raw.slice(2) : raw
    jsonText = new TextDecoder().decode(base64UrlToBytes(body))
  }
  return parseSharedDocumentPayload(JSON.parse(jsonText))
}

/**
 * Prepara categorias, códigos, documento e grifos para importação segura como cópia no corpus local
 * sem sobrescrever documentos ou códigos existentes.
 */
export function buildImportedDocumentFromSharedPayload(
  rawPayload,
  { existingCodes = [], existingCategories = [], suffix = '' } = {}
) {
  const payload = parseSharedDocumentPayload(rawPayload)
  const tag = suffix || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

  const catByName = new Map(
    (Array.isArray(existingCategories) ? existingCategories : [])
      .filter((c) => c?.id && c?.name)
      .map((c) => [String(c.name).trim().toLowerCase(), c])
  )
  const categoryIdMap = new Map()
  const categoriesToCreate = []

  for (const cat of payload.categories) {
    const key = String(cat.name || '').trim().toLowerCase()
    const existing = key ? catByName.get(key) : null
    if (existing) {
      categoryIdMap.set(cat.id, existing.id)
    } else {
      const newId = `cat-imp-${tag}-${categoriesToCreate.length + 1}`
      categoryIdMap.set(cat.id, newId)
      categoriesToCreate.push({
        id: newId,
        name: cat.name || 'Categoria importada',
        color: cat.color || '#006a6a',
        description: cat.description || ''
      })
    }
  }

  const codeByName = new Map(
    (Array.isArray(existingCodes) ? existingCodes : [])
      .filter((c) => c?.id && c?.name)
      .map((c) => [String(c.name).trim().toLowerCase(), c])
  )
  const codeIdMap = new Map()
  const codesToCreate = []

  for (const code of payload.codes) {
    const key = String(code.name || '').trim().toLowerCase()
    const existing = key ? codeByName.get(key) : null
    if (existing) {
      codeIdMap.set(code.id, existing.id)
    } else {
      const newId = `code-imp-${tag}-${codesToCreate.length + 1}`
      codeIdMap.set(code.id, newId)
      codesToCreate.push({
        id: newId,
        name: code.name || 'Código importado',
        color: code.color || '#006a6a',
        categoryId: code.categoryId ? categoryIdMap.get(code.categoryId) || null : null
      })
    }
  }

  const doc = payload.document
  const newDocId = `doc-shared-${tag}`
  const importedQuotations = payload.quotations.map((q, idx) => ({
    ...q,
    id: `q-imp-${tag}-${idx + 1}`,
    codeId: q.codeId ? codeIdMap.get(q.codeId) || q.codeId : null
  }))

  const importedDoc = {
    id: newDocId,
    title: doc.title,
    type: doc.type || 'text',
    extension: doc.extension || '',
    mimeType: doc.mimeType || '',
    participant: doc.participant || (payload.sharedBy?.name ? `Compartilhado por ${payload.sharedBy.name}` : 'Compartilhado'),
    tags: Array.from(new Set([...(Array.isArray(doc.tags) ? doc.tags : []), 'compartilhado'])),
    content: doc.content || '',
    ...(Array.isArray(doc.docxBlocks) && doc.docxBlocks.length > 0 ? { docxBlocks: doc.docxBlocks } : {}),
    ...(doc.legislation ? { legislation: doc.legislation } : {}),
    quotations: importedQuotations
  }

  return {
    doc: importedDoc,
    categoriesToCreate,
    codesToCreate,
    quotationsCount: importedQuotations.length
  }
}

/**
 * Normaliza o carimbo de autoria (`createdBy` / `updatedBy`) para rastreabilidade
 * colaborativa e fidelidade intercodificador (Bardin, 2011, p. 150).
 */
export function normalizeAuthorAttribution(raw) {
  if (!raw || typeof raw !== 'object') return null
  const name = String(raw.name || '').trim()
  const email = String(raw.email || '').trim().toLowerCase()
  const role = raw.role ? getShareRoleMeta(raw.role).id : ''
  if (!name && !email) return null
  return {
    name: name || email,
    email,
    role: role || 'owner'
  }
}

/**
 * Monta a URL de convite de projeto inteiro (`#/convite?repo=...&branch=...&project=...&invite=...`).
 */
export function buildProjectInviteUrl({
  baseUrl = '',
  repo = '',
  branch = '',
  projectId = 'proj-default',
  inviteId = '',
  role = 'co_researcher',
  ownerName = ''
} = {}) {
  const params = new URLSearchParams()
  if (repo) params.set('repo', String(repo).trim())
  if (branch) params.set('branch', String(branch).trim())
  if (projectId) params.set('project', String(projectId).trim())
  if (inviteId) params.set('invite', String(inviteId).trim())
  if (role) params.set('role', getShareRoleMeta(role).id)
  if (ownerName) params.set('owner', String(ownerName).trim())
  const cleanBase = String(baseUrl || '').split('#')[0]
  return `${cleanBase}#/convite?${params.toString()}`
}

/**
 * Extrai parâmetros de uma URL de convite `#/convite?...`.
 */
export function parseProjectInviteHashParams(hashOrSearch = '') {
  const raw = String(hashOrSearch || '')
  const qIndex = raw.indexOf('?')
  const query = qIndex >= 0 ? raw.slice(qIndex + 1) : raw.replace(/^[#?]+/, '')
  const params = new URLSearchParams(query)
  return {
    repo: (params.get('repo') || '').trim(),
    branch: (params.get('branch') || '').trim(),
    projectId: (params.get('project') || 'proj-default').trim(),
    inviteId: (params.get('invite') || '').trim(),
    role: params.get('role') ? getShareRoleMeta(params.get('role')).id : 'co_researcher',
    ownerName: (params.get('owner') || '').trim()
  }
}
