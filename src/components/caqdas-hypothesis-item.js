import { LitElement, html, css, nothing } from 'lit'
import { unsafeHTML } from 'lit/directives/unsafe-html.js'
import DOMPurify from 'dompurify'
import '@fzl/webcomponents-lit/rich-text-editor'
import '@material/web/button/filled-button.js'
import '@material/web/button/outlined-button.js'
import '@material/web/icon/icon.js'
import { HYPOTHESIS_STATUSES, getHypothesisStatusMeta, stripHtmlToText } from '../services/hypotheses-utils.js'

const RICH_HTML_CONFIG = {
  ALLOWED_TAGS: [
    'b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li', 'a', 'br', 'p', 'div', 'span',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td'
  ],
  ALLOWED_ATTR: ['href', 'target', 'rel', 'colspan', 'rowspan', 'class'],
  ALLOW_DATA_ATTR: false
}

/**
 * Sanitiza HTML rico de hipóteses usando DOMPurify, garantindo links seguros.
 */
export function sanitizeHypothesisHtml(dirtyHtml = '') {
  const clean = DOMPurify.sanitize(String(dirtyHtml || ''), RICH_HTML_CONFIG)
  if (typeof DOMParser === 'undefined' || !clean) return clean
  const doc = new DOMParser().parseFromString(clean, 'text/html')
  for (const anchor of doc.body.querySelectorAll('a[href]')) {
    anchor.setAttribute('target', '_blank')
    anchor.setAttribute('rel', 'noopener noreferrer')
  }
  return doc.body.innerHTML
}

/**
 * Web Component `<caqdas-hypothesis-item>`:
 * Card expansível/recolhível pelo título para cada hipótese de pesquisa de Bardin,
 * com visualização formatada e edição inline via `<fzl-lit-rich-text-editor>`.
 */
