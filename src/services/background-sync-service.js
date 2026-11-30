import { authService } from 'fzl-fund-appshell--lit'
import { userData } from './user-data-service.js'
import { getGithubConfig, isGithubConfigured, pullFromGithub, syncWithGithub } from './github-sync-service.js'

const AUTO_COOLDOWN_MS = 60_000

let bgState = {
  state: 'idle',
  message: '',
  lastPullAt: '',
  summary: null,
  error: '',
  scope: ''
}

let started = false
let inflightPromise = null
let lastAttemptAt = 0
let lastKnownScope = ''
let lastGithubSignature = ''
let isPulling = false

function emitState(patch) {
  bgState = { ...bgState, ...patch }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('caqdas-bg-sync-changed', { detail: { ...bgState } }))
  }
}

export function getBackgroundSyncState() {
  return { ...bgState }
}

/**
 * Executa sincronização completa (pull + push dos JSONs: projeto, documentos/tags, trechos e grafo)
 * exclusivamente no repositório privado do GitHub configurado pelo usuário.
 * Google Drive e OneDrive armazenam apenas os arquivos do corpus.
 */
export async function syncAllConfiguredTargets() {
  await userData.whenReady()
  const scope = userData.scope
  const cfg = getGithubConfig()

  if (!isGithubConfigured(cfg)) {
    const msg =
      'Dados salvos localmente. Configure o repositório privado do GitHub em Persistência & Sincronização para sincronizar projetos, tags e marcações entre aparelhos.'
    emitState({
      state: 'unconfigured',
      message: msg,
      error: '',
      scope
    })
    return {
      ok: false,
      unconfigured: true,
      localOnly: true,
      targets: [],
      errors: [],
      message: msg
    }
  }

  emitState({
    state: 'syncing',
    message: `Sincronizando projeto, tags e marcações com ${cfg.repo}…`,
    error: '',
    scope
  })

  const user = authService.getCurrentUser?.() || null

  isPulling = true
  try {
    const res = await syncWithGithub(user ? { name: user.name || '' } : undefined)
    const msg = res?.pushed
      ? `Sincronizado com GitHub (${cfg.repo}): ${res.pushed} arquivo(s) enviado(s).`
      : `Já em dia com GitHub (${cfg.repo}).`

    emitState({
      state: 'synced',
      message: msg,
      lastPullAt: new Date().toISOString(),
      error: '',
      scope
    })

    return {
      ok: true,
      unconfigured: false,
      localOnly: false,
      targets: ['GitHub'],
      errors: [],
      lastCommitUrl: res?.lastCommitUrl || '',
      message: msg
    }
  } catch (err) {
    const msg = err?.message || String(err)
    emitState({
      state: 'error',
      message: `Não foi possível sincronizar com o GitHub: ${msg}`,
      error: msg,
      scope
    })
    return {
      ok: false,
      unconfigured: false,
      localOnly: false,
      targets: [],
      errors: [msg],
      message: `Não foi possível sincronizar com o GitHub: ${msg}`
    }
  } finally {
    isPulling = false
  }
}

function currentGithubSignature() {
  const cfg = getGithubConfig()
  return `${userData.scope}|${cfg.repo}|${Boolean(cfg.token)}`
}

function formatSyncMessage(ghRes) {
  if (!ghRes || ghRes.skipped || ghRes.error || ghRes.aborted) {
    return 'Sincronização em dia.'
  }
  if (!ghRes.found) {
    return 'Repositório conectado (ainda sem arquivos do projeto).'
  }

  const parts = [
    ghRes.docsAdded && `${ghRes.docsAdded} documento(s)`,
    ghRes.added && `${ghRes.added} marcação(ões) nova(s)`,
    ghRes.updated && `${ghRes.updated} atualizada(s)`,
    ghRes.removed && `${ghRes.removed} removida(s)`,
    ghRes.graphAdded && `${ghRes.graphAdded} relação(ões) do grafo`,
    ghRes.graphUpdated && `${ghRes.graphUpdated} relação(ões) atualizada(s)`
  ].filter(Boolean)

  return parts.length
    ? `Sincronizado (GitHub): ${parts.join(', ')}.`
    : 'Projeto, tags e marcações em dia com GitHub.'
}

