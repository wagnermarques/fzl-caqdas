import { LitElement, html, css } from 'lit'
import { researchStorage } from '../services/storage-service.js'
import { syncAllConfiguredTargets } from '../services/background-sync-service.js'
import {
  normalizeTagList,
  tagKey,
  filterDocumentsForProject
} from '../services/project-corpus-utils.js'
import '@material/web/button/filled-button.js'
import '@material/web/button/outlined-button.js'
import '@material/web/button/text-button.js'
import '@material/web/icon/icon.js'

export class CaqdasProjectsView extends LitElement {
  static styles = css`
    :host {
      display: block;
      padding: 24px;
      max-width: 1200px;
      margin: 0 auto;
    }

    .header-card {
      background: var(--md-sys-color-surface-container, #f3f3f3);
      border: 1px solid var(--md-sys-color-outline-variant, #e0e0e0);
      border-radius: 16px;
      padding: 24px;
      margin-bottom: 24px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }

    h1 {
      margin: 0 0 8px 0;
      color: var(--md-sys-color-primary, #006a6a);
      font-size: 1.55rem;
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .subtitle {
      margin: 0;
      color: var(--md-sys-color-on-surface-variant, #49454f);
      font-size: 0.94rem;
      line-height: 1.5;
      max-width: 780px;
    }

    .layout {
      display: grid;
      grid-template-columns: minmax(320px, 1.05fr) minmax(360px, 1.2fr);
      gap: 20px;
      align-items: start;
    }

    @media (max-width: 900px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }

    .panel {
      background: #fff;
      border: 1px solid var(--md-sys-color-outline-variant, #e0e0e0);
      border-radius: 14px;
      padding: 20px;
    }

    .panel h2 {
      margin: 0 0 14px 0;
      font-size: 1.1rem;
      color: #0f172a;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .project-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .project-card {
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      padding: 14px 16px;
      background: #f8fafc;
      display: flex;
      flex-direction: column;
      gap: 10px;
      transition: border-color 0.15s ease, background 0.15s ease;
    }

    .project-card.active {
      border-color: #006a6a;
      background: #f0fdfa;
      box-shadow: 0 0 0 1px rgba(0, 106, 106, 0.25);
    }

    .project-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
    }

    .project-title {
      font-weight: 700;
      font-size: 1rem;
      color: #0f172a;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 0.74rem;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      background: #e2e8f0;
      color: #334155;
    }

    .badge.active {
      background: #006a6a;
      color: #fff;
    }

    .badge.empty {
      background: #fef3c7;
      color: #92400e;
    }

    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }

    .chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 0.78rem;
      padding: 3px 9px;
      border-radius: 999px;
      background: #e0f2fe;
      color: #0369a1;
      border: 1px solid #bae6fd;
      font-weight: 500;
    }

    .chip.removable {
      background: #ccfbf1;
      color: #0f766e;
      border-color: #99f6e4;
    }

    .chip button {
      border: none;
      background: transparent;
      cursor: pointer;
      color: inherit;
      font-weight: 700;
      padding: 0 2px;
      font-size: 0.85rem;
      line-height: 1;
    }

    .chip.suggestion {
      background: #f1f5f9;
      color: #334155;
      border-color: #cbd5e1;
      cursor: pointer;
    }

    .chip.suggestion:hover {
      background: #e2e8f0;
    }

    .project-actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      align-items: center;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: 14px;
    }

    .field label {
      font-size: 0.85rem;
      font-weight: 600;
      color: #334155;
    }

    .field input,
    .field textarea,
    .field select {
      font: inherit;
      padding: 9px 11px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      background: #fff;
      color: #0f172a;
    }

    .tag-input-row {
      display: flex;
      gap: 8px;
      align-items: center;
    }

    .tag-input-row input {
      flex: 1;
    }

    .preview-box {
      margin-top: 16px;
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px dashed #94a3b8;
      background: #f8fafc;
    }

    .preview-list {
      margin: 8px 0 0 0;
      padding-left: 18px;
      max-height: 190px;
      overflow-y: auto;
      font-size: 0.85rem;
      color: #334155;
    }

    .status-msg {
      margin-top: 10px;
      font-size: 0.86rem;
      padding: 8px 12px;
      border-radius: 8px;
      background: #dcfce7;
      color: #166534;
    }

    .status-msg.warn {
      background: #fef3c7;
      color: #92400e;
    }

    .mini-btn {
      font: inherit;
      font-size: 0.8rem;
      font-weight: 600;
      padding: 5px 10px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #fff;
      color: #0f172a;
      cursor: pointer;
    }

    .mini-btn.primary {
      background: #006a6a;
      border-color: #006a6a;
      color: #fff;
    }

    .mini-btn.danger {
      color: #b91c1c;
      border-color: #fecaca;
      background: #fef2f2;
    }
  `

