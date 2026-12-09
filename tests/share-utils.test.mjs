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
  parseSharedDocumentPayload,
  buildSharedDocumentUrl,
  parseSharedDocumentHashParams,
  encodeInlineSharePayload,
  decodeInlineSharePayload,
  buildImportedDocumentFromSharedPayload,
  normalizeAuthorAttribution,
  buildProjectInviteUrl,
  parseProjectInviteHashParams
} from '../src/services/share-utils.js'
import { mergeRemoteHypotheses } from '../src/services/hypotheses-utils.js'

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

test('URLs públicas e compressão inline: round-trip completo de documento + grifos sem login', async () => {
  const payload = buildSharedDocumentPayload({
    doc: {
      id: 'doc-pdf-1',
      title: 'Parecer Ético — Educação',
      type: 'pdf',
      extension: '.pdf',
      participant: 'P02',
      content: 'Trecho com acentuação e análise temática de Bardin.',
      quotations: [
        {
          id: 'q1',
          text: 'análise temática de Bardin',
          title: 'Referencial metodológico',
          codeId: 'c1',
          page: 2,
          rects: [{ x: 0.1, y: 0.2, w: 0.5, h: 0.04 }]
        }
      ]
    },
    codes: [{ id: 'c1', name: 'Metodologia', color: '#0f766e', categoryId: 'cat-1' }],
    categories: [{ id: 'cat-1', name: 'Teoria', color: '#0f766e' }],
    sharedBy: { name: 'Wagner', role: 'owner' },
    visibility: 'public'
  })

  const encoded = await encodeInlineSharePayload(payload)
  assert.ok(encoded.startsWith('z.') || encoded.startsWith('u.'))

  const url = buildSharedDocumentUrl({
    baseUrl: 'https://wagnermarques.github.io/fzl-caqdas/',
    source: 'inline',
    data: encoded
  })
  assert.ok(url.startsWith('https://wagnermarques.github.io/fzl-caqdas/#/compartilhado/doc?'))

  const params = parseSharedDocumentHashParams(url)
  assert.equal(params.source, 'inline')
  assert.equal(params.data, encoded)

  const decoded = await decodeInlineSharePayload(params.data)
  assert.equal(decoded.document.title, 'Parecer Ético — Educação')
  assert.equal(decoded.quotations.length, 1)
  assert.equal(decoded.quotations[0].page, 2)
  assert.equal(decoded.quotations[0].rects.length, 1)
})

test('buildImportedDocumentFromSharedPayload reutiliza códigos existentes por nome e remapeia novos IDs', () => {
  const payload = buildSharedDocumentPayload({
    doc: {
      id: 'doc-orig',
      title: 'Entrevista P03',
      content: 'A gestão democrática fortalece o vínculo escolar.',
      quotations: [
        { id: 'q1', text: 'gestão democrática', codeId: 'c-existing' },
        { id: 'q2', text: 'vínculo escolar', codeId: 'c-new' }
      ]
    },
    codes: [
      { id: 'c-existing', name: 'Gestão', color: '#0ea5e9', categoryId: 'cat-existing' },
      { id: 'c-new', name: 'Vínculo', color: '#10b981', categoryId: 'cat-new' }
    ],
    categories: [
      { id: 'cat-existing', name: 'Institucional', color: '#0ea5e9' },
      { id: 'cat-new', name: 'Relacional', color: '#10b981' }
    ]
  })

  const imported = buildImportedDocumentFromSharedPayload(payload, {
    existingCategories: [{ id: 'local-cat-1', name: 'institucional', color: '#000' }],
    existingCodes: [{ id: 'local-code-1', name: 'Gestão', color: '#000', categoryId: 'local-cat-1' }],
    suffix: 'test'
  })

  assert.equal(imported.categoriesToCreate.length, 1)
  assert.equal(imported.categoriesToCreate[0].name, 'Relacional')
  assert.equal(imported.codesToCreate.length, 1)
  assert.equal(imported.codesToCreate[0].name, 'Vínculo')
  assert.equal(imported.codesToCreate[0].categoryId, imported.categoriesToCreate[0].id)

  assert.equal(imported.doc.id, 'doc-shared-test')
  assert.ok(imported.doc.tags.includes('compartilhado'))
  assert.equal(imported.doc.quotations.length, 2)
  assert.equal(imported.doc.quotations[0].codeId, 'local-code-1')
  assert.equal(imported.doc.quotations[1].codeId, imported.codesToCreate[0].id)
})