async function runPull({ force = false } = {}) {
  await userData.whenReady()
  const scope = userData.scope

  if (!isGithubConfigured()) {
    emitState({
      state: 'unconfigured',
      message: 'Configure o repositório privado do GitHub para sincronizar projetos, tags e marcações.',
      summary: null,
      error: '',
      scope
    })
    return { skipped: true, reason: 'unconfigured' }
  }

  if (!force && typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { skipped: true, reason: 'offline' }
  }

  const now = Date.now()
  if (!force && bgState.scope === scope && now - lastAttemptAt < AUTO_COOLDOWN_MS) {
    return { skipped: true, reason: 'cooldown' }
  }

  lastAttemptAt = now
  emitState({
    state: 'syncing',
    message: 'Buscando projetos, tags e marcações no GitHub…',
    error: '',
    scope
  })

  isPulling = true
  try {
    let ghRes
    try {
      ghRes = await pullFromGithub()
    } catch (err) {
      const msg = err?.message || String(err)
      console.warn('[FZL CAQDAS] Falha na sincronização em background do GitHub:', msg)
      emitState({
        state: 'error',
        message: `Não foi possível sincronizar com o GitHub: ${msg}`,
        error: msg,
        scope
      })
      return { error: msg }
    }

    if (userData.scope !== scope || ghRes?.aborted) {
      return { aborted: true }
    }

    const summary = {
      found: Boolean(ghRes?.found),
      docsAdded: ghRes?.docsAdded || 0,
      added: ghRes?.added || 0,
      updated: ghRes?.updated || 0,
      removed: ghRes?.removed || 0,
      graphAdded: ghRes?.graphAdded || 0,
      graphUpdated: ghRes?.graphUpdated || 0,
      github: ghRes
    }

    emitState({
      state: 'synced',
      message: formatSyncMessage(ghRes),
      lastPullAt: new Date().toISOString(),
      summary,
      error: '',
      scope
    })
    return summary
  } finally {
    isPulling = false
  }
}

/**
 * Executa sincronização em segundo plano (apenas pull do repositório privado do GitHub).
 * Deduplica execuções simultâneas e aplica cooldown para gatilhos automáticos.
 */
export function triggerBackgroundPull({ force = false, reason = 'manual' } = {}) {
  if (inflightPromise) {
    if (!force) return inflightPromise
    return inflightPromise.catch(() => null).then(() => triggerBackgroundPull({ force: true, reason }))
  }
  const task = runPull({ force, reason }).finally(() => {
    if (inflightPromise === task) inflightPromise = null
  })
  inflightPromise = task
  return task
}

/**
 * Inicia a sincronização automática em background com o repositório privado do GitHub
 * ao abrir o aplicativo, autenticar/trocar de conta, configurar o GitHub ou voltar à aba.
 */
export function startBackgroundSync() {
  if (started || typeof window === 'undefined') return
  started = true
  lastKnownScope = userData.scope
  lastGithubSignature = currentGithubSignature()

  userData.subscribe(() => {
    const nextScope = userData.scope
    if (nextScope === lastKnownScope) return
    lastKnownScope = nextScope
    lastGithubSignature = currentGithubSignature()
    lastAttemptAt = 0
    void triggerBackgroundPull({ force: true, reason: 'scope-change' })
  })

  authService.subscribe((user, reason) => {
    if (reason === 'socialAuthConfig' || !user) return
    setTimeout(() => {
      lastAttemptAt = 0
      void triggerBackgroundPull({ force: true, reason: 'auth-login' })
    }, 400)
  })

  window.addEventListener('caqdas-github-changed', () => {
    const nextSig = currentGithubSignature()
    if (nextSig === lastGithubSignature) return
    lastGithubSignature = nextSig
    lastAttemptAt = 0
    void triggerBackgroundPull({ force: true, reason: 'config-saved' })
  })

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void triggerBackgroundPull({ force: false, reason: 'visibility' })
      }
    })
  }

  window.addEventListener('online', () => {
    void triggerBackgroundPull({ force: false, reason: 'online' })
  })

  void triggerBackgroundPull({ force: true, reason: 'startup' })
}
