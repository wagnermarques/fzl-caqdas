/**
 * Persistência dos trechos no GitHub (tarefa 4.0.6).
 *
 * Cada pesquisador usa o PRÓPRIO repositório privado (ex.: `usuario/evasao-caqdas`):
 * a separação por usuário vem do dono do repositório, e todos os JSONs do app
 * ficam centralizados na pasta canônica `projetos/proj-default/`:
 *
 *   projetos/proj-default/
 *     projeto.json     ← projetos cadastrados (`projects[]`), projeto ativo (`activeProjectId`) e filtros por tags
 *     documentos.json  ← metadados dos materiais do corpus, `tags` e links para os arquivos no Drive/OneDrive
 *     trechos.json     ← trechos (schema caqdas-trechos/v1), com marcas de exclusão e códigos
 *     grafo.json       ← posições de nós e inter-relações temáticas (schema caqdas-grafo/v1)
 *
 * O acesso é por token pessoal fine-grained (Contents: read/write só nesse repositório),
 * digitado pelo próprio usuário e guardado no escopo dele no navegador (FzlUserDataController):
 * outro usuário do mesmo navegador não o vê, e o logout apaga.
 *
 * "Sincronizar" = baixa trechos.json e grafo.json → mescla (o mais recente vence; exclusões propagam) →
 * envia os quatro arquivos. Arquivos sem mudança não geram commit.
 */
import { userData } from './user-data-service.js'
import { researchStorage, EXCERPT_SCHEMA, GRAPH_SCHEMA } from './storage-service.js'
import {
  PROJECT_SCHEMA,
  DOCUMENTS_SCHEMA,
  buildProjectSnapshotFiles,
  applyRemoteProjectSnapshot
} from './corpus-sync-utils.js'
import {
  computeChangedSnapshotEntries,
  buildAtomicCommitMessage,
  isRetryableConflictStatus
} from './github-sync-utils.js'

const CONFIG_KEY = 'github_sync_v1'
const API = 'https://api.github.com'
const DEFAULT_CONFIG = Object.freeze({
  repo: '',
  branch: '',
  token: '',
  autoSync: true,
  lastSyncAt: '',
  lastCommitUrl: ''
})

export { PROJECT_SCHEMA, DOCUMENTS_SCHEMA }

export function getGithubConfig() {
  try {
    const raw = userData.getItem(CONFIG_KEY)
    return { ...DEFAULT_CONFIG, ...(raw ? JSON.parse(raw) : {}) }
  } catch {
    return { ...DEFAULT_CONFIG }
  }
}

export function saveGithubConfig(patch) {
  const next = { ...getGithubConfig(), ...patch }
  next.repo = normalizeRepo(next.repo)
  next.branch = String(next.branch || '').trim()
  next.token = String(next.token || '').trim()
  next.autoSync = next.autoSync !== false
  userData.setItem(CONFIG_KEY, JSON.stringify(next))
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('caqdas-github-changed', { detail: { ...next, token: next.token ? '***' : '' } }))
  }
  return next
}

export function isGithubConfigured(cfg = getGithubConfig()) {
  return Boolean(cfg.token && /^[\w.-]+\/[\w.-]+$/.test(cfg.repo))
}

export function isGithubAutoSyncEnabled(cfg = getGithubConfig()) {
  return cfg.autoSync !== false
}

/** Aceita "dono/repo", URL https://github.com/dono/repo(.git) ou git@github.com:dono/repo.git. */
export function normalizeRepo(value) {
  let v = String(value || '').trim()
  v = v.replace(/^git@github\.com:/i, '').replace(/^https?:\/\/(www\.)?github\.com\//i, '')
  v = v.replace(/\.git$/i, '').replace(/\/+$/, '')
  const [owner, repo] = v.split('/')
  return owner && repo ? `${owner}/${repo}` : v
}

export const WORKSPACE_SYNC_FOLDER = 'projetos/proj-default'

/** Pasta canônica única no repositório GitHub (evita fragmentar projetos/tags em subpastas separadas). */
export function projectFolder(_project = null) {
  return WORKSPACE_SYNC_FOLDER
}

// --- HTTP ------------------------------------------------------------------------------
class GithubError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

async function gh(cfg, path, { method = 'GET', body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  })
  if (res.status === 404) return null
  if (!res.ok) {
    let detail = ''
    try {
      detail = (await res.json())?.message || ''
    } catch {
      // sem corpo
    }
    throw new GithubError(explain(res.status, detail), res.status)
  }
  return res.status === 204 ? {} : res.json()
}

