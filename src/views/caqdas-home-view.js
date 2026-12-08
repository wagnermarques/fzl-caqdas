import { LitElement, html, css } from 'lit'
import { researchStorage } from '../services/storage-service.js'
import '@material/web/button/filled-button.js'
import '@material/web/button/outlined-button.js'
import '@material/web/icon/icon.js'
import '@fzl/webcomponents-lit/button'

export class CaqdasHomeView extends LitElement {
  static styles = css`
    :host {
      display: block;
      padding: 24px;
      max-width: 1200px;
      margin: 0 auto;
    }

    .hero-card {
      background: var(--md-sys-color-surface-container, #f3f3f3);
      border-radius: 16px;
      padding: 32px;
      margin-bottom: 24px;
      border: 1px solid var(--md-sys-color-outline-variant, #e0e0e0);
    }

    h1 {
      margin: 0 0 12px 0;
      color: var(--md-sys-color-primary, #006a6a);
      font-size: 1.8rem;
    }

    p.subtitle {
      margin: 0 0 20px 0;
      color: var(--md-sys-color-on-surface-variant, #49454f);
      font-size: 1.05rem;
      line-height: 1.5;
    }

    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 16px;
      margin-bottom: 32px;
    }

    .metric-card {
      background: var(--md-sys-color-surface, #fff);
      padding: 20px;
      border-radius: 12px;
      border: 1px solid var(--md-sys-color-outline-variant, #e0e0e0);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .metric-value {
      font-size: 2.2rem;
      font-weight: 700;
      color: var(--md-sys-color-primary, #006a6a);
    }

    .metric-label {
      font-size: 0.9rem;
      color: var(--md-sys-color-on-surface-variant, #49454f);
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .quick-actions {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 16px;
    }
  `

  static properties = {
    project: { state: true },
    projects: { state: true },
    totalDocsCount: { state: true },
    docsCount: { state: true },
    codesCount: { state: true },
    quotesCount: { state: true },
    memosCount: { state: true }
  }

  connectedCallback() {
    super.connectedCallback()
    this._loadMetrics()
    this._onDataChanged = () => this._loadMetrics()
    window.addEventListener('caqdas-data-changed', this._onDataChanged)
    window.addEventListener('caqdas-project-changed', this._onDataChanged)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.removeEventListener('caqdas-data-changed', this._onDataChanged)
    window.removeEventListener('caqdas-project-changed', this._onDataChanged)
  }

  _loadMetrics() {
    this.project = { ...(researchStorage.getProject() || {}) }
    this.projects = [...researchStorage.getProjects()]
    this.totalDocsCount = researchStorage.getAllDocuments().length
    const docs = researchStorage.getDocuments()
    const codes = researchStorage.getCodes()
    const memos = researchStorage.getMemos()

    this.docsCount = docs.length
    this.codesCount = codes.length
    this.quotesCount = docs.reduce((acc, d) => acc + (d.quotations?.length || 0), 0)
    this.memosCount = memos.length
    this.requestUpdate()
  }

  render() {
    return html`
      <div class="hero-card">
        <h1>Qualitative Research Assistant (CAQDAS)</h1>
        <p class="subtitle">
          Ambiente para apoio a métodos qualitativos: coleta, organização, transcrição, codificação temática,
          matriz comparativa e geração de evidências.
        </p>

        <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 8px;">
          <span style="font-weight: 600;">Projeto Ativo:</span>
          <select
            aria-label="Projeto Ativo"
            style="font: inherit; font-weight: 600; color: #006a6a; padding: 6px 10px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff;"
            .value=${this.project?.id || ''}
            @change=${(e) => researchStorage.setActiveProject(e.target.value)}
          >
            ${(this.projects || []).map(
              (p) => html`<option value=${p.id} ?selected=${p.id === this.project?.id}>${p.name}</option>`
            )}
          </select>
          <span style="font-size: 0.84rem; color: #475569;">
            (${this.docsCount} de ${this.totalDocsCount} textos visíveis)
          </span>
          <a href="#/projetos" style="font-size: 0.84rem; font-weight: 600; color: #006a6a;">
            Gerenciar projetos &amp; tags
          </a>
        </div>
        ${(this.project?.filterTags || []).length > 0
          ? html`
              <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px;">
                ${this.project.filterTags.map(
                  (tag) => html`
                    <span style="font-size: 0.78rem; padding: 2px 9px; border-radius: 999px; background: #ccfbf1; color: #0f766e; font-weight: 600;">
                      #${tag}
                    </span>
                  `
                )}
              </div>
            `
          : html`
              <div style="font-size: 0.84rem; color: #92400e; background: #fef3c7; padding: 8px 12px; border-radius: 8px; margin-bottom: 10px;">
                Este projeto ainda não possui tags configuradas (corpus vazio).
                <a href="#/projetos" style="color: #92400e; font-weight: 700;">Configurar tags do projeto</a> ou
                <a href="#/fontes" style="color: #92400e; font-weight: 700;">ver todos os textos em Fontes</a>.
              </div>
            `}
        <div style="color: var(--md-sys-color-on-surface-variant, #49454f); font-size: 0.95rem; margin-bottom: 16px;">
          ${this.project?.description}
        </div>

        <div class="quick-actions">
          <md-filled-button href="#/teoria-bardin">
            <md-icon slot="icon">school</md-icon>
            Teoria: Análise de Bardin
          </md-filled-button>

          <md-filled-button href="#/codificacao">
            <md-icon slot="icon">edit_note</md-icon>
            Área de Codificação
          </md-filled-button>

          <md-outlined-button href="#/hipoteses">
            <md-icon slot="icon">lightbulb</md-icon>
            Hipóteses (Bardin)
          </md-outlined-button>

          <md-outlined-button href="#/codebook">
            <md-icon slot="icon">account_tree</md-icon>
            Livro de Códigos
          </md-outlined-button>

          <md-outlined-button href="#/fontes">
            <md-icon slot="icon">source</md-icon>
            Documentos & Fontes
          </md-outlined-button>

          <md-outlined-button href="#/google-docs">
            <md-icon slot="icon">description</md-icon>
            Editar no Google Docs
          </md-outlined-button>

          <md-outlined-button href="#/comparativo">
            <md-icon slot="icon">compare_arrows</md-icon>
            Análise Comparativa
          </md-outlined-button>

          <md-outlined-button href="#/relatorios">
            <md-icon slot="icon">analytics</md-icon>
            Relatórios & Python
          </md-outlined-button>

          <md-outlined-button href="#/documentacao-app">
            <md-icon slot="icon">help_center</md-icon>
            Manual do App
          </md-outlined-button>
        </div>
      </div>

      <div class="metrics-grid">
        <div class="metric-card">
          <span class="metric-value">${this.docsCount}</span>
          <span class="metric-label">Documentos / Entrevistas</span>
        </div>
        <div class="metric-card">
          <span class="metric-value">${this.codesCount}</span>
          <span class="metric-label">Códigos Criados</span>
        </div>
        <div class="metric-card">
          <span class="metric-value">${this.quotesCount}</span>
          <span class="metric-label">Segmentos Codificados</span>
        </div>
        <div class="metric-card">
          <span class="metric-value">${this.memosCount}</span>
          <span class="metric-label">Memos & Diários</span>
        </div>
      </div>
    `
  }
}

customElements.define('caqdas-home-view', CaqdasHomeView)
