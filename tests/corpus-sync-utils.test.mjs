import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  inferExtension,
  inferDocType,
  hasOnlyDefaultTags,
  isDocumentUploaded,
  mergeRemoteDocuments,
  mergeRemoteCodes,
  mergeRemoteCategories,
  mergeRemoteMemos,
  buildProjectSnapshotFiles,
  applyRemoteProjectSnapshot,
  stableSnapshotJson
} from '../src/services/corpus-sync-utils.js'

describe('corpus-sync-utils', () => {
  it('infers extensions and document types for titles and MIME types', () => {
    assert.equal(inferExtension('00+ID+16679+RIAEE+PT.pdf'), '.pdf')
    assert.equal(inferExtension('Entrevista_01.DOCX'), '.docx')
    assert.equal(inferExtension('notas.txt'), '.txt')
    assert.equal(inferExtension('SemExtensao'), '')
    assert.equal(inferExtension('Arquivo', 'pdf'), '.pdf')

    assert.equal(inferDocType('', '.pdf'), 'pdf')
    assert.equal(inferDocType('', '.docx'), 'docx')
    assert.equal(inferDocType('', '.txt'), 'interview')
    assert.equal(inferDocType('', '', 'audio/webm'), 'audio')
    assert.equal(inferDocType('', '', 'video/webm'), 'video')
    assert.equal(inferDocType('pdf', '.txt'), 'pdf')
  })

  it('restores remote documents on an empty new-device corpus with cloud metadata', () => {
    const remote = [
      {
        id: 'doc-1',
        title: '16_MariaCandida.pdf',
        type: 'pdf',
        participant: 'Maria Cândida',
        folder: 'entrevistas',
        remote: {
          provider: 'google-drive',
          fileId: 'drive-file-123',
          url: 'https://drive.google.com/file/d/drive-file-123/view'
        }
      },
      {
        id: 'doc-2',
        title: 'transcricao.docx',
        remote: {
          provider: 'onedrive',
          fileId: 'od-456',
          url: 'https://1drv.ms/od-456'
        }
      },
      {
        id: 'doc-3',
        title: 'campo.txt',
        type: 'interview'
      }
    ]

    const res = mergeRemoteDocuments([], remote, { formatFolder: (f) => `/APP-CAQDAS-HOME-DIR/${f}` })
    assert.equal(res.added, 3)
    assert.equal(res.updated, 0)
    assert.equal(res.documents.length, 3)

    const pdfDoc = res.documents.find((d) => d.id === 'doc-1')
    assert.equal(pdfDoc.type, 'pdf')
    assert.equal(pdfDoc.extension, '.pdf')
    assert.equal(pdfDoc.googleDriveFileId, 'drive-file-123')
    assert.equal(pdfDoc.storageProvider, 'google-drive')
    assert.equal(pdfDoc.externalViewerUrl, 'https://drive.google.com/file/d/drive-file-123/view')
    assert.deepEqual(pdfDoc.quotations, [])

    const docxDoc = res.documents.find((d) => d.id === 'doc-2')
    assert.equal(docxDoc.type, 'docx')
    assert.equal(docxDoc.extension, '.docx')
    assert.equal(docxDoc.storageProvider, 'onedrive')
    assert.equal(docxDoc.folder, '/APP-CAQDAS-HOME-DIR/entrevistas')
  })

  it('deduplicates by id, remote fileId, or title while preserving local content and quotations', () => {
    const localDocs = [
      {
        id: 'doc-local-1',
        title: '16_MariaCandida.pdf',
        type: 'pdf',
        content: 'Texto já extraído localmente',
        docxBlocks: [{ type: 'paragraph', text: 'Texto já extraído localmente', page: 1 }],
        quotations: [{ id: 'q1', text: 'extraído' }]
      },
      {
        id: 'doc-cloud-xyz',
        title: 'OutroNome.pdf',
        type: 'pdf',
        extension: '.pdf',
        googleDriveFileId: 'drive-xyz',
        content: 'Conteúdo nuvem local',
        quotations: []
      }
    ]

    const remoteDocs = [
      // Casa por id
      { id: 'doc-local-1', title: '16_MariaCandida.pdf', remote: { provider: 'google-drive', fileId: 'drive-1' } },
      // Repete do trechos.json.documents com mesmo id -> não duplica
      { id: 'doc-local-1', title: '16_MariaCandida.pdf' },
      // Casa por googleDriveFileId mesmo com id/título diferente
      { id: 'doc-orig', title: 'Renomeado.pdf', remote: { provider: 'google-drive', fileId: 'drive-xyz' } },
      // Mesmo título porém fileId explicitamente diferente -> cria novo registro sem colidir
      { id: 'doc-other', title: 'OutroNome.pdf', remote: { provider: 'google-drive', fileId: 'drive-other' } }
    ]

    const res = mergeRemoteDocuments(localDocs, remoteDocs)
    assert.equal(res.added, 1)
    assert.equal(res.updated, 1)
    assert.equal(res.documents.length, 3)

    const mergedFirst = res.documents.find((d) => d.id === 'doc-local-1')
    assert.equal(mergedFirst.content, 'Texto já extraído localmente')
    assert.equal(mergedFirst.quotations.length, 1)
    assert.equal(mergedFirst.googleDriveFileId, 'drive-1')

    const matchedByFileId = res.documents.find((d) => d.id === 'doc-cloud-xyz')
    assert.equal(matchedByFileId.content, 'Conteúdo nuvem local')
  })

  it('preserves legislation metadata and routes legislation documents into /legislacao folder', () => {
    const remote = [
      {
        id: 'doc-lei-13005-2014',
        title: 'Lei nº 13.005/2014 — Plano Nacional de Educação (PNE)',
        type: 'legislation',
        participant: 'Legislação Federal',
        legislation: {
          catalogId: 'lei-13005-2014',
          tipo: 'LEI',
          numero: '13005',
          ano: '2014',
          planaltoUrl: 'https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l13005.htm'
        }
      }
    ]

    const res = mergeRemoteDocuments([], remote, { formatFolder: (f) => `/APP-CAQDAS-HOME-DIR/${f}` })
    assert.equal(res.added, 1)
    assert.equal(res.documents[0].folder, '/APP-CAQDAS-HOME-DIR/legislacao')
    assert.equal(res.documents[0].type, 'legislation')
    assert.equal(res.documents[0].legislation?.numero, '13005')
  })

  it('restores missing codes without overwriting existing local codes', () => {
    const local = [
      { id: 'c1', name: 'Afeto (editado local)', color: '#111111', categoryId: 'cat-1' }
    ]
    const remote = [
      { id: 'c1', name: 'Afeto antigo', color: '#999999', categoryId: null },
      { id: 'c2', name: 'Práxis emancipadora', color: '#059669', categoryId: 'cat-2' }
    ]

    const res = mergeRemoteCodes(local, remote)
    assert.equal(res.added, 1)
    assert.equal(res.codes.length, 2)
    assert.equal(res.codes[0].name, 'Afeto (editado local)')
    assert.equal(res.codes[0].color, '#111111')
    assert.deepEqual(res.codes[1], {
      id: 'c2',
      name: 'Práxis emancipadora',
      color: '#059669',
      categoryId: 'cat-2'
    })
  })

  it('builds project snapshots and restores excerpts onto Drive-imported docs in a new browser', () => {
    const snapshot = buildProjectSnapshotFiles({
      project: { id: 'proj-default', name: 'Evasão EPT' },
      documents: [
        {
          id: 'doc-old-browser-1',
          title: 'Acórdão 986 de 2024 Plenario.pdf',
          type: 'pdf',
          googleDriveFileId: 'drive-acordao-986',
          storageProvider: 'google-drive',
          quotations: [{ id: 'q1', text: 'permanência e êxito' }]
        }
      ],
      excerpts: {
        schema: 'caqdas-trechos/v1',
        documents: [{ id: 'doc-old-browser-1', title: 'Acórdão 986 de 2024 Plenario.pdf' }],
        excerpts: [{ id: 'q1', docId: 'doc-old-browser-1', text: 'permanência e êxito', title: 'Meta' }]
      },
      grafo: { schema: 'caqdas-grafo/v1', nodes: {}, relations: [], deleted: [] },
      author: { name: 'Wagner' }
    })

    assert.equal(snapshot.projeto.schema, 'caqdas-projeto/v1')
    assert.equal(snapshot.documentos.schema, 'caqdas-documentos/v1')
    assert.equal(snapshot.documentos.documents[0].remote.fileId, 'drive-acordao-986')
    assert.equal(stableSnapshotJson(snapshot.trechos), stableSnapshotJson({ ...snapshot.trechos, savedBy: { name: 'Other' } }))

    const calls = []
    const fakeStorage = {
      importProjectMeta: (p) => calls.push(['meta', p.name]),
      importRemoteDocuments: (docs) => {
        calls.push(['docs', docs.length])
        return { added: 0, updated: 1 }
      },
      importExcerpts: (t) => {
        calls.push(['trechos', t.excerpts.length])
        return { added: 1, updated: 0, removed: 0, skipped: 0, codesAdded: 0 }
      },
      importExcerptGraph: (g) => {
        calls.push(['grafo', g.relations.length])
        return { added: 0, updated: 0, removed: 0 }
      }
    }

    const applied = applyRemoteProjectSnapshot({
      remoteProjeto: snapshot.projeto,
      remoteDocs: snapshot.documentos,
      remoteTrechos: snapshot.trechos,
      remoteGrafo: snapshot.grafo,
      storage: fakeStorage
    })

    assert.equal(applied.found, true)
    assert.equal(applied.added, 1)
    assert.deepEqual(calls, [
      ['meta', 'Evasão EPT'],
      ['docs', 2],
      ['trechos', 1],
      ['grafo', 0]
    ])
  })

  it('excludes local-only (not uploaded) documents from JSON sync snapshots and ignores un-uploaded remote stubs', () => {
    const localDoc = { id: 'doc-local-only', title: 'Rascunho Local.txt', type: 'interview', content: 'privado', quotations: [] }
    const simulatedDoc = { id: 'doc-sim', title: 'Sim.docx', type: 'docx', googleDriveFileId: '1docs_fake_999', quotations: [] }
    const uploadedDoc = {
      id: 'doc-uploaded',
      title: 'Lei 13709.txt',
      type: 'legislation',
      googleDriveFileId: 'drive-real-lgpd-id',
      storageProvider: 'google-drive',
      externalViewerUrl: 'https://drive.google.com/file/d/drive-real-lgpd-id/view',
      quotations: []
    }

    assert.equal(isDocumentUploaded(localDoc), false)
    assert.equal(isDocumentUploaded(simulatedDoc), false)
    assert.equal(isDocumentUploaded(uploadedDoc), true)

    const snapshot = buildProjectSnapshotFiles({
      project: { id: 'proj-default', name: 'Pesquisa' },
      documents: [localDoc, simulatedDoc, uploadedDoc],
      excerpts: { schema: 'caqdas-trechos/v1', documents: [], excerpts: [] },
      grafo: { schema: 'caqdas-grafo/v1', nodes: {}, relations: [], deleted: [] },
      onlyUploadedDocs: true
    })
    assert.deepEqual(
      snapshot.documentos.documents.map((d) => d.id),
      ['doc-uploaded']
    )

    const merged = mergeRemoteDocuments(
      [],
      [
        { id: 'doc-legacy-local', title: 'Lei nao enviada', type: 'legislation' },
        { id: 'doc-legacy-sim', title: 'Simulado', remote: { fileId: '1docs_sim_1' } },
        {
          id: 'doc-uploaded',
          title: 'Lei 13709.txt',
          type: 'legislation',
          remote: { provider: 'google-drive', fileId: 'drive-real-lgpd-id' }
        }
      ],
      { onlyUploaded: true }
    )
    assert.equal(merged.added, 1)
    assert.deepEqual(
      merged.documents.map((d) => d.id),
      ['doc-uploaded']
    )
  })

  it('serializes and restores projects, activeProjectId, and document tags/tagsUpdatedAt', () => {
    const projects = [
      {
        id: 'proj-default',
        name: 'Projeto Inicial',
        filterTags: [],
        filterMode: 'any',
        updatedAt: '1970-01-01T00:00:00.000Z'
      },
      {
        id: 'proj-evasao',
        name: 'Evasão EPT',
        filterTags: ['evasao', 'pne'],
        filterMode: 'any',
        updatedAt: '2026-11-29T18:00:00.000Z'
      }
    ]
    const snapshot = buildProjectSnapshotFiles({
      project: projects[1],
      projects,
      activeProjectId: 'proj-evasao',
      documents: [
        {
          id: 'doc-1',
          title: 'Entrevista A.txt',
          tags: ['evasao', 'entrevista'],
          tagsUpdatedAt: '2026-11-29T18:05:00.000Z',
          quotations: []
        }
      ],
      excerpts: { schema: 'caqdas-trechos/v1', documents: [], excerpts: [] },
      grafo: { schema: 'caqdas-grafo/v1', nodes: {}, relations: [], deleted: [] }
    })

    assert.equal(snapshot.projeto.activeProjectId, 'proj-evasao')
    assert.equal(snapshot.projeto.projects.length, 2)
    assert.deepEqual(snapshot.documentos.documents[0].tags, ['evasao', 'entrevista'])
    assert.equal(snapshot.documentos.documents[0].tagsUpdatedAt, '2026-11-29T18:05:00.000Z')

    // Local document initially had older/empty tags
    const mergedDocs = mergeRemoteDocuments(
      [{ id: 'doc-1', title: 'Entrevista A.txt', tags: [] }],
      snapshot.documentos.documents
    )
    assert.deepEqual(mergedDocs.documents[0].tags, ['evasao', 'entrevista'])
    assert.equal(mergedDocs.documents[0].tagsUpdatedAt, '2026-11-29T18:05:00.000Z')

    let capturedMeta = null
    applyRemoteProjectSnapshot({
      remoteProjeto: snapshot.projeto,
      remoteDocs: snapshot.documentos,
      remoteTrechos: snapshot.trechos,
      remoteGrafo: snapshot.grafo,
      storage: {
        importProjectMeta: (p, allP, activeId) => {
          capturedMeta = { p, allP, activeId }
        },
        importRemoteDocuments: () => ({ added: 0, updated: 1 }),
        importExcerpts: () => ({ added: 0, updated: 0, removed: 0, skipped: 0, codesAdded: 0 }),
        importExcerptGraph: () => ({ added: 0, updated: 0, removed: 0 })
      }
    })

    assert.equal(capturedMeta.activeId, 'proj-evasao')
    assert.equal(capturedMeta.allP.length, 2)
    assert.deepEqual(capturedMeta.p.filterTags, ['evasao', 'pne'])
  })

  it('rescues custom tags over default tags, preserves tagsUpdatedAt on stubs, and syncs categories/memos', () => {
    assert.equal(hasOnlyDefaultTags(['nuvem', 'pdf'], 'pdf'), true)
    assert.equal(hasOnlyDefaultTags(['nuvem', 'pdf', 'Edu'], 'pdf'), false)

    const merged = mergeRemoteDocuments(
      [{ id: 'doc-1', title: 'Artigo.pdf', type: 'pdf', tags: ['nuvem', 'pdf'] }],
      [
        {
          id: 'doc-1',
          title: 'Artigo.pdf',
          type: 'pdf',
          tags: ['nuvem', 'pdf', 'Edu', 'Inclusao']
        },
        {
          id: 'doc-2',
          title: 'Novo.pdf',
          type: 'pdf',
          tags: ['nuvem', 'pdf', 'MetQualitativa'],
          tagsUpdatedAt: '2026-12-03T10:00:00.000Z'
        }
      ]
    )
    assert.equal(merged.updated, 1)
    assert.equal(merged.added, 1)
    assert.deepEqual(merged.documents.find((d) => d.id === 'doc-1').tags, ['nuvem', 'pdf', 'Edu', 'Inclusao'])
    assert.equal(merged.documents.find((d) => d.id === 'doc-2').tagsUpdatedAt, '2026-12-03T10:00:00.000Z')

    // Reaplicar exatamente o mesmo estado remoto não dispara updated falso
    const noop = mergeRemoteDocuments(merged.documents, [
      {
        id: 'doc-2',
        title: 'Novo.pdf',
        type: 'pdf',
        tags: ['nuvem', 'pdf', 'MetQualitativa'],
        tagsUpdatedAt: '2026-12-03T10:00:00.000Z'
      }
    ])
    assert.equal(noop.updated, 0)

    const catRes = mergeRemoteCategories(
      [{ id: 'cat-1', name: 'Local', color: '#111111' }],
      [
        { id: 'cat-1', name: 'Outro Nome', color: '#999999' },
        { id: 'cat-2', name: 'Permanência', color: '#006a6a' }
      ]
    )
    assert.equal(catRes.added, 1)
    assert.equal(catRes.categories[0].name, 'Local')
    assert.equal(catRes.categories[1].name, 'Permanência')

    const memoRes = mergeRemoteMemos(
      [{ id: 'm1', title: 'Nota 1', content: 'Local' }],
      [
        { id: 'm1', title: 'Nota 1', content: 'Sobrescrever?' },
        { id: 'm2', title: 'Nota 2', content: 'Reflexão remota' }
      ]
    )
    assert.equal(memoRes.added, 1)
    assert.equal(memoRes.memos[0].content, 'Local')
    assert.equal(memoRes.memos[1].title, 'Nota 2')

    const snapshot = buildProjectSnapshotFiles({
      project: { id: 'proj-default', name: 'Pesquisa', updatedAt: '2026-12-03T12:00:00.000Z' },
      categories: catRes.categories,
      memos: memoRes.memos,
      hypotheses: [
        {
          id: 'hyp-1',
          code: 'H1',
          title: 'Formação docente',
          contentHtml: '<p>Suposição</p>',
          status: 'em_analise',
          updatedAt: '2026-12-08T10:00:00.000Z'
        }
      ],
      sharePolicy: {
        schema: 'caqdas-compartilhamento/v1',
        visibility: 'private',
        members: [{ id: 'm1', email: 'orientadora@unesp.br', role: 'advisor' }],
        links: []
      },
      documents: [{ id: 'doc-1', title: 'Artigo.pdf', tags: ['Edu'], quotations: [] }],
      excerpts: { schema: 'caqdas-trechos/v1', documents: [], excerpts: [] },
      grafo: { schema: 'caqdas-grafo/v1', nodes: {}, relations: [], deleted: [] }
    })
    assert.equal(snapshot.projeto.project.updatedAt, '2026-12-03T12:00:00.000Z')
    assert.equal(snapshot.projeto.categories.length, 2)
    assert.equal(snapshot.projeto.memos.length, 2)
    assert.equal(snapshot.projeto.hypotheses.length, 1)
    assert.equal(snapshot.projeto.sharePolicy.members.length, 1)

    const applied = applyRemoteProjectSnapshot({
      remoteProjeto: snapshot.projeto,
      remoteDocs: snapshot.documentos,
      remoteTrechos: snapshot.trechos,
      remoteGrafo: snapshot.grafo,
      storage: {
        importProjectMeta: () => true,
        importRemoteCategories: () => ({ added: 1 }),
        importRemoteMemos: () => ({ added: 1 }),
        importRemoteHypotheses: () => ({ added: 1, updated: 0, removed: 0 }),
        importRemoteSharePolicy: () => ({ changed: true }),
        importRemoteDocuments: () => ({ added: 0, updated: 2 }),
        importExcerpts: () => ({ added: 0, updated: 0, removed: 0, skipped: 0, codesAdded: 1 }),
        importExcerptGraph: () => ({ added: 0, updated: 0, removed: 0 })
      }
    })
    assert.equal(applied.projectUpdated, true)
    assert.equal(applied.docsUpdated, 2)
    assert.equal(applied.categoriesAdded, 1)
    assert.equal(applied.memosAdded, 1)
    assert.equal(applied.hypothesesAdded, 1)
    assert.equal(applied.sharePolicyUpdated, true)
    assert.equal(applied.codesAdded, 1)
  })
})
