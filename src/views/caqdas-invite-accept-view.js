import { LitElement, html, css, nothing } from 'lit'
import '@material/web/button/filled-button.js'
import '@material/web/button/outlined-button.js'
import '@material/web/icon/icon.js'
import { getGithubConfig } from '../services/github-sync-service.js'
import {
  DEFAULT_SHARE_ROLES,
  getShareRoleMeta,
  parseProjectInviteHashParams
} from '../services/share-utils.js'
import { acceptCollaborativeInvite } from '../services/role-session-service.js'

/**
 * Rota `#/convite` — Aceite de convite para colaborar em um projeto compartilhado.
 * - Papéis com edição (`advisor`, `co_researcher`): conectam diretamente ao repositório
 *   privado GitHub do projeto SEM isolamento de usuário e iniciam sincronização bidirecional.
 * - Papel `viewer`: conecta em modo somente leitura.
 */
export class CaqdasInviteAcceptView extends LitElement {
  static properties = {
    repo: { state: true },
    branch: { state: true },
    projectId: { state: true },
    inviteId: { state: true },
    roleId: { state: true },
    ownerName: { state: true },
    token: { state: true },
    busy: { state: true },
    error: { state: true },
    successMsg: { state: true }
  }

  static styles = css`
    :host {
      display: block;
      padding: 24px;
      max-width: 760px;
      margin: 0 auto;
    }

    .card {
      background: #ffffff;
      border: 1px solid #dbe3e2;
      border-radius: 16px;
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
    }

    h1 {
      margin: 0;
      font-size: 1.4rem;
      color: #0f172a;
    }

    .role-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 12px;
      border-radius: 999px;
      font-size: 0.82rem;
      font-weight: 700;
      align-self: flex-start;
    }

    .info-box {
      padding: 12px 14px;
      border-radius: 10px;
      background: #f0fdfa;
      border: 1px solid #99f6e4;
      color: #115e59;
      font-size: 0.86rem;
      line-height: 1.45;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .field label {
      font-size: 0.84rem;
      font-weight: 600;
      color: #334155;
    }

    .field input,
    .field select {
      font: inherit;
      font-size: 0.9rem;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
    }

    .error-box {
      padding: 10px 14px;
      border-radius: 10px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
      font-size: 0.86rem;
      font-weight: 600;
    }

    .success-box {
      padding: 12px 14px;
      border-radius: 10px;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #065f46;
      font-size: 0.88rem;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }
  `

  constructor() {
    super()
    this.repo = ''
    this.branch = ''
    this.projectId = 'proj-default'
    this.inviteId = ''
    this.roleId = 'co_researcher'
    this.ownerName = ''
    this.token = ''
    this.busy = false
    this.error = ''
    this.successMsg = ''
    this._onHashChange = () => this._hydrateFromHash()
  }

  connectedCallback() {
    super.connectedCallback()
    window.addEventListener('hashchange', this._onHashChange)
    this._hydrateFromHash()
  }

  disconnectedCallback() {
    window.removeEventListener('hashchange', this._onHashChange)
    super.disconnectedCallback()
  }

  _hydrateFromHash() {
    const params = parseProjectInviteHashParams(window.location.hash || '')
    const existingCfg = getGithubConfig()
    this.repo = params.repo || existingCfg.repo || ''
    this.branch = params.branch || existingCfg.branch || ''
    this.projectId = params.projectId || 'proj-default'
    this.inviteId = params.inviteId || ''
    this.roleId = params.role || 'co_researcher'
    this.ownerName = params.ownerName || ''
    this.token = existingCfg.token || ''
    this.error = ''
    this.successMsg = ''
  }

  async _handleAccept(e) {
    e.preventDefault()
    this.busy = true
    this.error = ''
    this.successMsg = ''
    try {
      const { role } = await acceptCollaborativeInvite({
        repo: this.repo,
        branch: this.branch,
        token: this.token,
        projectId: this.projectId,
        inviteId: this.inviteId,
        roleId: this.roleId,
        ownerName: this.ownerName
      })
      this.successMsg = `Conectado ao projeto com o papel "${role.label}"! Dados sincronizados com sucesso.`
    } catch (err) {
      this.error = err?.message || 'Não foi possível conectar ao projeto compartilhado.'
    } finally {
      this.busy = false
    }
  }

