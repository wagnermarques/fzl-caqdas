import { authService } from 'fzl-fund-appshell--lit'
import { userData } from './user-data-service.js'
import {
  getGithubConfig,
  isGithubConfigured,
  isGithubAutoSyncEnabled,
  pullFromGithub,
  syncWithGithub
} from './github-sync-service.js'
import { fingerprintToken } from './github-sync-utils.js'

const AUTO_COOLDOWN_MS = 15_000
const AUTO_PUSH_DEBOUNCE_MS = 5_000

let bgState = {
  state: 'idle',
  message: '',
  lastPullAt: '',
  summary: null,
  error: '',
  scope: '',
  pending: false
}

let started = false
let inflightPromise = null
let lastAttemptAt = 0
let lastKnownScope = ''
let lastGithubSignature = ''
let isPulling = false
let hasPendingLocalChanges = false
let pushDebounceTimer = null
let mutationGeneration = 0

function emitState(patch) {
  bgState = { ...bgState, ...patch }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('caqdas-bg-sync-changed', { detail: { ...bgState } }))
  }
}

export function getBackgroundSyncState() {
  return { ...bgState }
}

function clearPushDebounce() {
  if (pushDebounceTimer !== null) {
    clearTimeout(pushDebounceTimer)
    pushDebounceTimer = null
  }
}

function scheduleAutoPush(delayMs = AUTO_PUSH_DEBOUNCE_MS) {
  clearPushDebounce()
  pushDebounceTimer = setTimeout(() => {
    pushDebounceTimer = null
    if (hasPendingLocalChanges && isGithubConfigured() && isGithubAutoSyncEnabled()) {
      void syncAllConfiguredTargets()
    }
  }, delayMs)
}

