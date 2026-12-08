import { LitElement, html, css, nothing } from 'lit'
import '@fzl/webcomponents-lit/share'
import '@fzl/webcomponents-lit/document-reader'
import {
  anchorSelection,
  readerBlocksFromText,
  readerPlainText
} from '@fzl/webcomponents-lit/document-reader'
import '@material/web/button/filled-button.js'
import '@material/web/button/outlined-button.js'
import '@material/web/icon/icon.js'
import {
  fetchSharedDocumentFromHash,
  fetchSharedPdfFile,
  importSharedDocumentToCorpus,
  parseSharedDocumentPayload
} from '../services/share-service.js'
import { loadPdfjs } from '../services/pdf-text.js'
import { openForReading } from '../services/reading-intent.js'

const DEFAULT_EXCERPT_COLOR = '#f9d65c'

/**
 * Rota pública `#/compartilhado/doc` — Visualizador isolado somente leitura de
 * um documento + seus grifos (`caqdas-documento-grifos/v1`), SEM exigir login.
 */
export class CaqdasSharedDocView extends LitElement {
  static properties = {
    loading: { state: true },
    error: { state: true },
    payload: { state: true },
    pdfFile: { state: true },
    pdfjs: { state: true },
    pdfFallbackReason: { state: true },
    activeExcerptId: { state: true },
    selectedCodeFilter: { state: true },
    importResult: { state: true }
  }

  static styles = css`
    :host {
      display: block;
      padding: 20px 24px 40px;
      max-width: 1380px;
      margin: 0 auto;
    }

    .stack {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .status-card {
      background: #ffffff;
      border: 1px solid #dbe3e2;
      border-radius: 14px;
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      align-items: flex-start;
    }

    .status-card.error {
      border-color: #fecaca;
      background: #fef2f2;
      color: #991b1b;
    }

    .import-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 12px 16px;
      border-radius: 12px;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #065f46;
      font-size: 0.9rem;
    }

    .meta-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 18px;
      padding: 12px 16px;
      border-radius: 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      font-size: 0.86rem;
      color: #334155;
    }

    .pdf-note {
      padding: 10px 14px;
      border-radius: 10px;
      background: #fffbeb;
      border: 1px solid #fde68a;
      color: #92400e;
      font-size: 0.84rem;
    }

    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 360px;
      gap: 18px;
      align-items: start;
    }

    @media (max-width: 980px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }

    .reader-card {
      background: #ffffff;
      border: 1px solid #dbe3e2;
      border-radius: 14px;
      overflow: hidden;
      min-height: 520px;
    }

    .sidebar-card {
      background: #ffffff;
      border: 1px solid #dbe3e2;
      border-radius: 14px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      max-height: calc(100vh - 140px);
      overflow-y: auto;
      position: sticky;
      top: 16px;
    }

    .sidebar-card h3 {
      margin: 0;
      font-size: 1rem;
      color: #0f172a;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .filter-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .pill-btn {
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      border-radius: 999px;
      padding: 4px 10px;
      font-size: 0.76rem;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .pill-btn.active {
      background: #0f766e;
      border-color: #0f766e;
      color: #ffffff;
    }

    .dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .excerpt-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .excerpt-item {
      border: 1px solid #e2e8f0;
      border-left-width: 5px;
      border-radius: 10px;
      padding: 10px 12px;
      background: #ffffff;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: background 0.15s ease, box-shadow 0.15s ease;
    }

    .excerpt-item:hover {
      background: #f8fafc;
    }

    .excerpt-item.active {
      background: #f0fdfa;
      box-shadow: 0 0 0 2px #0f766e33;
    }

    .excerpt-title {
      font-weight: 700;
      font-size: 0.88rem;
      color: #0f172a;
    }

    .excerpt-quote {
      font-size: 0.82rem;
      color: #334155;
      line-height: 1.45;
      margin: 0;
      white-space: pre-wrap;
    }

    .excerpt-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      font-size: 0.74rem;
    }

    .badge {
      padding: 2px 8px;
      border-radius: 999px;
      background: #f1f5f9;
      color: #334155;
      font-weight: 600;
    }

    .file-upload-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 9px 14px;
      border-radius: 10px;
      border: 1px solid #0f766e;
      color: #0f766e;
      background: #f0fdfa;
      font-weight: 600;
      font-size: 0.86rem;
      cursor: pointer;
    }

    .file-upload-btn:hover {
      background: #ccfbf1;
    }
  `

