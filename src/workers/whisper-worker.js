/**
 * Web Worker para transcrição de áudio 100% local no navegador usando Whisper
 * (@huggingface/transformers — WebAssembly / WebGPU com cache local no navegador).
 * Nenhum áudio é enviado a servidores externos (conformidade CEP/LGPD).
 */
import { pipeline, env } from '@huggingface/transformers'

env.allowLocalModels = false
env.useBrowserCache = true

const transcriberCache = new Map()

async function getTranscriber(modelId, onProgress) {
  if (transcriberCache.has(modelId)) {
    return transcriberCache.get(modelId)
  }

  const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator
  const instance = await pipeline('automatic-speech-recognition', modelId, {
    dtype: {
      encoder_model: hasWebGpu ? 'fp32' : 'q8',
      decoder_model_merged: 'q8'
    },
    device: hasWebGpu ? 'webgpu' : 'wasm',
    progress_callback: onProgress
  })

  transcriberCache.set(modelId, instance)
  return instance
}

self.addEventListener('message', async (event) => {
  const { id, type, audio, modelId = 'Xenova/whisper-tiny', language = 'portuguese' } = event.data || {}
  if (type !== 'transcribe') return

  try {
    self.postMessage({
      id,
      type: 'status',
      message: `Carregando modelo local (${modelId}) no navegador...`
    })

    const transcriber = await getTranscriber(modelId, (progress) => {
      self.postMessage({
        id,
        type: 'progress',
        progress
      })
    })

    self.postMessage({
      id,
      type: 'status',
      message: 'Transcrevendo áudio localmente (100% privado no dispositivo)...'
    })

    const output = await transcriber(audio, {
      language,
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: true
    })

    self.postMessage({
      id,
      type: 'result',
      output
    })
  } catch (err) {
    self.postMessage({
      id,
      type: 'error',
      message: err?.message || String(err)
    })
  }
})
