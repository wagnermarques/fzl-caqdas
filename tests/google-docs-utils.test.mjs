import test from 'node:test'
import assert from 'node:assert/strict'
import {
  extractGoogleDocFileId,
  buildGoogleDocsEditUrl,
  extractGoogleCloudProjectNumber,
  isGoogleDocEditableFile,
  normalizePickedGoogleDriveDocs,
  extractPickerCallbackPayload,
  findNewlyAuthorizedDriveFiles,
  buildSelectableGoogleDocsList,
  isPlausibleGoogleAccessToken,
  isPlausibleOAuthBearerToken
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

test('extractGoogleCloudProjectNumber extrai número do projeto de Client IDs OAuth', () => {
  assert.equal(
    extractGoogleCloudProjectNumber('71632020257-bunqshu7n4ein9v46amajmk21ts25b5p.apps.googleusercontent.com'),
    '71632020257'
  )
  assert.equal(extractGoogleCloudProjectNumber('71632020257'), '71632020257')
  assert.equal(extractGoogleCloudProjectNumber(''), '')
  assert.equal(extractGoogleCloudProjectNumber('invalid-client-id'), '')
})

test('normalizePickedGoogleDriveDocs normaliza seleção do Google Picker e preserva origem na lista unificada', () => {
  const picked = normalizePickedGoogleDriveDocs([
    null,
    {
      id: 'folder-ignored',
      name: 'Minha Pasta',
      mimeType: 'application/vnd.google-apps.folder'
    },
    {
      id: '1PickerDoc0000000000000001',
      name: 'Diário de Campo Pré-existente',
      mimeType: 'application/vnd.google-apps.document',
      url: 'https://docs.google.com/document/d/1PickerDoc0000000000000001/edit?usp=drive_web',
      lastEditedUtc: 1733320000000
    },
    {
      // Duplicado deve ser ignorado
      id: '1PickerDoc0000000000000001',
      name: 'Duplicado',
      mimeType: 'application/vnd.google-apps.document'
    },
    {
      id: '1PickerPdf0000000000000002',
      name: 'Artigo Externo.pdf',
      mimeType: 'application/pdf',
      url: 'https://drive.google.com/file/d/1PickerPdf0000000000000002/view'
    }
  ])

  assert.equal(picked.length, 2)
  assert.equal(picked[0].docId, '1PickerDoc0000000000000001')
  assert.equal(picked[0].isNativeGoogleDoc, true)
  assert.equal(picked[0].isEditable, true)
  assert.equal(picked[0].source, 'picker')
  assert.equal(
    picked[0].docUrl,
    'https://docs.google.com/document/d/1PickerDoc0000000000000001/edit'
  )
  assert.equal(picked[0].modifiedTime, new Date(1733320000000).toISOString())

  assert.equal(picked[1].docId, '1PickerPdf0000000000000002')
  assert.equal(picked[1].isNativeGoogleDoc, false)
  assert.equal(picked[1].isEditable, false)
  assert.equal(picked[1].source, 'picker')

  // Em savedLinks, preserva source='picker' e filtro onlyEditable
  const editableOnly = buildSelectableGoogleDocsList({ savedLinks: picked, onlyEditable: true })
  assert.equal(editableOnly.length, 1)
  assert.equal(editableOnly[0].docId, '1PickerDoc0000000000000001')
  assert.equal(editableOnly[0].source, 'picker')

  const all = buildSelectableGoogleDocsList({ savedLinks: picked, onlyEditable: false })
  assert.equal(all.length, 2)
  assert.equal(all.find((x) => x.docId === '1PickerPdf0000000000000002')?.isEditable, false)
})

test('extractGoogleDocFileId, isGoogleDocEditableFile e normalizePickedGoogleDriveDocs suportam URLs multi-conta /u/N/d/ e fallback sem doc.id', () => {
  const multiDocUrl = 'https://docs.google.com/document/u/1/d/1MultiAccountDoc000000001/edit?usp=drivesdk'
  const multiSheetUrl = 'https://docs.google.com/spreadsheets/u/2/d/1MultiAccountSheet0000002/edit'
  const multiDriveUrl = 'https://drive.google.com/file/u/0/d/1MultiAccountDrive0000003/view'

  assert.equal(extractGoogleDocFileId(multiDocUrl), '1MultiAccountDoc000000001')
  assert.equal(extractGoogleDocFileId(multiSheetUrl), '1MultiAccountSheet0000002')
  assert.equal(extractGoogleDocFileId(multiDriveUrl), '1MultiAccountDrive0000003')
  assert.equal(isGoogleDocEditableFile({ url: multiDocUrl, name: 'Sem extensão' }), true)

  const picked = normalizePickedGoogleDriveDocs([
    {
      id: 'invalido',
      name: 'PREJUIZOS+MATEMATICOS-PROFESSORES',
      mimeType: '',
      embedUrl: 'https://docs.google.com/document/u/1/d/1SharedPickedDoc00000004/preview'
    },
    {
      id: '',
      name: 'Relatório Compartilhado',
      mimeType: 'application/vnd.google-apps.document',
      webViewLink: 'https://docs.google.com/document/u/0/d/1SharedPickedDoc00000005/edit'
    }
  ])

  assert.equal(picked.length, 2)
  assert.equal(picked[0].docId, '1SharedPickedDoc00000004')
  assert.equal(picked[0].isNativeGoogleDoc, true)
  assert.equal(picked[0].isEditable, true)
  assert.equal(picked[0].docUrl, 'https://docs.google.com/document/d/1SharedPickedDoc00000004/edit')

  assert.equal(picked[1].docId, '1SharedPickedDoc00000005')
  assert.equal(picked[1].isNativeGoogleDoc, true)
})

test('extractPickerCallbackPayload suporta constantes da API do Google Picker e objetos simples', () => {
  const mockPickerApi = {
    Response: { ACTION: 'action_key', DOCUMENTS: 'docs_key' },
    Action: { PICKED: 'PICKED_ENUM', CANCEL: 'CANCEL_ENUM', LOADED: 'LOADED_ENUM' }
  }

  const pickedWithEnum = extractPickerCallbackPayload(
    {
      action_key: 'PICKED_ENUM',
      docs_key: [
        {
          id: '1EnumPickedDoc0000000006',
          name: 'Ata Reunião',
          mimeType: 'application/vnd.google-apps.document'
        }
      ]
    },
    mockPickerApi
  )
  assert.equal(pickedWithEnum.type, 'picked')
  assert.equal(pickedWithEnum.files.length, 1)
  assert.equal(pickedWithEnum.files[0].docId, '1EnumPickedDoc0000000006')

  assert.deepEqual(extractPickerCallbackPayload({ action_key: 'CANCEL_ENUM' }, mockPickerApi), {
    type: 'cancel',
    files: []
  })
  assert.deepEqual(extractPickerCallbackPayload({ action_key: 'LOADED_ENUM' }, mockPickerApi), {
    type: 'loaded',
    files: []
  })
  assert.deepEqual(extractPickerCallbackPayload({ action: 'cancel' }), {
    type: 'cancel',
    files: []
  })
  assert.deepEqual(extractPickerCallbackPayload({ action: 'loaded' }), {
    type: 'loaded',
    files: []
  })
  assert.deepEqual(extractPickerCallbackPayload({ action: 'something_else' }), {
    type: 'other',
    files: []
  })
})

test('findNewlyAuthorizedDriveFiles retorna apenas arquivos novos ordenando Docs nativos primeiro', () => {
  const previousIds = new Set(['1ExistingDoc000000000001'])
  const currentFiles = [
    {
      id: '1ExistingDoc000000000001',
      name: 'Já existente',
      mimeType: 'application/vnd.google-apps.document'
    },
    {
      id: 'folder-ignored-0000000000',
      name: 'Pasta Compartilhada',
      mimeType: 'application/vnd.google-apps.folder'
    },
    {
      id: '1MetaJsonDoc000000000002',
      name: '.caqdas-dados.json',
      mimeType: 'application/json'
    },
    {
      id: '1NewPdf00000000000000003',
      name: 'Anexo.pdf',
      mimeType: 'application/pdf',
      modifiedTime: '2026-12-04T15:00:00Z'
    },
    {
      id: '1NewDocx0000000000000004',
      name: 'Entrevista Nova.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      modifiedTime: '2026-12-04T14:00:00Z'
    },
    {
      id: '1NewGdoc0000000000000005',
      name: 'PREJUIZOS+MATEMATICOS-PROFESSORES',
      mimeType: 'application/vnd.google-apps.document',
      modifiedTime: '2026-12-04T12:00:00Z'
    }
  ]

  const newlyAuthorized = findNewlyAuthorizedDriveFiles(previousIds, currentFiles)
  assert.deepEqual(
    newlyAuthorized.map((f) => f.docId),
    [
      '1NewGdoc0000000000000005',
      '1NewDocx0000000000000004',
      '1NewPdf00000000000000003'
    ]
  )
  assert.equal(newlyAuthorized[0].isNativeGoogleDoc, true)
  assert.equal(newlyAuthorized[0].isEditable, true)
  assert.equal(newlyAuthorized[0].source, 'drive')
  assert.equal(newlyAuthorized[1].isEditable, true)
  assert.equal(newlyAuthorized[2].isEditable, false)
})

test('isPlausibleGoogleAccessToken e isPlausibleOAuthBearerToken rejeitam senhas e aceitam tokens OAuth válidos', () => {
  const validGoogle = `ya29.${'a1B2c3D4e5F6g7H8i9J0_-.'.repeat(4)}`
  assert.equal(isPlausibleGoogleAccessToken(validGoogle), true)
  assert.equal(isPlausibleGoogleAccessToken('A'.repeat(96)), true)

  // Senhas curtas, com caracteres especiais inválidos ou espaços
  assert.equal(isPlausibleGoogleAccessToken(''), false)
  assert.equal(isPlausibleGoogleAccessToken('my-password#123*'), false)
  assert.equal(isPlausibleGoogleAccessToken('ya29.short'), false)
  assert.equal(isPlausibleGoogleAccessToken(`${'a'.repeat(50)}#secret`), false)
  assert.equal(isPlausibleGoogleAccessToken(`${'a'.repeat(50)} secret`), false)

  // OAuth Bearer genérico (OneDrive / Graph)
  assert.equal(isPlausibleOAuthBearerToken('eyJ0eXAiOiJKV1QiLCJhbGciOiJSUzI1NiJ9.abcdefghijklmno_123456-7890'), true)
  assert.equal(isPlausibleOAuthBearerToken('my-password#123*'), false)
  assert.equal(isPlausibleOAuthBearerToken('short-token'), false)
})
