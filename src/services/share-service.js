/**
 * Serviço de compartilhamento de documentos+grifos e projetos no FZL CAQDAS.
 *
 * - Implementa `FzlSharePersistenceAdapter` ligando `<fzl-share-dialog>` e
 *   `<fzl-members-roles-manager>` ao `researchStorage` (sincronizado via GitHub JSON).
 * - Publica pacotes `caqdas-documento-grifos/v1` para acesso público SEM LOGIN no app:
 *   1) Google Drive (`drive.file` + permissão `anyone:reader` em `/APP-CAQDAS-HOME-DIR/compartilhados/`);
 *   2) GitHub Gist (público ou secreto, leitura anônima com CORS via `api.github.com/gists/{id}`);
 *   3) Link compacto autossuficiente (`source=inline&data=z...`) quando sem provedor em nuvem.
 * - Suporta carregamento anônimo de PDFs compartilhados e importação segura para o corpus local.
 */

import { authService } from 'fzl-fund-appshell--lit'
import { researchStorage } from './storage-service.js'
import { getGithubConfig } from './github-sync-service.js'
import { CaqdasPersonalCloudDocsController } from '../controllers/caqdas-controllers.js'
import {
  DEFAULT_SHARE_ROLES,
  buildSharedDocumentPayload,
  parseSharedDocumentPayload,
  buildSharedDocumentUrl,
  parseSharedDocumentHashParams,
  encodeInlineSharePayload,
  decodeInlineSharePayload,
  buildImportedDocumentFromSharedPayload,
  buildProjectInviteUrl
} from './share-utils.js'

const MAX_INLINE_DATA_LENGTH = 18000
const DRIVE_API = 'https://www.googleapis.com/drive/v3'
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3'
const SHARED_SUBFOLDER_NAME = 'compartilhados'

let sharedCloudController = null

function getCloudController(provided = null) {
  if (provided) return provided
  sharedCloudController ??= new CaqdasPersonalCloudDocsController(null)
  return sharedCloudController
}

function getAppBaseUrl() {
  if (typeof window === 'undefined') return ''
  return `${window.location.origin}${window.location.pathname}`
}

function slugifyFileName(title) {
  return (
    String(title || 'documento')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'documento'
  )
}

function resolveCurrentIdentity() {
  const user = authService.getCurrentUser?.() || null
  const policy = researchStorage.getSharePolicy()
  return {
    name: String(user?.name || policy.ownerName || 'Pesquisador(a)').trim(),
    email: String(user?.email || policy.ownerEmail || '').trim().toLowerCase(),
    role: 'owner'
  }
}

async function resolveGoogleDriveToken(cloudController = null) {
  const user = authService.getCurrentUser?.() || null
  if (!user || user.provider !== 'google') return ''
  try {
    const ctrl = getCloudController(cloudController)
    const token = await ctrl.resolveCloudAccessToken('google-drive')
    return token || ''
  } catch {
    return ''
  }
}

async function ensureGoogleDriveSubfolder(token, parentFolderId, folderName = SHARED_SUBFOLDER_NAME) {
  const qParts = [
    `mimeType = 'application/vnd.google-apps.folder'`,
    `name = '${folderName.replace(/'/g, "\\'")}'`,
    `trashed = false`
  ]
  if (parentFolderId) {
    qParts.push(`'${parentFolderId.replace(/'/g, "\\'")}' in parents`)
  }
  const searchRes = await fetch(
    `${DRIVE_API}/files?q=${encodeURIComponent(qParts.join(' and '))}&fields=files(id,name)&pageSize=5`,
    {
      headers: { Authorization: `Bearer ${token}` }
    }
  )
  if (searchRes.ok) {
    const data = await searchRes.json()
    if (Array.isArray(data?.files) && data.files[0]?.id) {
      return data.files[0].id
    }
  }

  const createRes = await fetch(`${DRIVE_API}/files?fields=id,name`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentFolderId ? { parents: [parentFolderId] } : {})
    })
  })
  if (!createRes.ok) {
    throw new Error(`Não foi possível criar a pasta /${folderName} no Google Drive (${createRes.status}).`)
  }
  const created = await createRes.json()
  return created.id
}