test('Convite de projeto inteiro (#/convite) e atribuição de autoria (createdBy/updatedBy)', () => {
  const url = buildProjectInviteUrl({
    baseUrl: 'https://wagnermarques.github.io/fzl-caqdas/',
    repo: 'wagnermarques/estudo-evasao',
    branch: 'main',
    projectId: 'proj-default',
    inviteId: 'inv-123',
    role: 'advisor',
    ownerName: 'Wagner'
  })
  assert.ok(url.startsWith('https://wagnermarques.github.io/fzl-caqdas/#/convite?'))

  const parsed = parseProjectInviteHashParams(url)
  assert.equal(parsed.repo, 'wagnermarques/estudo-evasao')
  assert.equal(parsed.branch, 'main')
  assert.equal(parsed.projectId, 'proj-default')
  assert.equal(parsed.inviteId, 'inv-123')
  assert.equal(parsed.role, 'advisor')
  assert.equal(parsed.ownerName, 'Wagner')

  const stamp = normalizeAuthorAttribution({ name: 'Profa. Maria', email: 'Maria@Univ.edu ', role: 'advisor' })
  assert.deepEqual(stamp, { name: 'Profa. Maria', email: 'maria@univ.edu', role: 'advisor' })
  assert.equal(normalizeAuthorAttribution({}), null)
})

test('Ciclo colaborativo bidirecional (sem isolamento): edição do convidado sincroniza de volta para o titular', () => {
  const ownerPolicy = normalizeSharePolicy({
    ownerEmail: 'wagner@fzl.org',
    ownerName: 'Wagner',
    visibility: 'private',
    members: [
      {
        id: 'm-advisor',
        name: 'Profa. Maria',
        email: 'maria@univ.edu',
        role: 'advisor',
        status: 'pending',
        updatedAt: '2026-12-08T10:00:00.000Z'
      }
    ],
    updatedAt: '2026-12-08T10:00:00.000Z'
  })

  // Convidada (Prof(a). Orientador(a)) aceita o convite e edita uma hipótese com carimbo updatedBy
  const advisorPolicyAfterAccept = {
    ...ownerPolicy,
    members: [
      {
        ...ownerPolicy.members[0],
        status: 'active',
        updatedAt: '2026-12-08T11:00:00.000Z'
      }
    ],
    updatedAt: '2026-12-08T11:00:00.000Z'
  }

  const ownerHypotheses = [
    {
      id: 'h1',
      code: 'H1',
      title: 'Evasão no 1º ano',
      contentHtml: '<p>Versão inicial do pesquisador.</p>',
      status: 'formulacao',
      createdBy: { name: 'Wagner', email: 'wagner@fzl.org', role: 'owner' },
      updatedBy: { name: 'Wagner', email: 'wagner@fzl.org', role: 'owner' },
      createdAt: '2026-12-08T10:00:00.000Z',
      updatedAt: '2026-12-08T10:00:00.000Z'
    }
  ]

  const advisorHypotheses = [
    {
      ...ownerHypotheses[0],
      contentHtml: '<p>Versão revisada pela orientadora com sugestão de categoria.</p>',
      status: 'em_analise',
      updatedBy: { name: 'Profa. Maria', email: 'maria@univ.edu', role: 'advisor' },
      updatedAt: '2026-12-08T11:15:00.000Z'
    }
  ]

  // Pull no dispositivo do pesquisador titular
  const mergedPolicy = mergeRemoteSharePolicy(ownerPolicy, advisorPolicyAfterAccept)
  assert.equal(mergedPolicy.changed, true)
  assert.equal(mergedPolicy.policy.members[0].status, 'active')

  const mergedHyps = mergeRemoteHypotheses(ownerHypotheses, advisorHypotheses, [], [])
  assert.equal(mergedHyps.updated, 1)
  assert.equal(mergedHyps.hypotheses[0].status, 'em_analise')
  assert.equal(mergedHyps.hypotheses[0].createdBy.email, 'wagner@fzl.org')
  assert.equal(mergedHyps.hypotheses[0].updatedBy.email, 'maria@univ.edu')
  assert.equal(mergedHyps.hypotheses[0].updatedBy.role, 'advisor')
})

test('Ética CEP/LGPD: hidePrivateNotes remove notas e memos privados dos grifos ao compartilhar publicamente', () => {
  const payload = buildSharedDocumentPayload({
    doc: {
      id: 'doc-ethic',
      title: 'Entrevista Anonimizada P07',
      content: 'Relato de campo sobre acolhimento.',
      quotations: [
        {
          id: 'q1',
          text: 'acolhimento',
          title: 'Acolhimento inicial',
          note: 'Nota privada do pesquisador mencionando nome real',
          memo: 'Memo preliminar sigiloso'
        }
      ]
    },
    visibility: 'public',
    hidePrivateNotes: true
  })

  assert.equal(payload.privacy.hidePrivateNotes, true)
  assert.equal(payload.quotations.length, 1)
  assert.equal(payload.quotations[0].note, undefined)
  assert.equal(payload.quotations[0].memo, undefined)
  assert.equal(payload.quotations[0].title, 'Acolhimento inicial')
})