export class CaqdasHypothesisItem extends LitElement {
  static styles = css`
    :host {
      display: block;
    }

    .card {
      background: var(--md-sys-color-surface, #ffffff);
      border: 1px solid var(--md-sys-color-outline-variant, #dbe3e2);
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
      transition: border-color 0.18s ease, box-shadow 0.18s ease;
    }

    .card[data-expanded='true'] {
      border-color: var(--md-sys-color-primary, #006a6a);
      box-shadow: 0 4px 14px rgba(0, 106, 106, 0.1);
    }

    .header-bar {
      display: flex;
      align-items: stretch;
      justify-content: space-between;
      gap: 8px;
      background: var(--md-sys-color-surface-container-low, #f8fafc);
      border-bottom: 1px solid transparent;
    }

    .card[data-expanded='true'] .header-bar {
      border-bottom-color: var(--md-sys-color-outline-variant, #e2e8f0);
      background: #f0fdfa;
    }

    .title-toggle {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      text-align: left;
      font: inherit;
      background: transparent;
      border: none;
      padding: 14px 16px;
      cursor: pointer;
      color: var(--md-sys-color-on-surface, #0f172a);
    }

    .title-toggle:hover {
      background: rgba(0, 106, 106, 0.05);
    }

    .title-toggle:focus-visible {
      outline: 2px solid var(--md-sys-color-primary, #006a6a);
      outline-offset: -2px;
    }

    .chevron {
      color: var(--md-sys-color-primary, #006a6a);
      flex-shrink: 0;
    }

    .code-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 700;
      background: #006a6a;
      color: #ffffff;
      letter-spacing: 0.02em;
      flex-shrink: 0;
    }

    .title-text {
      font-size: 1.02rem;
      font-weight: 650;
      color: #0f172a;
      word-break: break-word;
      margin-right: 4px;
    }

    .status-pill {
      display: inline-flex;
      align-items: center;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 0.76rem;
      font-weight: 600;
      flex-shrink: 0;
    }

    .meta-pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.74rem;
      font-weight: 600;
      background: #e2e8f0;
      color: #334155;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 8px 12px 8px 0;
      flex-shrink: 0;
    }

    .icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      border-radius: 8px;
      border: 1px solid transparent;
      background: transparent;
      color: #475569;
      cursor: pointer;
    }

    .icon-btn:hover {
      background: rgba(15, 23, 42, 0.07);
      color: #0f172a;
    }

    .icon-btn.danger:hover {
      background: #fef2f2;
      color: #b91c1c;
    }

    .body {
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
      background: var(--md-sys-color-surface, #ffffff);
    }

    .rich-body {
      font-size: 0.96rem;
      line-height: 1.62;
      color: #1e293b;
      word-break: break-word;
    }

    .rich-body p {
      margin: 0 0 10px 0;
    }

    .rich-body p:last-child {
      margin-bottom: 0;
    }

    .rich-body :is(ul, ol) {
      margin: 8px 0;
      padding-left: 24px;
    }

    .rich-body a {
      color: #006a6a;
      text-decoration: underline;
    }

    .rich-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0;
      font-size: 0.88rem;
    }

    .rich-body th,
    .rich-body td {
      border: 1px solid #cbd5e1;
      padding: 7px 10px;
      text-align: left;
    }

    .rich-body th {
      background: #f1f5f9;
      font-weight: 600;
    }

    .empty-body {
      padding: 14px;
      border-radius: 10px;
      border: 1px dashed #cbd5e1;
      background: #f8fafc;
      color: #64748b;
      font-size: 0.88rem;
    }

    .linked-codes {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid #f1f5f9;
      font-size: 0.82rem;
      color: #475569;
    }

    .code-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #0f172a;
      font-size: 0.78rem;
      font-weight: 600;
    }

    .code-chip-btn {
      cursor: pointer;
      font: inherit;
      transition: background 0.15s ease, border-color 0.15s ease;
    }

    .code-chip-btn.selected {
      background: #ccfbf1;
      border-color: #006a6a;
      color: #0f766e;
    }

    .dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      display: inline-block;
      flex-shrink: 0;
    }

    .footer-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      font-size: 0.82rem;
      color: #64748b;
    }

    .footer-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .edit-grid {
      display: grid;
      grid-template-columns: 110px minmax(220px, 1fr);
      gap: 10px;
    }

    .edit-meta-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 10px;
    }

    @media (max-width: 640px) {
      .edit-grid {
        grid-template-columns: 1fr;
      }
    }

    .field-group {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .field-label {
      font-size: 0.82rem;
      font-weight: 600;
      color: #334155;
    }

    .text-input,
    .select-input {
      font: inherit;
      font-size: 0.9rem;
      padding: 8px 11px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
      width: 100%;
      box-sizing: border-box;
    }

    .text-input:focus,
    .select-input:focus {
      outline: 2px solid rgba(0, 106, 106, 0.25);
      border-color: #006a6a;
    }

    .mini-btn {
      font: inherit;
      font-size: 0.84rem;
      font-weight: 600;
      padding: 7px 13px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .mini-btn:hover {
      background: #f1f5f9;
    }

    .mini-btn.primary {
      background: #006a6a;
      border-color: #006a6a;
      color: #ffffff;
    }

    .mini-btn.primary:hover {
      background: #005454;
    }

    .mini-btn.danger {
      color: #b91c1c;
      border-color: #fecaca;
    }

    .mini-btn.danger:hover {
      background: #fef2f2;
    }

    .error-msg {
      color: #b91c1c;
      font-size: 0.84rem;
      font-weight: 600;
    }
  `

  static properties = {
    hypothesis: { type: Object },
    codes: { type: Array },
    projects: { type: Array },
    expanded: { type: Boolean, reflect: true },
    editing: { type: Boolean },
    draftCode: { state: true },
    draftTitle: { state: true },
    draftStatus: { state: true },
    draftProjectId: { state: true },
    draftLinkedCodeIds: { state: true },
    draftHtml: { state: true },
    formError: { state: true }
  }

  constructor() {
    super()
    this.hypothesis = null
    this.codes = []
    this.projects = []
    this.expanded = false
    this.editing = false
    this.draftCode = ''
    this.draftTitle = ''
    this.draftStatus = 'formulacao'
    this.draftProjectId = ''
    this.draftLinkedCodeIds = []
    this.draftHtml = ''
    this.formError = ''
  }

