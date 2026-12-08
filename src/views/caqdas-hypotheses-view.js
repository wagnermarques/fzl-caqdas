import { LitElement, html, css, nothing } from 'lit'
import '@fzl/webcomponents-lit/rich-text-editor'
import '@material/web/button/filled-button.js'
import '@material/web/button/outlined-button.js'
import '@material/web/icon/icon.js'
import { researchStorage } from '../services/storage-service.js'
import {
  HYPOTHESIS_STATUSES,
  filterHypotheses,
  getHypothesisStatusMeta
} from '../services/hypotheses-utils.js'
import '../components/caqdas-hypothesis-item.js'
import { sanitizeHypothesisHtml } from '../components/caqdas-hypothesis-item.js'
import '../components/caqdas-collab-role-bar.js'
import { canPerform, getActiveRole } from '../services/role-session-service.js'

export class CaqdasHypothesesView extends LitElement {
  static styles = css`
    :host {
      display: block;
      padding: 24px;
      max-width: 1200px;
      margin: 0 auto;
    }

    .header-card {
      background: var(--md-sys-color-surface-container, #f3f5f5);
      border: 1px solid var(--md-sys-color-outline-variant, #d8e0df);
      border-radius: 16px;
      padding: 22px 24px;
      margin-bottom: 18px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }

    h1 {
      margin: 0 0 8px 0;
      color: var(--md-sys-color-primary, #006a6a);
      font-size: 1.58rem;
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .subtitle {
      margin: 0;
      color: var(--md-sys-color-on-surface-variant, #475569);
      font-size: 0.92rem;
      line-height: 1.55;
      max-width: 780px;
    }

    .header-actions {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      align-items: center;
    }

    .bardin-note {
      margin-top: 10px;
      padding: 10px 14px;
      border-left: 4px solid #006a6a;
      background: #ffffff;
      border-radius: 0 10px 10px 0;
      font-size: 0.85rem;
      color: #334155;
      line-height: 1.5;
    }

    .create-card {
      background: var(--md-sys-color-surface, #ffffff);
      border: 2px solid #99d5d0;
      border-radius: 14px;
      padding: 20px;
      margin-bottom: 20px;
      box-shadow: 0 4px 16px rgba(0, 106, 106, 0.08);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .create-card h2 {
      margin: 0;
      font-size: 1.12rem;
      color: #006a6a;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .title-row {
      display: grid;
      grid-template-columns: 110px minmax(220px, 1fr);
      gap: 10px;
    }

    .meta-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 10px;
    }

    @media (max-width: 640px) {
      .title-row {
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

    .toolbar {
      background: var(--md-sys-color-surface, #ffffff);
      border: 1px solid var(--md-sys-color-outline-variant, #e2e8f0);
      border-radius: 12px;
      padding: 12px 14px;
      margin-bottom: 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .toolbar-left {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      flex: 1;
      min-width: 260px;
    }

    .scope-pills {
      display: inline-flex;
      gap: 6px;
      flex-wrap: wrap;
    }

    .pill-btn {
      font: inherit;
      font-size: 0.82rem;
      font-weight: 600;
      padding: 6px 12px;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #334155;
      cursor: pointer;
    }

    .pill-btn.active {
      background: #006a6a;
      border-color: #006a6a;
      color: #ffffff;
    }

    .search-box {
      flex: 1 1 220px;
      max-width: 360px;
      font: inherit;
      font-size: 0.88rem;
      padding: 7px 11px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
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
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .mini-btn:hover {
      background: #f1f5f9;
    }

    .mini-btn.primary {
      background: #006a6a;
      border-color: #006a6a;
      color: #ffffff;
    }

    .status-banner {
      padding: 9px 14px;
      border-radius: 8px;
      font-size: 0.86rem;
      margin-bottom: 14px;
      background: #f0fdfa;
      border: 1px solid #99f6e4;
      color: #0f766e;
    }

    .code-chip-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #0f172a;
      font: inherit;
      font-size: 0.8rem;
      font-weight: 600;
      cursor: pointer;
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
    }

    .summary-strip {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }

    .summary-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 11px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
      background: #f1f5f9;
      color: #334155;
    }

    .list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .empty-card {
      background: var(--md-sys-color-surface, #ffffff);
      border: 1px dashed #cbd5e1;
      border-radius: 14px;
      padding: 30px 20px;
      text-align: center;
      color: #475569;
    }

    .empty-card h3 {
      margin: 8px 0 6px;
      color: #0f172a;
      font-size: 1.08rem;
    }

    .error-msg {
      color: #b91c1c;
      font-size: 0.84rem;
      font-weight: 600;
    }
  `