function explain(status, detail) {
  if (status === 401) return 'Token inválido ou expirado. Gere um novo token no GitHub.'
  if (status === 403) return `Sem permissão no repositório (o token precisa de "Contents: Read and write"). ${detail}`.trim()
  if (status === 409) return 'O arquivo mudou no GitHub durante o envio. Tente sincronizar de novo.'
  if (status === 422) return `O GitHub recusou o envio: ${detail}`
  return `Erro do GitHub (${status})${detail ? `: ${detail}` : ''}`
}

const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/')

function toBase64(text) {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

function fromBase64(b64) {
  const binary = atob(String(b64 || '').replace(/\s/g, ''))
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)))
}

const refQuery = (cfg) => (cfg.branch ? `?ref=${encodeURIComponent(cfg.branch)}` : '')

async function readJson(cfg, path) {
  const file = await gh(cfg, `/repos/${cfg.repo}/contents/${encodePath(path)}${refQuery(cfg)}`)
  if (!file || Array.isArray(file)) return { sha: null, json: null }
  try {
    return { sha: file.sha, json: JSON.parse(fromBase64(file.content)) }
  } catch {
    throw new GithubError(`O arquivo ${path} no GitHub não é um JSON válido.`)
  }
}

async function writeJson(cfg, path, content, previous, message) {
  const result = await gh(cfg, `/repos/${cfg.repo}/contents/${encodePath(path)}`, {
    method: 'PUT',
    body: {
      message,
      content: toBase64(content),
      ...(previous?.sha ? { sha: previous.sha } : {}),
      ...(cfg.branch ? { branch: cfg.branch } : {})
    }
  })
  return result?.commit?.html_url || ''
}

async function commitEntriesAtomically(cfg, entries, message) {
  let branch = cfg.branch
  if (!branch) {
    const repoInfo = await gh(cfg, `/repos/${cfg.repo}`)
    if (!repoInfo) throw new GithubError(`Repositório ${cfg.repo} não encontrado.`)
    branch = repoInfo.default_branch || 'main'
  }

  const ref = await gh(cfg, `/repos/${cfg.repo}/git/ref/heads/${encodePath(branch)}`)
  const headSha = ref?.object?.sha
  if (!headSha) return null

  const headCommit = await gh(cfg, `/repos/${cfg.repo}/git/commits/${headSha}`)
  const baseTreeSha = headCommit?.tree?.sha
  if (!baseTreeSha) return null

  const blobs = await Promise.all(
    entries.map((entry) =>
      gh(cfg, `/repos/${cfg.repo}/git/blobs`, {
        method: 'POST',
        body: { content: toBase64(entry.content), encoding: 'base64' }
      })
    )
  )

  const tree = await gh(cfg, `/repos/${cfg.repo}/git/trees`, {
    method: 'POST',
    body: {
      base_tree: baseTreeSha,
      tree: entries.map((entry, idx) => ({
        path: entry.path,
        mode: '100644',
        type: 'blob',
        sha: blobs[idx].sha
      }))
    }
  })

  const commit = await gh(cfg, `/repos/${cfg.repo}/git/commits`, {
    method: 'POST',
    body: {
      message,
      tree: tree.sha,
      parents: [headSha]
    }
  })

  await gh(cfg, `/repos/${cfg.repo}/git/refs/heads/${encodePath(branch)}`, {
    method: 'PATCH',
    body: {
      sha: commit.sha,
      force: false
    }
  })

  return `https://github.com/${cfg.repo}/commit/${commit.sha}`
}

