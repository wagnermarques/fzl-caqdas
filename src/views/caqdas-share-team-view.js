import { LitElement, html, css, nothing } from 'lit'
import '@fzl/webcomponents-lit/share'
import { FzlShareController } from '@fzl/webcomponents-lit/controllers'
import '@material/web/button/filled-button.js'
import '@material/web/button/outlined-button.js'
import '@material/web/icon/icon.js'
import '../components/caqdas-github-sync-panel.js'
import { researchStorage } from '../services/storage-service.js'
import { getGithubConfig } from '../services/github-sync-service.js'
import {
  createCaqdasShareAdapter,
  shareGoogleDriveHomeFolderWithEmail,
  DEFAULT_SHARE_ROLES
} from '../services/share-service.js'
import { buildProjectInviteUrl } from '../services/share-utils.js'
import {
  getActiveRole,
  getCollabSession,
  canPerform,
  exitCollabSession,
  subscribeRoleSession
} from '../services/role-session-service.js'

/**
 * Tela de administração de equipe, papéis (incluindo Prof(a). Orientador(a))
 * e compartilhamento do projeto inteiro (`#/compartilhamento`).
 */
export class CaqdasShareTeamView extends LitElement {
  static properties = {
    activeRole: { state: true },
    session: { state: true },
    quickInviteRole: { state: true },
    quickInviteUrl: { state: true },
    copiedQuick: { state: true },
    driveShareEmail: { state: true },
    driveShareRole: { state: true },
    driveShareBusy: { state: true },
    driveShareStatus: { state: true },
    driveShareError: { state: true }
  }

  static styles = css`
    :host {
      display: block;
      padding: 24px;
      max-width: 1120px;
      margin: 0 auto;
    }

    .stack {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .header-box {
      background: var(--md-sys-color-surface-container, #f3f5f5);
      border: 1px solid #dbe3e2;
      border-radius: 14px;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .header-box h1 {
      margin: 0;
      font-size: 1.45rem;
      color: #0f172a;
    }

    .header-box p {
      margin: 0;
      color: #475569;
      font-size: 0.92rem;
      line-height: 1.5;
    }

    .role-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }

    .role-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 12px;
      border-radius: 999px;
      font-size: 0.82rem;
      font-weight: 700;
    }

    .card {
      background: #ffffff;
      border: 1px solid #dbe3e2;
      border-radius: 14px;
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .card h2 {
      margin: 0;
      font-size: 1.08rem;
      color: #0f172a;
    }

    .hint-box {
      padding: 12px 14px;
      border-radius: 10px;
      background: #f0fdfa;
      border: 1px solid #99f6e4;
      color: #115e59;
      font-size: 0.86rem;
      line-height: 1.45;
    }

    .invite-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }

    select {
      font: inherit;
      font-size: 0.88rem;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
    }

    .invite-url-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 10px 12px;
      border-radius: 10px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.8rem;
      color: #0369a1;
      word-break: break-all;
    }

    .roles-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
    }

    .role-card {
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 12px 14px;
      background: #fafcfc;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .role-card p {
      margin: 0;
      font-size: 0.82rem;
      color: #475569;
      line-height: 1.4;
    }
  `

  constructor() {
    super()
    this.activeRole = getActiveRole()
    this.session = getCollabSession()
    this.quickInviteRole = 'advisor'
    this.quickInviteUrl = ''
    this.copiedQuick = false
    this.driveShareEmail = ''
    this.driveShareRole = 'reader'
    this.driveShareBusy = false
    this.driveShareStatus = ''
    this.driveShareError = ''
    this._unsubRole = null
    this.shareController = new FzlShareController(this, {
      roles: DEFAULT_SHARE_ROLES,
      adapter: createCaqdasShareAdapter()
    })
  }

  connectedCallback() {
    super.connectedCallback()
    void this.shareController.refresh()
    this._unsubRole = subscribeRoleSession((role, session) => {
      this.activeRole = role
      this.session = session
    })
  }

  disconnectedCallback() {
    this._unsubRole?.()
    super.disconnectedCallback()
  }

  _generateQuickInvite() {
    const project = researchStorage.getProject()
    const ghCfg = getGithubConfig()
    const policy = researchStorage.getSharePolicy()
    const baseUrl = `${window.location.origin}${window.location.pathname}`
    const url = buildProjectInviteUrl({
      baseUrl,
      repo: ghCfg.repo || '',
      branch: ghCfg.branch || '',
      projectId: project?.id || 'proj-default',
      inviteId: `inv-${Date.now().toString(36)}`,
      role: this.quickInviteRole,
      ownerName: policy.ownerName || ''
    })
    this.quickInviteUrl = url
    this.copiedQuick = false
  }