  static properties = {
    hypotheses: { state: true },
    codes: { state: true },
    projects: { state: true },
    activeProject: { state: true },
    scope: { state: true },
    statusFilter: { state: true },
    searchQuery: { state: true },
    expandedIds: { state: true },
    isCreating: { state: true },
    newCode: { state: true },
    newTitle: { state: true },
    newStatus: { state: true },
    newProjectId: { state: true },
    newLinkedCodeIds: { state: true },
    newContentHtml: { state: true },
    createError: { state: true },
    feedbackMessage: { state: true }
  }

  constructor() {
    super()
    this.hypotheses = []
    this.codes = []
    this.projects = []
    this.activeProject = null
    this.scope = 'project'
    this.statusFilter = 'all'
    this.searchQuery = ''
    this.expandedIds = new Set()
    this.isCreating = false
    this.newCode = ''
    this.newTitle = ''
    this.newStatus = 'formulacao'
    this.newProjectId = ''
    this.newLinkedCodeIds = []
    this.newContentHtml = ''
    this.createError = ''
    this.feedbackMessage = ''
  }

  connectedCallback() {
    super.connectedCallback()
    this._loadData()
    this._onDataChanged = () => this._loadData()
    window.addEventListener('caqdas-data-changed', this._onDataChanged)
    window.addEventListener('caqdas-project-changed', this._onDataChanged)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.removeEventListener('caqdas-data-changed', this._onDataChanged)
    window.removeEventListener('caqdas-project-changed', this._onDataChanged)
  }

  _loadData() {
    this.hypotheses = [...researchStorage.getHypotheses()]
    this.codes = [...researchStorage.getCodes()]
    this.projects = [...researchStorage.getProjects()]
    this.activeProject = researchStorage.getProject() || null
    const validIds = new Set(this.hypotheses.map((h) => h.id))
    const pruned = new Set([...this.expandedIds].filter((id) => validIds.has(id)))
    if (pruned.size !== this.expandedIds.size) {
      this.expandedIds = pruned
    }
  }

  _openCreateForm() {
    this.isCreating = true
    this.newCode = ''
    this.newTitle = ''
    this.newStatus = 'formulacao'
    this.newProjectId = this.activeProject?.id || ''
    this.newLinkedCodeIds = []
    this.newContentHtml = ''
    this.createError = ''
  }

  _toggleNewLinkedCode(codeId) {
    const exists = this.newLinkedCodeIds.includes(codeId)
    this.newLinkedCodeIds = exists
      ? this.newLinkedCodeIds.filter((id) => id !== codeId)
      : [...this.newLinkedCodeIds, codeId]
  }

  _handleCreateSubmit(e) {
    e?.preventDefault?.()
    const cleanTitle = this.newTitle.trim()
    if (!canPerform('edit_hypotheses')) {
      this.createError = `Seu papel ativo (${getActiveRole().label}) não permite criar ou editar hipóteses.`
      return
    }
    if (!cleanTitle) {
      this.createError = 'Informe o título da hipótese.'
      return
    }
    const editor = this.shadowRoot?.querySelector('#new-hypothesis-editor')
    const rawHtml = typeof editor?.value === 'string' ? editor.value : this.newContentHtml
    const contentHtml = sanitizeHypothesisHtml(rawHtml)

    const created = researchStorage.addHypothesis({
      code: this.newCode.trim(),
      title: cleanTitle,
      status: this.newStatus,
      projectId: this.newProjectId,
      linkedCodeIds: this.newLinkedCodeIds,
      contentHtml
    })

    const nextExpanded = new Set(this.expandedIds)
    nextExpanded.add(created.id)
    this.expandedIds = nextExpanded
    this.isCreating = false
    this.createError = ''
    this.feedbackMessage = `✔ Hipótese "${created.code}: ${created.title}" adicionada ao estudo.`
  }

