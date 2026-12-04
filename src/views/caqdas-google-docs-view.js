import { LitElement, html, css, nothing } from 'lit'
import { authService } from 'fzl-fund-appshell--lit'
import '@fzl/webcomponents-lit/google-doc-editor'
import '@material/web/button/filled-button.js'
import '@material/web/button/outlined-button.js'
import '@material/web/icon/icon.js'
import { researchStorage } from '../services/storage-service.js'
import { userData } from '../services/user-data-service.js'
import { CaqdasPersonalCloudDocsController } from '../controllers/caqdas-controllers.js'
import {
  extractGoogleDocFileId,
  buildGoogleDocsEditUrl,
  buildSelectableGoogleDocsList,
  findNewlyAuthorizedDriveFiles
} from '../services/google-docs-utils.js'
import { closeActiveGoogleDrivePicker } from '../services/google-picker-service.js'

const SAVED_LINKS_KEY = 'google_docs_links_v1'

export class CaqdasGoogleDocsView extends LitElement {
  static styles = css`
    :host {
      display: block;
      padding: 24px;
      max-width: 1280px;
      margin: 0 auto;
    }

    .header-card {
      background: var(--md-sys-color-surface-container, #f3f5f5);
      border: 1px solid var(--md-sys-color-outline-variant, #d8e0df);
      border-radius: 16px;
      padding: 22px 24px;
      margin-bottom: 20px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }

    h1 {
      margin: 0 0 6px 0;
      color: var(--md-sys-color-primary, #006a6a);
      font-size: 1.55rem;
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .subtitle {
      margin: 0;
      color: var(--md-sys-color-on-surface-variant, #49454f);
      font-size: 0.93rem;
      line-height: 1.5;
      max-width: 740px;
    }

    .header-actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      align-items: center;
    }

    .create-bar {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      padding: 12px 14px;
      margin-bottom: 18px;
      display: flex;
      gap: 10px;
      align-items: center;
      flex-wrap: wrap;
    }

    .create-bar input {
      flex: 1;
      min-width: 240px;
      font: inherit;
      font-size: 0.9rem;
      padding: 8px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
    }

    .layout {
      display: grid;
      grid-template-columns: minmax(300px, 0.95fr) minmax(360px, 1.35fr);
      gap: 20px;
      align-items: start;
    }

    @media (max-width: 900px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }

    .panel {
      background: var(--md-sys-color-surface, #ffffff);
      border: 1px solid var(--md-sys-color-outline-variant, #e0e0e0);
      border-radius: 14px;
      padding: 18px;
    }

    .panel h2 {
      margin: 0 0 12px 0;
      font-size: 1.08rem;
      color: #0f172a;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .search-input {
      width: 100%;
      box-sizing: border-box;
      font: inherit;
      font-size: 0.88rem;
      padding: 8px 11px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      margin-bottom: 10px;
    }

    .scope-pills {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }

    .scope-btn {
      font: inherit;
      font-size: 0.8rem;
      font-weight: 600;
      padding: 5px 11px;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #334155;
      cursor: pointer;
    }

    .scope-btn.active {
      background: #006a6a;
      border-color: #006a6a;
      color: #ffffff;
    }

    .doc-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 540px;
      overflow-y: auto;
      padding-right: 2px;
    }

    .doc-item {
      width: 100%;
      text-align: left;
      font: inherit;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 11px 13px;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: border-color 0.15s ease, background 0.15s ease;
    }

    .doc-item:hover {
      border-color: #94a3b8;
      background: #f1f5f9;
    }

    .doc-item.selected {
      border-color: #006a6a;
      background: #f0fdfa;
      box-shadow: 0 0 0 1px rgba(0, 106, 106, 0.25);
    }

    .doc-item-title {
      font-weight: 600;
      font-size: 0.92rem;
      color: #0f172a;
      word-break: break-word;
    }

    .doc-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      font-size: 0.76rem;
      color: #475569;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 0.73rem;
      font-weight: 600;
      background: #e2e8f0;
      color: #334155;
    }

    .badge.gdoc {
      background: #dbeafe;
      color: #1d4ed8;
    }

    .badge.editable {
      background: #ccfbf1;
      color: #0f766e;
    }

    .badge.corpus {
      background: #dcfce7;
      color: #166534;
    }

    .badge.link {
      background: #f3e8ff;
      color: #6b21a8;
    }

    .badge.picker {
      background: #fef3c7;
      color: #92400e;
    }

    .picker-config-card {
      background: #f8fafc;
      border: 1px solid #99d5d0;
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 18px;
    }

    .picker-config-card h3 {
      margin: 0 0 8px 0;
      font-size: 1rem;
      color: #006a6a;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .picker-config-card ol {
      margin: 8px 0 12px 0;
      padding-left: 20px;
      font-size: 0.85rem;
      line-height: 1.55;
      color: #334155;
    }

    .picker-config-card a {
      color: #0284c7;
      font-weight: 600;
    }

    .empty-research-card {
      border: 1px dashed #cbd5e1;
      border-radius: 12px;
      padding: 24px 20px;
      text-align: center;
      background: #f8fafc;
    }

    .empty-research-card h3 {
      margin: 8px 0 6px;
      font-size: 1.05rem;
      color: #0f172a;
    }

    .empty-research-card p {
      margin: 0 auto 16px;
      max-width: 480px;
      font-size: 0.88rem;
      line-height: 1.5;
      color: #475569;
    }

    .url-inline-form {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: center;
      margin-top: 12px;
    }

    .url-inline-form input {
      flex: 1 1 260px;
      max-width: 420px;
      font: inherit;
      font-size: 0.88rem;
      padding: 8px 11px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      background: #ffffff;
    }

    .status-banner {
      padding: 9px 12px;
      border-radius: 8px;
      font-size: 0.85rem;
      margin-bottom: 14px;
      background: #f0fdfa;
      border: 1px solid #99f6e4;
      color: #0f766e;
    }

    .status-banner.warn {
      background: #fffbeb;
      border-color: #fde68a;
      color: #92400e;
    }

    .status-banner.error {
      background: #fef2f2;
      border-color: #fecaca;
      color: #b91c1c;
    }

    .status-banner-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 10px;
    }

    .editor-panel:focus {
      outline: none;
    }

    .editor-panel.just-selected {
      border-color: #006a6a;
      box-shadow: 0 0 0 3px rgba(0, 106, 106, 0.18);
      transition: box-shadow 0.25s ease, border-color 0.25s ease;
    }

    .preview-hint {
      margin: 10px 0 0;
      font-size: 0.8rem;
      color: #475569;
      line-height: 1.45;
    }

    .append-box {
      margin-top: 16px;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      padding: 12px 14px;
      background: #f8fafc;
    }

    .append-box summary {
      cursor: pointer;
      font-weight: 600;
      font-size: 0.9rem;
      color: #006a6a;
    }

    .append-fields {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-top: 12px;
    }

    .append-fields select,
    .append-fields textarea,
    .append-fields input {
      font: inherit;
      font-size: 0.88rem;
      padding: 8px 10px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      background: #ffffff;
    }

    .mini-btn {
      font: inherit;
      font-size: 0.82rem;
      font-weight: 600;
      padding: 7px 12px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
      cursor: pointer;
    }

    .mini-btn.primary {
      background: #006a6a;
      border-color: #006a6a;
      color: #ffffff;
    }

    .mini-btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
  `

