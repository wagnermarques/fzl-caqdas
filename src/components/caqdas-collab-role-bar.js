import { LitElement, html, css, nothing } from 'lit'
import '@fzl/webcomponents-lit/share'
import {
  getActiveRole,
  getCollabSession,
  exitCollabSession,
  subscribeRoleSession
} from '../services/role-session-service.js'

/**
 * Faixa reativa que só aparece quando o usuário está em uma sessão compartilhada
 * (colaborativa sem isolamento ou visualização somente leitura).
 */
export class CaqdasCollabRoleBar extends LitElement {
  static properties = {
    role: { state: true },
    session: { state: true }
  }

  static styles = css`
    :host {
      display: block;
      margin-bottom: 14px;
    }
  `

  constructor() {
    super()
    this.role = getActiveRole()
    this.session = getCollabSession()
    this._unsub = null
  }

  connectedCallback() {
    super.connectedCallback()
    this._unsub = subscribeRoleSession((role, session) => {
      this.role = role
      this.session = session
    })
  }

  disconnectedCallback() {
    this._unsub?.()
    super.disconnectedCallback()
  }

  render() {
    if (!this.session || this.session.mode === 'personal') return nothing

    return html`
      <fzl-shared-context-banner
        target-type="project"
        target-title=${this.session.projectName || 'Projeto Compartilhado'}
        owner-name=${this.session.ownerName || ''}
        role-label=${this.role.label}
        role-badge-bg=${this.role.badgeBg}
        role-badge-color=${this.role.badgeColor}
        ?collaborative=${this.session.mode === 'collaborative'}
        show-exit-action
        exit-label="Sair do modo colaborativo"
        @fzl-shared-exit=${() => {
          exitCollabSession()
        }}
      ></fzl-shared-context-banner>
    `
  }
}

customElements.define('caqdas-collab-role-bar', CaqdasCollabRoleBar)