  _handleToggleItem(e) {
    const { id, expanded } = e.detail || {}
    if (!id) return
    const next = new Set(this.expandedIds)
    if (expanded) next.add(id)
    else next.delete(id)
    this.expandedIds = next
  }

  _handleSaveItem(e) {
    if (!canPerform('edit_hypotheses')) {
      this.feedbackMessage = `Seu papel ativo (${getActiveRole().label}) é somente leitura para hipóteses.`
      return
    }
    const detail = e.detail || {}
    if (!detail.id) return
    const updates = {}
    if ('code' in detail) updates.code = detail.code
    if ('title' in detail) updates.title = detail.title
    if ('status' in detail) updates.status = detail.status
    if ('projectId' in detail) updates.projectId = detail.projectId
    if ('linkedCodeIds' in detail) updates.linkedCodeIds = detail.linkedCodeIds
    if ('contentHtml' in detail) updates.contentHtml = detail.contentHtml

    const updated = researchStorage.updateHypothesis(detail.id, updates)
    if (updated) {
      this.feedbackMessage = `✔ Hipótese "${updated.code}: ${updated.title}" salva.`
    }
  }

  _handleDeleteItem(e) {
    if (!canPerform('edit_hypotheses')) {
      this.feedbackMessage = `Seu papel ativo (${getActiveRole().label}) não permite excluir hipóteses.`
      return
    }
    const { id, title } = e.detail || {}
    if (!id) return
    if (!window.confirm(`Deseja excluir a hipótese "${title || id}"?`)) return
    if (researchStorage.deleteHypothesis(id)) {
      const next = new Set(this.expandedIds)
      next.delete(id)
      this.expandedIds = next
      this.feedbackMessage = `Hipótese "${title || id}" removida.`
    }
  }

  _expandAll(visible) {
    this.expandedIds = new Set(visible.map((h) => h.id))
  }

  _collapseAll() {
    this.expandedIds = new Set()
  }

