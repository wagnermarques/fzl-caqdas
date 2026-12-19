import { LitElement, html, css, nothing } from 'lit'
import '@material/web/button/filled-button.js'
import '@material/web/button/outlined-button.js'
import '@material/web/icon/icon.js'
import {
  WHISPER_MODELS,
  buildTranscriptDocTitle,
  transcribeAudioLocally,
  saveTranscriptAsGoogleDoc
} from '../services/audio-transcription-service.js'
import { formatTranscriptTimestamp } from '../services/audio-transcription-utils.js'
import { researchStorage } from '../services/storage-service.js'
import { openForReading } from '../services/reading-intent.js'

/**
 * Modal de transcrição de áudio 100% local no navegador (Whisper WebGPU/WASM)
 * com player de revisão e criação de Google Doc nativo no Google Drive para codificação Bardin.
 */
export class CaqdasAudioTranscribeDialog extends LitElement {
  static properties = {
    open: { type: Boolean, reflect: true },
    audioDoc: { attribute: false },
    cloudController: { attribute: false },
    modelId: { state: true },
    language: { state: true },
    includeTimestamps: { state: true },
    playbackRate: { state: true },
    docTitle: { state: true },
    participant: { state: true },
    transcriptText: { state: true },
    transcribing: { state: true },
    saving: { state: true },
    statusText: { state: true },
    downloadPct: { state: true },
    downloadFile: { state: true },
    errorText: { state: true },
    savedResult: { state: true }
  }

  static styles = css`
    :host {
      display: block;
    }

    .backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.56);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 14px;
      z-index: 1300;
    }

    .modal {
      width: min(860px, 100%);
      max-height: calc(100vh - 28px);
      overflow-y: auto;
      background: #ffffff;
      border-radius: 16px;
      border: 1px solid #dbe3e2;
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.3);
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .top-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }

    h2 {
      margin: 0;
      font-size: 1.18rem;
      color: #0f172a;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .sub {
      margin: 4px 0 0 0;
      font-size: 0.84rem;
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

    .box {
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px solid #dbeaea;
      background: #f7fbfb;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    audio {
      display: block;
      width: 100%;
      min-height: 44px;
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .mini-btn {
      font: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      padding: 5px 10px;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      cursor: pointer;
    }

    .mini-btn.active {
      background: #0f766e;
      border-color: #0f766e;
      color: #ffffff;
    }

    .mini-btn:hover:not(.active) {
      background: #f1f5f9;
    }

    select,
    input[type='text'] {
      font: inherit;
      font-size: 0.88rem;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
      max-width: 100%;
      box-sizing: border-box;
    }

    .desktop-tip {
      padding: 10px 12px;
      border-radius: 10px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      color: #1e3a8a;
      font-size: 0.84rem;
      line-height: 1.45;
    }

    .field-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 10px;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 0.82rem;
      font-weight: 600;
      color: #334155;
    }

    textarea {
      width: 100%;
      min-height: 220px;
      box-sizing: border-box;
      font: inherit;
      font-size: 0.92rem;
      line-height: 1.55;
      padding: 12px;
      border-radius: 10px;
      border: 1px solid #cbd5e1;
      resize: vertical;
      background: #ffffff;
      color: #0f172a;
    }

    .progress-wrap {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 10px 12px;
      border-radius: 10px;
      background: #f0fdfa;
      border: 1px solid #99f6e4;
      color: #115e59;
      font-size: 0.84rem;
    }

    .progress-bar {
      width: 100%;
      height: 8px;
      border-radius: 999px;
      background: #ccfbf1;
      overflow: hidden;
    }

    .progress-fill {
      height: 100%;
      background: #0f766e;
      transition: width 150ms ease;
    }

    .error-box {
      padding: 10px 12px;
      border-radius: 10px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
      font-size: 0.85rem;
      font-weight: 600;
    }

    .success-box {
      padding: 12px 14px;
      border-radius: 12px;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #065f46;
      font-size: 0.88rem;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .footer-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
      align-items: center;
    }
  `

