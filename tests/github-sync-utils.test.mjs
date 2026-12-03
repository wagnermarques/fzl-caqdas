import test from 'node:test'
import assert from 'node:assert/strict'
import {
  fingerprintToken,
  computeChangedSnapshotEntries,
  buildAtomicCommitMessage,
  isRetryableConflictStatus
} from '../src/services/github-sync-utils.js'

test('fingerprintToken retorna "0" para vazio, hashes estáveis e distintos sem expor o token', () => {
  assert.equal(fingerprintToken(''), '0')
  assert.equal(fingerprintToken('   '), '0')

  const fpA = fingerprintToken('github_pat_abc123')
  const fpB = fingerprintToken('github_pat_xyz789')
  assert.notEqual(fpA, fpB)
  assert.equal(fpA, fingerprintToken('github_pat_abc123'))
  assert.match(fpA, /^\d+:[0-9a-f]{8}$/)
  assert.equal(fpA.includes('abc123'), false)
})

test('computeChangedSnapshotEntries ignora arquivos idênticos (mesmo com savedAt diferente) e retorna só os alterados', () => {
  const paths = {
    projeto: 'projetos/proj-default/projeto.json',
    documentos: 'projetos/proj-default/documentos.json',
    trechos: 'projetos/proj-default/trechos.json',
    grafo: 'projetos/proj-default/grafo.json'
  }
  const files = {
    projeto: { schema: 'caqdas-projeto/v1', savedAt: '2026-12-03T19:00:00Z', project: { name: 'Novo Nome' } },
    documentos: { schema: 'caqdas-documentos/v1', savedAt: '2026-12-03T19:00:00Z', documents: [{ id: 'd1', tags: ['Edu'] }] },
    trechos: { schema: 'caqdas-trechos/v1', exportedAt: '2026-12-03T19:00:00Z', excerpts: [] },
    grafo: { schema: 'caqdas-grafo/v1', exportedAt: '2026-12-03T19:00:00Z', relations: [] }
  }
  const previousByKey = {
    projeto: {
      sha: 'sha-p',
      json: { schema: 'caqdas-projeto/v1', savedAt: '2026-12-01T10:00:00Z', project: { name: 'Antigo' } }
    },
    documentos: {
      sha: 'sha-d',
      json: { schema: 'caqdas-documentos/v1', savedAt: '2026-12-01T10:00:00Z', documents: [{ id: 'd1', tags: ['Edu'] }] }
    },
    trechos: {
      sha: 'sha-t',
      json: { schema: 'caqdas-trechos/v1', exportedAt: '2026-12-01T10:00:00Z', excerpts: [] }
    },
    grafo: { sha: null, json: null }
  }

  const changed = computeChangedSnapshotEntries(files, previousByKey, paths)
  assert.deepEqual(
    changed.map((c) => c.key),
    ['projeto', 'grafo']
  )
  assert.equal(changed[0].path, paths.projeto)
  assert.equal(changed[0].previous.sha, 'sha-p')
  assert.equal(changed[0].content.endsWith('\n'), true)
})

test('buildAtomicCommitMessage gera mensagem clara para 1 arquivo ou múltiplos arquivos', () => {
  assert.equal(
    buildAtomicCommitMessage([{ key: 'projeto' }], 'RevLit Permanencia EE'),
    'caqdas: atualiza projeto.json de "RevLit Permanencia EE"'
  )
  assert.equal(
    buildAtomicCommitMessage([{ key: 'projeto' }, { key: 'documentos' }, { key: 'trechos' }], 'RevLit Permanencia EE'),
    'caqdas: sincroniza projeto, documentos, trechos de "RevLit Permanencia EE"'
  )
  assert.equal(
    buildAtomicCommitMessage([{ key: 'grafo' }], ''),
    'caqdas: atualiza grafo.json de "Projeto"'
  )
})

test('isRetryableConflictStatus identifica apenas conflitos 409 e 422', () => {
  assert.equal(isRetryableConflictStatus(409), true)
  assert.equal(isRetryableConflictStatus(422), true)
  assert.equal(isRetryableConflictStatus(200), false)
  assert.equal(isRetryableConflictStatus(401), false)
  assert.equal(isRetryableConflictStatus(403), false)
  assert.equal(isRetryableConflictStatus(404), false)
  assert.equal(isRetryableConflictStatus(500), false)
})