export async function grantGoogleDriveAnyoneReader(token, fileId) {
  if (!token || !fileId) return false
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}/permissions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      role: 'reader',
      type: 'anyone'
    })
  })
  return res.ok
}

/**
 * Compartilha a pasta inicial `/APP-CAQDAS-HOME-DIR` no Google Drive com o e-mail
 * do(a) Prof(a). Orientador(a) ou Co-pesquisador(a) para acesso contínuo aos PDFs e documentos brutos.
 */
export async function shareGoogleDriveHomeFolderWithEmail(email, { role = 'reader', cloudController = null } = {}) {
  const cleanEmail = String(email || '').trim().toLowerCase()
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Informe um e-mail Google válido para compartilhar a pasta do corpus.')
  }
  const cloudCfg = researchStorage.getCloudSyncConfig()
  const token = await resolveGoogleDriveToken(cloudController)
  if (!token) {
    throw new Error('Faça login com Google (com acesso ao Google Drive) antes de compartilhar a pasta automaticamente.')
  }
  let folderId = String(cloudCfg.googleDriveFolderId || '').trim()
  if (!folderId) {
    const ctrl = getCloudController(cloudController)
    if (typeof ctrl.ensureHomeFolder === 'function') {
      folderId = (await ctrl.ensureHomeFolder('google-drive', token)) || ''
    }
  }
  if (!folderId) {
    throw new Error('A pasta inicial /APP-CAQDAS-HOME-DIR ainda não foi criada no seu Google Drive.')
  }

  const driveRole = role === 'writer' ? 'writer' : 'reader'
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(folderId)}/permissions?sendNotificationEmail=true`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      type: 'user',
      role: driveRole,
      emailAddress: cleanEmail
    })
  })
  if (!res.ok) {
    throw new Error(`O Google Drive recusou o compartilhamento da pasta (${res.status}).`)
  }
  return {
    folderId,
    folderUrl: `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`,
    email: cleanEmail,
    role: driveRole
  }
}

async function publishJsonToGoogleDrive({ token, payload, fileName, cloudController = null }) {
  const cloudCfg = researchStorage.getCloudSyncConfig()
  let homeFolderId = cloudCfg.googleDriveFolderId || ''
  if (!homeFolderId) {
    try {
      const ctrl = getCloudController(cloudController)
      if (typeof ctrl.ensureHomeFolder === 'function') {
        homeFolderId = (await ctrl.ensureHomeFolder('google-drive', token)) || ''
      }
    } catch {
      homeFolderId = ''
    }
  }

  const sharedFolderId = await ensureGoogleDriveSubfolder(token, homeFolderId, SHARED_SUBFOLDER_NAME)
  const boundary = `fzl_share_${Date.now().toString(36)}`
  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    parents: [sharedFolderId]
  }
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(payload, null, 2)}\r\n` +
    `--${boundary}--`

  const uploadRes = await fetch(`${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,webViewLink`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`
    },
    body
  })
  if (!uploadRes.ok) {
    throw new Error(`Falha ao enviar pacote público ao Google Drive (${uploadRes.status}).`)
  }
  const uploaded = await uploadRes.json()
  const granted = await grantGoogleDriveAnyoneReader(token, uploaded.id)
  if (!granted) {
    throw new Error('Arquivo salvo no Google Drive, mas não foi possível ativar permissão pública de leitura.')
  }

  const apiKey = String(cloudCfg.googleApiKey || '').trim()
  return {
    provider: 'google-drive',
    externalId: uploaded.id,
    url: buildSharedDocumentUrl({
      baseUrl: getAppBaseUrl(),
      source: 'gdrive',
      id: uploaded.id,
      apiKey
    })
  }
}

async function publishJsonToGithubGist({ token, payload, fileName, visibility }) {
  const res = await fetch('https://api.github.com/gists', {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      description: `FZL CAQDAS — ${payload.document?.title || 'Documento & Grifos'}`,
      public: visibility === 'public',
      files: {
        [fileName]: {
          content: JSON.stringify(payload, null, 2)
        }
      }
    })
  })
  if (!res.ok) {
    throw new Error(`GitHub Gist recusou a publicação (${res.status}).`)
  }
  const gist = await res.json()
  return {
    provider: 'github-gist',
    externalId: String(gist.id || ''),
    url: buildSharedDocumentUrl({
      baseUrl: getAppBaseUrl(),
      source: 'gist',
      id: String(gist.id || '')
    })
  }
}

/**
 * Publica um documento específico + seus grifos para visualização pública SEM LOGIN no app.
 */
export async function publishSharedDocumentLink(
  docId,
  {
    visibility = 'link_readonly',
    note = '',
    includePdfBinary = false,
    hidePrivateNotes = false,
    preferredProvider = 'auto',
    cloudController = null
  } = {}
) {
  const doc = researchStorage.getDocument(docId)
  if (!doc) throw new Error('Documento não encontrado para compartilhamento.')

  const identity = resolveCurrentIdentity()
  const payload = researchStorage.exportSharedDocument(docId, {
    sharedBy: identity,
    visibility,
    note,
    hidePrivateNotes
  })

  const driveToken = await resolveGoogleDriveToken(cloudController)
  const cloudCfg = researchStorage.getCloudSyncConfig()

  // Opcional: liberar leitura pública do PDF original no Drive para renderização visual com caixas (rects)
  if (includePdfBinary && doc.googleDriveFileId && doc.storageProvider === 'google-drive' && driveToken) {
    const pdfGranted = await grantGoogleDriveAnyoneReader(driveToken, doc.googleDriveFileId)
    if (pdfGranted && payload.document.remote) {
      payload.document.remote.publicPdf = true
    }
  }

  const fileName = `${slugifyFileName(doc.title)}.caqdas-share.json`
  let published = null
  const errors = []

  // 1) Google Drive (quando autenticado com Drive e API Key configurada para leitura anônima CORS)
  if (
    driveToken &&
    (preferredProvider === 'google-drive' || (preferredProvider === 'auto' && Boolean(cloudCfg.googleApiKey)))
  ) {
    try {
      published = await publishJsonToGoogleDrive({ token: driveToken, payload, fileName, cloudController })
    } catch (err) {
      errors.push(err?.message || 'Erro no Google Drive')
    }
  }

  // 2) GitHub Gist (leitura anônima com CORS nativo)
  const ghCfg = getGithubConfig()
  if (!published && ghCfg.token && (preferredProvider === 'github-gist' || preferredProvider === 'auto')) {
    try {
      published = await publishJsonToGithubGist({
        token: ghCfg.token,
        payload,
        fileName,
        visibility
      })
    } catch (err) {
      errors.push(err?.message || 'Erro no GitHub Gist')
    }
  }

  // 3) Fallback zero-backend: link compacto comprimido na URL (funciona offline e sem login)
  if (!published) {
    const encoded = await encodeInlineSharePayload(payload)
    if (encoded.length <= MAX_INLINE_DATA_LENGTH) {
      published = {
        provider: 'inline-url',
        externalId: `inline-${doc.id}`,
        url: buildSharedDocumentUrl({
          baseUrl: getAppBaseUrl(),
          source: 'inline',
          data: encoded,
          apiKey: payload.document?.remote?.publicPdf ? String(cloudCfg.googleApiKey || '').trim() : ''
        })
      }
    } else {
      const hint = errors.length ? ` (${errors.join('; ')})` : ''
      throw new Error(
        `O documento é grande demais para link direto compacto (${encoded.length} caracteres)${hint}. Conecte o Google Drive com API Key ou exporte o arquivo .caqdas-share.json para compartilhar.`
      )
    }
  }

  const savedLink = researchStorage.upsertShareLink({
    targetType: 'document',
    targetId: doc.id,
    targetTitle: doc.title,
    visibility,
    role: 'viewer',
    provider: published.provider,
    externalId: published.externalId,
    url: published.url,
    requiresLogin: visibility === 'private'
  })

  return {
    link: savedLink,
    payload,
    provider: published.provider
  }
}

/**
 * Baixa o pacote `caqdas-documento-grifos/v1` em JSON local (fallback universal / envio manual).
 */
export function downloadSharedDocumentJson(docId, { visibility = 'public', note = '', hidePrivateNotes = false } = {}) {
  const payload = researchStorage.exportSharedDocument(docId, {
    sharedBy: resolveCurrentIdentity(),
    visibility,
    note,
    hidePrivateNotes
  })
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${slugifyFileName(payload.document?.title)}.caqdas-share.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
  return payload
}

/**
 * Carrega um documento+grifos compartilhado a partir da URL `#/compartilhado/doc?...` SEM EXIGIR LOGIN.
 */
export async function fetchSharedDocumentFromHash(hashOrSearch = '') {
  const params = parseSharedDocumentHashParams(hashOrSearch || (typeof window !== 'undefined' ? window.location.hash : ''))
  const { source, id, data, apiKey, url } = params

  if (source === 'inline' && data) {
    const payload = await decodeInlineSharePayload(data)
    return { payload, params }
  }

  if (source === 'gist' && id) {
    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(id)}`, {
      headers: { Accept: 'application/vnd.github+json' }
    })
    if (!res.ok) {
      throw new Error(`Não foi possível carregar o documento compartilhado no GitHub Gist (${res.status}).`)
    }
    const gist = await res.json()
    const files = Object.values(gist?.files || {})
    const jsonFile = files.find((f) => /\.json$/i.test(f?.filename || '')) || files[0]
    if (!jsonFile) throw new Error('O Gist compartilhado não contém um arquivo JSON válido.')
    const text = jsonFile.truncated && jsonFile.raw_url ? await (await fetch(jsonFile.raw_url)).text() : jsonFile.content
    const payload = parseSharedDocumentPayload(JSON.parse(text))
    return { payload, params }
  }

  if (source === 'gdrive' && id) {
    const effectiveKey = apiKey || String(researchStorage.getCloudSyncConfig().googleApiKey || '').trim()
    let res = null
    if (effectiveKey) {
      res = await fetch(
        `${DRIVE_API}/files/${encodeURIComponent(id)}?alt=media&key=${encodeURIComponent(effectiveKey)}`
      )
    }
    if (!res || !res.ok) {
      const token = await resolveGoogleDriveToken()
      if (token) {
        res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(id)}?alt=media`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      }
    }
    if (!res || !res.ok) {
      throw new Error(
        `Não foi possível baixar o documento do Google Drive${res ? ` (${res.status})` : ''}. Verifique se o link está público ou se a chave de API do Google está disponível.`
      )
    }
    const raw = await res.json()
    const payload = parseSharedDocumentPayload(raw)
    return { payload, params }
  }

  if (source === 'url' && url) {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Não foi possível carregar o link remoto (${res.status}).`)
    const raw = await res.json()
    const payload = parseSharedDocumentPayload(raw)
    return { payload, params }
  }

  throw new Error('Link de compartilhamento incompleto ou formato não reconhecido.')
}

/**
 * Tenta baixar o PDF original de um documento compartilhado (sem exigir login quando público no Drive).
 * Retorna um `File` pronto para `<fzl-document-reader>` ou `null` para fallback gracioso em texto extraído.
 */
export async function fetchSharedPdfFile(payload, params = {}) {
  const doc = payload?.document
  const isPdf = doc?.type === 'pdf' || /\.pdf$/i.test(doc?.extension || doc?.title || '')
  if (!isPdf) return null

  const remote = doc?.remote
  if (!remote?.fileId || remote.provider !== 'google-drive') return null

  const effectiveKey = String(params?.apiKey || researchStorage.getCloudSyncConfig().googleApiKey || '').trim()
  let res = null
  if (effectiveKey) {
    try {
      res = await fetch(
        `${DRIVE_API}/files/${encodeURIComponent(remote.fileId)}?alt=media&key=${encodeURIComponent(effectiveKey)}`
      )
    } catch {
      res = null
    }
  }
  if (!res || !res.ok) {
    const token = await resolveGoogleDriveToken()
    if (token) {
      try {
        res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(remote.fileId)}?alt=media`, {
          headers: { Authorization: `Bearer ${token}` }
        })
      } catch {
        res = null
      }
    }
  }
  if (!res || !res.ok) return null

  const blob = await res.blob()
  if (!blob || blob.size === 0) return null
  const fileName = doc.title?.toLowerCase().endsWith('.pdf') ? doc.title : `${doc.title || 'documento'}.pdf`
  return new File([blob], fileName, { type: 'application/pdf' })
}

