/**
 * Utilitários puros para seleção, filtragem e normalização de documentos editáveis no Google Docs.
 * Sem dependências de DOM (testável diretamente em `node --test`).
 */

const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document'
const GOOGLE_DOC_URL_RE = /docs\.google\.com\/document\/(?:u\/\d+\/)?d\//i

const EDITABLE_MIME_TYPES = new Set([
  GOOGLE_DOC_MIME,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/vnd.oasis.opendocument.text',
  'application/rtf',
  'text/rtf',
  'text/plain',
  'text/markdown',
  'text/x-markdown'
])

const EDITABLE_EXT_RE = /\.(docx|doc|odt|rtf|txt|md)$/i

/**
 * Extrai o ID de arquivo/documento a partir de URLs do Google Docs, Planilhas,
 * Apresentações, Google Drive ou de um ID isolado.
 */
export function extractGoogleDocFileId(urlOrId) {
  if (!urlOrId || typeof urlOrId !== 'string') return null
  const raw = urlOrId.trim()
  if (!raw || /^1docs_/i.test(raw)) return null

  const docMatch = raw.match(/docs\.google\.com\/document\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i)
  if (docMatch?.[1] && !/^1docs_/i.test(docMatch[1])) {
    return docMatch[1]
  }

  const genericMatch =
    raw.match(/docs\.google\.com\/(?:spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i) ||
    raw.match(/drive\.google\.com\/file\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i) ||
    raw.match(/[?&]id=([a-zA-Z0-9_-]{20,})/i)
  if (genericMatch?.[1] && !/^1docs_/i.test(genericMatch[1])) {
    return genericMatch[1]
  }

  if (/^[a-zA-Z0-9_-]{20,}$/.test(raw)) {
    return raw
  }

  return null
}

/**
 * Extrai o número do projeto GCP (App ID) a partir de um OAuth Client ID do Google
 * (ex.: `71632020257-abc.apps.googleusercontent.com` -> `'71632020257'`).
 * Necessário em `PickerBuilder.setAppId()` para conceder permissão `drive.file` aos itens escolhidos.
 */
export function extractGoogleCloudProjectNumber(googleClientId = '') {
  const raw = String(googleClientId || '').trim()
  if (!raw) return ''
  if (/^\d{6,}$/.test(raw)) return raw
  const match = raw.match(/^(\d{6,})-[^/\s]+\.apps\.googleusercontent\.com$/i)
  if (match?.[1]) return match[1]
  const dashMatch = raw.match(/^(\d{6,})-/)
  return dashMatch?.[1] || ''
}

/**
 * Gera a URL canônica de edição no Google Docs para o ID informado.
 */
export function buildGoogleDocsEditUrl(docId) {
  const cleanId = extractGoogleDocFileId(docId) || (typeof docId === 'string' ? docId.trim() : '')
  if (!cleanId || /^1docs_/i.test(cleanId)) return ''
  return `https://docs.google.com/document/d/${encodeURIComponent(cleanId)}/edit`
}

/**
 * Indica se o arquivo deve aparecer na lista padrão de arquivos editáveis via Google Docs.
 * Exclui pastas e arquivos de metadados internos `.caqdas-*`.
 */
export function isGoogleDocEditableFile({ mimeType = '', name = '', url = '' } = {}) {
  const mime = String(mimeType || '').trim().toLowerCase()
  const cleanName = String(name || '').trim()
  const cleanUrl = String(url || '').trim()

  if (!cleanName && !cleanUrl && !mime) return false
  if (mime === 'folder' || mime === 'application/vnd.google-apps.folder') return false
  if (cleanName === '.caqdas-dados' || /^\.caqdas-.*\.json$/i.test(cleanName)) return false

  if (mime === GOOGLE_DOC_MIME) return true
  if (GOOGLE_DOC_URL_RE.test(cleanUrl)) return true
  if (EDITABLE_MIME_TYPES.has(mime)) return true
  if (EDITABLE_EXT_RE.test(cleanName)) return true

  return false
}

function isIgnoredDriveEntry({ mimeType = '', name = '' } = {}) {
  const mime = String(mimeType || '').trim().toLowerCase()
  const cleanName = String(name || '').trim()
  if (mime === 'folder' || mime === 'application/vnd.google-apps.folder') return true
  if (cleanName === '.caqdas-dados' || /^\.caqdas-.*\.json$/i.test(cleanName)) return true
  return false
}

/**
 * Normaliza os arquivos selecionados no Google Picker (`data.docs`) para o formato usado no CAQDAS.
 */
export function normalizePickedGoogleDriveDocs(rawDocs = []) {
  const out = []
  const seen = new Set()

  for (const doc of Array.isArray(rawDocs) ? rawDocs : []) {
    if (!doc || isIgnoredDriveEntry(doc)) continue
    const docId =
      extractGoogleDocFileId(doc.id) ||
      extractGoogleDocFileId(doc.url) ||
      extractGoogleDocFileId(doc.webViewLink) ||
      extractGoogleDocFileId(doc.embedUrl)
    if (!docId || seen.has(docId)) continue
    seen.add(docId)

    const mimeType = String(doc.mimeType || '').trim()
    const name = String(doc.name || doc.title || docId).trim()
    const rawUrl = String(doc.url || doc.webViewLink || doc.embedUrl || '').trim()
    const isNativeGoogleDoc =
      mimeType.toLowerCase() === GOOGLE_DOC_MIME || GOOGLE_DOC_URL_RE.test(rawUrl)
    const isEditable = isGoogleDocEditableFile({ mimeType, name, url: rawUrl })
    const docUrl = isNativeGoogleDoc ? buildGoogleDocsEditUrl(docId) : rawUrl || buildGoogleDocsEditUrl(docId)
    const webViewLink = rawUrl || docUrl

    const editedNum = Number(doc.lastEditedUtc)
    const modifiedTime =
      Number.isFinite(editedNum) && editedNum > 0
        ? new Date(editedNum).toISOString()
        : typeof doc.modifiedTime === 'string'
          ? doc.modifiedTime
          : ''

    out.push({
      id: docId,
      docId,
      name,
      title: name,
      mimeType,
      webViewLink,
      docUrl,
      isNativeGoogleDoc,
      isEditable,
      modifiedTime,
      source: 'picker'
    })
  }

  return out
}

/**
 * Extrai e normaliza o payload do callback oficial do Google Picker (`data`).
 */
export function extractPickerCallbackPayload(data, pickerApi = null) {
  const actionKey = pickerApi?.Response?.ACTION || 'action'
  const docsKey = pickerApi?.Response?.DOCUMENTS || 'docs'
  const rawAction = data?.[actionKey] ?? data?.action
  const normalizedAction = String(rawAction || '').trim().toLowerCase()
  const rawDocs = data?.[docsKey] ?? data?.docs ?? []

  if (
    (pickerApi?.Action?.PICKED && rawAction === pickerApi.Action.PICKED) ||
    normalizedAction === 'picked'
  ) {
    return {
      type: 'picked',
      files: normalizePickedGoogleDriveDocs(rawDocs)
    }
  }

  if (
    (pickerApi?.Action?.CANCEL && rawAction === pickerApi.Action.CANCEL) ||
    normalizedAction === 'cancel'
  ) {
    return { type: 'cancel', files: [] }
  }

  if (
    (pickerApi?.Action?.LOADED && rawAction === pickerApi.Action.LOADED) ||
    normalizedAction === 'loaded'
  ) {
    return { type: 'loaded', files: [] }
  }

  return { type: 'other', files: [] }
}

/**
 * Identifica arquivos recém-autorizados no Google Drive comparando a listagem atual
 * com os IDs previamente conhecidos (útil para recuperar seleções caso o iframe do Picker
 * sofra bloqueio de cookies de terceiros).
 */
export function findNewlyAuthorizedDriveFiles(previousIds = [], currentFiles = []) {
  const known = new Set()
  for (const entry of previousIds || []) {
    const clean = extractGoogleDocFileId(entry) || String(entry || '').trim()
    if (clean) known.add(clean)
  }

  const out = []
  const seen = new Set()
  for (const f of Array.isArray(currentFiles) ? currentFiles : []) {
    if (!f || isIgnoredDriveEntry(f)) continue
    const docId =
      extractGoogleDocFileId(f.docId) ||
      extractGoogleDocFileId(f.id) ||
      extractGoogleDocFileId(f.webViewLink) ||
      extractGoogleDocFileId(f.docUrl)
    if (!docId || known.has(docId) || seen.has(docId)) continue
    seen.add(docId)

    const mimeType = String(f.mimeType || '').trim()
    const title = String(f.title || f.name || docId).trim()
    const rawUrl = String(f.webViewLink || f.docUrl || f.url || '').trim()
    const isNativeGoogleDoc =
      mimeType.toLowerCase() === GOOGLE_DOC_MIME || GOOGLE_DOC_URL_RE.test(rawUrl)
    const isEditable =
      typeof f.isEditable === 'boolean'
        ? f.isEditable
        : isGoogleDocEditableFile({ mimeType, name: title, url: rawUrl })
    const docUrl = isNativeGoogleDoc ? buildGoogleDocsEditUrl(docId) : rawUrl || buildGoogleDocsEditUrl(docId)
    const webViewLink = rawUrl || docUrl

    out.push({
      docId,
      title,
      docUrl,
      webViewLink,
      mimeType,
      isNativeGoogleDoc,
      isEditable,
      modifiedTime: String(f.modifiedTime || f.createdTime || ''),
      source: 'drive'
    })
  }

  return out.sort((a, b) => {
    if (a.isNativeGoogleDoc !== b.isNativeGoogleDoc) return a.isNativeGoogleDoc ? -1 : 1
    if (a.isEditable !== b.isEditable) return a.isEditable ? -1 : 1
    const timeA = a.modifiedTime || ''
    const timeB = b.modifiedTime || ''
    if (timeA !== timeB) return timeB.localeCompare(timeA)
    return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' })
  })
}

/**
 * Unifica arquivos listados do Google Drive, documentos do corpus CAQDAS e links salvos
 * pelo pesquisador em uma lista normalizada, deduplicada por `docId`.
 */
export function buildSelectableGoogleDocsList({
  driveFiles = [],
  corpusDocs = [],
  savedLinks = [],
  onlyEditable = true
} = {}) {
  const byDocId = new Map()

  const ensureEntry = (docId, patch) => {
    const prev = byDocId.get(docId)
    if (!prev) {
      byDocId.set(docId, {
        docId,
        title: patch.title || 'Documento sem título',
        docUrl: patch.docUrl || buildGoogleDocsEditUrl(docId),
        webViewLink: patch.webViewLink || '',
        mimeType: patch.mimeType || '',
        isNativeGoogleDoc: Boolean(patch.isNativeGoogleDoc),
        isEditable: Boolean(patch.isEditable),
        source: patch.source || 'drive',
        modifiedTime: patch.modifiedTime || '',
        corpusDocId: patch.corpusDocId || '',
        tags: Array.isArray(patch.tags) ? patch.tags : [],
        excerptsCount: Number(patch.excerptsCount || 0)
      })
      return
    }
    byDocId.set(docId, {
      ...prev,
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== '' && v !== undefined && v !== null)),
      isNativeGoogleDoc: prev.isNativeGoogleDoc || Boolean(patch.isNativeGoogleDoc),
      isEditable: prev.isEditable || Boolean(patch.isEditable),
      tags: Array.isArray(patch.tags) && patch.tags.length > 0 ? patch.tags : prev.tags,
      excerptsCount: Math.max(prev.excerptsCount || 0, Number(patch.excerptsCount || 0))
    })
  }

  // 1. Documentos listados diretamente no Google Drive
  for (const f of Array.isArray(driveFiles) ? driveFiles : []) {
    if (!f || isIgnoredDriveEntry(f)) continue
    const docId = extractGoogleDocFileId(f.id || f.webViewLink)
    if (!docId) continue
    const mimeType = String(f.mimeType || '').trim()
    const isNativeGoogleDoc = mimeType.toLowerCase() === GOOGLE_DOC_MIME
    const docUrl =
      isNativeGoogleDoc || GOOGLE_DOC_URL_RE.test(String(f.webViewLink || ''))
        ? buildGoogleDocsEditUrl(docId)
        : String(f.webViewLink || buildGoogleDocsEditUrl(docId))
    ensureEntry(docId, {
      title: String(f.name || f.title || docId).trim(),
      docUrl,
      webViewLink: String(f.webViewLink || docUrl),
      mimeType,
      isNativeGoogleDoc,
      isEditable: isGoogleDocEditableFile({ mimeType, name: f.name || f.title, url: f.webViewLink }),
      source: 'drive',
      modifiedTime: String(f.modifiedTime || f.createdTime || '')
    })
  }

  // 2. Documentos do corpus CAQDAS vinculados ao Google Drive / Google Docs
  for (const d of Array.isArray(corpusDocs) ? corpusDocs : []) {
    if (!d) continue
    if (d.storageProvider && d.storageProvider !== 'google-drive') continue
    if (isIgnoredDriveEntry({ mimeType: d.mimeType, name: d.title })) continue
    const candidate = d.googleDriveFileId || d.externalViewerUrl
    const docId = extractGoogleDocFileId(candidate)
    if (!docId) continue
    const mimeType = String(d.mimeType || '').trim()
    const url = String(d.externalViewerUrl || '')
    const isNativeGoogleDoc =
      mimeType.toLowerCase() === GOOGLE_DOC_MIME || GOOGLE_DOC_URL_RE.test(url)
    const docUrl = isNativeGoogleDoc ? buildGoogleDocsEditUrl(docId) : url || buildGoogleDocsEditUrl(docId)
    const hasExisting = byDocId.has(docId)
    ensureEntry(docId, {
      title: hasExisting ? undefined : String(d.title || docId).trim(),
      docUrl: hasExisting ? undefined : docUrl,
      webViewLink: hasExisting ? undefined : url || docUrl,
      mimeType: hasExisting ? undefined : mimeType,
      isNativeGoogleDoc,
      isEditable: isGoogleDocEditableFile({
        mimeType,
        name: d.title || `${d.title || ''}${d.extension || ''}`,
        url
      }),
      source: hasExisting ? undefined : 'corpus',
      corpusDocId: String(d.id || ''),
      tags: Array.isArray(d.tags) ? d.tags : [],
      excerptsCount: Array.isArray(d.quotations) ? d.quotations.length : 0
    })
  }

  // 3. Links salvos manualmente ou selecionados via Google Picker
  for (const link of Array.isArray(savedLinks) ? savedLinks : []) {
    if (!link) continue
    const docId = extractGoogleDocFileId(link.docId || link.docUrl)
    if (!docId) continue
    const mimeType = String(link.mimeType || '').trim()
    const title = String(link.title || `Google Doc (${docId.slice(0, 8)}…)`).trim()
    const rawUrl = String(link.docUrl || link.webViewLink || '').trim()
    const isNativeGoogleDoc =
      typeof link.isNativeGoogleDoc === 'boolean'
        ? link.isNativeGoogleDoc
        : !mimeType || mimeType.toLowerCase() === GOOGLE_DOC_MIME || GOOGLE_DOC_URL_RE.test(rawUrl)
    const isEditable =
      typeof link.isEditable === 'boolean'
        ? link.isEditable
        : !mimeType
          ? true
          : isGoogleDocEditableFile({ mimeType, name: title, url: rawUrl })
    const docUrl = isNativeGoogleDoc ? buildGoogleDocsEditUrl(docId) : rawUrl || buildGoogleDocsEditUrl(docId)
    const hasExisting = byDocId.has(docId)
    ensureEntry(docId, {
      title: hasExisting ? undefined : title,
      docUrl: hasExisting ? undefined : docUrl,
      webViewLink: hasExisting ? undefined : String(link.webViewLink || docUrl),
      mimeType: hasExisting ? undefined : mimeType,
      isNativeGoogleDoc,
      isEditable,
      source: link.source === 'picker' ? 'picker' : hasExisting ? undefined : 'link',
      modifiedTime: hasExisting ? undefined : String(link.modifiedTime || link.addedAt || '')
    })
  }

  const all = Array.from(byDocId.values())
  const filtered = onlyEditable ? all.filter((item) => item.isEditable) : all

  return filtered.sort((a, b) => {
    if (a.isNativeGoogleDoc !== b.isNativeGoogleDoc) return a.isNativeGoogleDoc ? -1 : 1
    const timeA = a.modifiedTime || ''
    const timeB = b.modifiedTime || ''
    if (timeA !== timeB) return timeB.localeCompare(timeA)
    return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' })
  })
}

/**
 * Verifica se uma string tem formato plausível de Access Token OAuth2 do Google (`ya29.*` ou bearer longo),
 * impedindo que senhas preenchidas automaticamente pelo navegador (autofill) sejam salvas ou enviadas ao Google.
 */
export function isPlausibleGoogleAccessToken(token) {
  const value = String(token || '').trim()
  if (value.length < 40) return false
  if (!/^[A-Za-z0-9._~+/-]+$/.test(value)) return false
  return value.startsWith('ya29.') || value.length >= 80
}

/**
 * Verifica se uma string tem formato plausível de Bearer Token OAuth2 (OneDrive / Microsoft Graph).
 */
export function isPlausibleOAuthBearerToken(token) {
  const value = String(token || '').trim()
  if (value.length < 40) return false
  return /^[A-Za-z0-9._~+/=-]+$/.test(value)
}
