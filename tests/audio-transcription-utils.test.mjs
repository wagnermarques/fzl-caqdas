import test from 'node:test'
import assert from 'node:assert/strict'
import {
  WHISPER_MODELS,
  formatTranscriptTimestamp,
  formatWhisperChunksToTranscript,
  buildTranscriptDocTitle,
  buildTranscriptDocumentText,
  resamplePcmTo16kMono
} from '../src/services/audio-transcription-utils.js'

test('formatTranscriptTimestamp formata minutos, segundos e horas corretamente', () => {
  assert.equal(formatTranscriptTimestamp(0), '[00:00]')
  assert.equal(formatTranscriptTimestamp(65), '[01:05]')
  assert.equal(formatTranscriptTimestamp(3661), '[1:01:01]')
})

test('formatWhisperChunksToTranscript converte chunks com timestamps ou texto simples', () => {
  const output = {
    text: ' Olá, tudo bem?  Vamos iniciar a entrevista. ',
    chunks: [
      { timestamp: [0, 3.2], text: ' Olá, tudo bem?' },
      { timestamp: [3.2, 7.5], text: ' Vamos iniciar a entrevista.' }
    ]
  }
  assert.equal(
    formatWhisperChunksToTranscript(output, { includeTimestamps: true }),
    '[00:00] Olá, tudo bem?\n[00:03] Vamos iniciar a entrevista.'
  )
  assert.equal(
    formatWhisperChunksToTranscript(output, { includeTimestamps: false }),
    'Olá, tudo bem? Vamos iniciar a entrevista.'
  )
})

test('buildTranscriptDocTitle e buildTranscriptDocumentText estruturam cabeçalho e corpo para Google Docs', () => {
  assert.equal(
    buildTranscriptDocTitle('audio-entrevista-2026-12-12.webm'),
    'Transcrição — audio-entrevista-2026-12-12'
  )

  const docText = buildTranscriptDocumentText({
    title: 'Transcrição — P01',
    participant: 'P01 (Anonimizado)',
    sourceAudioTitle: 'audio-entrevista.webm',
    modelLabel: WHISPER_MODELS[0].shortLabel,
    transcriptText: '[00:00] Relato do participante.',
    transcribedAt: '2026-12-12T22:00:00.000Z'
  })

  assert.match(docText, /Título: Transcrição — P01/)
  assert.match(docText, /Participante: P01 \(Anonimizado\)/)
  assert.match(docText, /Áudio de origem: audio-entrevista\.webm/)
  assert.match(docText, /\[00:00\] Relato do participante\./)
})

test('resamplePcmTo16kMono converte stereo 48kHz para mono 16kHz corretamente', () => {
  const left = new Float32Array(480).fill(0.5)
  const right = new Float32Array(480).fill(-0.5)
  const monoZero = resamplePcmTo16kMono([left, right], 48000)
  assert.equal(monoZero.length, 160)
  assert.ok(Math.abs(monoZero[0]) < 1e-6)

  const single = new Float32Array(320).fill(0.25)
  const monoSameRate = resamplePcmTo16kMono([single], 16000)
  assert.equal(monoSameRate.length, 320)
  assert.equal(monoSameRate[0], 0.25)
})