  render() {
    const visible = filterHypotheses({
      hypotheses: this.hypotheses,
      activeProjectId: this.activeProject?.id || '',
      scope: this.scope,
      status: this.statusFilter,
      query: this.searchQuery,
      codes: this.codes
    })

    const baseScopeList = filterHypotheses({
      hypotheses: this.hypotheses,
      activeProjectId: this.activeProject?.id || '',
      scope: this.scope,
      status: 'all',
      query: '',
      codes: this.codes
    })

    return html`
      <caqdas-collab-role-bar></caqdas-collab-role-bar>
      <div class="header-card">
        <div style="flex: 1; min-width: 280px;">
          <h1>
            <md-icon>lightbulb</md-icon>
            Hipóteses de Pesquisa (Método de Bardin)
          </h1>
          <p class="subtitle">
            Formule, organize e acompanhe hipóteses explicativas para orientar a codificação e o tratamento inferencial dos dados
            (<a href="#/teoria-bardin" style="color: #006a6a; font-weight: 600;">Pré-Análise → Exploração → Inferência</a>).
            Clique no título de qualquer hipótese para expandir ou recolher seus detalhes.
          </p>
          <div class="bardin-note">
            “Uma hipótese é uma afirmação provisória que nos propomos verificar (confirmar ou infirmar), recorrendo aos
            procedimentos de análise.” — <strong>BARDIN, 2011, p. 128</strong>.
          </div>
        </div>

        <div class="header-actions">
          <md-filled-button
            @click=${() => {
              if (this.isCreating) this.isCreating = false
              else this._openCreateForm()
            }}
          >
            <md-icon slot="icon">${this.isCreating ? 'close' : 'add'}</md-icon>
            ${this.isCreating ? 'Cancelar' : 'Nova Hipótese'}
          </md-filled-button>
        </div>
      </div>

      ${this.feedbackMessage
        ? html`<div class="status-banner">${this.feedbackMessage}</div>`
        : nothing}

      ${this.isCreating
        ? html`
            <form class="create-card" @submit=${this._handleCreateSubmit}>
              <h2>
                <md-icon>edit_note</md-icon>
                Cadastrar Nova Hipótese
              </h2>

              <div class="title-row">
                <div class="field-group">
                  <label class="field-label" for="new-hyp-code">Sigla</label>
                  <input
                    id="new-hyp-code"
                    type="text"
                    class="text-input"
                    placeholder="Auto (H1…)"
                    .value=${this.newCode}
                    @input=${(e) => {
                      this.newCode = e.target.value
                    }}
                  />
                </div>
                <div class="field-group">
                  <label class="field-label" for="new-hyp-title">Título da Hipótese</label>
                  <input
                    id="new-hyp-title"
                    type="text"
                    required
                    class="text-input"
                    placeholder="Ex.: A ausência de formação continuada reforça barreiras na avaliação inclusiva…"
                    .value=${this.newTitle}
                    @input=${(e) => {
                      this.newTitle = e.target.value
                    }}
                  />
                </div>
              </div>

              <div class="meta-row">
                <div class="field-group">
                  <label class="field-label" for="new-hyp-status">Estágio / Status (Bardin)</label>
                  <select
                    id="new-hyp-status"
                    class="select-input"
                    .value=${this.newStatus}
                    @change=${(e) => {
                      this.newStatus = e.target.value
                    }}
                  >
                    ${HYPOTHESIS_STATUSES.map(
                      (s) => html`<option value=${s.id} ?selected=${s.id === this.newStatus}>${s.label}</option>`
                    )}
                  </select>
                </div>

                <div class="field-group">
                  <label class="field-label" for="new-hyp-proj">Escopo do Projeto</label>
                  <select
                    id="new-hyp-proj"
                    class="select-input"
                    .value=${this.newProjectId}
                    @change=${(e) => {
                      this.newProjectId = e.target.value
                    }}
                  >
                    <option value="" ?selected=${!this.newProjectId}>Geral (todos os projetos)</option>
                    ${this.projects.map(
                      (p) => html`<option value=${p.id} ?selected=${p.id === this.newProjectId}>${p.name}</option>`
                    )}
                  </select>
                </div>
              </div>

              ${this.codes.length > 0
                ? html`
                    <div class="field-group">
                      <span class="field-label">Códigos / Indicadores vinculados (opcional)</span>
                      <div style="display: flex; flex-wrap: wrap; gap: 6px;">
                        ${this.codes.map((code) => {
                          const active = this.newLinkedCodeIds.includes(code.id)
                          return html`
                            <button
                              type="button"
                              class="code-chip-btn ${active ? 'selected' : ''}"
                              @click=${() => this._toggleNewLinkedCode(code.id)}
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
                id="new-hypothesis-editor"
                label="Desenvolvimento da Hipótese, Indicadores e Notas Analíticas"
                placeholder="Descreva a suposição provisória, critérios de verificação no corpus, tabelas ou referências…"
                min-height="150px"
                max-height="380px"
                .value=${this.newContentHtml}
                .sanitizer=${sanitizeHypothesisHtml}
                @fzl-input=${(e) => {
                  this.newContentHtml = e.detail?.value ?? ''
                }}
                @fzl-change=${(e) => {
                  this.newContentHtml = e.detail?.value ?? ''
                }}
              ></fzl-lit-rich-text-editor>

              ${this.createError ? html`<div class="error-msg">${this.createError}</div>` : nothing}

              <div style="display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap;">
                <md-outlined-button
                  type="button"
                  @click=${() => {
                    this.isCreating = false
                  }}
                >
                  Cancelar
                </md-outlined-button>
                <md-filled-button type="submit">
                  <md-icon slot="icon">save</md-icon>
                  Salvar Hipótese
                </md-filled-button>
              </div>
            </form>
          `
        : nothing}

      <div class="summary-strip">
        <span class="summary-badge">Total visível: ${baseScopeList.length}</span>
        ${HYPOTHESIS_STATUSES.map((s) => {
          const count = baseScopeList.filter((h) => h.status === s.id).length
          if (!count) return nothing
          const meta = getHypothesisStatusMeta(s.id)
          return html`
            <span class="summary-badge" style="background: ${meta.badgeBg}; color: ${meta.badgeColor};">
              ${meta.shortLabel}: ${count}
            </span>
          `
        })}
      </div>

      <div class="toolbar">
        <div class="toolbar-left">
          <div class="scope-pills">
            <button
              type="button"
              class="pill-btn ${this.scope === 'project' ? 'active' : ''}"
              @click=${() => {
                this.scope = 'project'
              }}
            >
              Projeto ativo (${this.activeProject?.name || 'Atual'})
            </button>
            <button
              type="button"
              class="pill-btn ${this.scope === 'all' ? 'active' : ''}"
              @click=${() => {
                this.scope = 'all'
              }}
            >
              Todas (${this.hypotheses.length})
            </button>
          </div>

          <select
            aria-label="Filtrar por status da hipótese"
            class="select-input"
            style="width: auto; min-width: 190px; padding: 6px 10px; font-size: 0.85rem;"
            .value=${this.statusFilter}
            @change=${(e) => {
              this.statusFilter = e.target.value
            }}
          >
            <option value="all">Todos os status</option>
            ${HYPOTHESIS_STATUSES.map(
              (s) => html`<option value=${s.id} ?selected=${s.id === this.statusFilter}>${s.label}</option>`
            )}
          </select>

          <input
            type="search"
            class="search-box"
            placeholder="Filtrar hipóteses por título, texto ou código…"
            .value=${this.searchQuery}
            @input=${(e) => {
              this.searchQuery = e.target.value
            }}
          />
        </div>

        ${visible.length > 0
          ? html`
              <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                <button type="button" class="mini-btn" @click=${() => this._expandAll(visible)}>
                  <md-icon style="font-size: 18px;">unfold_more</md-icon>
                  Expandir todas
                </button>
                <button type="button" class="mini-btn" @click=${this._collapseAll}>
                  <md-icon style="font-size: 18px;">unfold_less</md-icon>
                  Recolher todas
                </button>
              </div>
            `
          : nothing}
      </div>

      ${visible.length === 0
        ? html`
            <div class="empty-card">
              <md-icon style="font-size: 38px; color: #006a6a;">lightbulb</md-icon>
              <h3>
                ${this.hypotheses.length === 0
                  ? 'Nenhuma hipótese cadastrada ainda'
                  : 'Nenhuma hipótese encontrada para os filtros atuais'}
              </h3>
              <p style="max-width: 560px; margin: 0 auto 16px; font-size: 0.9rem; line-height: 1.5;">
                ${this.hypotheses.length === 0
                  ? 'No método de Bardin, explicitar suas hipóteses desde a Pré-Análise ajuda a definir índices, códigos e categorias que serão colocados à prova durante a exploração dos documentos.'
                  : 'Altere o filtro de status, limpe a busca ou alterne para "Todas" para visualizar outras hipóteses cadastradas.'}
              </p>
              ${!this.isCreating
                ? html`
                    <md-filled-button @click=${this._openCreateForm}>
                      <md-icon slot="icon">add</md-icon>
                      Inserir primeira hipótese
                    </md-filled-button>
                  `
                : nothing}
            </div>
          `
        : html`
            <div class="list">
              ${visible.map(
                (item) => html`
                  <caqdas-hypothesis-item
                    .hypothesis=${item}
                    .codes=${this.codes}
                    .projects=${this.projects}
                    ?expanded=${this.expandedIds.has(item.id)}
                    @hypothesis-toggle=${this._handleToggleItem}
                    @hypothesis-save=${this._handleSaveItem}
                    @hypothesis-delete=${this._handleDeleteItem}
                  ></caqdas-hypothesis-item>
                `
              )}
            </div>
          `}
    `
  }
}

customElements.define('caqdas-hypotheses-view', CaqdasHypothesesView)