  static properties = {
    projects: { state: true },
    activeProjectId: { state: true },
    allDocuments: { state: true },
    allTags: { state: true },
    editingId: { state: true },
    formName: { state: true },
    formDescription: { state: true },
    formFilterTags: { state: true },
    formFilterMode: { state: true },
    tagDraft: { state: true },
    statusMessage: { state: true },
    statusTone: { state: true },
    syncBusy: { state: true },
    needsGithubConfig: { state: true },
    lastCommitUrl: { state: true }
  }

  constructor() {
    super()
    this.projects = []
    this.activeProjectId = ''
    this.allDocuments = []
    this.allTags = []
    this.editingId = ''
    this.formName = ''
    this.formDescription = ''
    this.formFilterTags = []
    this.formFilterMode = 'any'
    this.tagDraft = ''
    this.statusMessage = ''
    this.statusTone = 'ok'
    this.syncBusy = false
    this.needsGithubConfig = false
    this.lastCommitUrl = ''
    this._formDirty = false
  }

  connectedCallback() {
    super.connectedCallback()
    this._reload()
    this._onChanged = () => this._reload()
    window.addEventListener('caqdas-data-changed', this._onChanged)
    window.addEventListener('caqdas-project-changed', this._onChanged)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.removeEventListener('caqdas-data-changed', this._onChanged)
    window.removeEventListener('caqdas-project-changed', this._onChanged)
  }

  _reload() {
    this.projects = [...researchStorage.getProjects()]
    this.activeProjectId = researchStorage.getActiveProjectId()
    this.allDocuments = [...researchStorage.getAllDocuments()]
    this.allTags = [...researchStorage.getAllTags()]
    if (this.projects.length > 0) {
      const active = this.projects.find((p) => p.id === this.activeProjectId) || this.projects[0]
      if (!this.editingId) {
        this._startEdit(active)
      } else if (this.editingId !== '__new__' && !this._formDirty) {
        const target = this.projects.find((p) => p.id === this.editingId) || active
        this._startEdit(target)
      }
    }
    this.requestUpdate()
  }

  _startNew() {
    this.editingId = '__new__'
    this.formName = ''
    this.formDescription = ''
    this.formFilterTags = []
    this.formFilterMode = 'any'
    this.tagDraft = ''
    this.statusMessage = ''
    this._formDirty = false
  }

  _startEdit(project) {
    if (!project) return
    this.editingId = project.id
    this.formName = project.name || ''
    this.formDescription = project.description || ''
    this.formFilterTags = [...(project.filterTags || [])]
    this.formFilterMode = project.filterMode === 'all' ? 'all' : 'any'
    this.tagDraft = ''
    this._formDirty = false
  }

  _addTagToForm(rawTag) {
    const clean = String(rawTag ?? this.tagDraft).trim()
    if (!clean) return
    this.formFilterTags = normalizeTagList([...this.formFilterTags, clean])
    this._formDirty = true
    if (rawTag === undefined) this.tagDraft = ''
  }