/**
 * Importa uma cópia do documento compartilhado + seus grifos + códigos/categorias referenciados
 * para o corpus local do visitante, incluindo o documento no projeto ativo.
 */
export function importSharedDocumentToCorpus(rawPayload) {
  const prepared = buildImportedDocumentFromSharedPayload(rawPayload, {
    existingCodes: researchStorage.getCodes(),
    existingCategories: researchStorage.getCategories()
  })

  for (const cat of prepared.categoriesToCreate) {
    researchStorage.addCategory(cat)
  }
  for (const code of prepared.codesToCreate) {
    researchStorage.addCode(code)
  }

  const createdDoc = researchStorage.addDocument(prepared.doc)
  if (createdDoc?.id) {
    researchStorage.includeDocumentInActiveProject(createdDoc.id)
  }

  return {
    doc: createdDoc,
    categoriesCreated: prepared.categoriesToCreate.length,
    codesCreated: prepared.codesToCreate.length,
    quotationsCount: prepared.quotationsCount
  }
}

/**
 * Cria um adaptador `FzlSharePersistenceAdapter` conectado ao `researchStorage`
 * para uso direto com `FzlShareController`, `<fzl-share-dialog>` e `<fzl-members-roles-manager>`.
 */
export function createCaqdasShareAdapter({
  cloudController = null,
  getIncludePdfBinary = null,
  getHidePrivateNotes = null
} = {}) {
  return {
    loadPolicy() {
      const policy = researchStorage.getSharePolicy()
      const user = authService.getCurrentUser?.() || null
      return {
        ...policy,
        ownerEmail: policy.ownerEmail || String(user?.email || '').trim().toLowerCase(),
        ownerName: policy.ownerName || String(user?.name || '').trim()
      }
    },

    updateVisibility(visibility) {
      return researchStorage.updateSharePolicyMeta({ visibility })
    },

    inviteMember(input) {
      return researchStorage.upsertShareMember(input)
    },

    updateMemberRole(memberId, roleId) {
      return researchStorage.updateShareMemberRole(memberId, roleId)
    },

    revokeMember(memberId) {
      return researchStorage.revokeShareMember(memberId)
    },

    async createShareLink(input) {
      if (input.targetType === 'document' && input.targetId) {
        const includePdfBinary = typeof getIncludePdfBinary === 'function' ? Boolean(getIncludePdfBinary()) : false
        const hidePrivateNotes = typeof getHidePrivateNotes === 'function' ? Boolean(getHidePrivateNotes()) : false
        const result = await publishSharedDocumentLink(input.targetId, {
          visibility: input.visibility || 'link_readonly',
          note: input.note || '',
          includePdfBinary,
          hidePrivateNotes,
          cloudController
        })
        return result.link
      }

      const project = researchStorage.getProject()
      const ghCfg = getGithubConfig()
      const identity = resolveCurrentIdentity()
      const role = input.role || (input.visibility === 'private' ? 'co_researcher' : 'viewer')
      const url = buildProjectInviteUrl({
        baseUrl: getAppBaseUrl(),
        repo: ghCfg.repo || '',
        branch: ghCfg.branch || '',
        projectId: input.targetId || project?.id || 'proj-default',
        inviteId: `inv-${Date.now().toString(36)}`,
        role,
        ownerName: identity.name
      })
      return researchStorage.upsertShareLink({
        targetType: 'project',
        targetId: input.targetId || project?.id || 'proj-default',
        targetTitle: input.targetTitle || project?.name || 'Projeto de Pesquisa',
        visibility: input.visibility || 'private',
        role,
        provider: 'github',
        url,
        requiresLogin: (input.visibility || 'private') === 'private'
      })
    },

    revokeShareLink(linkId) {
      return researchStorage.revokeShareLink(linkId)
    },

    subscribe(listener) {
      if (typeof window === 'undefined' || typeof listener !== 'function') return () => {}
      window.addEventListener('caqdas-data-changed', listener)
      return () => window.removeEventListener('caqdas-data-changed', listener)
    }
  }
}

export { DEFAULT_SHARE_ROLES, buildSharedDocumentPayload, parseSharedDocumentPayload }