// --- operações ---------------------------------------------------------------------------

/** Confere token e repositório. Avisa se o repositório for público (dados de pesquisa). */
export async function testGithubConnection(cfg = getGithubConfig()) {
  if (!isGithubConfigured(cfg)) throw new GithubError('Informe o repositório (dono/nome) e o token.')
  const repo = await gh(cfg, `/repos/${cfg.repo}`)
  if (!repo) throw new GithubError(`Repositório ${cfg.repo} não encontrado (ou o token não tem acesso a ele).`)
  const canWrite = repo.permissions ? Boolean(repo.permissions.push || repo.permissions.admin) : true
  return {
    fullName: repo.full_name,
    private: Boolean(repo.private),
    defaultBranch: repo.default_branch,
    canWrite,
    url: repo.html_url
  }
}

function buildFiles(author) {
  const project = researchStorage.getProject() || {}
  const snapshot = buildProjectSnapshotFiles({
    project,
    projects: researchStorage.getProjects(),
    activeProjectId: researchStorage.getActiveProjectId(),
    categories: researchStorage.getCategories(),
    memos: researchStorage.getMemos(),
    hypotheses: researchStorage.getHypotheses(),
    deletedHypotheses: researchStorage.getDeletedHypotheses(),
    sharePolicy: researchStorage.getSharePolicy(),
    documents: researchStorage.getAllDocuments(),
    excerpts: researchStorage.exportExcerpts({ onlyUploadedDocs: true }),
    grafo: researchStorage.exportExcerptGraph({ onlyUploadedDocs: true }),
    author,
    onlyUploadedDocs: true
  })
  return {
    folder: projectFolder(project),
    ...snapshot
  }
}

/**
 * Baixa e mescla projeto, documentos, códigos, trechos e o grafo do GitHub (sem enviar nada).
 */
export async function pullFromGithub() {
  const cfg = getGithubConfig()
  if (!isGithubConfigured(cfg)) throw new GithubError('Configure o GitHub em Persistência antes de sincronizar.')
  const scopeBefore = userData.scope
  const folder = projectFolder(researchStorage.getProject())
  const paths = {
    projeto: `${folder}/projeto.json`,
    documentos: `${folder}/documentos.json`,
    trechos: `${folder}/trechos.json`,
    grafo: `${folder}/grafo.json`
  }
  const [remoteProjeto, remoteDocs, remoteTrechos, remoteGrafo] = await Promise.all([
    readJson(cfg, paths.projeto),
    readJson(cfg, paths.documentos),
    readJson(cfg, paths.trechos),
    readJson(cfg, paths.grafo)
  ])
  if (userData.scope !== scopeBefore) {
    return {
      found: false,
      aborted: true,
      docsAdded: 0,
      codesAdded: 0,
      categoriesAdded: 0,
      memosAdded: 0,
      hypothesesAdded: 0,
      hypothesesUpdated: 0,
      hypothesesRemoved: 0,
      sharePolicyUpdated: false,
      added: 0,
      updated: 0,
      removed: 0,
      skipped: 0,
      graphAdded: 0,
      graphUpdated: 0,
      graphRemoved: 0
    }
  }
  if (!remoteProjeto.json && !remoteDocs.json && !remoteTrechos.json && !remoteGrafo.json) {
    return {
      found: false,
      docsAdded: 0,
      codesAdded: 0,
      categoriesAdded: 0,
      memosAdded: 0,
      hypothesesAdded: 0,
      hypothesesUpdated: 0,
      hypothesesRemoved: 0,
      sharePolicyUpdated: false,
      added: 0,
      updated: 0,
      removed: 0,
      skipped: 0,
      graphAdded: 0,
      graphUpdated: 0,
      graphRemoved: 0
    }
  }
  try {
    return applyRemoteProjectSnapshot({
      remoteProjeto: remoteProjeto.json,
      remoteDocs: remoteDocs.json,
      remoteTrechos: remoteTrechos.json,
      remoteGrafo: remoteGrafo.json,
      storage: researchStorage,
      excerptSchema: EXCERPT_SCHEMA,
      graphSchema: GRAPH_SCHEMA,
      labelPrefix: `${folder}/`,
      onlyUploadedDocs: true
    })
  } catch (err) {
    throw new GithubError(err.message)
  }
}

