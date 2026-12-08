import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SHARE_POLICY_SCHEMA,
  SHARED_DOCUMENT_SCHEMA,
  DEFAULT_SHARE_ROLES,
  getShareRoleMeta,
  canRolePerform,
  normalizeSharePolicy,
  resolveUserRoleInPolicy,
  mergeRemoteSharePolicy,
  buildSharedDocumentPayload,
  parseSharedDocumentPayload
} from '../src/services/share-utils.js'

test('RBAC: papéis padrão distinguem Titular, Prof(a). Orientador(a), Co-pesquisador e Somente leitura', () => {
  assert.equal(DEFAULT_SHARE_ROLES.length, 4)

  const advisor = getShareRoleMeta('advisor')
  assert.equal(advisor.label, 'Prof(a). Orientador(a)')
  assert.equal(advisor.canEdit, true)
  assert.equal(advisor.isolated, false)

  const viewer = getShareRoleMeta('viewer')
  assert.equal(viewer.canEdit, false)
  assert.equal(viewer.isolated, true)

  assert.equal(canRolePerform('owner', 'manage_members'), true)
  assert.equal(canRolePerform('owner', 'delete_corpus'), true)
  assert.equal(canRolePerform('advisor', 'add_advisor_notes'), true)
  assert.equal(canRolePerform('advisor', 'edit_hypotheses'), true)
  assert.equal(canRolePerform('advisor', 'delete_corpus'), false)
  assert.equal(canRolePerform('co_researcher', 'edit_excerpts'), true)
  assert.equal(canRolePerform('co_researcher', 'manage_members'), false)
  assert.equal(canRolePerform('viewer', 'view_all'), true)
  assert.equal(canRolePerform('viewer', 'edit_excerpts'), false)
  assert.equal(canRolePerform('desconhecido', 'edit_excerpts'), false)
})

test('resolveUserRoleInPolicy identifica titular, convidados por e-mail/GitHub e visitante público sem login', () => {
  const policy = normalizeSharePolicy({
    visibility: 'private',
    ownerEmail: 'pesquisador@unesp.br',
    ownerName: 'Wagner',
    members: [
      { id: 'm1', name: 'Profa. Maria', email: 'orientadora@unesp.br', role: 'advisor', status: 'active' },
      { id: 'm2', name: 'João', githubLogin: '@joaodev', role: 'co_researcher', status: 'pending' }
    ]
  })

  assert.equal(resolveUserRoleInPolicy(policy, { email: 'PESQUISADOR@unesp.br' })?.id, 'owner')
  assert.equal(resolveUserRoleInPolicy(policy, { email: 'orientadora@unesp.br' })?.id, 'advisor')
  assert.equal(resolveUserRoleInPolicy(policy, { githubLogin: 'joaodev' })?.id, 'co_researcher')
  assert.equal(resolveUserRoleInPolicy(policy, { email: 'estranho@example.com' }), null)
  assert.equal(resolveUserRoleInPolicy(policy, null), null)

  const publicPolicy = normalizeSharePolicy({ ...policy, visibility: 'public' })
  assert.equal(resolveUserRoleInPolicy(publicPolicy, null)?.id, 'viewer')
})