  constructor() {
    super()
    this.open = false
    this.audioDoc = null
    this.cloudController = null
    this.modelId = WHISPER_MODELS[0].id
    this.language = 'portuguese'
    this.includeTimestamps = true
    this.playbackRate = 1
    this.docTitle = ''
    this.participant = ''
    this.transcriptText = ''
    this.transcribing = false
    this.saving = false
    this.statusText = ''
    this.downloadPct = 0
    this.downloadFile = ''
    this.errorText = ''
    this.savedResult = null
  }

  updated(changed) {
    if ((changed.has('open') || changed.has('audioDoc')) && this.open && this.audioDoc) {
      this.docTitle = buildTranscriptDocTitle(this.audioDoc.title)
      this.participant = this.audioDoc.participant || 'P01 (Anonimizado)'
      this.transcriptText = ''
      this.statusText = ''
      this.downloadPct = 0
      this.downloadFile = ''
      this.errorText = ''
      this.savedResult = null
      this.playbackRate = 1
    }
  }

  _close() {
    if (this.transcribing || this.saving) return
    this.open = false
    this.dispatchEvent(new CustomEvent('caqdas-transcribe-close', { bubbles: true, composed: true }))
  }

  _getPlayer() {
    return this.shadowRoot?.querySelector('#transcribe-audio-player') || null
  }

  _seekBy(deltaSeconds) {
    const player = this._getPlayer()
    if (!player) return
    player.currentTime = Math.max(0, (player.currentTime || 0) + deltaSeconds)
  }

  _setSpeed(rate) {
    this.playbackRate = rate
    const player = this._getPlayer()
    if (player) player.playbackRate = rate
  }

  _insertSnippet(prefix = '') {
    const player = this._getPlayer()
    const stamp = formatTranscriptTimestamp(player?.currentTime || 0)
    const snippet = prefix ? `${stamp} ${prefix} ` : `${stamp} `
    const area = this.shadowRoot?.querySelector('#transcript-textarea')
    if (area) {
      const start = area.selectionStart ?? this.transcriptText.length
      const end = area.selectionEnd ?? this.transcriptText.length
      const needsNewline = start > 0 && this.transcriptText[start - 1] !== '\n'
      const insert = `${needsNewline ? '\n' : ''}${snippet}`
      this.transcriptText = this.transcriptText.slice(0, start) + insert + this.transcriptText.slice(end)
      void this.updateComplete.then(() => {
        const nextPos = start + insert.length
        area.focus()
        area.setSelectionRange(nextPos, nextPos)
      })
    } else {
      this.transcriptText = `${this.transcriptText}${this.transcriptText ? '\n' : ''}${snippet}`
    }
  }

  async _runLocalWhisper() {
    if (!this.audioDoc || this.transcribing) return
    const binary = researchStorage.getBinaryFile(this.audioDoc.id)
    if (!binary) {
      this.errorText =
        'O arquivo de áudio ainda não está baixado neste navegador. Clique em "Carregar áudio da nuvem para ouvir" antes de transcrever.'
      return
    }

    this.transcribing = true
    this.errorText = ''
    this.downloadPct = 0
    this.downloadFile = ''
    this.statusText = 'Preparando áudio para transcrição 100% local...'

    try {
      const res = await transcribeAudioLocally(binary, {
        modelId: this.modelId,
        language: this.language,
        includeTimestamps: this.includeTimestamps,
        onStatus: (msg) => {
          this.statusText = msg
        },
        onProgress: (p) => {
          if (p?.status === 'progress' && Number.isFinite(p?.progress)) {
            this.downloadPct = Math.round(p.progress)
            this.downloadFile = p.file || ''
          } else if (p?.status === 'ready') {
            this.downloadPct = 100
          }
        }
      })

      this.transcriptText = this.transcriptText.trim()
        ? `${this.transcriptText.trim()}\n\n${res.transcript}`
        : res.transcript
      this.statusText = `✔ Transcrição concluída localmente (${res.modelLabel})! Revise o texto abaixo e clique em "Salvar como Google Doc".`
    } catch (err) {
      this.errorText = err?.message || 'Erro ao transcrever o áudio localmente no navegador.'
    } finally {
      this.transcribing = false
    }
  }

