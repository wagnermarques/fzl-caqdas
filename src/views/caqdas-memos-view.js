import { LitElement, html, css, nothing } from 'lit'
import { researchStorage } from '../services/storage-service.js'
import '@material/web/button/filled-button.js'
import '@material/web/button/outlined-button.js'
import '@material/web/icon/icon.js'
import '@material/web/textfield/outlined-text-field.js'
import '../components/caqdas-collab-role-bar.js'
import { canPerform, getActiveRole } from '../services/role-session-service.js'

export class CaqdasMemosView extends LitElement {
  static styles = css`
    :host {
      display: block;
      padding: 24px;
      max-width: 1200px;
      margin: 0 auto;
    }

    .header-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 18px;
      flex-wrap: wrap;
      gap: 12px;
    }

    h1 {
      margin: 0;
      color: var(--md-sys-color-primary, #006a6a);
      font-size: 1.6rem;
    }

    .filter-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 18px;
    }

    .filter-btn {
      font: inherit;
      font-size: 0.84rem;
      font-weight: 600;
      padding: 7px 14px;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      cursor: pointer;
    }

    .filter-btn.active {
      background: #0f766e;
      border-color: #0f766e;
      color: #ffffff;
    }

    .memos-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
      gap: 16px;
    }

    .memo-card {
      background: #fffde7;
      border: 1px solid #fff59d;
      border-radius: 12px;
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.06);
    }

    .memo-card.advisor {
      background: #f5f3ff;
      border: 1px solid #ddd6fe;
    }

    .memo-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 0.75rem;
      font-weight: 700;
    }

    .badge-advisor {
      background: #ede9fe;
      color: #5b21b6;
    }

    .badge-pending {
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fcd34d;
      cursor: pointer;
    }

    .badge-resolved {
      background: #d1fae5;
      color: #065f46;
      border: 1px solid #6ee7b7;
      cursor: pointer;
    }

    .badge-link {
      background: #e0f2fe;
      color: #0369a1;
    }

    .badge-private {
      background: #f1f5f9;
      color: #475569;
    }

    .memo-title {
      font-size: 1.12rem;
      font-weight: 600;
      color: #1e293b;
    }

    .memo-date {
      font-size: 0.8rem;
      color: #64748b;
    }

    .memo-content {
      font-size: 0.94rem;
      line-height: 1.6;
      color: #334155;
      white-space: pre-wrap;
    }

    .add-form {
      background: var(--md-sys-color-surface-container-low, #f9f9f9);
      border: 1px dashed var(--md-sys-color-outline, #79747e);
      border-radius: 12px;
      padding: 20px;
      margin-bottom: 24px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .form-row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
    }

    select {
      font: inherit;
      font-size: 0.88rem;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
    }

    .checkbox-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.85rem;
      color: #334155;
      cursor: pointer;
    }
  `

  static properties = {
    memos: { state: true },
    isAdding: { state: true },
    filterMode: { state: true },
    newKind: { state: true },
    newTitle: { state: true },
    newContent: { state: true },
    newLinkedType: { state: true },
    newLinkedId: { state: true },
    newIsPrivate: { state: true }
  }

  constructor() {
    super()
    this.memos = []
    this.isAdding = false
    this.filterMode = 'all'
    this.newKind = getActiveRole().id === 'advisor' ? 'advisor_note' : 'theoretical'
    this.newTitle = ''
    this.newContent = ''
    this.newLinkedType = ''
    this.newLinkedId = ''
    this.newIsPrivate = false
  }

  connectedCallback() {
    super.connectedCallback()
    this._loadMemos()
    this._onDataChanged = () => this._loadMemos()
    window.addEventListener('caqdas-data-changed', this._onDataChanged)
  }

  disconnectedCallback() {
    super.removeEventListener?.('caqdas-data-changed', this._onDataChanged)
    window.removeEventListener('caqdas-data-changed', this._onDataChanged)
  }

  _loadMemos() {
    this.memos = researchStorage.getMemos()
  }

  _getLinkOptions(type) {
    if (type === 'code') {
      return researchStorage.getCodes().map((c) => ({ id: c.id, label: `Código: ${c.name}` }))
    }
    if (type === 'hypothesis') {
      return researchStorage.getHypotheses().map((h) => ({ id: h.id, label: `${h.code}: ${h.title}` }))
    }
    if (type === 'quotation') {
      const items = []
      for (const doc of researchStorage.getDocuments()) {
        for (const q of doc.quotations || []) {
          items.push({
            id: q.id,
            label: `Grifo (${doc.title}): ${(q.title || q.text || '').slice(0, 48)}`
          })
        }
      }
      return items
    }
    return []
  }