  _toggleExpand() {
    const next = !this.expanded
    this.expanded = next
    this.dispatchEvent(
      new CustomEvent('hypothesis-toggle', {
        bubbles: true,
        composed: true,
        detail: { id: this.hypothesis?.id, expanded: next }
      })
    )
  }

  async _startEdit(e) {
    e?.stopPropagation?.()
    if (!this.hypothesis) return
    this.draftCode = this.hypothesis.code || ''
    this.draftTitle = this.hypothesis.title || ''
    this.draftStatus = this.hypothesis.status || 'formulacao'
    this.draftProjectId = this.hypothesis.projectId || ''
    this.draftLinkedCodeIds = Array.isArray(this.hypothesis.linkedCodeIds) ? [...this.hypothesis.linkedCodeIds] : []
    this.draftHtml = this.hypothesis.contentHtml || ''
    this.formError = ''
    this.editing = true

    if (!this.expanded) {
      this.expanded = true
      this.dispatchEvent(
        new CustomEvent('hypothesis-toggle', {
          bubbles: true,
          composed: true,
          detail: { id: this.hypothesis.id, expanded: true }
        })
      )
    }

    await this.updateComplete
    const editor = this.shadowRoot?.querySelector('fzl-lit-rich-text-editor')
    editor?.setValue?.(this.draftHtml)
    this.shadowRoot?.querySelector('.title-edit-input')?.focus?.()
  }

  _cancelEdit() {
    this.editing = false
    this.formError = ''
  }

  _toggleDraftCode(codeId) {
    const exists = this.draftLinkedCodeIds.includes(codeId)
    this.draftLinkedCodeIds = exists
      ? this.draftLinkedCodeIds.filter((id) => id !== codeId)
      : [...this.draftLinkedCodeIds, codeId]
  }

  _saveEdit(e) {
    e?.preventDefault?.()
    const cleanTitle = this.draftTitle.trim()
    if (!cleanTitle) {
      this.formError = 'Informe o título da hipótese antes de salvar.'
      return
    }
    const editor = this.shadowRoot?.querySelector('fzl-lit-rich-text-editor')
    const rawHtml = typeof editor?.value === 'string' ? editor.value : this.draftHtml
    const contentHtml = sanitizeHypothesisHtml(rawHtml)

    this.formError = ''
    this.editing = false
    this.dispatchEvent(
      new CustomEvent('hypothesis-save', {
        bubbles: true,
        composed: true,
        detail: {
          id: this.hypothesis.id,
          code: this.draftCode.trim() || this.hypothesis.code || 'H1',
          title: cleanTitle,
          status: this.draftStatus,
          projectId: this.draftProjectId,
          linkedCodeIds: this.draftLinkedCodeIds,
          contentHtml
        }
      })
    )
  }

  _handleQuickStatusChange(e) {
    const nextStatus = e.target.value
    if (!this.hypothesis?.id || !nextStatus) return
    this.dispatchEvent(
      new CustomEvent('hypothesis-save', {
        bubbles: true,
        composed: true,
        detail: {
          id: this.hypothesis.id,
          status: nextStatus
        }
      })
    )
  }