  async _handleSaveGoogleDoc() {
    if (this.saving || !this.transcriptText.trim()) return
    this.saving = true
    this.errorText = ''
    try {
      const model = WHISPER_MODELS.find((m) => m.id === this.modelId)
      const res = await saveTranscriptAsGoogleDoc({
        sourceAudioDoc: this.audioDoc,
        title: this.docTitle,
        participant: this.participant,
        transcriptText: this.transcriptText,
        modelLabel: model?.shortLabel || 'Whisper (100% local no navegador)',
        cloudController: this.cloudController
      })
      this.savedResult = res
      this.dispatchEvent(
        new CustomEvent('caqdas-transcript-saved', {
          bubbles: true,
          composed: true,
          detail: res
        })
      )
    } catch (err) {
      this.errorText = err?.message || 'Não foi possível salvar a transcrição.'
    } finally {
      this.saving = false
    }
  }

  render() {
    if (!this.open || !this.audioDoc) return nothing
    const audioUrl = researchStorage.getFileObjectUrl(this.audioDoc.id)

    return html`
      <div
        class="backdrop"
        @click=${(e) => {
          if (e.target === e.currentTarget) this._close()
        }}
      >
        <div class="modal" role="dialog" aria-modal="true" aria-label="Transcrever Áudio para Google Docs">
          <div class="top-row">
            <div>
              <h2>
                <md-icon>subtitles</md-icon>
                Transcrever Áudio (100% no Navegador) → Google Doc
              </h2>
              <p class="sub">
                <strong>${this.audioDoc.title}</strong> · Privacidade total (CEP/LGPD): o áudio é processado localmente
                no seu dispositivo sem envio a servidores externos.
              </p>
            </div>
            <button type="button" class="close-btn" ?disabled=${this.transcribing || this.saving} @click=${this._close}>
              ✕
            </button>
          </div>

          <div class="desktop-tip">
            💻 <strong>Recomendação:</strong> para melhores resultados, maior velocidade e uso do modelo mais preciso
            (<em>Whisper Base</em>), recomendamos realizar a transcrição automática em um
            <strong>computador (desktop/notebook)</strong>. No celular, você pode gravar, pré-ouvir e salvar o áudio no
            Google Drive para transcrevê-lo depois no computador.
          </div>

          <div class="box">
            ${audioUrl
              ? html`
                  <audio
                    id="transcribe-audio-player"
                    src=${audioUrl}
                    controls
                    preload="metadata"
                    playsinline
                  ></audio>
                  <div class="row">
                    <button type="button" class="mini-btn" @click=${() => this._seekBy(-5)}>⏪ -5s</button>
                    <button type="button" class="mini-btn" @click=${() => this._seekBy(5)}>⏩ +5s</button>
                    ${[0.75, 1, 1.25, 1.5].map(
                      (rate) => html`
                        <button
                          type="button"
                          class="mini-btn ${this.playbackRate === rate ? 'active' : ''}"
                          @click=${() => this._setSpeed(rate)}
                        >
                          ${rate}x
                        </button>
                      `
                    )}
                    <button type="button" class="mini-btn" @click=${() => this._insertSnippet('')}>⏱ Tempo</button>
                    <button type="button" class="mini-btn" @click=${() => this._insertSnippet('Entrevistador:')}>
                      + Entrevistador:
                    </button>
                    <button type="button" class="mini-btn" @click=${() => this._insertSnippet('Participante:')}>
                      + Participante:
                    </button>
                  </div>
                `
              : html`<div class="error-box">Baixe o áudio para este dispositivo primeiro para reproduzir e transcrever.</div>`}
          </div>

          <div class="box">
            <div class="row">
              <select
                .value=${this.modelId}
                ?disabled=${this.transcribing}
                @change=${(e) => {
                  this.modelId = e.target.value
                }}
              >
                ${WHISPER_MODELS.map(
                  (m) => html`<option value=${m.id} ?selected=${m.id === this.modelId}>${m.label}</option>`
                )}
              </select>

              <select
                .value=${this.language}
                ?disabled=${this.transcribing}
                @change=${(e) => {
                  this.language = e.target.value
                }}
              >
                <option value="portuguese">Português</option>
                <option value="english">Inglês</option>
                <option value="spanish">Espanhol</option>
              </select>

              <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 0.84rem; color: #334155;">
                <input
                  type="checkbox"
                  .checked=${this.includeTimestamps}
                  ?disabled=${this.transcribing}
                  @change=${(e) => {
                    this.includeTimestamps = Boolean(e.target.checked)
                  }}
                />
                Incluir [mm:ss]
              </label>

              <md-filled-button ?disabled=${this.transcribing || !audioUrl} @click=${this._runLocalWhisper}>
                <md-icon slot="icon">auto_awesome</md-icon>
                ${this.transcribing ? 'Transcrevendo localmente...' : 'Transcrever automaticamente (Whisper)'}
              </md-filled-button>
            </div>

            ${this.statusText
              ? html`
                  <div class="progress-wrap">
                    <div>${this.statusText}${this.downloadFile ? ` (${this.downloadFile} · ${this.downloadPct}%)` : ''}</div>
                    ${this.transcribing
                      ? html`
                          <div class="progress-bar">
                            <div class="progress-fill" style="width: ${Math.max(8, this.downloadPct)}%;"></div>
                          </div>
                        `
                      : nothing}
                  </div>
                `
              : nothing}
          </div>

          <div class="field-grid">
            <label class="field">
              Título do documento no Google Drive
              <input
                type="text"
                .value=${this.docTitle}
                @input=${(e) => {
                  this.docTitle = e.target.value
                }}
              />
            </label>
            <label class="field">
              Participante (anonimizado — CEP/LGPD)
              <input
                type="text"
                .value=${this.participant}
                @input=${(e) => {
                  this.participant = e.target.value
                }}
              />
            </label>
          </div>

          <label class="field">
            Texto da transcrição (revisável antes de salvar)
            <textarea
              id="transcript-textarea"
              placeholder="Clique em 'Transcrever automaticamente (Whisper)' ou digite/revise a transcrição ouvindo o player acima..."
              .value=${this.transcriptText}
              @input=${(e) => {
                this.transcriptText = e.target.value
              }}
            ></textarea>
          </label>

          ${this.errorText ? html`<div class="error-box">${this.errorText}</div>` : nothing}

          ${this.savedResult
            ? html`
                <div class="success-box">
                  <div>
                    ✅ Transcrição salva no corpus ativo (<strong>${this.savedResult.doc?.title}</strong>)
                    ${this.savedResult.cloudResult?.success
                      ? ' e criada como Google Doc nativo no Google Drive!'
                      : ` (salva localmente no corpus; envio ao Google Drive pendente: ${this.savedResult.cloudResult?.error || 'conecte sua conta Google'}).`}
                  </div>
                  <div class="row">
                    <md-filled-button
                      @click=${() => {
                        const id = this.savedResult?.doc?.id
                        this.open = false
                        if (id) openForReading(id)
                        else window.location.hash = '#/codificacao'
                      }}
                    >
                      <md-icon slot="icon">edit_note</md-icon>
                      Abrir na Área de Codificação (Bardin)
                    </md-filled-button>
                    ${this.savedResult.doc?.externalViewerUrl
                      ? html`
                          <md-outlined-button
                            @click=${() => {
                              window.open(this.savedResult.doc.externalViewerUrl, '_blank', 'noopener,noreferrer')
                            }}
                          >
                            <md-icon slot="icon">open_in_new</md-icon>
                            Abrir no Google Docs ↗
                          </md-outlined-button>
                        `
                      : nothing}
                  </div>
                </div>
              `
            : nothing}

          <div class="footer-actions">
            <md-outlined-button ?disabled=${this.transcribing || this.saving} @click=${this._close}>
              Fechar
            </md-outlined-button>
            <md-filled-button
              ?disabled=${this.transcribing || this.saving || !this.transcriptText.trim()}
              @click=${this._handleSaveGoogleDoc}
            >
              <md-icon slot="icon">description</md-icon>
              ${this.saving ? 'Criando Google Doc...' : 'Salvar como Google Doc no Drive'}
            </md-filled-button>
          </div>
        </div>
      </div>
    `
  }
}

customElements.define('caqdas-audio-transcribe-dialog', CaqdasAudioTranscribeDialog)