/**
 * Sincroniza: baixa e mescla projeto/documentos/trechos/grafo, depois envia os arquivos
 * modificados em 1 único commit atômico (com fallback para repo vazio e retry em conflito).
 * @param {{ name?: string }} [author] quem está gravando (só o nome; o e-mail não vai para o repositório)
 */
export async function syncWithGithub(author) {
  const cfg = getGithubConfig()
  if (!isGithubConfigured(cfg)) throw new GithubError('Configure o GitHub em Persistência antes de sincronizar.')
  const scopeBefore = userData.scope
  const folder = projectFolder(researchStorage.getProject())
  const paths = {
    projeto: `${folder}/projeto.json`,
    documentos: `${folder}/documentos.json`,
    trechos: `${folder}/trechos.json`,
    grafo: `${folder}/grafo.json`
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const [remoteProjeto, remoteDocs, remoteTrechos, remoteGrafo] = await Promise.all([
      readJson(cfg, paths.projeto),
      readJson(cfg, paths.documentos),
      readJson(cfg, paths.trechos),
      readJson(cfg, paths.grafo)
    ])
    if (userData.scope !== scopeBefore) {
      throw new GithubError('A conta ativa mudou durante a sincronização.')
    }

    let applied
    try {
      applied = applyRemoteProjectSnapshot({
        remoteProjeto: remoteProjeto.json,
        remoteDocs: remoteDocs.json,
        remoteTrechos: remoteTrechos.json,
        remoteGrafo: remoteGrafo.json,
        storage: researchStorage,
        excerptSchema: EXCERPT_SCHEMA,
        graphSchema: GRAPH_SCHEMA,
        labelPrefix: `${folder}/`,
        onlyUploadedDocs: true
      })
    } catch (err) {
      throw new GithubError(err.message)
    }

    const files = buildFiles(author)
    const name = files.projeto.project.name || files.projeto.project.id
    const previousByKey = {
      projeto: remoteProjeto,
      documentos: remoteDocs,
      trechos: remoteTrechos,
      grafo: remoteGrafo
    }
    const changedEntries = computeChangedSnapshotEntries(files, previousByKey, paths)

    let commitUrl = ''
    let commitCount = 0
    if (changedEntries.length > 0) {
      const message = buildAtomicCommitMessage(changedEntries, name)
      try {
        const atomicUrl = await commitEntriesAtomically(cfg, changedEntries, message)
        if (atomicUrl) {
          commitUrl = atomicUrl
          commitCount = 1
        } else {
          // Fallback para repositório recém-criado sem nenhum commit/ref inicial.
          const fallbackUrls = []
          for (const entry of changedEntries) {
            const url = await writeJson(
              cfg,
              entry.path,
              entry.content,
              entry.previous,
              `caqdas: atualiza ${entry.key}.json de "${name}"`
            )
            if (url) fallbackUrls.push(url)
          }
          commitUrl = fallbackUrls.at(-1) || ''
          commitCount = fallbackUrls.length
        }
      } catch (err) {
        if (attempt === 0 && isRetryableConflictStatus(err?.status)) {
          continue
        }
        throw err
      }
    }

    const lastCommitUrl = commitUrl || getGithubConfig().lastCommitUrl
    saveGithubConfig({ lastSyncAt: new Date().toISOString(), lastCommitUrl })
    return {
      ...applied,
      pushed: changedEntries.length,
      commitCount,
      folder,
      excerptCount: files.trechos.excerpts.length,
      relationCount: files.grafo.relations.length,
      lastCommitUrl
    }
  }
}
