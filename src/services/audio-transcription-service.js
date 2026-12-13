/**
 * Serviço de transcrição 100% local no navegador (Whisper via Web Worker)
 * e exportação direta como Google Doc nativo no Google Drive, pronto para
 * leitura e codificação na Área de Codificação (Bardin).
 */
import { researchStorage } from './storage-service.js'
import {
  WHISPER_MODELS,
  getWhisperModelMeta,
  formatWhisperChunksToTranscript,
  buildTranscriptDocTitle,
  buildTranscriptDocumentText,
  resamplePcmTo16kMono
} from './audio-transcription-utils.js'

let workerInstance = null
let requestSeq = 0

function getWhisperWorker() {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('../workers/whisper-worker.js', import.meta.url), {
      type: 'module'
    })
  }
  return workerInstance
}

/**
 * Decodifica qualquer Blob/File de áudio (.webm, .mp3, .m4a, .ogg, .wav)
 * em PCM mono 16 kHz (Float32Array) usando a Web Audio API do navegador.
 */
export async function decodeAudioBlobTo16kMono(blob) {
  if (!blob) throw new Error('Arquivo de áudio ausente para transcrição.')
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) {
    throw new Error('Este navegador não suporta Web Audio API para decodificar áudio.')
  }
  const arrayBuffer = await blob.arrayBuffer()
  const audioCtx = new AudioCtx()
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0))
    const channels = []
    for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
      channels.push(audioBuffer.getChannelData(ch))
    }
    const pcm = resamplePcmTo16kMono(channels, audioBuffer.sampleRate)
    return { pcm, durationSeconds: Math.round(audioBuffer.duration || 0) }
  } finally {
    await audioCtx.close().catch(() => {})
  }
}

/**
 * Executa a transcrição local 100% no navegador via Whisper Web Worker.
 */
export async function transcribeAudioLocally(
  blob,
  {
    modelId = WHISPER_MODELS[0].id,
    language = 'portuguese',
    includeTimestamps = true,
    onProgress = null,
    onStatus = null
  } = {}
) {
  onStatus?.('Decodificando áudio no navegador...')
  const { pcm, durationSeconds } = await decodeAudioBlobTo16kMono(blob)
  if (!pcm || pcm.length === 0) {
    throw new Error('Não foi possível extrair sinal de áudio deste arquivo.')
  }

  const worker = getWhisperWorker()
  const id = ++requestSeq

  const output = await new Promise((resolve, reject) => {
    const onMessage = (event) => {
      const msg = event.data || {}
      if (msg.id !== id) return
      if (msg.type === 'status') {
        onStatus?.(msg.message)
      } else if (msg.type === 'progress') {
        onProgress?.(msg.progress)
      } else if (msg.type === 'result') {
        worker.removeEventListener('message', onMessage)
        worker.removeEventListener('error', onError)
        resolve(msg.output)
      } else if (msg.type === 'error') {
        worker.removeEventListener('message', onMessage)
        worker.removeEventListener('error', onError)
        reject(new Error(msg.message || 'Erro ao transcrever áudio no navegador.'))
      }
    }
    const onError = (err) => {
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('error', onError)
      reject(new Error(err?.message || 'Falha inesperada no worker de transcrição.'))
    }

    worker.addEventListener('message', onMessage)
    worker.addEventListener('error', onError)
    worker.postMessage({ id, type: 'transcribe', audio: pcm, modelId, language }, [pcm.buffer])
  })

  const transcript = formatWhisperChunksToTranscript(output, { includeTimestamps })
  return {
    transcript,
    rawOutput: output,
    modelId,
    modelLabel: getWhisperModelMeta(modelId).shortLabel,
    durationSeconds
  }
}

/**
 * Salva a transcrição revisada no corpus local E cria um Google Doc nativo no Google Drive
 * (em /APP-CAQDAS-HOME-DIR/entrevistas), vinculando ao áudio de origem e ao projeto ativo.
 */