  constructor() {
    super()
    this.loading = true
    this.error = ''
    this.payload = null
    this.pdfFile = null
    this.pdfjs = null
    this.pdfFallbackReason = ''
    this.activeExcerptId = ''
    this.selectedCodeFilter = 'all'
    this.importResult = null
    this._onHashChange = () => void this._loadFromLocation()
  }

  connectedCallback() {
    super.connectedCallback()
    window.addEventListener('hashchange', this._onHashChange)
    void this._loadFromLocation()
  }

  disconnectedCallback() {
    window.removeEventListener('hashchange', this._onHashChange)
    super.disconnectedCallback()
  }

  async _loadFromLocation() {
    this.loading = true
    this.error = ''
    this.pdfFile = null
    this.pdfFallbackReason = ''
    this.importResult = null
    this.selectedCodeFilter = 'all'
    this.activeExcerptId = ''

    const hash = window.location.hash || ''
    if (!hash.includes('?')) {
      this.payload = null
      this.loading = false
      return
    }

    try {
      const { payload, params } = await fetchSharedDocumentFromHash(hash)
      this.payload = payload
      this.loading = false
      await this._tryLoadSharedPdf(payload, params)
    } catch (err) {
      this.payload = null
      this.error = err?.message || 'Não foi possível carregar o documento compartilhado.'
      this.loading = false
    }
  }

  async _tryLoadSharedPdf(payload, params) {
    const doc = payload?.document
    const isPdf = doc?.type === 'pdf' || /\.pdf$/i.test(doc?.extension || doc?.title || '')
    if (!isPdf) return

    if (!doc?.remote?.fileId) {
      this.pdfFallbackReason =
        'PDF original não vinculado publicamente — exibindo texto extraído paginado com todos os grifos.'
      return
    }

    try {
      const file = await fetchSharedPdfFile(payload, params)
      if (!file) {
        this.pdfFallbackReason =
          'PDF original restrito ou indisponível sem login — exibindo texto extraído paginado com todos os grifos.'
        return
      }
      this.pdfjs = await loadPdfjs()
      this.pdfFile = file
      this.pdfFallbackReason = ''
    } catch {
      this.pdfFallbackReason =
        'Não foi possível renderizar o binário PDF — exibindo texto extraído paginado com todos os grifos.'
    }
  }