  _handleSaveMemo() {
    const needPerm = this.newKind === 'advisor_note' ? 'add_advisor_notes' : 'edit_memos'
    if (!canPerform(needPerm) && !canPerform('edit_memos')) {
      alert(`Seu papel ativo (${getActiveRole().label}) não permite adicionar memos ou pareceres.`)
      return
    }
    if (!this.newTitle.trim() || !this.newContent.trim()) {
      alert('Informe o título e o conteúdo da reflexão ou parecer.')
      return
    }

    const linkOptions = this._getLinkOptions(this.newLinkedType)
    const linkedObj = linkOptions.find((o) => o.id === this.newLinkedId)

    researchStorage.addMemo({
      title: this.newTitle.trim(),
      content: this.newContent.trim(),
      kind: this.newKind,
      targetType: this.newKind === 'advisor_note' ? 'advisor_note' : 'theoretical',
      ...(this.newKind === 'advisor_note' ? { advisorStatus: 'pending' } : {}),
      ...(linkedObj
        ? {
            linkedTargetType: this.newLinkedType,
            linkedTargetId: linkedObj.id,
            linkedTargetLabel: linkedObj.label
          }
        : {}),
      isPrivate: this.newIsPrivate
    })

    this.newTitle = ''
    this.newContent = ''
    this.newLinkedType = ''
    this.newLinkedId = ''
    this.newIsPrivate = false
    this.isAdding = false
  }

  _toggleAdvisorStatus(memo) {
    if (!canPerform('edit_memos') && !canPerform('add_advisor_notes')) return
    const nextStatus = memo.advisorStatus === 'resolved' ? 'pending' : 'resolved'
    researchStorage.updateMemo(memo.id, { advisorStatus: nextStatus })
  }