  static properties = {
    currentUser: { state: true },
    driveFiles: { state: true },
    corpusDocs: { state: true },
    savedLinks: { state: true },
    onlyEditable: { state: true },
    searchQuery: { state: true },
    selectedDocId: { state: true },
    showPreview: { state: true },
    showCreateForm: { state: true },
    newDocTitle: { state: true },
    loadingDrive: { state: true },
    pickingDrive: { state: true },
    showPickerConfig: { state: true },
    apiKeyDraft: { state: true },
    showUrlLinkForm: { state: true },
    manualUrlDraft: { state: true },
    manualUrlError: { state: true },
    creatingDoc: { state: true },
    statusMessage: { state: true },
    statusTone: { state: true },
    appendTitle: { state: true },
    appendText: { state: true },
    appendFeedback: { state: true },
    copiedAppendText: { state: true },
    editorHighlighted: { state: true },
    showCookieTroubleshootActions: { state: true }
  }

  constructor() {
    super()
    this.currentUser = authService.getCurrentUser?.() || null
    this.cloudController = new CaqdasPersonalCloudDocsController(this)
    this.driveFiles = []
    this.corpusDocs = []
    this.savedLinks = []
    this.onlyEditable = true
    this.searchQuery = ''
    this.selectedDocId = ''
    this.showPreview = true
    this.showCreateForm = false
    this.newDocTitle = ''
    this.loadingDrive = false
    this.pickingDrive = false
    this.showPickerConfig = false
    this.apiKeyDraft = researchStorage.getCloudSyncConfig().googleApiKey || ''
    this.showUrlLinkForm = false
    this.manualUrlDraft = ''
    this.manualUrlError = ''
    this.creatingDoc = false
    this.statusMessage = ''
    this.statusTone = 'info'
    this.appendTitle = ''
    this.appendText = ''
    this.appendFeedback = ''
    this.copiedAppendText = false
    this.editorHighlighted = false
    this.showCookieTroubleshootActions = false
    this._highlightTimer = null
  }