  async _copyQuickInvite() {
    if (!this.quickInviteUrl) return
    try {
      await navigator.clipboard?.writeText(this.quickInviteUrl)
      this.copiedQuick = true
      setTimeout(() => {
        this.copiedQuick = false
      }, 2200)
    } catch {
      this.copiedQuick = false
    }
  }

  async _handleShareDriveFolder(e) {
    e.preventDefault()
    this.driveShareBusy = true
    this.driveShareStatus = ''
    this.driveShareError = ''
    try {
      const res = await shareGoogleDriveHomeFolderWithEmail(this.driveShareEmail, {
        role: this.driveShareRole
      })
      this.driveShareStatus = `Pasta /${researchStorage.getHomeDirName()} compartilhada com ${res.email} (${
        res.role === 'writer' ? 'Editor' : 'Leitor'
      }) no Google Drive.`
      this.driveShareEmail = ''
    } catch (err) {
      this.driveShareError = err?.message || 'Não foi possível compartilhar a pasta no Google Drive.'
    } finally {
      this.driveShareBusy = false
    }
  }

  render() {
    const project = researchStorage.getProject()
    const ghCfg = getGithubConfig()
    const canManage = canPerform('manage_members')

    return html`
      <div class="stack">
        ${this.session.mode !== 'personal'
          ? html`
              <fzl-shared-context-banner
                target-type="project"
                target-title=${this.session.projectName || project?.name || 'Projeto Compartilhado'}
                owner-name=${this.session.ownerName || ''}
                role-label=${this.activeRole.label}
                role-badge-bg=${this.activeRole.badgeBg}
                role-badge-color=${this.activeRole.badgeColor}
                ?collaborative=${this.session.mode === 'collaborative'}
                show-exit-action
                exit-label="Sair do modo colaborativo"
                @fzl-shared-exit=${() => {
                  exitCollabSession()
                }}
              ></fzl-shared-context-banner>
            `
          : nothing}

        <div class="header-box">
          <h1>Equipe, Papéis &amp; Compartilhamento do Projeto</h1>
          <p>
            Convide <strong>Prof(a). Orientador(a)</strong>, <strong>Co-pesquisadores(as)</strong> ou visitantes
            <strong>Somente leitura</strong> para colaborar no projeto <strong>${project?.name || 'Projeto'}</strong>.
            A política de membros e papéis é sincronizada em JSON no repositório privado do projeto.
          </p>
          <div class="role-strip">
            <span
              class="role-pill"
              style="background: ${this.activeRole.badgeBg}; color: ${this.activeRole.badgeColor};"
            >
              Seu papel ativo: ${this.activeRole.label}
            </span>
            <span style="font-size: 0.84rem; color: #475569;">
              ${ghCfg.repo
                ? html`Repositório compartilhado: <code>${ghCfg.repo}</code>`
                : html`Configure o repositório GitHub abaixo para ativar sincronização bidirecional entre pesquisadores.`}
            </span>
          </div>
        </div>

        <div class="hint-box">
          <strong>Colaboração sem isolamento para papéis de edição:</strong> quando um convidado com papel
          <em>Prof(a). Orientador(a)</em> ou <em>Co-pesquisador(a)</em> aceita o convite, ele conecta-se ao
          <strong>mesmo repositório privado JSON do projeto</strong>. Qualquer edição em grifos, hipóteses, códigos ou
          memos é enviada via push atômico e recebida automaticamente pelo pesquisador titular com registro de autoria
          (<code>createdBy</code> / <code>updatedBy</code>).
        </div>

        <caqdas-github-sync-panel></caqdas-github-sync-panel>

        <div class="card">
          <h2>Gerar Link Direto de Convite por Papel</h2>
          <p style="margin: 0; font-size: 0.86rem; color: #475569;">
            Envie este link para o(a) Prof(a). Orientador(a) ou Co-pesquisador(a) abrir diretamente a tela de aceite
            (<code>#/convite</code>) já preenchida com o repositório e o projeto.
          </p>
          <div class="invite-row">
            <select
              .value=${this.quickInviteRole}
              @change=${(e) => {
                this.quickInviteRole = e.target.value
              }}
            >
              ${DEFAULT_SHARE_ROLES.filter((r) => r.id !== 'owner').map(
                (r) => html`<option value=${r.id} ?selected=${r.id === this.quickInviteRole}>${r.label}</option>`
              )}
            </select>
            <md-filled-button ?disabled=${!canManage} @click=${this._generateQuickInvite}>
              <md-icon slot="icon">link</md-icon>
              Gerar link de convite
            </md-filled-button>
            <md-outlined-button
              @click=${() => {
                window.location.hash = '#/convite'
              }}
            >
              <md-icon slot="icon">mail</md-icon>
              Abrir tela de aceite de convite
            </md-outlined-button>
          </div>

          ${this.quickInviteUrl
            ? html`
                <div class="invite-url-box">
                  <span>${this.quickInviteUrl}</span>
                  <md-outlined-button @click=${this._copyQuickInvite}>
                    ${this.copiedQuick ? 'Copiado!' : 'Copiar link'}
                  </md-outlined-button>
                </div>
              `
            : nothing}
        </div>

        <fzl-share-dialog
          inline
          .controller=${this.shareController}
          target-type="project"
          target-id=${project?.id || 'proj-default'}
          target-title=${project?.name || 'Projeto de Pesquisa'}
          .roles=${DEFAULT_SHARE_ROLES}
          .showMembers=${true}
          .canManage=${canManage}
          require-privacy-confirm
          privacy-notice="Antes de liberar acesso por link ou público ao projeto, confirme que dados sensíveis e identidades de participantes seguem as diretrizes do Comitê de Ética (CEP) e da LGPD."
        ></fzl-share-dialog>

        <div class="card">
          <h2>Assistente Google Drive — Compartilhar Pasta do Corpus (<code>/${researchStorage.getHomeDirName()}</code>)</h2>
          <p style="margin: 0; font-size: 0.86rem; color: #475569;">
            Compartilhe diretamente a pasta do Google Drive com o e-mail do(a) <strong>Prof(a). Orientador(a)</strong>
            ou co-pesquisador(a) para que os PDFs e documentos originais vinculados ao projeto fiquem acessíveis continuamente.
          </p>
          <form class="invite-row" @submit=${this._handleShareDriveFolder}>
            <input
              type="email"
              required
              placeholder="email.orientador@universidade.edu.br"
              style="flex: 1; min-width: 220px; font: inherit; font-size: 0.88rem; padding: 8px 12px; border-radius: 8px; border: 1px solid #cbd5e1;"
              .value=${this.driveShareEmail}
              @input=${(e) => {
                this.driveShareEmail = e.target.value
              }}
            />
            <select
              .value=${this.driveShareRole}
              @change=${(e) => {
                this.driveShareRole = e.target.value
              }}
            >
              <option value="reader">Leitor no Drive (recomendado p/ Orientador)</option>
              <option value="writer">Editor no Drive (co-pesquisador)</option>
            </select>
            <md-filled-button type="submit" ?disabled=${this.driveShareBusy || !canManage}>
              <md-icon slot="icon">folder_shared</md-icon>
              ${this.driveShareBusy ? 'Compartilhando...' : 'Compartilhar Pasta no Drive'}
            </md-filled-button>
          </form>
          ${this.driveShareStatus
            ? html`<div style="font-size: 0.85rem; color: #065f46; font-weight: 600;">✅ ${this.driveShareStatus}</div>`
            : nothing}
          ${this.driveShareError
            ? html`<div style="font-size: 0.85rem; color: #b91c1c; font-weight: 600;">⚠️ ${this.driveShareError}</div>`
            : nothing}
        </div>

        <div class="card">
          <h2>Matriz de Papéis de Pesquisa (RBAC)</h2>
          <div class="roles-grid">
            ${DEFAULT_SHARE_ROLES.map(
              (r) => html`
                <div class="role-card">
                  <span class="role-pill" style="background: ${r.badgeBg}; color: ${r.badgeColor}; align-self: flex-start;">
                    ${r.label}
                  </span>
                  <p>${r.description}</p>
                  <p style="font-size: 0.76rem; color: #0f766e; font-weight: 600;">
                    ${r.isolated ? '🔒 Sessão isolada (somente leitura)' : '🔄 Sincronização bidirecional (sem isolamento)'}
                  </p>
                </div>
              `
            )}
          </div>
        </div>
      </div>
    `
  }
}

customElements.define('caqdas-share-team-view', CaqdasShareTeamView)