  render() {
    const advisorMemos = this.memos.filter((m) => m.kind === 'advisor_note' || m.targetType === 'advisor_note')
    const pendingAdvisorCount = advisorMemos.filter((m) => m.advisorStatus !== 'resolved').length

    const visibleMemos = this.memos.filter((m) => {
      const isAdv = m.kind === 'advisor_note' || m.targetType === 'advisor_note'
      if (this.filterMode === 'advisor') return isAdv
      if (this.filterMode === 'advisor_pending') return isAdv && m.advisorStatus !== 'resolved'
      if (this.filterMode === 'theoretical') return !isAdv
      return true
    })

    const linkOptions = this._getLinkOptions(this.newLinkedType)

    return html`
      <caqdas-collab-role-bar></caqdas-collab-role-bar>
      <div class="header-row">
        <div>
          <h1>Memos Analíticos, Diário de Bordo &amp; Pareceres de Orientação</h1>
          <p style="margin: 4px 0 0 0; color: var(--md-sys-color-on-surface-variant, #49454f);">
            Registre reflexões metodológicas e pareceres do(a) <strong>Prof(a). Orientador(a)</strong> vinculados a
            grifos, códigos ou hipóteses (sincronizados bidirecionalmente).
          </p>
        </div>

        <md-filled-button
          @click=${() => {
            this.isAdding = !this.isAdding
            if (this.isAdding) {
              this.newKind = getActiveRole().id === 'advisor' ? 'advisor_note' : 'theoretical'
            }
          }}
        >
          <md-icon slot="icon">${this.isAdding ? 'close' : 'add'}</md-icon>
          ${this.isAdding ? 'Cancelar' : 'Novo Memo / Parecer'}
        </md-filled-button>
      </div>

      <div class="filter-bar">
        <button
          type="button"
          class="filter-btn ${this.filterMode === 'all' ? 'active' : ''}"
          @click=${() => {
            this.filterMode = 'all'
          }}
        >
          Todos (${this.memos.length})
        </button>
        <button
          type="button"
          class="filter-btn ${this.filterMode === 'advisor' ? 'active' : ''}"
          @click=${() => {
            this.filterMode = 'advisor'
          }}
        >
          🎓 Orientações (${advisorMemos.length})
        </button>
        <button
          type="button"
          class="filter-btn ${this.filterMode === 'advisor_pending' ? 'active' : ''}"
          @click=${() => {
            this.filterMode = 'advisor_pending'
          }}
        >
          ⏳ Pendentes (${pendingAdvisorCount})
        </button>
        <button
          type="button"
          class="filter-btn ${this.filterMode === 'theoretical' ? 'active' : ''}"
          @click=${() => {
            this.filterMode = 'theoretical'
          }}
        >
          📝 Reflexões Analíticas (${this.memos.length - advisorMemos.length})
        </button>
      </div>

      ${this.isAdding
        ? html`
            <div class="add-form">
              <h3 style="margin: 0; color: var(--md-sys-color-primary, #006a6a);">
                ${this.newKind === 'advisor_note'
                  ? '🎓 Novo Parecer / Nota de Orientação'
                  : '📝 Novo Memo Analítico'}
              </h3>

              <div class="form-row">
                <select
                  .value=${this.newKind}
                  @change=${(e) => {
                    this.newKind = e.target.value
                  }}
                >
                  <option value="theoretical" ?selected=${this.newKind === 'theoretical'}>
                    Memo Analítico / Reflexão
                  </option>
                  <option value="advisor_note" ?selected=${this.newKind === 'advisor_note'}>
                    🎓 Parecer de Orientação (Prof(a). Orientador(a))
                  </option>
                </select>

                <select
                  .value=${this.newLinkedType}
                  @change=${(e) => {
                    this.newLinkedType = e.target.value
                    this.newLinkedId = ''
                  }}
                >
                  <option value="">Sem vínculo específico</option>
                  <option value="hypothesis">Vincular a uma Hipótese</option>
                  <option value="code">Vincular a um Código</option>
                  <option value="quotation">Vincular a um Grifo</option>
                </select>

                ${this.newLinkedType
                  ? html`
                      <select
                        .value=${this.newLinkedId}
                        @change=${(e) => {
                          this.newLinkedId = e.target.value
                        }}
                      >
                        <option value="">Selecione o item...</option>
                        ${linkOptions.map((o) => html`<option value=${o.id}>${o.label}</option>`)}
                      </select>
                    `
                  : nothing}

                <label class="checkbox-label">
                  <input
                    type="checkbox"
                    .checked=${this.newIsPrivate}
                    @change=${(e) => {
                      this.newIsPrivate = Boolean(e.target.checked)
                    }}
                  />
                  Nota privada (ocultar em compartilhamentos públicos)
                </label>
              </div>

              <md-outlined-text-field
                label="Título da Reflexão ou Parecer"
                style="width: 100%;"
                .value=${this.newTitle}
                @input=${(e) => {
                  this.newTitle = e.target.value
                }}
              ></md-outlined-text-field>

              <md-outlined-text-field
                type="textarea"
                rows="4"
                label="Conteúdo Analítico / Recomendação de Orientação"
                style="width: 100%;"
                .value=${this.newContent}
                @input=${(e) => {
                  this.newContent = e.target.value
                }}
              ></md-outlined-text-field>

              <div style="display: flex; gap: 8px; justify-content: flex-end;">
                <md-outlined-button
                  @click=${() => {
                    this.isAdding = false
                  }}
                >
                  Cancelar
                </md-outlined-button>
                <md-filled-button @click=${this._handleSaveMemo}>Salvar</md-filled-button>
              </div>
            </div>
          `
        : nothing}

      <div class="memos-grid">
        ${visibleMemos.map((memo) => {
          const isAdv = memo.kind === 'advisor_note' || memo.targetType === 'advisor_note'
          const isResolved = memo.advisorStatus === 'resolved'
          return html`
            <div class="memo-card ${isAdv ? 'advisor' : ''}">
              <div class="memo-top">
                <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                  ${isAdv ? html`<span class="badge badge-advisor">🎓 Orientação</span>` : nothing}
                  ${memo.isPrivate ? html`<span class="badge badge-private">🔒 Privado</span>` : nothing}
                  ${memo.linkedTargetLabel
                    ? html`<span class="badge badge-link">🔗 ${memo.linkedTargetLabel}</span>`
                    : nothing}
                </div>

                ${isAdv
                  ? html`
                      <button
                        type="button"
                        class="badge ${isResolved ? 'badge-resolved' : 'badge-pending'}"
                        title="Clique para alternar entre Pendente e Atendido"
                        @click=${() => this._toggleAdvisorStatus(memo)}
                      >
                        ${isResolved ? '✅ Atendido' : '⏳ Pendente'}
                      </button>
                    `
                  : nothing}
              </div>

              <div class="memo-title">${memo.title}</div>
              <div class="memo-date">
                Data: ${memo.createdDate || 'Recente'}
                ${memo.createdBy?.name ? html` · Autor(a): <strong>${memo.createdBy.name}</strong>` : ''}
              </div>
              <div class="memo-content">${memo.content}</div>
            </div>
          `
        })}
      </div>
    `
  }
}

customElements.define('caqdas-memos-view', CaqdasMemosView)