async function executeSyncAllTargets() {
  clearPushDebounce()
  await userData.whenReady()
  const scope = userData.scope
  const cfg = getGithubConfig()

  if (!isGithubConfigured(cfg)) {
    const msg = hasPendingLocalChanges
      ? 'Alterações salvas localmente. Configure o GitHub em Persistência para sincronizar entre aparelhos.'
      : 'Dados salvos localmente. Configure o repositório privado do GitHub em Persistência & Sincronização para sincronizar projetos, tags e marcações entre aparelhos.'
    emitState({
      state: 'unconfigured',
      message: msg,
      error: '',
      pending: hasPendingLocalChanges,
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

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const msg = 'Salvo localmente — será enviado ao GitHub quando a conexão voltar.'
    emitState({
      state: 'offline-pending',
      message: msg,
      error: '',
      pending: hasPendingLocalChanges,
      scope
    })
    return {
      ok: false,
      unconfigured: false,
      localOnly: true,
      offline: true,
      targets: [],
      errors: [],
      message: msg
    }
  }

  const genBefore = mutationGeneration
  emitState({
    state: 'syncing',
    message: `Sincronizando projeto, tags e marcações com ${cfg.repo}…`,
    error: '',
    pending: hasPendingLocalChanges,
    scope
  })

  const user = authService.getCurrentUser?.() || null

  isPulling = true
  try {
    const res = await syncWithGithub(user ? { name: user.name || '' } : undefined)
    const stillDirty = mutationGeneration !== genBefore
    hasPendingLocalChanges = stillDirty
    const msg = res?.pushed
      ? `Sincronizado com GitHub (${cfg.repo}): ${res.pushed} arquivo(s) enviado(s).`
      : `Já em dia com GitHub (${cfg.repo}).`

    emitState({
      state: stillDirty ? 'pending' : 'synced',
      message: stillDirty ? 'Novas alterações locais aguardando envio ao GitHub…' : msg,
      lastPullAt: new Date().toISOString(),
      pending: stillDirty,
      error: '',
      scope
    })

    if (stillDirty && isGithubAutoSyncEnabled()) {
      scheduleAutoPush()
    }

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
    hasPendingLocalChanges = true
    emitState({
      state: 'error',
      message: `Não foi possível sincronizar com o GitHub: ${msg}`,
      error: msg,
      pending: true,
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

/**
 * Executa sincronização completa (pull + push atômico dos JSONs: projeto, documentos/tags, trechos e grafo)
 * exclusivamente no repositório privado do GitHub configurado pelo usuário.
 * Serializa chamadas com qualquer operação de pull/push em andamento.
 */
export function syncAllConfiguredTargets() {
  clearPushDebounce()
  const prev = inflightPromise ? inflightPromise.catch(() => null) : Promise.resolve()
  const task = prev.then(() => executeSyncAllTargets()).finally(() => {
    if (inflightPromise === task) inflightPromise = null
  })
  inflightPromise = task
  return task
}

function currentGithubSignature() {
  const cfg = getGithubConfig()
  return `${userData.scope}|${cfg.repo}|${cfg.branch || ''}|${fingerprintToken(cfg.token)}`
}

function formatSyncMessage(ghRes) {
  if (!ghRes || ghRes.skipped || ghRes.error || ghRes.aborted) {
    return 'Sincronização em dia.'
  }
  if (!ghRes.found) {
    return 'Repositório conectado (ainda sem arquivos do projeto).'
  }

  const parts = [
    ghRes.projectUpdated && 'projeto atualizado',
    ghRes.docsAdded && `${ghRes.docsAdded} doc(s) novo(s)`,
    ghRes.docsUpdated && `${ghRes.docsUpdated} doc(s) atualizado(s)`,
    ghRes.codesAdded && `${ghRes.codesAdded} código(s)`,
    ghRes.categoriesAdded && `${ghRes.categoriesAdded} categoria(s)`,
    ghRes.memosAdded && `${ghRes.memosAdded} memo(s)`,
    ghRes.hypothesesAdded && `${ghRes.hypothesesAdded} hipótese(s) nova(s)`,
    ghRes.hypothesesUpdated && `${ghRes.hypothesesUpdated} hipótese(s) atualizada(s)`,
    ghRes.sharePolicyUpdated && 'permissões de compartilhamento atualizadas',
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
      message: hasPendingLocalChanges
        ? 'Alterações salvas localmente. Configure o GitHub em Persistência para sincronizar entre aparelhos.'
        : 'Configure o repositório privado do GitHub para sincronizar projetos, tags e marcações.',
      summary: null,
      error: '',
      pending: hasPendingLocalChanges,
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
    pending: hasPendingLocalChanges,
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
        pending: hasPendingLocalChanges,
        scope
      })
      return { error: msg }
    }

    if (userData.scope !== scope || ghRes?.aborted) {
      return { aborted: true }
    }

    const summary = {
      found: Boolean(ghRes?.found),
      projectUpdated: Boolean(ghRes?.projectUpdated),
      docsAdded: ghRes?.docsAdded || 0,
      docsUpdated: ghRes?.docsUpdated || 0,
      codesAdded: ghRes?.codesAdded || 0,
      categoriesAdded: ghRes?.categoriesAdded || 0,
      memosAdded: ghRes?.memosAdded || 0,
      hypothesesAdded: ghRes?.hypothesesAdded || 0,
      hypothesesUpdated: ghRes?.hypothesesUpdated || 0,
      hypothesesRemoved: ghRes?.hypothesesRemoved || 0,
      sharePolicyUpdated: Boolean(ghRes?.sharePolicyUpdated),
      added: ghRes?.added || 0,
      updated: ghRes?.updated || 0,
      removed: ghRes?.removed || 0,
      graphAdded: ghRes?.graphAdded || 0,
      graphUpdated: ghRes?.graphUpdated || 0,
      github: ghRes
    }

    emitState({
      state: hasPendingLocalChanges ? 'pending' : 'synced',
      message: hasPendingLocalChanges
        ? 'Dados trazidos do GitHub; alterações locais aguardando envio…'
        : formatSyncMessage(ghRes),
      lastPullAt: new Date().toISOString(),
      summary,
      pending: hasPendingLocalChanges,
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

function handleLocalMutation() {
  if (isPulling) return
  mutationGeneration++
  hasPendingLocalChanges = true
  const scope = userData.scope
  const cfg = getGithubConfig()

  if (!isGithubConfigured(cfg)) {
    clearPushDebounce()
    emitState({
      state: 'unconfigured',
      pending: true,
      message: 'Alterações salvas localmente. Configure o GitHub em Persistência para sincronizar entre aparelhos.',
      error: '',
      scope
    })
    return
  }

  if (!isGithubAutoSyncEnabled(cfg)) {
    clearPushDebounce()
    emitState({
      state: 'pending',
      pending: true,
      message: 'Alterações locais pendentes (auto-sync pausado).',
      error: '',
      scope
    })
    return
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    clearPushDebounce()
    emitState({
      state: 'offline-pending',
      pending: true,
      message: 'Salvo localmente — será enviado ao GitHub quando a conexão voltar.',
      error: '',
      scope
    })
    return
  }

  emitState({
    state: 'pending',
    pending: true,
    message: 'Salvando alterações no GitHub em instantes…',
    error: '',
    scope
  })
  scheduleAutoPush()
}

/**
 * Inicia a sincronização automática em background com o repositório privado do GitHub:
 * - pull automático ao abrir, trocar conta/token, voltar à aba ou reconectar;
 * - auto-push com debounce (5 s) após edições locais de projeto, tags, códigos, trechos ou grafo.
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
    clearPushDebounce()
    hasPendingLocalChanges = false
    mutationGeneration = 0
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
    const cfg = getGithubConfig()
    const nextSig = currentGithubSignature()
    if (nextSig !== lastGithubSignature) {
      lastGithubSignature = nextSig
      lastAttemptAt = 0
      void triggerBackgroundPull({ force: true, reason: 'config-saved' })
      if (hasPendingLocalChanges && isGithubConfigured(cfg) && isGithubAutoSyncEnabled(cfg)) {
        scheduleAutoPush(1500)
      }
      return
    }
    if (!isGithubAutoSyncEnabled(cfg)) {
      clearPushDebounce()
      if (hasPendingLocalChanges) {
        emitState({
          state: 'pending',
          pending: true,
          message: 'Alterações locais pendentes (auto-sync pausado).',
          error: '',
          scope: userData.scope
        })
      }
    } else if (hasPendingLocalChanges && isGithubConfigured(cfg)) {
      emitState({
        state: 'pending',
        pending: true,
        message: 'Salvando alterações no GitHub em instantes…',
        error: '',
        scope: userData.scope
      })
      scheduleAutoPush(1000)
    }
  })

  window.addEventListener('caqdas-local-mutation', handleLocalMutation)

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        if (hasPendingLocalChanges && isGithubConfigured() && isGithubAutoSyncEnabled()) {
          clearPushDebounce()
          void syncAllConfiguredTargets()
        }
        return
      }
      if (document.visibilityState === 'visible') {
        if (hasPendingLocalChanges && isGithubConfigured() && isGithubAutoSyncEnabled()) {
          void syncAllConfiguredTargets()
        } else {
          void triggerBackgroundPull({ force: false, reason: 'visibility' })
        }
      }
    })
  }

  window.addEventListener('pagehide', () => {
    if (hasPendingLocalChanges && isGithubConfigured() && isGithubAutoSyncEnabled()) {
      clearPushDebounce()
      void syncAllConfiguredTargets()
    }
  })

  window.addEventListener('online', () => {
    if (hasPendingLocalChanges && isGithubConfigured() && isGithubAutoSyncEnabled()) {
      void syncAllConfiguredTargets()
    } else {
      void triggerBackgroundPull({ force: false, reason: 'online' })
    }
  })

  void triggerBackgroundPull({ force: true, reason: 'startup' })
}