  connectedCallback() {
    super.connectedCallback()
    this._loadLocalSources()
    this._unsubAuth = authService.subscribe((user) => {
      this.currentUser = user || null
      if (user?.provider === 'google') {
        void this._loadDriveFiles({ interactive: false })
      }
    })
    this._unsubUserData = userData.subscribe(() => {
      this._loadLocalSources()
    })
    this._onDataChanged = () => this._loadLocalSources()
    window.addEventListener('caqdas-data-changed', this._onDataChanged)
    window.addEventListener('caqdas-project-changed', this._onDataChanged)
    void this._loadDriveFiles({ interactive: false })
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    this._unsubAuth?.()
    this._unsubUserData?.()
    window.removeEventListener('caqdas-data-changed', this._onDataChanged)
    window.removeEventListener('caqdas-project-changed', this._onDataChanged)
    if (this._highlightTimer) {
      clearTimeout(this._highlightTimer)
      this._highlightTimer = null
    }
    closeActiveGoogleDrivePicker()
  }

  _readSavedLinks() {
    try {
      const raw = userData.getItem(SAVED_LINKS_KEY)
      const parsed = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  _writeSavedLinks(list) {
    try {
      userData.setItem(SAVED_LINKS_KEY, JSON.stringify(list))
      this.savedLinks = list
    } catch (err) {
      console.warn('[FZL CAQDAS] Falha ao salvar links do Google Docs:', err)
    }
  }

  _loadLocalSources() {
    this.savedLinks = this._readSavedLinks()
    this.corpusDocs = researchStorage.getAllDocuments()
    const merged = this._getMergedList()
    if (!this.selectedDocId && merged.length > 0) {
      this.selectedDocId = merged[0].docId
    } else if (this.selectedDocId && !merged.some((item) => item.docId === this.selectedDocId)) {
      this.selectedDocId = ''
    }
  }

  _getMergedList() {
    return buildSelectableGoogleDocsList({
      driveFiles: this.driveFiles,
      corpusDocs: this.corpusDocs,
      savedLinks: this.savedLinks,
      onlyEditable: this.onlyEditable
    })
  }

  async _resolveGoogleToken() {
    return (await this.cloudController.resolveCloudAccessToken('google-drive')) || null
  }

  async _loadDriveFiles({ interactive = true } = {}) {
    if (this.loadingDrive) return
    this.loadingDrive = true
    if (interactive) {
      this.statusTone = 'info'
      this.statusMessage = '🔄 Listando arquivos do Google Drive...'
    }
    try {
      const res = await this.cloudController.listGoogleDriveEditableFiles({ interactive })
      if (!res.success) {
        if (interactive) {
          this.statusTone = 'warn'
          this.statusMessage =
            res.error === 'sem-token'
              ? 'Autorize o acesso ao Google Drive para listar os arquivos.'
              : `Não foi possível listar o Google Drive: ${res.error}`
        }
        return
      }
      this.driveFiles = res.files || []
      const merged = this._getMergedList()
      if (!this.selectedDocId && merged.length > 0) {
        this.selectedDocId = merged[0].docId
      }
      if (interactive) {
        const editableCount = buildSelectableGoogleDocsList({
          driveFiles: this.driveFiles,
          corpusDocs: this.corpusDocs,
          savedLinks: this.savedLinks,
          onlyEditable: true
        }).length
        if (this.driveFiles.length > 0 && editableCount === 0 && this.onlyEditable) {
          this.statusTone = 'warn'
          this.statusMessage =
            `${this.driveFiles.length} arquivo(s) em /${researchStorage.getHomeDirName()}, mas nenhum é editável no Google Docs. Clique em "Escolher do meu Google Drive" para selecionar docs pré-existentes ou mude para "Todos do Drive / Corpus".`
        } else {
          this.statusTone = 'info'
          this.statusMessage = `✔ ${this.driveFiles.length} arquivo(s) listado(s) (${editableCount} editável(is) no Google Docs).`
        }
      }
    } finally {
      this.loadingDrive = false
    }
  }

  _mergePickedFiles(pickedFiles) {
    const byId = new Map()
    for (const pf of pickedFiles) {
      byId.set(pf.id, pf)
    }
    for (const df of this.driveFiles || []) {
      if (df?.id && !byId.has(df.id)) byId.set(df.id, df)
    }
    this.driveFiles = Array.from(byId.values())

    const currentLinks = this._readSavedLinks()
    const linkMap = new Map()
    const nowIso = new Date().toISOString()
    for (const pf of pickedFiles) {
      linkMap.set(pf.docId, {
        docId: pf.docId,
        title: pf.title,
        docUrl: pf.docUrl,
        webViewLink: pf.webViewLink,
        mimeType: pf.mimeType,
        isNativeGoogleDoc: pf.isNativeGoogleDoc,
        isEditable: pf.isEditable,
        modifiedTime: pf.modifiedTime,
        source: 'picker',
        addedAt: nowIso
      })
    }
    for (const link of currentLinks) {
      const cleanId = extractGoogleDocFileId(link?.docId || link?.docUrl)
      if (cleanId && !linkMap.has(cleanId)) {
        linkMap.set(cleanId, link)
      }
    }
    this._writeSavedLinks(Array.from(linkMap.values()))
  }

  _closeAllDialogs() {
    closeActiveGoogleDrivePicker()
    this.showPickerConfig = false
    this.showCreateForm = false
    this.showUrlLinkForm = false
    this.manualUrlError = ''
    this.showCookieTroubleshootActions = false
  }

  async _presentDocumentForEditing(doc, { statusMessage = '' } = {}) {
    if (!doc?.docId) return
    this._closeAllDialogs()
    this.searchQuery = ''
    if (doc.isEditable === false && this.onlyEditable) {
      this.onlyEditable = false
    }
    this.selectedDocId = doc.docId
    this.showPreview = true
    this.statusTone = 'info'
    this.statusMessage = statusMessage || `✔ "${doc.title || 'Documento'}" selecionado e pronto para edição.`

    if (this._highlightTimer) {
      clearTimeout(this._highlightTimer)
    }
    this.editorHighlighted = true
    this._highlightTimer = setTimeout(() => {
      this.editorHighlighted = false
      this._highlightTimer = null
    }, 1800)

    await this.updateComplete
    const editorPanel = this.shadowRoot?.getElementById('editor-panel')
    editorPanel?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
    editorPanel?.focus?.({ preventScroll: true })
  }

  async _openUrlFallbackFocus() {
    this._closeAllDialogs()
    this.selectedDocId = ''
    this.showUrlLinkForm = true
    await this.updateComplete
    const urlInput = this.shadowRoot?.querySelector('.url-inline-form input')
    urlInput?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    urlInput?.focus?.()
  }

  async _pickFromGoogleDrive() {
    if (this.pickingDrive) return
    this._closeAllDialogs()
    this.pickingDrive = true
    const beforeIds = new Set([
      ...this._getMergedList().map((item) => item.docId),
      ...(this.driveFiles || [])
        .map((f) => extractGoogleDocFileId(f?.id || f?.docId || f?.webViewLink))
        .filter(Boolean)
    ])
    try {
      const res = await this.cloudController.pickGoogleDriveFiles({ multiselect: true })
      if (res.needsApiKey) {
        this.apiKeyDraft = this.cloudController.getEffectiveGoogleApiKey()
        this.showPickerConfig = true
        this.statusTone = 'warn'
        this.statusMessage =
          'Configure uma Google API Key abaixo (1 única vez) para navegar e selecionar arquivos pré-existentes do seu Google Drive.'
        return
      }
      if (!res.success) {
        this.statusTone = res.error === 'sem-token' ? 'warn' : 'error'
        this.statusMessage =
          res.error === 'sem-token'
            ? 'Autorize o acesso ao Google Drive para escolher arquivos.'
            : `Não foi possível abrir o seletor do Google Drive: ${res.error}`
        return
      }
      if (res.openUrlFallback) {
        await this._openUrlFallbackFocus()
        this.statusTone = 'info'
        this.statusMessage = 'Cole abaixo o link ou ID do Google Docs que deseja editar.'
        return
      }
      if (res.recoverViaDriveList) {
        await this._loadDriveFiles({ interactive: true })
        const newlyAuthorized = findNewlyAuthorizedDriveFiles(beforeIds, this.driveFiles)
        if (newlyAuthorized.length > 0) {
          await this._presentDocumentForEditing(newlyAuthorized[0], {
            statusMessage: `✔ "${newlyAuthorized[0].title}" encontrado no Google Drive e aberto para edição.`
          })
        } else {
          this.statusTone = 'warn'
          this.showCookieTroubleshootActions = true
          this.statusMessage =
            'O navegador bloqueou os cookies de terceiros no seletor do Google (no Brave, clique no ícone do leão laranja no canto superior direito e desative os Escudos para este site; no Chrome/Safari, permita cookies de terceiros). Você também pode colar o link do documento ao lado.'
        }
        return
      }
      if (res.cancelled || !res.files?.length) {
        return
      }

      const first = res.files[0]
      if (!first.isEditable && this.onlyEditable) {
        this.onlyEditable = false
      }
      this._mergePickedFiles(res.files)
      await this._presentDocumentForEditing(first, {
        statusMessage:
          res.files.length === 1
            ? `✔ "${first.title}" selecionado do Google Drive e pronto para edição.`
            : `✔ ${res.files.length} arquivos selecionados do Google Drive. Exibindo "${first.title}".`
      })
    } finally {
      this.pickingDrive = false
    }
  }

  async _saveApiKeyAndPick(e) {
    e?.preventDefault?.()
    const cleanKey = this.apiKeyDraft.trim()
    if (!cleanKey) {
      this.statusTone = 'warn'
      this.statusMessage = 'Informe uma Google API Key válida para abrir o seletor do Google Drive.'
      return
    }
    researchStorage.saveCloudSyncConfig({ googleApiKey: cleanKey })
    this.showPickerConfig = false
    await this._pickFromGoogleDrive()
  }

  _handleManualUrlSubmit(e) {
    e?.preventDefault?.()
    const raw = this.manualUrlDraft.trim()
    const cleanId = extractGoogleDocFileId(raw)
    if (!cleanId) {
      this.manualUrlError = 'Informe um link ou ID válido do Google Docs (ex.: https://docs.google.com/document/d/.../edit).'
      return
    }
    this.manualUrlError = ''
    this._handleDocChange({
      detail: {
        docId: cleanId,
        docUrl: buildGoogleDocsEditUrl(cleanId) || raw
      }
    })
    this.manualUrlDraft = ''
    this.showUrlLinkForm = false
  }

  async _createNewGoogleDoc(e) {
    e.preventDefault()
    if (this.creatingDoc) return
    const title = this.newDocTitle.trim()
    if (!title) return
    this.creatingDoc = true
    this.statusTone = 'info'
    this.statusMessage = '🔄 Criando novo Google Doc na pasta inicial...'
    try {
      const res = await this.cloudController.createGoogleDocInHomeFolder(title)
      if (!res.success || !res.file) {
        this.statusTone = 'error'
        this.statusMessage = `Não foi possível criar o Google Doc: ${res.error || 'erro desconhecido'}`
        return
      }
      this.driveFiles = [res.file, ...this.driveFiles]
      this.newDocTitle = ''
      await this._presentDocumentForEditing(
        {
          docId: res.file.id,
          title: res.file.name,
          docUrl: res.file.webViewLink,
          isEditable: true
        },
        {
          statusMessage: `✔ Documento "${res.file.name}" criado no Google Drive e selecionado para edição.`
        }
      )
    } finally {
      this.creatingDoc = false
    }
  }

  _handleDocChange(e) {
    const { docId, docUrl, previousDocId } = e.detail || {}
    const cleanId = extractGoogleDocFileId(docId || docUrl)
    const links = this._readSavedLinks()

    if (!cleanId) {
      if (previousDocId) {
        const nextLinks = links.filter((l) => l.docId !== previousDocId)
        this._writeSavedLinks(nextLinks)
      }
      this.selectedDocId = ''
      return
    }

    const alreadyInDriveOrCorpus =
      this.driveFiles.some((f) => extractGoogleDocFileId(f.id || f.webViewLink) === cleanId) ||
      this.corpusDocs.some((d) => extractGoogleDocFileId(d.googleDriveFileId || d.externalViewerUrl) === cleanId)

    if (!alreadyInDriveOrCorpus) {
      const existingIdx = links.findIndex((l) => l.docId === cleanId)
      const entry = {
        docId: cleanId,
        title: links[existingIdx]?.title || `Google Doc (${cleanId.slice(0, 8)}…)`,
        docUrl: buildGoogleDocsEditUrl(cleanId) || docUrl,
        addedAt: new Date().toISOString()
      }
      const nextLinks =
        existingIdx >= 0
          ? links.map((l, idx) => (idx === existingIdx ? entry : l))
          : [entry, ...links]
      this._writeSavedLinks(nextLinks)
    }

    const mergedItem = this._getMergedList().find((item) => item.docId === cleanId)
    void this._presentDocumentForEditing(
      mergedItem || {
        docId: cleanId,
        title: `Google Doc (${cleanId.slice(0, 8)}…)`,
        docUrl: buildGoogleDocsEditUrl(cleanId) || docUrl,
        isEditable: true
      },
      { statusMessage: '✔ Documento vinculado e selecionado para edição.' }
    )
  }

  _selectExcerptPreset(e) {
    const quoteId = e.target.value
    if (!quoteId) return
    const excerpt = researchStorage.getAllExcerpts().find((q) => q.id === quoteId)
    if (!excerpt) return
    this.appendTitle = excerpt.title || excerpt.docTitle || 'Trecho CAQDAS'
    this.appendText = `"${excerpt.text}"${excerpt.docTitle ? `\n— Fonte: ${excerpt.docTitle}` : ''}${excerpt.note ? `\nNota: ${excerpt.note}` : ''}`
  }

  async _handleAppendToDoc(e) {
    e.preventDefault()
    const editor = this.shadowRoot?.querySelector('fzl-google-doc-editor')
    if (!editor || !this.appendText.trim()) return
    this.appendFeedback = 'Enviando conteúdo ao Google Docs...'
    const ok = await editor.appendContent(this.appendText.trim(), this.appendTitle.trim() || undefined)
    if (ok) {
      this.appendFeedback = '✔ Conteúdo inserido no Google Doc!'
      this.appendText = ''
    } else {
      this.appendFeedback =
        'Não foi possível inserir via API automaticamente (documentos que não sejam Google Doc nativo podem exigir conversão no Drive ou cópia manual).'
    }
  }

  async _copyAppendFallback() {
    const full = this.appendTitle.trim()
      ? `${this.appendTitle.trim()}\n${this.appendText.trim()}`
      : this.appendText.trim()
    if (!full) return
    try {
      await navigator.clipboard.writeText(full)
      this.copiedAppendText = true
      setTimeout(() => {
        this.copiedAppendText = false
      }, 2500)
    } catch {
      // Ignore clipboard failures
    }
  }

  _formatDate(iso) {
    if (!iso) return ''
    try {
      return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    } catch {
      return ''
    }
  }

  render() {
    const homeDirName = researchStorage.getHomeDirName()
    const mergedList = this._getMergedList()
    const q = this.searchQuery.trim().toLowerCase()
    const visibleList = mergedList.filter((item) => {
      if (!q) return true
      const title = item.title.toLowerCase()
      const tagsStr = (item.tags || []).join(' ').toLowerCase()
      return title.includes(q) || tagsStr.includes(q)
    })
    const selected = mergedList.find((item) => item.docId === this.selectedDocId) || null
    const excerpts = researchStorage.getAllExcerpts()

    const selectedDescription = selected
      ? [
          selected.isNativeGoogleDoc ? 'Documento Google Docs' : `Arquivo no Drive (${selected.mimeType || 'texto/documento'})`,
          selected.tags?.length ? `Tags: ${selected.tags.map((t) => `#${t}`).join(' ')}` : '',
          selected.excerptsCount ? `${selected.excerptsCount} trecho(s) no CAQDAS` : ''
        ]
          .filter(Boolean)
          .join(' · ')
      : ''

    return html`
      <div class="header-card">
        <div>
          <h1>
            <md-icon>description</md-icon>
            Editor de Arquivos no Google Docs
          </h1>
          <p class="subtitle">
            Selecione qualquer documento do Google Drive (<code>/${homeDirName}</code>), do seu corpus sincronizado
            ou vincule um link do Google Docs para editar, copiar o link, pré-visualizar ou enviar trechos codificados.
          </p>
        </div>

        <div class="header-actions">
          <md-filled-button
            ?disabled=${this.pickingDrive}
            @click=${() => void this._pickFromGoogleDrive()}
          >
            <md-icon slot="icon">add_to_drive</md-icon>
            ${this.pickingDrive ? 'Abrindo Google Drive…' : 'Escolher do meu Google Drive'}
          </md-filled-button>

          <md-outlined-button
            ?disabled=${this.loadingDrive}
            @click=${() => void this._loadDriveFiles({ interactive: true })}
          >
            <md-icon slot="icon">cloud_sync</md-icon>
            ${this.loadingDrive ? 'Buscando Drive…' : 'Atualizar lista do Drive'}
          </md-outlined-button>

          <md-outlined-button
            @click=${() => {
              this.showCreateForm = !this.showCreateForm
            }}
          >
            <md-icon slot="icon">${this.showCreateForm ? 'close' : 'note_add'}</md-icon>
            ${this.showCreateForm ? 'Cancelar' : 'Novo Google Doc'}
          </md-outlined-button>

          <md-outlined-button
            @click=${() => void this._openUrlFallbackFocus()}
          >
            <md-icon slot="icon">add_link</md-icon>
            Vincular por URL
          </md-outlined-button>
        </div>
      </div>

      ${this.showPickerConfig
        ? html`
            <div class="picker-config-card">
              <h3>
                <md-icon>vpn_key</md-icon>
                Ativar Seletor de Arquivos do Google Drive (Google Picker API)
              </h3>
              <p style="margin: 0; font-size: 0.86rem; color: #334155; line-height: 1.5;">
                Para navegar e selecionar qualquer documento pré-existente do seu Google Drive mantendo o escopo seguro
                <code>drive.file</code>, configure uma <strong>Google API Key</strong> do seu projeto Google Cloud:
              </p>
              <ol>
                <li>
                  Ative a
                  <a href="https://console.cloud.google.com/apis/library/picker.googleapis.com" target="_blank" rel="noopener noreferrer">
                    Google Picker API ↗
                  </a>
                  no mesmo projeto do seu Client ID.
                </li>
                <li>
                  Em
                  <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer">
                    Credenciais ↗
                  </a>, clique em <strong>Criar credenciais → Chave de API</strong> e restrinja por sites (<code>https://wagnermarques.github.io/*</code> e <code>http://localhost:3040/*</code>).
                </li>
                <li>Cole a chave abaixo e clique em salvar:</li>
              </ol>
              <form class="create-bar" style="margin-bottom: 0;" @submit=${this._saveApiKeyAndPick}>
                <input
                  type="text"
                  required
                  autocomplete="off"
                  placeholder="Cole sua Google API Key (AIza...)"
                  .value=${this.apiKeyDraft}
                  @input=${(e) => {
                    this.apiKeyDraft = e.target.value
                  }}
                />
                <button type="submit" class="mini-btn primary">Salvar chave e abrir Google Drive</button>
                <button
                  type="button"
                  class="mini-btn"
                  @click=${() => {
                    this.showPickerConfig = false
                  }}
                >
                  Fechar
                </button>
              </form>
            </div>
          `
        : nothing}

      ${this.showCreateForm
        ? html`
            <form class="create-bar" @submit=${this._createNewGoogleDoc}>
              <input
                type="text"
                required
                placeholder="Nome do novo documento no Google Docs..."
                .value=${this.newDocTitle}
                @input=${(e) => {
                  this.newDocTitle = e.target.value
                }}
              />
              <md-filled-button type="submit" ?disabled=${this.creatingDoc}>
                <md-icon slot="icon">add</md-icon>
                ${this.creatingDoc ? 'Criando…' : 'Criar no Google Drive'}
              </md-filled-button>
            </form>
          `
        : nothing}

      ${this.statusMessage
        ? html`
            <div class="status-banner ${this.statusTone === 'warn' ? 'warn' : this.statusTone === 'error' ? 'error' : ''}">
              <div>${this.statusMessage}</div>
              ${this.showCookieTroubleshootActions
                ? html`
                    <div class="status-banner-actions">
                      <button
                        type="button"
                        class="mini-btn primary"
                        ?disabled=${this.pickingDrive}
                        @click=${() => void this._pickFromGoogleDrive()}
                      >
                        Tentar novamente no Google Drive
                      </button>
                      <button
                        type="button"
                        class="mini-btn"
                        @click=${() => void this._openUrlFallbackFocus()}
                      >
                        Colar link do Google Docs
                      </button>
                    </div>
                  `
                : nothing}
            </div>
          `
        : nothing}

      <div class="layout">
        <!-- Coluna Esquerda: Seleção de arquivos -->
        <div class="panel">
          <h2>
            <md-icon>folder_open</md-icon>
            Selecionar Arquivo (${visibleList.length})
          </h2>

          <input
            type="search"
            class="search-input"
            placeholder="Filtrar arquivos por nome ou tag…"
            .value=${this.searchQuery}
            @input=${(e) => {
              this.searchQuery = e.target.value
            }}
          />

          <div class="scope-pills">
            <button
              type="button"
              class="scope-btn ${this.onlyEditable ? 'active' : ''}"
              @click=${() => {
                this.onlyEditable = true
              }}
            >
              Editáveis no Google Docs
            </button>
            <button
              type="button"
              class="scope-btn ${!this.onlyEditable ? 'active' : ''}"
              @click=${() => {
                this.onlyEditable = false
              }}
            >
              Todos do Drive / Corpus
            </button>
          </div>

          ${visibleList.length === 0
            ? html`
                <div style="font-size: 0.86rem; color: #64748b; line-height: 1.5; padding: 12px 4px;">
                  Nenhum documento editável nesta lista ainda. Clique em
                  <strong>Escolher do meu Google Drive</strong> acima para navegar e selecionar arquivos pré-existentes
                  do seu Drive, clique em <strong>Todos do Drive / Corpus</strong> para ver todos os tipos de arquivo
                  sincronizados ou use <strong>Vincular por URL</strong>.
                </div>
              `
            : html`
                <div class="doc-list">
                  ${visibleList.map(
                    (item) => html`
                      <button
                        type="button"
                        class="doc-item ${item.docId === this.selectedDocId ? 'selected' : ''}"
                        @click=${() => {
                          this.selectedDocId = item.docId
                        }}
                      >
                        <div class="doc-item-title">${item.title}</div>
                        <div class="doc-meta">
                          ${item.isNativeGoogleDoc
                            ? html`<span class="badge gdoc">Google Doc</span>`
                            : item.isEditable
                              ? html`<span class="badge editable">DOCX / Texto</span>`
                              : html`<span class="badge">Arquivo Drive</span>`}
                          ${item.corpusDocId ? html`<span class="badge corpus">Corpus</span>` : nothing}
                          ${item.source === 'picker'
                            ? html`<span class="badge picker">Picker</span>`
                            : item.source === 'link'
                              ? html`<span class="badge link">Link salvo</span>`
                              : nothing}
                          ${item.modifiedTime ? html`<span>${this._formatDate(item.modifiedTime)}</span>` : nothing}
                        </div>
                      </button>
                    `
                  )}
                </div>
              `}
        </div>

        <!-- Coluna Direita: Editor <fzl-google-doc-editor> ou estado vazio orientado à pesquisa -->
        <div
          id="editor-panel"
          tabindex="-1"
          class="panel editor-panel ${this.editorHighlighted ? 'just-selected' : ''}"
        >
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px;">
            <h2 style="margin: 0;">
              <md-icon>edit_document</md-icon>
              ${selected ? selected.title : 'Selecionar ou Vincular Google Docs'}
            </h2>
            ${selected
              ? html`
                  <button
                    type="button"
                    class="mini-btn"
                    @click=${() => {
                      this.showPreview = !this.showPreview
                    }}
                  >
                    ${this.showPreview ? 'Ocultar prévia' : 'Mostrar prévia'}
                  </button>
                `
              : nothing}
          </div>

          ${selected
            ? html`
                <fzl-google-doc-editor
                  .docId=${selected.docId}
                  .docUrl=${selected.docUrl || ''}
                  .title=${selected.title || ''}
                  .description=${selectedDescription}
                  mode="embedded"
                  .showPreview=${this.showPreview}
                  .allowUrlEdit=${true}
                  .googleTokenProvider=${() => this._resolveGoogleToken()}
                  @fzl-doc-change=${this._handleDocChange}
                ></fzl-google-doc-editor>
                ${this.showPreview
                  ? html`
                      <p class="preview-hint">
                        Dica: se a prévia incorporada solicitar login devido ao bloqueio de cookies de terceiros (como o Shields no Brave), clique em
                        <strong>Editar no Google Docs</strong> acima para abrir em uma aba própria ou permita cookies para este site.
                      </p>
                    `
                  : nothing}
              `
            : html`
                <div class="empty-research-card">
                  <md-icon style="font-size: 40px; color: #1a73e8;">description</md-icon>
                  <h3>Selecione ou vincule um arquivo para editar</h3>
                  <p>
                    Escolha um documento pré-existente direto do seu Google Drive (Google Docs, DOCX, TXT) ou cole a
                    URL de um Google Doc para editar, pré-visualizar e enviar trechos codificados da pesquisa.
                  </p>
                  <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
                    <md-filled-button
                      ?disabled=${this.pickingDrive}
                      @click=${() => void this._pickFromGoogleDrive()}
                    >
                      <md-icon slot="icon">add_to_drive</md-icon>
                      ${this.pickingDrive ? 'Abrindo Google Drive…' : 'Escolher arquivo pré-existente no Google Drive'}
                    </md-filled-button>
                  </div>
                  <form class="url-inline-form" @submit=${this._handleManualUrlSubmit}>
                    <input
                      type="text"
                      required
                      aria-label="URL ou ID do Google Docs"
                      placeholder="Ou cole o link do Google Docs (https://docs.google.com/document/d/.../edit)"
                      .value=${this.manualUrlDraft}
                      @input=${(e) => {
                        this.manualUrlDraft = e.target.value
                        if (this.manualUrlError) this.manualUrlError = ''
                      }}
                    />
                    <button type="submit" class="mini-btn primary">Vincular URL</button>
                  </form>
                  ${this.manualUrlError
                    ? html`<div style="margin-top: 8px; font-size: 0.82rem; color: #b91c1c;">${this.manualUrlError}</div>`
                    : nothing}
                </div>
              `}

          ${selected
            ? html`
                <details class="append-box">
                  <summary>Enviar trecho codificado ou anotação para este Google Doc</summary>
                  <form class="append-fields" @submit=${this._handleAppendToDoc}>
                    ${excerpts.length > 0
                      ? html`
                          <select @change=${this._selectExcerptPreset}>
                            <option value="">Selecionar um trecho do projeto ativo (opcional)…</option>
                            ${excerpts.map(
                              (qItem) =>
                                html`<option value=${qItem.id}>${qItem.title || qItem.docTitle} — ${qItem.text.slice(0, 60)}…</option>`
                            )}
                          </select>
                        `
                      : nothing}

                    <input
                      type="text"
                      placeholder="Título / subtítulo da inserção (opcional)"
                      .value=${this.appendTitle}
                      @input=${(e) => {
                        this.appendTitle = e.target.value
                      }}
                    />

                    <textarea
                      rows="4"
                      required
                      placeholder="Digite ou selecione um trecho para inserir ao final do Google Doc…"
                      .value=${this.appendText}
                      @input=${(e) => {
                        this.appendText = e.target.value
                      }}
                    ></textarea>

                    <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                      <button type="submit" class="mini-btn primary" ?disabled=${!this.appendText.trim()}>
                        Inserir no Google Doc
                      </button>
                      <button
                        type="button"
                        class="mini-btn"
                        ?disabled=${!this.appendText.trim()}
                        @click=${this._copyAppendFallback}
                      >
                        ${this.copiedAppendText ? 'Copiado!' : 'Copiar texto'}
                      </button>
                    </div>

                    ${this.appendFeedback
                      ? html`<div style="font-size: 0.82rem; color: #334155;">${this.appendFeedback}</div>`
                      : nothing}
                  </form>
                </details>
              `
            : nothing}
        </div>
      </div>
    `
  }
}

customElements.define('caqdas-google-docs-view', CaqdasGoogleDocsView)
