import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeTagLabel,
  tagKey,
  normalizeTagList,
  normalizeProjectRecord,
  documentMatchesProject,
  filterDocumentsForProject,
  collectAllTags,
  findHiddenGraphDocsForProject,
  mergeRemoteProjects
} from '../src/services/project-corpus-utils.js'

test('normalizeTagLabel, tagKey e normalizeTagList normalizam acentos, caixa e duplicatas', () => {
  assert.equal(normalizeTagLabel('  Educação   Inclusiva  '), 'Educação Inclusiva')
  assert.equal(tagKey('Educação Inclusiva'), 'educacao inclusiva')
  assert.deepEqual(
    normalizeTagList(['Educação', 'educacao', '  PNE  ', '', 'pne']),
    ['Educação', 'PNE']
  )
})

test('documentMatchesProject não mostra nada se projeto não tiver filterTags', () => {
  const project = normalizeProjectRecord({ name: 'Sem tags', filterTags: [] })
  assert.equal(documentMatchesProject({ id: 'd1', tags: ['entrevista'] }, project), false)
  assert.equal(documentMatchesProject({ id: 'd2', tags: [] }, project), false)
})

test('filterDocumentsForProject aplica regra OU por padrão e permite compartilhamento entre projetos', () => {
  const docs = [
    { id: 'd1', title: 'Entrevista A', tags: ['Entrevista', 'Educação'] },
    { id: 'd2', title: 'Lei 13.005', tags: ['Legislação', 'Educação'] },
    { id: 'd3', title: 'Sem tags', tags: [] }
  ]

  const projEntrevistas = normalizeProjectRecord({
    id: 'p1',
    name: 'Só Entrevistas',
    filterTags: ['entrevista'],
    filterMode: 'any'
  })
  const projEducacao = normalizeProjectRecord({
    id: 'p2',
    name: 'Tudo Educação',
    filterTags: ['educacao', 'pne'],
    filterMode: 'any'
  })

  assert.deepEqual(filterDocumentsForProject(docs, projEntrevistas).map((d) => d.id), ['d1'])
  assert.deepEqual(filterDocumentsForProject(docs, projEducacao).map((d) => d.id), ['d1', 'd2'])
})

test('filterDocumentsForProject suporta modo E (all)', () => {
  const docs = [
    { id: 'd1', tags: ['educacao', 'entrevista'] },
    { id: 'd2', tags: ['educacao'] }
  ]
  const proj = normalizeProjectRecord({ filterTags: ['educacao', 'entrevista'], filterMode: 'all' })
  assert.deepEqual(filterDocumentsForProject(docs, proj).map((d) => d.id), ['d1'])
})

test('collectAllTags agrega tags de documentos e projetos ordenadas', () => {
  const tags = collectAllTags(
    [{ tags: ['PNE', 'entrevista'] }, { tags: ['Entrevista', 'audio'] }],
    [{ filterTags: ['Inclusão'] }]
  )
  assert.deepEqual(tags, ['audio', 'entrevista', 'Inclusão', 'PNE'])
})

test('findHiddenGraphDocsForProject identifica documentos com marcações/relações fora do projeto ativo', () => {
  const allDocuments = [
    { id: 'd1', title: 'Visível', quotations: [{ id: 'q1' }] },
    { id: 'd2', title: 'Oculto com relação', tags: ['pne'], quotations: [{ id: 'q2' }] },
    { id: 'd3', title: 'Oculto sem marcação', tags: ['outro'], quotations: [] }
  ]
  const visibleDocuments = [allDocuments[0]]
  const graph = {
    relations: [{ id: 'r1', sourceId: 'q1', targetId: 'q2' }]
  }

  const res = findHiddenGraphDocsForProject({ allDocuments, visibleDocuments, graph })
  assert.equal(res.hiddenDocs.length, 1)
  assert.equal(res.hiddenDocs[0].id, 'd2')
  assert.equal(res.hiddenDocs[0].excerptsCount, 1)
  assert.equal(res.hiddenDocs[0].relationsCount, 1)
  assert.equal(res.affectedRelationsCount, 1)
})

test('mergeRemoteProjects mescla projetos por id mantendo o updatedAt mais recente', () => {
  const local = [
    { id: 'p1', name: 'Local Antigo', filterTags: ['a'], updatedAt: '2026-11-28T10:00:00Z' },
    { id: 'p2', name: 'Só Local', filterTags: ['b'], updatedAt: '2026-11-28T10:00:00Z' }
  ]
  const remote = [
    { id: 'p1', name: 'Remoto Novo', filterTags: ['a', 'c'], updatedAt: '2026-11-29T10:00:00Z' },
    { id: 'p3', name: 'Novo Remoto', filterTags: ['d'], updatedAt: '2026-11-29T10:00:00Z' }
  ]
  const res = mergeRemoteProjects(local, remote)
  assert.equal(res.added, 1)
  assert.equal(res.updated, 1)
  assert.equal(res.projects.find((p) => p.id === 'p1').name, 'Remoto Novo')
  assert.deepEqual(res.projects.find((p) => p.id === 'p1').filterTags, ['a', 'c'])
})