  async _handleLocalJsonFile(e) {
    const file = e.target?.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = parseSharedDocumentPayload(JSON.parse(text))
      this.payload = parsed
      this.error = ''
      this.pdfFile = null
      this.pdfFallbackReason = ''
      this.importResult = null
      await this._tryLoadSharedPdf(parsed, {})
    } catch (err) {
      this.error = err?.message || 'Arquivo JSON inválido para visualização de documento compartilhado.'
    }
  }

  _plainTextOf(doc) {
    if (!doc) return ''
    if (Array.isArray(doc.docxBlocks) && doc.docxBlocks.length) {
      return readerPlainText(doc.docxBlocks)
    }
    return readerPlainText(readerBlocksFromText(doc.content || ''))
  }

  _hasPdfAnchor(q) {
    return Array.isArray(q?.rects) && q.rects.length > 0 && Number.isFinite(Number(q?.page))
  }

  _handleSelectExcerpt(q) {
    this.activeExcerptId = q.id
    const reader = this.shadowRoot?.querySelector('fzl-document-reader')
    if (reader && typeof reader.scrollToAnnotation === 'function') {
      reader.scrollToAnnotation(q.id)
    }
  }

  _handleImportCopy() {
    if (!this.payload) return
    try {
      this.importResult = importSharedDocumentToCorpus(this.payload)
    } catch (err) {
      this.error = err?.message || 'Não foi possível importar uma cópia para o corpus.'
    }
  }

  render() {
    if (this.loading) {
      return html`
        <div class="status-card">
          <strong>Carregando documento compartilhado e seus grifos...</strong>
          <span style="color: #64748b; font-size: 0.88rem;">Nenhum login é necessário para visualização pública.</span>
        </div>
      `
    }

    if (!this.payload) {
      return html`
        <div class="stack">
          ${this.error
            ? html`
                <div class="status-card error">
                  <strong>Não foi possível abrir o link compartilhado</strong>
                  <span>${this.error}</span>
                </div>
              `
            : nothing}

          <div class="status-card">
            <h2 style="margin: 0; font-size: 1.2rem; color: #0f172a;">
              Visualizador Público de Documento &amp; Grifos
            </h2>
            <p style="margin: 0; color: #475569; font-size: 0.9rem;">
              Abra um link compartilhado gerado pelo FZL CAQDAS ou carregue um arquivo
              <code>.caqdas-share.json</code> recebido por e-mail/WhatsApp — sem precisar fazer login.
            </p>
            <label class="file-upload-btn">
              <md-icon>upload_file</md-icon>
              Abrir arquivo .caqdas-share.json
              <input type="file" accept="application/json,.json" hidden @change=${this._handleLocalJsonFile} />
            </label>
            <md-outlined-button
              @click=${() => {
                window.location.hash = '#/'
              }}
            >
              Voltar ao início
            </md-outlined-button>
          </div>
        </div>
      `
    }

    const doc = this.payload.document
    const quotations = this.payload.quotations || []
    const codes = this.payload.codes || []
    const categories = this.payload.categories || []
    const codeMap = new Map(codes.map((c) => [c.id, c]))
    const categoryMap = new Map(categories.map((c) => [c.id, c]))

    const filteredQuotes =
      this.selectedCodeFilter === 'all'
        ? quotations
        : this.selectedCodeFilter === 'uncoded'
          ? quotations.filter((q) => !q.codeId)
          : quotations.filter((q) => q.codeId === this.selectedCodeFilter)

    const plain = this._plainTextOf(doc)
    const anchored = filteredQuotes.map((q) => {
      const pos = plain ? anchorSelection(plain, q) : null
      const code = q.codeId ? codeMap.get(q.codeId) : null
      return {
        q,
        pos,
        code,
        color: q.color || code?.color || DEFAULT_EXCERPT_COLOR
      }
    })

    const annotations = anchored
      .filter((a) => a.pos || this._hasPdfAnchor(a.q))
      .map((a) => ({
        id: a.q.id,
        start: a.pos?.start ?? 0,
        end: a.pos?.end ?? 0,
        color: a.color,
        title: a.q.title || a.code?.name || 'Grifo',
        page: a.q.page ?? a.pos?.page,
        rects: a.q.rects
      }))

    const blocks = Array.isArray(doc.docxBlocks) && doc.docxBlocks.length ? doc.docxBlocks : null

    return html`
      <div class="stack">
        <fzl-shared-context-banner
          target-type="document"
          target-title=${doc.title}
          owner-name=${this.payload.sharedBy?.name || 'Pesquisador(a)'}
          role-label="Somente leitura"
          show-import-action
          import-label="Importar cópia para meu corpus"
          show-exit-action
          exit-label="Voltar ao meu espaço"
          @fzl-shared-import=${this._handleImportCopy}
          @fzl-shared-exit=${() => {
            window.location.hash = '#/'
          }}
        ></fzl-shared-context-banner>

        ${this.importResult
          ? html`
              <div class="import-banner">
                <span>
                  ✅ Cópia importada para o seu corpus (<strong>${this.importResult.doc?.title}</strong> ·
                  ${this.importResult.quotationsCount} grifo(s), ${this.importResult.codesCreated} novo(s) código(s)).
                </span>
                <md-filled-button
                  @click=${() => {
                    if (this.importResult?.doc?.id) {
                      openForReading(this.importResult.doc.id)
                    } else {
                      window.location.hash = '#/codificacao'
                    }
                  }}
                >
                  Abrir na Área de Codificação
                </md-filled-button>
              </div>
            `
          : nothing}

        <div class="meta-bar">
          ${this.payload.projectName
            ? html`<span><strong>Projeto:</strong> ${this.payload.projectName}</span>`
            : nothing}
          ${doc.participant ? html`<span><strong>Participante:</strong> ${doc.participant}</span>` : nothing}
          <span><strong>Grifos:</strong> ${quotations.length}</span>
          <span><strong>Códigos referenciados:</strong> ${codes.length}</span>
          ${this.payload.sharedAt
            ? html`<span><strong>Compartilhado em:</strong> ${new Date(this.payload.sharedAt).toLocaleString('pt-BR')}</span>`
            : nothing}
          ${this.payload.note ? html`<span><strong>Nota:</strong> ${this.payload.note}</span>` : nothing}
        </div>

        ${this.pdfFallbackReason ? html`<div class="pdf-note">📄 ${this.pdfFallbackReason}</div>` : nothing}

        <div class="layout">
          <div class="reader-card">
            <fzl-document-reader
              compact
              document-title=${doc.title}
              meta=${doc.participant || this.payload.projectName || ''}
              .text=${blocks ? '' : doc.content || ''}
              .blocks=${blocks}
              .pdfSource=${this.pdfFile}
              .pdfjs=${this.pdfjs}
              .annotations=${annotations}
              active-annotation=${this.activeExcerptId}
              @fzl-reader-annotation-click=${(e) => {
                if (e.detail?.id) this.activeExcerptId = e.detail.id
              }}
            ></fzl-document-reader>
          </div>

          <aside class="sidebar-card">
            <h3>
              <span>Grifos &amp; Códigos</span>
              <span class="badge">${filteredQuotes.length} / ${quotations.length}</span>
            </h3>

            ${codes.length > 0
              ? html`
                  <div class="filter-pills">
                    <button
                      type="button"
                      class="pill-btn ${this.selectedCodeFilter === 'all' ? 'active' : ''}"
                      @click=${() => {
                        this.selectedCodeFilter = 'all'
                      }}
                    >
                      Todos (${quotations.length})
                    </button>
                    ${codes.map((c) => {
                      const count = quotations.filter((q) => q.codeId === c.id).length
                      return html`
                        <button
                          type="button"
                          class="pill-btn ${this.selectedCodeFilter === c.id ? 'active' : ''}"
                          @click=${() => {
                            this.selectedCodeFilter = c.id
                          }}
                        >
                          <span class="dot" style="background: ${c.color || DEFAULT_EXCERPT_COLOR};"></span>
                          ${c.name} (${count})
                        </button>
                      `
                    })}
                  </div>
                `
              : nothing}

            ${anchored.length === 0
              ? html`<p style="margin: 0; color: #64748b; font-size: 0.86rem;">Nenhum grifo encontrado neste filtro.</p>`
              : html`
                  <div class="excerpt-list">
                    ${anchored.map(({ q, code, color }) => {
                      const cat = code?.categoryId ? categoryMap.get(code.categoryId) : null
                      const isActive = this.activeExcerptId === q.id
                      return html`
                        <div
                          class="excerpt-item ${isActive ? 'active' : ''}"
                          style="border-left-color: ${color};"
                          @click=${() => this._handleSelectExcerpt(q)}
                        >
                          <div class="excerpt-title">${q.title || code?.name || 'Trecho grifado'}</div>
                          <p class="excerpt-quote">“${q.text || ''}”</p>
                          <div class="excerpt-badges">
                            ${code
                              ? html`<span class="badge" style="background: ${color}22; color: #0f172a;">${code.name}</span>`
                              : nothing}
                            ${cat ? html`<span class="badge">${cat.name}</span>` : nothing}
                            ${Number.isFinite(Number(q.page))
                              ? html`<span class="badge">Pág. ${q.page}</span>`
                              : nothing}
                          </div>
                          ${q.memo || q.note
                            ? html`<div style="font-size: 0.78rem; color: #475569;">📝 ${q.memo || q.note}</div>`
                            : nothing}
                        </div>
                      `
                    })}
                  </div>
                `}
          </aside>
        </div>
      </div>
    `
  }
}

customElements.define('caqdas-shared-doc-view', CaqdasSharedDocView)
