/**
 * Serviço de sessão colaborativa e papel ativo (RBAC) do FZL CAQDAS.
 *
 * - Controla o papel ativo (`owner`, `advisor`, `co_researcher`, `viewer`) e expõe
 *   `can(permission)` para guardas reativos nas views.
 * - Suporta conexão colaborativa SEM isolamento de usuário: quando um convidado com papel
 *   de edição (`advisor` ou `co_researcher`) aceita um convite, conecta-se ao mesmo
 *   repositório privado GitHub do projeto e sincroniza bidirecionalmente.
 * - Fornece o carimbo de autoria `getAuthorStamp()` (`createdBy` / `updatedBy`).
 */

import { authService } from 'fzl-fund-appshell--lit'
import { userData } from './user-data-service.js'
import { researchStorage } from './storage-service.js'
import { getGithubConfig, saveGithubConfig, syncWithGithub } from './github-sync-service.js'
import {
  DEFAULT_SHARE_ROLES,
  getShareRoleMeta,
  canRolePerform,
  resolveUserRoleInPolicy,
  normalizeAuthorAttribution
} from './share-utils.js'

const SESSION_KEY = 'caqdas_collab_session_v1'
const SESSION_EVENT = 'caqdas-role-session-changed'

const DEFAULT_SESSION = Object.freeze({
  mode: 'personal', // 'personal' | 'collaborative' | 'readonly_preview'
  repo: '',
  branch: '',
  projectId: '',
  projectName: '',
  ownerName: '',
  roleId: 'owner',
  inviteId: '',
  joinedAt: ''
})

function notifySessionChanged(session) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail: session }))
  }
}

export function getCollabSession() {
  try {
    const raw = userData.getItem(SESSION_KEY)
    if (!raw) return { ...DEFAULT_SESSION }
    return { ...DEFAULT_SESSION, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULT_SESSION }
  }
}

export function saveCollabSession(patch = {}) {
  const next = { ...getCollabSession(), ...patch }
  userData.setItem(SESSION_KEY, JSON.stringify(next))
  notifySessionChanged(next)
  return next
}

/**
 * Resolve o papel ativo do usuário na sessão atual.
 */
export function getActiveRole() {
  const session = getCollabSession()
  if (session.mode === 'readonly_preview') {
    return getShareRoleMeta('viewer')
  }

  const user = authService.getCurrentUser?.() || null
  const policy = researchStorage.getSharePolicy()

  if (session.mode === 'collaborative') {
    const resolved = user
      ? resolveUserRoleInPolicy(policy, { email: user.email, githubLogin: user.githubLogin })
      : null
    if (resolved) return resolved
    return getShareRoleMeta(session.roleId || 'co_researcher')
  }

  // Modo pessoal padrão: pesquisador titular no seu próprio espaço
  return getShareRoleMeta('owner')
}

/**
 * Verifica se o usuário atual possui a permissão solicitada (ex.: `edit_excerpts`, `delete_corpus`, `manage_members`).
 */
export function canPerform(permission) {
  const role = getActiveRole()
  return canRolePerform(role.id, permission, DEFAULT_SHARE_ROLES)
}

/**
 * Retorna o carimbo de autoria (`createdBy` / `updatedBy`) do usuário atual.
 */
export function getCurrentAuthorStamp() {
  const user = authService.getCurrentUser?.() || null
  const policy = researchStorage.getSharePolicy()
  const role = getActiveRole()
  return normalizeAuthorAttribution({
    name: user?.name || (role.id === 'owner' ? policy.ownerName || 'Pesquisador(a) Titular' : role.label),
    email: user?.email || (role.id === 'owner' ? policy.ownerEmail || '' : ''),
    role: role.id
  })
}

/**
 * Aceita um convite colaborativo (sem isolamento de usuário):
 * conecta o app diretamente ao repositório privado GitHub do projeto e dispara pull/push bidirecional.
 */
export async function acceptCollaborativeInvite({
  repo,
  branch = '',
  token = '',
  projectId = 'proj-default',
  inviteId = '',
  roleId = 'co_researcher',
  ownerName = ''
} = {}) {
  const roleMeta = getShareRoleMeta(roleId)
  const cleanRepo = String(repo || '').trim()
  if (!cleanRepo) {
    throw new Error('Informe o repositório GitHub do projeto compartilhado (ex.: pesquisador/meu-estudo).')
  }

  const existingCfg = getGithubConfig()
  const effectiveToken = String(token || existingCfg.token || '').trim()
  if (!effectiveToken) {
    throw new Error('Informe um token pessoal do GitHub com acesso ao repositório do projeto para sincronizar.')
  }

  saveGithubConfig({
    repo: cleanRepo,
    branch: String(branch || existingCfg.branch || '').trim(),
    token: effectiveToken,
    autoSync: true
  })

  const syncResult = await syncWithGithub()

  // Ativa o projeto especificado, se existir após o pull
  if (projectId) {
    const projects = researchStorage.getProjects()
    if (projects.some((p) => p.id === projectId)) {
      researchStorage.setActiveProject(projectId)
    }
  }

  const activeProject = researchStorage.getProject()
  const policy = researchStorage.getSharePolicy()
  const user = authService.getCurrentUser?.() || null

  // Marca membro como ativo na política se o e-mail corresponder
  if (user?.email) {
    const member = policy.members.find((m) => m.email === String(user.email).trim().toLowerCase())
    if (member && member.status !== 'active') {
      researchStorage.upsertShareMember({ ...member, status: 'active' })
    }
  }

  const session = saveCollabSession({
    mode: roleMeta.canEdit ? 'collaborative' : 'readonly_preview',
    repo: cleanRepo,
    branch: String(branch || '').trim(),
    projectId: activeProject?.id || projectId,
    projectName: activeProject?.name || 'Projeto Compartilhado',
    ownerName: ownerName || policy.ownerName || cleanRepo.split('/')[0],
    roleId: roleMeta.id,
    inviteId,
    joinedAt: new Date().toISOString()
  })

  return { session, role: getActiveRole(), syncResult }
}

/**
 * Encerra o modo colaborativo/visualização compartilhada e retorna ao espaço pessoal.
 */
export function exitCollabSession() {
  return saveCollabSession({ ...DEFAULT_SESSION })
}

/**
 * Inscreve um listener para mudanças de sessão, papel ou dados do projeto.
 */
export function subscribeRoleSession(listener) {
  if (typeof window === 'undefined' || typeof listener !== 'function') return () => {}
  const handler = () => listener(getActiveRole(), getCollabSession())
  window.addEventListener(SESSION_EVENT, handler)
  window.addEventListener('caqdas-data-changed', handler)
  const unsubAuth = authService.subscribe?.(() => handler()) || (() => {})
  return () => {
    window.removeEventListener(SESSION_EVENT, handler)
    window.removeEventListener('caqdas-data-changed', handler)
    unsubAuth()
  }
}

// Registra o provedor de autoria no storage para que todo novo grifo, hipótese ou memo
// grave automaticamente createdBy / updatedBy com o pesquisador e papel ativos.
researchStorage.setAuthorStampProvider(() => getCurrentAuthorStamp())