  _requestDelete(e) {
    e?.stopPropagation?.()
    if (!this.hypothesis?.id) return
    this.dispatchEvent(
      new CustomEvent('hypothesis-delete', {
        bubbles: true,
        composed: true,
        detail: { id: this.hypothesis.id, title: this.hypothesis.title }
      })
    )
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
    const h = this.hypothesis
    if (!h) return nothing

    const statusMeta = getHypothesisStatusMeta(h.status)
    const codeList = Array.isArray(this.codes) ? this.codes : []
    const codeMap = new Map(codeList.map((c) => [c.id, c]))
    const linkedCodes = (h.linkedCodeIds || []).map((id) => codeMap.get(id)).filter(Boolean)
    const projectObj = (this.projects || []).find((p) => p.id === h.projectId)
    const hasBodyContent = Boolean(stripHtmlToText(h.contentHtml))
    const panelId = `hyp-body-${h.id}`

    return html`
      <article class="card" data-expanded=${String(this.expanded)}>
        <div class="header-bar">
          <button
            type="button"
            class="title-toggle"
            aria-expanded=${String(this.expanded)}
            aria-controls=${panelId}
            @click=${this._toggleExpand}
          >
            <md-icon class="chevron">${this.expanded ? 'expand_less' : 'expand_more'}</md-icon>
            <span class="code-badge">${h.code || 'H'}</span>
            <span class="title-text">${h.title}</span>
            <span
              class="status-pill"
              style="background: ${statusMeta.badgeBg}; color: ${statusMeta.badgeColor};"
            >
              ${statusMeta.shortLabel}
            </span>
            ${projectObj
              ? html`<span class="meta-pill">${projectObj.name}</span>`
              : html`<span class="meta-pill">Todos os projetos</span>`}
            ${!this.expanded && linkedCodes.length > 0
              ? html`<span class="meta-pill">${linkedCodes.length} código(s)</span>`
              : nothing}
          </button>

          <div class="header-actions">
            <button
              type="button"
              class="icon-btn"
              title="Editar hipótese com editor rico"
              aria-label="Editar hipótese"
              @click=${this._startEdit}
            >
              <md-icon style="font-size: 20px;">edit</md-icon>
            </button>
            <button
              type="button"
              class="icon-btn danger"
              title="Excluir hipótese"
              aria-label="Excluir hipótese"
              @click=${this._requestDelete}
            >
              <md-icon style="font-size: 20px;">delete</md-icon>
            </button>
          </div>
        </div>

        ${this.expanded
          ? html`
              <div id=${panelId} class="body">
                ${this.editing
                  ? html`
                      <form @submit=${this._saveEdit} style="display: flex; flex-direction: column; gap: 12px;">
                        <div class="edit-grid">
                          <div class="field-group">
                            <label class="field-label" for="code-${h.id}">Sigla</label>
                            <input
                              id="code-${h.id}"
                              type="text"
                              class="text-input"
                              placeholder="H1"
                              .value=${this.draftCode}
                              @input=${(e) => {
                                this.draftCode = e.target.value
                              }}
                            />
                          </div>
                          <div class="field-group">
                            <label class="field-label" for="title-${h.id}">Título da Hipótese</label>
                            <input
                              id="title-${h.id}"
                              type="text"
                              required
                              class="text-input title-edit-input"
                              placeholder="Enunciado resumido da hipótese..."
                              .value=${this.draftTitle}
                              @input=${(e) => {
                                this.draftTitle = e.target.value
                              }}
                            />
                          </div>
                        </div>

                        <div class="edit-meta-grid">
                          <div class="field-group">
                            <label class="field-label" for="status-${h.id}">Status na Análise (Bardin)</label>
                            <select
                              id="status-${h.id}"
                              class="select-input"
                              .value=${this.draftStatus}
                              @change=${(e) => {
                                this.draftStatus = e.target.value
                              }}
                            >
                              ${HYPOTHESIS_STATUSES.map(
                                (s) => html`<option value=${s.id} ?selected=${s.id === this.draftStatus}>${s.label}</option>`
                              )}
                            </select>
                          </div>

                          <div class="field-group">
                            <label class="field-label" for="proj-${h.id}">Escopo do Projeto</label>
                            <select
                              id="proj-${h.id}"
                              class="select-input"
                              .value=${this.draftProjectId}
                              @change=${(e) => {
                                this.draftProjectId = e.target.value
                              }}
                            >
                              <option value="" ?selected=${!this.draftProjectId}>Geral (todos os projetos)</option>
                              ${(this.projects || []).map(
                                (p) => html`<option value=${p.id} ?selected=${p.id === this.draftProjectId}>${p.name}</option>`
                              )}
                            </select>
                          </div>
                        </div>

                        ${codeList.length > 0
                          ? html`
                              <div class="field-group">
                                <span class="field-label">Códigos / Indicadores vinculados (para verificação nos dados)</span>
                                <div style="display: flex; flex-wrap: wrap; gap: 6px;">
                                  ${codeList.map((code) => {
                                    const active = this.draftLinkedCodeIds.includes(code.id)
                                    return html`
                                      <button
                                        type="button"
                                        class="code-chip code-chip-btn ${active ? 'selected' : ''}"
                                        @click=${() => this._toggleDraftCode(code.id)}
                                      >
                                        <span class="dot" style="background: ${code.color || '#006a6a'};"></span>
                                        ${code.name}
                                      </button>
                                    `
                                  })}
                                </div>
                              </div>
                            `
                          : nothing}

                        <fzl-lit-rich-text-editor
                          label="Desenvolvimento da Hipótese, Indicadores e Notas Analíticas"
                          placeholder="Descreva a proposição provisória, os indícios esperados no corpus, quadros comparativos ou observações empíricas..."
                          min-height="160px"
                          max-height="420px"
                          .value=${this.draftHtml}
                          .sanitizer=${sanitizeHypothesisHtml}
                          @fzl-input=${(e) => {
                            this.draftHtml = e.detail?.value ?? ''
                          }}
                          @fzl-change=${(e) => {
                            this.draftHtml = e.detail?.value ?? ''
                          }}
                        ></fzl-lit-rich-text-editor>

                        ${this.formError ? html`<div class="error-msg">${this.formError}</div>` : nothing}

                        <div style="display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap;">
                          <button type="button" class="mini-btn" @click=${this._cancelEdit}>
                            Cancelar
                          </button>
                          <button type="submit" class="mini-btn primary">
                            <md-icon style="font-size: 18px;">save</md-icon>
                            Salvar Hipótese
                          </button>
                        </div>
                      </form>
                    `
                  : html`
                      ${hasBodyContent
                        ? html`<div class="rich-body">${unsafeHTML(sanitizeHypothesisHtml(h.contentHtml))}</div>`
                        : html`
                            <div class="empty-body">
                              Nenhum detalhamento escrito ainda para esta hipótese. Clique em
                              <strong>Editar no editor rico</strong> abaixo para desenvolver suposições, tabelas ou indicadores.
                            </div>
                          `}

                      ${linkedCodes.length > 0
                        ? html`
                            <div class="linked-codes">
                              <strong>Indicadores / Códigos associados:</strong>
                              ${linkedCodes.map(
                                (code) => html`
                                  <span class="code-chip">
                                    <span class="dot" style="background: ${code.color || '#006a6a'};"></span>
                                    ${code.name}
                                  </span>
                                `
                              )}
                            </div>
                          `
                        : nothing}

                      <div class="footer-bar">
                        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                          <label style="display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: #334155;">
                            Status:
                            <select
                              class="select-input"
                              style="width: auto; padding: 4px 8px; font-size: 0.82rem;"
                              .value=${h.status}
                              @change=${this._handleQuickStatusChange}
                            >
                              ${HYPOTHESIS_STATUSES.map(
                                (s) => html`<option value=${s.id} ?selected=${s.id === h.status}>${s.label}</option>`
                              )}
                            </select>
                          </label>
                          ${h.updatedAt
                            ? html`<span>Atualizada em ${this._formatDate(h.updatedAt)}</span>`
                            : nothing}
                        </div>

                        <div class="footer-actions">
                          <button type="button" class="mini-btn primary" @click=${this._startEdit}>
                            <md-icon style="font-size: 18px;">edit</md-icon>
                            Editar no editor rico
                          </button>
                          <button type="button" class="mini-btn danger" @click=${this._requestDelete}>
                            <md-icon style="font-size: 18px;">delete</md-icon>
                            Excluir
                          </button>
                        </div>
                      </div>
                    `}
              </div>
            `
          : nothing}
      </article>
    `
  }
}

customElements.define('caqdas-hypothesis-item', CaqdasHypothesisItem)
