/**
 * Utilitários puros para transcrição de áudio 100% no navegador (Whisper)
 * e formatação do documento de transcrição para Google Docs e codificação Bardin.
 * Sem dependências de DOM — testável diretamente via `node --test`.
 */

export const WHISPER_TARGET_SAMPLE_RATE = 16000

export const WHISPER_MODELS = [
  {
    id: 'Xenova/whisper-tiny',
    label: 'Whisper Tiny — Rápido / Celular (~75 MB)',
    shortLabel: 'Whisper Tiny (local)'
  },
  {
    id: 'Xenova/whisper-base',
    label: 'Whisper Base — Maior precisão / Desktop (~150 MB)',
    shortLabel: 'Whisper Base (local)'
  }
]

export function getWhisperModelMeta(modelId) {
  return WHISPER_MODELS.find((m) => m.id === modelId) || WHISPER_MODELS[0]
}

/**
 * Formata segundos em `[MM:SS]` ou `[H:MM:SS]`.
 */
export function formatTranscriptTimestamp(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n) => String(n).padStart(2, '0')
  return h > 0 ? `[${h}:${pad(m)}:${pad(sec)}]` : `[${pad(m)}:${pad(sec)}]`
}

/**
 * Converte a saída do pipeline Whisper (`{ text, chunks }`) em texto estruturado
 * com carimbos de tempo legíveis para revisão e codificação qualitativa.
 */
export function formatWhisperChunksToTranscript(output, { includeTimestamps = true } = {}) {
  if (!output) return ''
  if (typeof output === 'string') return output.trim()

  const chunks = Array.isArray(output.chunks) ? output.chunks : []
  if (!includeTimestamps || chunks.length === 0) {
    return String(output.text || '')
      .replace(/\s+/g, ' ')
      .trim()
  }

  const lines = []
  for (const chunk of chunks) {
    const text = String(chunk?.text || '').trim()
    if (!text) continue
    const startSec = Array.isArray(chunk?.timestamp) ? chunk.timestamp[0] : null
    if (Number.isFinite(Number(startSec))) {
      lines.push(`${formatTranscriptTimestamp(startSec)} ${text}`)
    } else {
      lines.push(text)
    }
  }
  return lines.length > 0 ? lines.join('\n') : String(output.text || '').trim()
}

/**
 * Sugere título de documento de transcrição a partir do nome do arquivo de áudio.
 */
export function buildTranscriptDocTitle(audioTitle = '') {
  const clean = String(audioTitle || 'audio')
    .trim()
    .replace(/\.(webm|mp3|m4a|ogg|wav|mp4)$/i, '')
  return `Transcrição — ${clean || 'Áudio'}`
}

/**
 * Monta o texto estruturado da transcrição pronto para virar Google Doc nativo
 * e ser codificado na Área de Codificação (Bardin).
 */
export function buildTranscriptDocumentText({
  title = '',
  participant = '',
  sourceAudioTitle = '',
  modelLabel = 'Whisper (100% local no navegador)',
  transcriptText = '',
  transcribedAt = new Date().toISOString()
} = {}) {
  const headerLines = [
    title ? `Título: ${String(title).trim()}` : '',
    participant ? `Participante: ${String(participant).trim()}` : '',
    sourceAudioTitle ? `Áudio de origem: ${String(sourceAudioTitle).trim()}` : '',
    `Transcrição: ${modelLabel}`,
    `Data da transcrição: ${new Date(transcribedAt).toLocaleString('pt-BR')}`
  ].filter(Boolean)

  const body = String(transcriptText || '').trim()
  return `${headerLines.join('\n')}\n\n---\n\n${body}\n`
}

/**
 * Converte múltiplos canais PCM (`Float32Array[]`) de qualquer taxa de amostragem
 * para mono 16 kHz (`Float32Array`), formato nativo exigido pelo Whisper.
 */
export function resamplePcmTo16kMono(channels, sourceSampleRate) {
  const list = Array.isArray(channels) ? channels.filter((c) => c && c.length > 0) : []
  if (list.length === 0 || !Number.isFinite(sourceSampleRate) || sourceSampleRate <= 0) {
    return new Float32Array(0)
  }

  const length = list[0].length
  const mono = new Float32Array(length)
  const channelCount = list.length
  if (channelCount === 1) {
    mono.set(list[0])
  } else {
    for (let i = 0; i < length; i++) {
      let sum = 0
      for (let ch = 0; ch < channelCount; ch++) sum += list[ch][i] || 0
      mono[i] = sum / channelCount
    }
  }

  if (Math.round(sourceSampleRate) === WHISPER_TARGET_SAMPLE_RATE) {
    return mono
  }

  const ratio = sourceSampleRate / WHISPER_TARGET_SAMPLE_RATE
  const targetLength = Math.max(1, Math.round(length / ratio))
  const out = new Float32Array(targetLength)
  for (let i = 0; i < targetLength; i++) {
    const srcPos = i * ratio
    const idx0 = Math.floor(srcPos)
    const idx1 = Math.min(length - 1, idx0 + 1)
    const frac = srcPos - idx0
    out[i] = mono[idx0] * (1 - frac) + mono[idx1] * frac
  }
  return out
}
