import { LitElement, html, css, nothing } from 'lit'
import '@fzl/webcomponents-lit/share'
import { FzlShareController } from '@fzl/webcomponents-lit/controllers'
import {
  createCaqdasShareAdapter,
  downloadSharedDocumentJson,
  DEFAULT_SHARE_ROLES
} from '../services/share-service.js'
import { researchStorage } from '../services/storage-service.js'

/**
 * Modal contextual do FZL CAQDAS para compartilhar um documento específico + seus grifos
 * em modo público somente leitura (sem login), usando `<fzl-share-dialog>` do `fzl-fund-ui`.
 */
export class CaqdasShareDocumentDialog extends LitElement {
  static properties = {
    open: { type: Boolean, reflect: true },
    documentId: { type: String, attribute: 'document-id' },
    includePdfBinary: { state: true },
    hidePrivateNotes: { state: true },
    statusMsg: { state: true }
  }

  static styles = css`
    :host {
      display: block;
    }

    .backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.54);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      z-index: 1250;
    }

    .modal-shell {
      width: min(780px, 100%);
      max-height: calc(100vh - 32px);
      overflow-y: auto;
      background: #ffffff;
      border-radius: 16px;
      border: 1px solid #dbe3e2;
      box-shadow: 0 24px 56px rgba(15, 23, 42, 0.28);
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 18px;
    }

    .modal-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }

    .modal-top h2 {
      margin: 0;
      font-size: 1.15rem;
      color: #0f172a;
    }

    .meta-line {
      margin: 4px 0 0 0;
      font-size: 0.85rem;
      color: #475569;
    }

    .close-btn {
      background: transparent;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      width: 34px;
      height: 34px;
      cursor: pointer;
      color: #475569;
      font-size: 1rem;
      flex-shrink: 0;
    }

    .close-btn:hover {
      background: #f1f5f9;
      color: #0f172a;
    }

    .pdf-option {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      background: #f0fdfa;
      border: 1px solid #99f6e4;
      color: #115e59;
      font-size: 0.85rem;
      line-height: 1.4;
      cursor: pointer;
    }

    .pdf-option input {
      margin-top: 2px;
    }

    .fallback-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 10px 12px;
      border-radius: 10px;
      background: #f8fafc;
      border: 1px dashed #cbd5e1;
      font-size: 0.82rem;
      color: #475569;
    }

    .btn-secondary {
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
      border-radius: 8px;
      padding: 7px 12px;
      font-size: 0.82rem;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .btn-secondary:hover {
      background: #f1f5f9;
    }

    .status-toast {
      font-size: 0.82rem;
      color: #0f766e;
      font-weight: 600;
    }
  `

  constructor() {
    super()
    this.open = false
    this.documentId = ''
    this.includePdfBinary = true
    this.hidePrivateNotes = true
    this.statusMsg = ''
    this.shareController = new FzlShareController(this, {
      roles: DEFAULT_SHARE_ROLES,
      adapter: createCaqdasShareAdapter({
        getIncludePdfBinary: () => this.includePdfBinary,
        getHidePrivateNotes: () => this.hidePrivateNotes
      })
    })
  }

  updated(changed) {
    if (changed.has('open') && this.open) {
      this.statusMsg = ''
      void this.shareController.refresh()
    }
  }

  _close() {
    this.open = false
    this.dispatchEvent(new CustomEvent('caqdas-share-close', { bubbles: true, composed: true }))
  }

  _handleDownloadJson(doc) {
    if (!doc) return
    try {
      downloadSharedDocumentJson(doc.id, {
        visibility: 'public',
        hidePrivateNotes: this.hidePrivateNotes
      })
      this.statusMsg = 'Pacote .caqdas-share.json baixado com sucesso.'
    } catch (err) {
      this.statusMsg = err?.message || 'Erro ao exportar pacote JSON.'
    }
  }

  render() {
    if (!this.open || !this.documentId) return nothing
    const doc = researchStorage.getDocument(this.documentId)
    if (!doc) return nothing

    const quotesCount = Array.isArray(doc.quotations) ? doc.quotations.length : 0
    const isPdf = doc.type === 'pdf' || /\.pdf$/i.test(doc.extension || doc.title || '')
    const hasDrivePdf = isPdf && Boolean(doc.googleDriveFileId) && doc.storageProvider === 'google-drive'

    return html`
      <div
        class="backdrop"
        @click=${(e) => {
          if (e.target === e.currentTarget) this._close()
        }}
      >
        <div class="modal-shell" role="dialog" aria-modal="true" aria-label="Compartilhar Documento e Grifos">
          <div class="modal-top">
            <div>
              <h2>Compartilhar Documento &amp; Grifos</h2>
              <p class="meta-line">
                <strong>${doc.title}</strong> · ${quotesCount} grifo(s) incluído(s) · Visualização direta no app sem login
              </p>
            </div>
            <button type="button" class="close-btn" aria-label="Fechar" @click=${this._close}>✕</button>
          </div>

          ${hasDrivePdf
            ? html`
                <label class="pdf-option">
                  <input
                    type="checkbox"
                    .checked=${this.includePdfBinary}
                    @change=${(e) => {
                      this.includePdfBinary = Boolean(e.target.checked)
                    }}
                  />
                  <span>
                    <strong>Compartilhar também o PDF original (Google Drive)</strong> para exibir as páginas do PDF com
                    caixas visuais de grifo. Se desmarcado, visitantes verão o texto extraído paginado com todos os grifos.
                  </span>
                </label>
              `
            : isPdf
              ? html`
                  <div class="fallback-bar">
                    <span>
                      📄 Este PDF está apenas local neste dispositivo. Visitantes verão automaticamente o
                      <strong>texto extraído paginado</strong> com todos os grifos e códigos.
                    </span>
                  </div>
                `
              : nothing}

          <label class="pdf-option" style="background: #fffbeb; border-color: #fde68a; color: #92400e;">
            <input
              type="checkbox"
              .checked=${this.hidePrivateNotes}
              @change=${(e) => {
                this.hidePrivateNotes = Boolean(e.target.checked)
              }}
            />
            <span>
              <strong>Ética CEP/LGPD — Ocultar notas/memos privados dos grifos</strong> ao gerar o link ou baixar o
              pacote compartilhado (recomendado para proteger anotações preliminares e dados sensíveis).
            </span>
          </label>

          <fzl-share-dialog
            inline
            .controller=${this.shareController}
            target-type="document"
            target-id=${doc.id}
            target-title=${doc.title}
            .roles=${DEFAULT_SHARE_ROLES}
            .showMembers=${false}
            require-privacy-confirm
            privacy-notice="Verifique a conformidade ética (CEP/LGPD): confirme que nomes de participantes e dados sensíveis neste documento e em seus grifos estão devidamente anonimizados antes de gerar um link público."
          ></fzl-share-dialog>

          <div class="fallback-bar">
            <span>
              Prefere enviar o arquivo manualmente (WhatsApp, e-mail ou repositório)? Qualquer pessoa pode abrir o
              arquivo em <code>#/compartilhado/doc</code>.
            </span>
            <button type="button" class="btn-secondary" @click=${() => this._handleDownloadJson(doc)}>
              ⬇ Baixar .caqdas-share.json
            </button>
          </div>

          ${this.statusMsg ? html`<div class="status-toast">${this.statusMsg}</div>` : nothing}
        </div>
      </div>
    `
  }
}

customElements.define('caqdas-share-document-dialog', CaqdasShareDocumentDialog)