test('mergeRemoteSharePolicy mescla membros, alterações de papel e revogações por timestamp', () => {
  const local = normalizeSharePolicy({
    visibility: 'private',
    ownerEmail: 'titular@unesp.br',
    updatedAt: '2026-12-08T10:00:00.000Z',
    members: [
      { id: 'm1', email: 'orientadora@unesp.br', role: 'viewer', updatedAt: '2026-12-08T09:00:00.000Z' },
      { id: 'm2', email: 'revogado@unesp.br', role: 'co_researcher', updatedAt: '2026-12-08T08:00:00.000Z' }
    ],
    links: [
      { id: 'l1', targetType: 'document', targetId: 'doc-1', visibility: 'public', updatedAt: '2026-12-08T09:30:00.000Z' }
    ]
  })

  const remote = normalizeSharePolicy({
    visibility: 'link_readonly',
    ownerEmail: 'titular@unesp.br',
    updatedAt: '2026-12-08T11:00:00.000Z',
    members: [
      { id: 'm1', email: 'orientadora@unesp.br', role: 'advisor', updatedAt: '2026-12-08T11:00:00.000Z' },
      { id: 'm3', email: 'colega@unesp.br', role: 'co_researcher', updatedAt: '2026-12-08T10:30:00.000Z' }
    ],
    revokedMembers: [{ id: 'm2', revokedAt: '2026-12-08T10:45:00.000Z' }],
    links: [
      { id: 'l2', targetType: 'project', targetId: 'proj-default', visibility: 'link_readonly', updatedAt: '2026-12-08T10:50:00.000Z' }
    ]
  })

  const merged = mergeRemoteSharePolicy(local, remote)
  assert.equal(merged.changed, true)
  assert.equal(merged.policy.schema, SHARE_POLICY_SCHEMA)
  assert.equal(merged.policy.visibility, 'link_readonly')
  assert.equal(merged.membersAdded, 1)
  assert.equal(merged.membersUpdated, 1)
  assert.equal(merged.membersRemoved, 1)
  assert.equal(merged.linksAdded, 1)
  assert.deepEqual(
    merged.policy.members.map((m) => [m.id, m.role]),
    [
      ['m1', 'advisor'],
      ['m3', 'co_researcher']
    ]
  )
  assert.deepEqual(
    merged.policy.links.map((l) => l.id),
    ['l1', 'l2']
  )
})

test('buildSharedDocumentPayload e parseSharedDocumentPayload empacotam documento, grifos, códigos referenciados e relações internas', () => {
  const doc = {
    id: 'doc-42',
    title: 'Entrevista Docente 01.docx',
    type: 'docx',
    content: 'A formação continuada é decisiva para a permanência dos estudantes.',
    tags: ['evasao', 'formacao'],
    quotations: [
      { id: 'q1', text: 'formação continuada', codeId: 'c1', color: '#fef08a', title: 'Formação' },
      { id: 'q2', text: 'permanência dos estudantes', codeId: 'c2', color: '#bbf7d0', title: 'Permanência' }
    ]
  }
  const codes = [
    { id: 'c1', name: 'Formação Docente', color: '#006a6a', categoryId: 'cat-1' },
    { id: 'c2', name: 'Permanência', color: '#1d4ed8', categoryId: 'cat-2' },
    { id: 'c-unused', name: 'Código Não Usado', color: '#999999', categoryId: 'cat-unused' }
  ]
  const categories = [
    { id: 'cat-1', name: 'Dimensão Pedagógica', color: '#006a6a' },
    { id: 'cat-2', name: 'Acesso e Permanência', color: '#1d4ed8' },
    { id: 'cat-unused', name: 'Ignorada', color: '#888888' }
  ]
  const graph = {
    relations: [
      { id: 'r1', sourceId: 'q1', targetId: 'q2', type: 'causa', label: 'favorece' },
      { id: 'r2', sourceId: 'q1', targetId: 'q-external', type: 'associa', label: 'externa' }
    ]
  }

  const payload = buildSharedDocumentPayload({
    doc,
    codes,
    categories,
    graph,
    sharedBy: { name: 'Wagner', role: 'owner' },
    visibility: 'public',
    projectName: 'Mestrado EPT'
  })

  assert.equal(payload.schema, SHARED_DOCUMENT_SCHEMA)
  assert.equal(payload.requiresLogin, false)
  assert.equal(payload.quotations.length, 2)
  assert.deepEqual(payload.codes.map((c) => c.id), ['c1', 'c2'])
  assert.deepEqual(payload.categories.map((c) => c.id), ['cat-1', 'cat-2'])
  assert.deepEqual(payload.relations.map((r) => r.id), ['r1'])

  const parsed = parseSharedDocumentPayload(JSON.parse(JSON.stringify(payload)))
  assert.equal(parsed.document.id, 'doc-42')
  assert.equal(parsed.quotations.length, 2)
  assert.equal(parsed.sharedBy.name, 'Wagner')

  assert.throws(() => parseSharedDocumentPayload({ schema: 'invalido' }), /Pacote inválido/)
})
