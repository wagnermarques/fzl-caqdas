/**
 * Utilitários puros para planejamento de commits atômicos e assinatura de configuração GitHub.
 * Sem dependências de DOM (testável diretamente em `node --test`).
 */
import { stableSnapshotJson } from './corpus-sync-utils.js'

const SNAPSHOT_KEYS = ['projeto', 'documentos', 'trechos', 'grafo']

/**
 * Gera impressão digital curta e não-reversível do token para detectar trocas de token
 * sem expor o segredo em claro na memória ou em eventos.
 */
export function fingerprintToken(token) {
  const clean = String(token || '').trim()
  if (!clean) return '0'
  let hash = 0x811c9dc5
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${clean.length}:${(hash >>> 0).toString(16).padStart(8, '0')}`
}

/**
 * Filtra os arquivos de snapshot (`projeto`, `documentos`, `trechos`, `grafo`) cujo conteúdo
 * normalizado realmente difere do estado remoto anterior.
 */
export function computeChangedSnapshotEntries(files = {}, previousByKey = {}, paths = {}) {
  const changed = []
  for (const key of SNAPSHOT_KEYS) {
    const json = files?.[key]
    if (!json || typeof json !== 'object') continue
    const previous = previousByKey?.[key] || { sha: null, json: null }
    if (previous.json && stableSnapshotJson(previous.json) === stableSnapshotJson(json)) {
      continue
    }
    const path = paths?.[key]
    if (!path) continue
    changed.push({
      key,
      path,
      json,
      previous,
      content: `${JSON.stringify(json, null, 2)}\n`
    })
  }
  return changed
}

/**
 * Monta mensagem de commit única e legível para um ou múltiplos JSONs sincronizados.
 */
export function buildAtomicCommitMessage(changedEntries = [], projectName = '') {
  const safeName = String(projectName || '').trim() || 'Projeto'
  if (changedEntries.length === 1) {
    return `caqdas: atualiza ${changedEntries[0].key}.json de "${safeName}"`
  }
  const keys = changedEntries.map((entry) => entry.key)
  return `caqdas: sincroniza ${keys.join(', ')} de "${safeName}"`
}

/**
 * Indica se o status HTTP da API do GitHub representa conflito transitório de concorrência
 * (ref mudou durante o envio) passível de retry automático com novo pull+merge.
 */
export function isRetryableConflictStatus(status) {
  return status === 409 || status === 422
}
