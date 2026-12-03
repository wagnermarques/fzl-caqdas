import test from 'node:test'
import assert from 'node:assert/strict'
import {
  extractGoogleDocFileId,
  buildGoogleDocsEditUrl,
  isGoogleDocEditableFile,
  buildSelectableGoogleDocsList
} from '../src/services/google-docs-utils.js'

test('extractGoogleDocFileId extrai IDs de URLs Docs, Drive e IDs diretos e ignora simulados', () => {
  assert.equal(
    extractGoogleDocFileId('https://docs.google.com/document/d/1pbBa5e81DOuULro1MUQI7H5V2QLqTfegA_JASPnvJ94/edit?tab=t.0'),
    '1pbBa5e81DOuULro1MUQI7H5V2QLqTfegA_JASPnvJ94'
  )
  assert.equal(
    extractGoogleDocFileId('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz1234/view'),
    '1AbCdEfGhIjKlMnOpQrStUvWxYz1234'
  )
  assert.equal(
    extractGoogleDocFileId('1AbCdEfGhIjKlMnOpQrStUvWxYz1234'),
    '1AbCdEfGhIjKlMnOpQrStUvWxYz1234'
  )
  assert.equal(extractGoogleDocFileId('1docs_1234567890_local_fake'), null)
  assert.equal(extractGoogleDocFileId('https://example.com/outro'), null)
})

test('buildGoogleDocsEditUrl constrói URL canônica de edição', () => {
  assert.equal(
    buildGoogleDocsEditUrl('1pbBa5e81DOuULro1MUQI7H5V2QLqTfegA_JASPnvJ94'),
    'https://docs.google.com/document/d/1pbBa5e81DOuULro1MUQI7H5V2QLqTfegA_JASPnvJ94/edit'
  )
  assert.equal(buildGoogleDocsEditUrl('1docs_fake'), '')
})

test('isGoogleDocEditableFile distingue editáveis de binários/pastas/metadados', () => {
  assert.equal(isGoogleDocEditableFile({ mimeType: 'application/vnd.google-apps.document', name: 'Notas' }), true)
  assert.equal(isGoogleDocEditableFile({ name: 'Entrevista 1.docx' }), true)
  assert.equal(isGoogleDocEditableFile({ name: 'Transcricao.txt', mimeType: 'text/plain' }), true)
  assert.equal(isGoogleDocEditableFile({ name: 'Roteiro.md' }), true)
  assert.equal(
    isGoogleDocEditableFile({ url: 'https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit' }),
    true
  )
  assert.equal(isGoogleDocEditableFile({ name: 'Acordao.pdf', mimeType: 'application/pdf' }), false)
  assert.equal(isGoogleDocEditableFile({ name: 'Audio.mp3', mimeType: 'audio/mpeg' }), false)
  assert.equal(isGoogleDocEditableFile({ name: 'entrevistas', mimeType: 'application/vnd.google-apps.folder' }), false)
  assert.equal(isGoogleDocEditableFile({ name: '.caqdas-dados', mimeType: 'application/vnd.google-apps.folder' }), false)
})

test('buildSelectableGoogleDocsList mescla Drive, corpus e links sem duplicatas, filtra editáveis e ordena', () => {
  const driveFiles = [
    {
      id: 'folder-1',
      name: '.caqdas-dados',
      mimeType: 'application/vnd.google-apps.folder'
    },
    {
      id: '1DocTxt0000000000000000001',
      name: 'Entrevista B.txt',
      mimeType: 'text/plain',
      modifiedTime: '2026-12-02T10:00:00Z'
    },
    {
      id: '1DocNative0000000000000002',
      name: 'Artigo Rascunho',
      mimeType: 'application/vnd.google-apps.document',
      modifiedTime: '2026-12-01T10:00:00Z',
      webViewLink: 'https://docs.google.com/document/d/1DocNative0000000000000002/edit'
    },
    {
      id: '1PdfFile000000000000000003',
      name: 'Lei 13005.pdf',
      mimeType: 'application/pdf',
      modifiedTime: '2026-12-02T12:00:00Z'
    }
  ]

  const corpusDocs = [
    {
      id: 'doc-c1',
      title: 'Entrevista B.txt',
      storageProvider: 'google-drive',
      googleDriveFileId: '1DocTxt0000000000000000001',
      tags: ['evasao', 'entrevista'],
      quotations: [{ id: 'q1' }, { id: 'q2' }]
    },
    {
      id: 'doc-sim',
      title: 'Simulado.docx',
      storageProvider: 'google-drive',
      googleDriveFileId: '1docs_simulated_id'
    }
  ]

  const savedLinks = [
    {
      docId: '1LinkDoc000000000000000004',
      title: 'Relatório Qualitativo Final',
      docUrl: 'https://docs.google.com/document/d/1LinkDoc000000000000000004/edit',
      addedAt: '2026-12-02T15:00:00Z'
    }
  ]

  const editable = buildSelectableGoogleDocsList({ driveFiles, corpusDocs, savedLinks, onlyEditable: true })
  assert.equal(editable.length, 3)
  // Nativos do Google Docs vêm primeiro; depois por modifiedTime desc
  assert.deepEqual(
    editable.map((x) => x.docId),
    [
      '1LinkDoc000000000000000004',
      '1DocNative0000000000000002',
      '1DocTxt0000000000000000001'
    ]
  )
  // Enriquece item do Drive com tags/trechos do corpus sem duplicar
  const entB = editable.find((x) => x.docId === '1DocTxt0000000000000000001')
  assert.deepEqual(entB.tags, ['evasao', 'entrevista'])
  assert.equal(entB.excerptsCount, 2)

  // Modo all inclui também o PDF
  const all = buildSelectableGoogleDocsList({ driveFiles, corpusDocs, savedLinks, onlyEditable: false })
  assert.equal(all.length, 4)
  assert.ok(all.some((x) => x.docId === '1PdfFile000000000000000003'))
})