  _removeTagFromForm(tag) {
    const key = tagKey(tag)
    this.formFilterTags = this.formFilterTags.filter((t) => tagKey(t) !== key)
    this._formDirty = true
  }

  _handleTagKeydown(e) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      this._addTagToForm()
    }
  }

  async _saveForm(e) {
    e.preventDefault()
    const name = this.formName.trim()
    if (!name) {
      this.statusTone = 'warn'
      this.statusMessage = 'Informe um nome para o projeto.'
      return
    }
    let label = ''
    if (this.editingId === '__new__') {
      const created = researchStorage.createProject({
        name,
        description: this.formDescription.trim(),
        filterTags: this.formFilterTags,
        filterMode: this.formFilterMode,
        activate: true
      })
      this.editingId = created.id
      label = `Projeto "${created.name}" criado e ativado.`
    } else {
      const updated = researchStorage.updateProject(this.editingId, {
        name,
        description: this.formDescription.trim(),
        filterTags: this.formFilterTags,
        filterMode: this.formFilterMode
      })
      if (updated) {
        label = `Projeto "${updated.name}" atualizado.`
      }
    }

    this._formDirty = false
    this.syncBusy = true
    this.needsGithubConfig = false
    this.lastCommitUrl = ''
    this.statusTone = 'ok'
    this.statusMessage = `${label} Sincronizando JSON no GitHub…`
    try {
      const syncRes = await syncAllConfiguredTargets()
      this.needsGithubConfig = Boolean(syncRes.unconfigured)
      this.lastCommitUrl = syncRes.lastCommitUrl || ''
      this.statusTone = syncRes.unconfigured || !syncRes.ok ? 'warn' : 'ok'
      this.statusMessage = `${label} ${syncRes.message}`
    } finally {
      this.syncBusy = false
    }
  }

  _activateProject(projectId) {
    const target = researchStorage.setActiveProject(projectId)
    if (target) {
      this._startEdit(target)
      this.statusTone = 'ok'
      this.statusMessage = `Projeto ativo alterado para "${target.name}".`
    }
  }

  _deleteProject(project) {
    if (this.projects.length <= 1) return
    if (!confirm(`Excluir o projeto "${project.name}"? Os textos e marcações do repositório não serão apagados.`)) {
      return
    }
    const res = researchStorage.deleteProject(project.id)
    if (res.ok) {
      if (this.editingId === project.id) {
        this._startEdit(res.activeProject)
      }
      this.statusTone = 'ok'
      this.statusMessage = `Projeto "${project.name}" removido.`
    }
  }

  render() {
    const draftProject = {
      id: this.editingId,
      name: this.formName,
      filterTags: this.formFilterTags,
      filterMode: this.formFilterMode
    }
    const previewDocs = filterDocumentsForProject(this.allDocuments, draftProject)
    const selectedKeys = new Set(this.formFilterTags.map(tagKey))
    const suggestedTags = this.allTags.filter((t) => !selectedKeys.has(tagKey(t)))

    return html`
      <div class="header-card">
        <div>
          <h1>
            <md-icon>workspaces</md-icon>
            Projetos &amp; Filtragem de Corpus por Tags
          </h1>
          <p class="subtitle">
            Cada projeto define quais textos ficam visíveis a partir das <strong>tags associadas aos documentos</strong>.
            Um mesmo texto pode participar de vários projetos simultaneamente, enquanto códigos e categorias permanecem
            compartilhados. Projetos sem nenhuma tag configurada não exibem documentos até que tags sejam adicionadas.
          </p>
        </div>
        <div style="display: flex; gap: 10px; flex-wrap: wrap;">
          <md-outlined-button href="#/fontes">
            <md-icon slot="icon">label</md-icon>
            Taguear Textos em Fontes
          </md-outlined-button>
          <md-filled-button @click=${() => this._startNew()}>
            <md-icon slot="icon">add</md-icon>
            Novo Projeto
          </md-filled-button>
        </div>
      </div>

      <div class="layout">
        <!-- Lista de projetos -->
        <div class="panel">
          <h2>
            <md-icon>folder_special</md-icon>
            Projetos Cadastrados (${this.projects.length})
          </h2>

          <div class="project-list">
            ${this.projects.map((proj) => {
              const isActive = proj.id === this.activeProjectId
              const visibleCount = filterDocumentsForProject(this.allDocuments, proj).length
              return html`
                <div class="project-card ${isActive ? 'active' : ''}">
                  <div class="project-top">
                    <div>
                      <div class="project-title">${proj.name}</div>
                      ${proj.description
                        ? html`<div style="font-size: 0.83rem; color: #475569; margin-top: 2px;">${proj.description}</div>`
                        : ''}
                    </div>
                    <div style="display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end;">
                      ${isActive ? html`<span class="badge active">Ativo</span>` : ''}
                      <span class="badge ${visibleCount === 0 ? 'empty' : ''}">
                        ${visibleCount} de ${this.allDocuments.length} textos
                      </span>
                    </div>
                  </div>

                  <div class="chips">
                    <span style="font-size: 0.78rem; color: #475569; font-weight: 600;">
                      ${proj.filterMode === 'all' ? 'Exige todas:' : 'Qualquer tag (OU):'}
                    </span>
                    ${(proj.filterTags || []).length === 0
                      ? html`<span style="font-size: 0.78rem; color: #b45309;">Nenhuma tag — corpus vazio</span>`
                      : proj.filterTags.map((t) => html`<span class="chip">#${t}</span>`)}
                  </div>

                  <div class="project-actions">
                    ${!isActive
                      ? html`
                          <button type="button" class="mini-btn primary" @click=${() => this._activateProject(proj.id)}>
                            Ativar Projeto
                          </button>
                        `
                      : ''}
                    <button type="button" class="mini-btn" @click=${() => this._startEdit(proj)}>
                      Editar
                    </button>
                    ${this.projects.length > 1
                      ? html`
                          <button type="button" class="mini-btn danger" @click=${() => this._deleteProject(proj)}>
                            Excluir
                          </button>
                        `
                      : ''}
                  </div>
                </div>
              `
            })}
          </div>
        </div>

        <!-- Formulário de criação/edição -->
        <form class="panel" @submit=${this._saveForm}>
          <h2>
            <md-icon>${this.editingId === '__new__' ? 'create_new_folder' : 'edit'}</md-icon>
            ${this.editingId === '__new__' ? 'Criar Novo Projeto' : 'Configurar Projeto Selecionado'}
          </h2>

          <div class="field">
            <label for="proj-name">Nome do Projeto</label>
            <input
              id="proj-name"
              type="text"
              required
              placeholder="Ex.: Pesquisa Educação Inclusiva"
              .value=${this.formName}
              @input=${(e) => {
                this.formName = e.target.value
                this._formDirty = true
              }}
            />
          </div>

          <div class="field">
            <label for="proj-desc">Descrição (opcional)</label>
            <textarea
              id="proj-desc"
              rows="2"
              placeholder="Objetivo ou recorte deste projeto..."
              .value=${this.formDescription}
              @input=${(e) => {
                this.formDescription = e.target.value
                this._formDirty = true
              }}
            ></textarea>
          </div>

          <div class="field">
            <label for="proj-mode">Regra de Filtragem por Tags</label>
            <select
              id="proj-mode"
              .value=${this.formFilterMode}
              @change=${(e) => {
                this.formFilterMode = e.target.value === 'all' ? 'all' : 'any'
                this._formDirty = true
              }}
            >
              <option value="any">Qualquer uma das tags (OU — recomendado)</option>
              <option value="all">Todas as tags selecionadas (E)</option>
            </select>
          </div>

          <div class="field">
            <label for="proj-tag-input">Tags que compõem o corpus deste projeto</label>
            <div class="tag-input-row">
              <input
                id="proj-tag-input"
                type="text"
                placeholder="Digite uma tag e pressione Enter..."
                .value=${this.tagDraft}
                @input=${(e) => {
                  this.tagDraft = e.target.value
                }}
                @keydown=${this._handleTagKeydown}
              />
              <button type="button" class="mini-btn" @click=${() => this._addTagToForm()}>
                + Adicionar tag
              </button>
            </div>

            <div class="chips" style="margin-top: 8px;">
              ${this.formFilterTags.length === 0
                ? html`<span style="font-size: 0.8rem; color: #92400e;">Nenhuma tag adicionada ainda (este projeto não mostrará documentos).</span>`
                : this.formFilterTags.map(
                    (tag) => html`
                      <span class="chip removable">
                        #${tag}
                        <button type="button" title="Remover tag" @click=${() => this._removeTagFromForm(tag)}>×</button>
                      </span>
                    `
                  )}
            </div>

            ${suggestedTags.length > 0
              ? html`
                  <div style="margin-top: 10px;">
                    <div style="font-size: 0.78rem; color: #64748b; margin-bottom: 6px;">
                      Tags já existentes nos documentos (clique para adicionar):
                    </div>
                    <div class="chips">
                      ${suggestedTags.map(
                        (t) => html`
                          <button type="button" class="chip suggestion" @click=${() => this._addTagToForm(t)}>
                            + #${t}
                          </button>
                        `
                      )}
                    </div>
                  </div>
                `
              : ''}
          </div>

          <div class="preview-box">
            <strong>Prévia do corpus com esta configuração:</strong>
            ${previewDocs.length} de ${this.allDocuments.length} documento(s) do repositório.
            ${previewDocs.length > 0
              ? html`
                  <ul class="preview-list">
                    ${previewDocs.map((d) => html`<li>${d.title || d.id}</li>`)}
                  </ul>
                `
              : html`
                  <div style="font-size: 0.82rem; color: #64748b; margin-top: 6px;">
                    Nenhum documento corresponde às tags atuais. Associe tags aos textos em
                    <a href="#/fontes" style="color: #006a6a; font-weight: 600;">Fontes &amp; Documentos</a>.
                  </div>
                `}
          </div>

          ${this.statusMessage
            ? html`
                <div class="status-msg ${this.statusTone === 'warn' ? 'warn' : ''}">
                  ${this.statusMessage}
                  ${this.needsGithubConfig
                    ? html`
                        <a href="#/config/persistencia" style="color: #006a6a; font-weight: 700; margin-left: 6px;">
                          Configurar GitHub →
                        </a>
                      `
                    : ''}
                  ${this.lastCommitUrl
                    ? html`
                        <a
                          href=${this.lastCommitUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style="color: #006a6a; font-weight: 700; margin-left: 6px;"
                        >Ver commit ↗</a>
                      `
                    : ''}
                </div>
              `
            : ''}

          <div style="display: flex; gap: 10px; margin-top: 16px; flex-wrap: wrap;">
            <md-filled-button type="submit" ?disabled=${this.syncBusy}>
              <md-icon slot="icon">sync</md-icon>
              ${this.syncBusy
                ? 'Sincronizando…'
                : this.editingId === '__new__'
                  ? 'Criar e Sincronizar'
                  : 'Sincronizar'}
            </md-filled-button>
            ${this.editingId !== '__new__' && this.editingId !== this.activeProjectId
              ? html`
                  <md-outlined-button type="button" @click=${() => this._activateProject(this.editingId)}>
                    Ativar Este Projeto
                  </md-outlined-button>
                `
              : ''}
          </div>
        </form>
      </div>
    `
  }
}

customElements.define('caqdas-projects-view', CaqdasProjectsView)
