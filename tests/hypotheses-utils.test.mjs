import test from 'node:test'
import assert from 'node:assert/strict'
import {
  HYPOTHESIS_STATUSES,
  getHypothesisStatusMeta,
  stripHtmlToText,
  normalizeHypothesis,
  normalizeDeletedHypothesisMarks,
  filterHypotheses,
  mergeRemoteHypotheses
} from '../src/services/hypotheses-utils.js'

test('stripHtmlToText remove tags HTML, decodifica entidades e normaliza espaços', () => {
  assert.equal(stripHtmlToText(''), '')
  assert.equal(
    stripHtmlToText('<p><strong>Hipótese H1:</strong> Barreiras de &quot;acesso&quot; &amp; apoio.</p><ul><li>Item A</li><li>Item B</li></ul>'),
    'Hipótese H1: Barreiras de "acesso" & apoio. Item A Item B'
  )
  assert.equal(stripHtmlToText('<p><br></p>'), '')
})

test('normalizeHypothesis e getHypothesisStatusMeta normalizam status, códigos e timestamps', () => {
  const meta = getHypothesisStatusMeta('corroborada')
  assert.equal(meta.shortLabel, 'Corroborada')
  assert.equal(getHypothesisStatusMeta('inexistente').id, HYPOTHESIS_STATUSES[0].id)

  const normalized = normalizeHypothesis(
    {
      id: 'hyp-10',
      title: '  Formação docente e avaliação inclusiva  ',
      contentHtml: '<p>Suposição <em>inicial</em></p>',
      status: 'em_analise',
      projectId: 'proj-tea',
      linkedCodeIds: ['c1', 'c1', ' c2 ', ''],
      createdAt: '2026-12-08T10:00:00.000Z'
    },
    0
  )

  assert.equal(normalized.id, 'hyp-10')
  assert.equal(normalized.code, 'H1')
  assert.equal(normalized.title, 'Formação docente e avaliação inclusiva')
  assert.equal(normalized.status, 'em_analise')
  assert.equal(normalized.projectId, 'proj-tea')
  assert.deepEqual(normalized.linkedCodeIds, ['c1', 'c2'])
  assert.equal(normalized.updatedAt, '2026-12-08T10:00:00.000Z')
})

test('filterHypotheses filtra por escopo de projeto, status, conteúdo HTML e código vinculado', () => {
  const list = [
    {
      id: 'h1',
      code: 'H1',
      title: 'Impacto do apoio especializado',
      contentHtml: '<p>Redução da <strong>evasão</strong> no 1º ano.</p>',
      status: 'corroborada',
      projectId: 'proj-a',
      linkedCodeIds: ['c-apoio']
    },
    {
      id: 'h2',
      code: 'H2',
      title: 'Hipótese transversal metodológica',
      contentHtml: '<p>Triangulação entre entrevistas e legislação.</p>',
      status: 'em_analise',
      projectId: '',
      linkedCodeIds: []
    },
    {
      id: 'h3',
      code: 'H3',
      title: 'Hipótese exclusiva do projeto B',
      contentHtml: '<p>Outro recorte empírico.</p>',
      status: 'formulacao',
      projectId: 'proj-b',
      linkedCodeIds: []
    }
  ]

  const codes = [{ id: 'c-apoio', name: 'Atendimento Especializado' }]

  // Escopo do projeto A inclui hipóteses do projeto A + hipóteses globais (projectId vazio)
  const projA = filterHypotheses({ hypotheses: list, activeProjectId: 'proj-a', scope: 'project', codes })
  assert.deepEqual(
    projA.map((h) => h.id),
    ['h1', 'h2']
  )

  // Escopo geral inclui todos os projetos
  const allScope = filterHypotheses({ hypotheses: list, activeProjectId: 'proj-a', scope: 'all', codes })
  assert.equal(allScope.length, 3)

  // Filtro por status
  const byStatus = filterHypotheses({ hypotheses: list, scope: 'all', status: 'em_analise', codes })
  assert.deepEqual(
    byStatus.map((h) => h.id),
    ['h2']
  )

  // Busca por conteúdo HTML e nome do código vinculado
  const byHtml = filterHypotheses({ hypotheses: list, scope: 'all', query: 'triangulação', codes })
  assert.deepEqual(
    byHtml.map((h) => h.id),
    ['h2']
  )

  const byCodeName = filterHypotheses({ hypotheses: list, scope: 'all', query: 'especializado', codes })
  assert.deepEqual(
    byCodeName.map((h) => h.id),
    ['h1']
  )
})

test('mergeRemoteHypotheses mescla por updatedAt mais recente e respeita tombstones de exclusão', () => {
  const local = [
    {
      id: 'hyp-1',
      code: 'H1',
      title: 'Título antigo local',
      contentHtml: '<p>Versão antiga</p>',
      status: 'formulacao',
      updatedAt: '2026-12-08T09:00:00.000Z'
    },
    {
      id: 'hyp-2',
      code: 'H2',
      title: 'Hipótese local mais nova',
      contentHtml: '<p>Edição local</p>',
      status: 'corroborada',
      updatedAt: '2026-12-08T11:00:00.000Z'
    },
    {
      id: 'hyp-3',
      code: 'H3',
      title: 'Será removida por tombstone remoto',
      contentHtml: '<p>Texto</p>',
      updatedAt: '2026-12-08T08:00:00.000Z'
    }
  ]

  const remote = [
    {
      id: 'hyp-1',
      code: 'H1',
      title: 'Título atualizado no outro dispositivo',
      contentHtml: '<p><strong>Versão nova</strong></p>',
      status: 'em_analise',
      updatedAt: '2026-12-08T12:00:00.000Z'
    },
    {
      id: 'hyp-2',
      code: 'H2',
      title: 'Versão desatualizada remota',
      contentHtml: '<p>Velho</p>',
      updatedAt: '2026-12-08T09:30:00.000Z'
    },
    {
      id: 'hyp-4',
      code: 'H4',
      title: 'Nova hipótese vinda do remoto',
      contentHtml: '<p>Conteúdo H4</p>',
      updatedAt: '2026-12-08T12:15:00.000Z'
    }
  ]

  const remoteDeleted = normalizeDeletedHypothesisMarks([
    { id: 'hyp-3', deletedAt: '2026-12-08T10:00:00.000Z' }
  ])

  const merged = mergeRemoteHypotheses(local, remote, remoteDeleted, [])
  assert.equal(merged.added, 1)
  assert.equal(merged.updated, 1)
  assert.equal(merged.removed, 1)
  assert.deepEqual(
    merged.hypotheses.map((h) => h.id),
    ['hyp-1', 'hyp-2', 'hyp-4']
  )
  assert.equal(merged.hypotheses[0].title, 'Título atualizado no outro dispositivo')
  assert.equal(merged.hypotheses[0].status, 'em_analise')
  assert.equal(merged.hypotheses[1].title, 'Hipótese local mais nova')
})