  render() {
    const roleMeta = getShareRoleMeta(this.roleId)

    return html`
      <form class="card" @submit=${this._handleAccept}>
        <h1>Convite para Projeto de Pesquisa</h1>

        <span class="role-badge" style="background: ${roleMeta.badgeBg}; color: ${roleMeta.badgeColor};">
          Papel atribuído: ${roleMeta.label}
        </span>

        <div class="info-box">
          ${this.ownerName ? html`<strong>Convidado(a) por:</strong> ${this.ownerName}<br />` : nothing}
          ${roleMeta.canEdit
            ? html`<strong>Modo colaborativo sem isolamento:</strong> suas edições (grifos, hipóteses, códigos e memos)
                serão sincronizadas diretamente no repositório privado do projeto e refletirão automaticamente para o
                pesquisador titular.`
            : html`<strong>Modo somente leitura:</strong> você visualizará o projeto inteiro dentro do app sem alterar os
                dados originais.`}
        </div>

        <div class="field">
          <label for="invite-repo">Repositório GitHub do Projeto (dono/repositorio)</label>
          <input
            id="invite-repo"
            type="text"
            required
            placeholder="ex.: wagnermarques/meu-estudo-caqdas"
            .value=${this.repo}
            @input=${(e) => {
              this.repo = e.target.value
            }}
          />
        </div>

        <div class="field">
          <label for="invite-branch">Branch (opcional — vazio usa a padrão do repositório)</label>
          <input
            id="invite-branch"
            type="text"
            placeholder="main"
            .value=${this.branch}
            @input=${(e) => {
              this.branch = e.target.value
            }}
          />
        </div>

        <div class="field">
          <label for="invite-role">Papel na Sessão</label>
          <select
            id="invite-role"
            .value=${this.roleId}
            @change=${(e) => {
              this.roleId = e.target.value
            }}
          >
            ${DEFAULT_SHARE_ROLES.filter((r) => r.id !== 'owner').map(
              (r) => html`<option value=${r.id} ?selected=${r.id === this.roleId}>${r.label}</option>`
            )}
          </select>
        </div>

        <div class="field">
          <label for="invite-token">Token Pessoal do GitHub (Fine-grained PAT com Contents: Read &amp; Write)</label>
          <input
            id="invite-token"
            type="password"
            required
            placeholder="github_pat_..."
            .value=${this.token}
            @input=${(e) => {
              this.token = e.target.value
            }}
          />
        </div>

        ${this.error ? html`<div class="error-box">${this.error}</div>` : nothing}

        ${this.successMsg
          ? html`
              <div class="success-box">
                <span>✅ ${this.successMsg}</span>
                <div class="actions">
                  <md-filled-button
                    type="button"
                    @click=${() => {
                      window.location.hash = '#/codificacao'
                    }}
                  >
                    Abrir Área de Codificação
                  </md-filled-button>
                  <md-outlined-button
                    type="button"
                    @click=${() => {
                      window.location.hash = '#/hipoteses'
                    }}
                  >
                    Ver Hipóteses
                  </md-outlined-button>
                </div>
              </div>
            `
          : nothing}

        <div class="actions">
          <md-filled-button type="submit" ?disabled=${this.busy}>
            <md-icon slot="icon">sync</md-icon>
            ${this.busy ? 'Conectando e sincronizando...' : 'Aceitar Convite & Sincronizar Projeto'}
          </md-filled-button>
          <md-outlined-button
            type="button"
            @click=${() => {
              window.location.hash = '#/'
            }}
          >
            Cancelar
          </md-outlined-button>
        </div>
      </form>
    `
  }
}

customElements.define('caqdas-invite-accept-view', CaqdasInviteAcceptView)