export async function saveTranscriptAsGoogleDoc({
  sourceAudioDoc = null,
  title = '',
  participant = '',
  transcriptText = '',
  modelLabel = 'Whisper (100% local no navegador)',
  cloudController = null
} = {}) {
  const cleanBody = String(transcriptText || '').trim()
  if (!cleanBody) {
    throw new Error('A transcrição está vazia. Transcreva ou digite o texto antes de salvar.')
  }

  const cleanTitle = String(title || '').trim() || buildTranscriptDocTitle(sourceAudioDoc?.title || 'Entrevista')
  const cleanParticipant = String(participant || '').trim() || sourceAudioDoc?.participant || 'Participante (Anonimizado)'
  const fullText = buildTranscriptDocumentText({
    title: cleanTitle,
    participant: cleanParticipant,
    sourceAudioTitle: sourceAudioDoc?.title || '',
    modelLabel,
    transcriptText: cleanBody
  })

  const homeDir = researchStorage.getHomeDirName()
  const folder = `/${homeDir}/entrevistas`
  const cloudCfg = researchStorage.getCloudSyncConfig()

  // 1) Registra imediatamente no corpus local para leitura e codificação (Bardin)
  const savedDoc = researchStorage.addDocument({
    title: cleanTitle,
    type: 'interview',
    extension: '.gdoc',
    mimeType: 'application/vnd.google-apps.document',
    participant: cleanParticipant,
    folder,
    content: fullText,
    sourceAudioDocId: sourceAudioDoc?.id || '',
    sourceAudioTitle: sourceAudioDoc?.title || '',
    tags: ['entrevista', 'transcricao'],
    status: 'local',
    storageProvider: 'local',
    uploadedAt: Date.now()
  })

  if (savedDoc?.id) {
    researchStorage.includeDocumentInActiveProject(savedDoc.id)
  }

  // Atualiza tags do áudio de origem (`transcricao-pendente` → `transcrito`)
  if (sourceAudioDoc?.id) {
    const prevTags = Array.isArray(sourceAudioDoc.tags) ? sourceAudioDoc.tags : []
    const nextTags = Array.from(
      new Set([...prevTags.filter((t) => t !== 'transcricao-pendente'), 'transcrito'])
    )
    researchStorage.updateDocument(sourceAudioDoc.id, {
      tags: nextTags,
      transcriptDocId: savedDoc.id
    })
  }

  // 2) Cria o Google Doc nativo no Google Drive (`convertToGoogleDocs: true`)
  let cloudResult = { success: false, error: 'Google Drive não conectado' }
  if (cloudController) {
    const uploadFile = new File([fullText], cleanTitle, { type: 'text/plain;charset=utf-8' })
    try {
      cloudResult = await cloudController.uploadToPersonalCloud(uploadFile, {
        convertToGoogleDocs: true,
        folderId: cloudCfg.googleDriveFolderId || undefined,
        context: {
          docId: savedDoc.id,
          folder,
          source: 'caqdas-whisper-transcription'
        }
      })

      if (cloudResult?.success) {
        const googleDocUrl =
          cloudResult.externalViewerUrl ||
          (cloudResult.fileId ? `https://docs.google.com/document/d/${cloudResult.fileId}/edit` : '')
        researchStorage.updateDocument(savedDoc.id, {
          status: 'synced',
          storageProvider: cloudResult.provider || 'google-drive',
          googleDriveFileId: cloudResult.fileId || '',
          externalViewerUrl: googleDocUrl,
          externalViewerLabel: 'Abrir no Google Docs ↗',
          mimeType: 'application/vnd.google-apps.document',
          syncedAt: Date.now()
        })
      }
    } catch (err) {
      cloudResult = { success: false, error: err?.message || String(err) }
    }
  }

  return {
    doc: researchStorage.getDocument(savedDoc.id) || savedDoc,
    cloudResult
  }
}

export { WHISPER_MODELS, buildTranscriptDocTitle }
