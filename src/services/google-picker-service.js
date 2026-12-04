/**
 * Carregador dinâmico e wrapper do Google Picker API para seleção de arquivos
 * pré-existentes no Google Drive mantendo o escopo OAuth não-sensível `drive.file`.
 */
import { normalizePickedGoogleDriveDocs } from './google-docs-utils.js'

const GAPI_SCRIPT_ID = 'fzl-google-gapi-sdk'
const GAPI_SCRIPT_URL = 'https://apis.google.com/js/api.js'
const EDITABLE_PICKER_MIMES = [
  'application/vnd.google-apps.document',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/vnd.oasis.opendocument.text',
  'text/plain',
  'text/markdown',
  'application/rtf'
].join(',')

let pickerLoadPromise = null

function ensureGapiScript(timeoutMs) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Picker disponível apenas no navegador.'))
  }
  if (window.gapi) {
    return Promise.resolve(window.gapi)
  }

  return new Promise((resolve, reject) => {
    const existing = document.getElementById(GAPI_SCRIPT_ID)
    const script = existing || document.createElement('script')
    let settled = false

    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('Tempo limite excedido ao carregar a biblioteca Google API (gapi).'))
    }, timeoutMs)

    const finishOk = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (window.gapi) resolve(window.gapi)
      else reject(new Error('Biblioteca Google API (gapi) não foi inicializada corretamente.'))
    }

    const finishErr = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(new Error('Falha ao carregar o script do Google Picker (verifique bloqueadores ou conexão).'))
    }

    script.addEventListener('load', finishOk, { once: true })
    script.addEventListener('error', finishErr, { once: true })

    if (!existing) {
      script.id = GAPI_SCRIPT_ID
      script.src = GAPI_SCRIPT_URL
      script.async = true
      script.defer = true
      document.head.appendChild(script)
    } else if (window.gapi) {
      finishOk()
    }
  })
}

/**
 * Carrega `window.google.picker` sob demanda, deduplicando carregamentos simultâneos.
 */
export async function loadGooglePickerApi(timeoutMs = 15000) {
  if (typeof window === 'undefined') {
    throw new Error('Google Picker disponível apenas no navegador.')
  }
  if (window.google?.picker) {
    return window.google.picker
  }
  if (pickerLoadPromise) {
    return pickerLoadPromise
  }

  pickerLoadPromise = (async () => {
    const gapi = await ensureGapiScript(timeoutMs)
    return new Promise((resolve, reject) => {
      gapi.load('picker', {
        callback: () => {
          if (window.google?.picker) {
            resolve(window.google.picker)
          } else {
            reject(new Error('Módulo google.picker indisponível após carregamento.'))
          }
        },
        onerror: () => reject(new Error('Não foi possível carregar a Google Picker API.')),
        timeout: timeoutMs,
        ontimeout: () => reject(new Error('Tempo limite excedido ao inicializar a Google Picker API.'))
      })
    })
  })().catch((err) => {
    pickerLoadPromise = null
    throw err
  })

  return pickerLoadPromise
}

function applyOptionalViewConfig(view, { label = '', mode = null } = {}) {
  if (!view) return view
  if (label && typeof view.setLabel === 'function') {
    view.setLabel(label)
  }
  if (mode && typeof view.setMode === 'function') {
    view.setMode(mode)
  }
  return view
}

/**
 * Abre o modal oficial do Google Drive Picker permitindo escolher arquivos pré-existentes
 * (incluindo "Compartilhados comigo" e "Drives compartilhados").
 * Quando o usuário seleciona um arquivo, o Google concede ao app acesso `drive.file` a ele.
 */
export async function openGoogleDrivePicker({
  accessToken,
  apiKey,
  appId = '',
  title = '',
  multiselect = true,
  origin = ''
} = {}) {
  const token = String(accessToken || '').trim()
  const developerKey = String(apiKey || '').trim()
  if (!token) {
    throw new Error('Autorize o acesso ao Google Drive antes de selecionar arquivos.')
  }
  if (!developerKey) {
    throw new Error('Informe a Google API Key para abrir o seletor do Google Drive.')
  }

  const pickerApi = await loadGooglePickerApi()
  const effectiveOrigin = origin || `${window.location.protocol}//${window.location.host}`
  const listMode = pickerApi.DocsViewMode?.LIST || null

  const nativeDocsView = applyOptionalViewConfig(
    new pickerApi.DocsView(pickerApi.ViewId.DOCUMENTS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false),
    { label: 'Meus Google Docs', mode: listMode }
  )

  // Nota do Google Picker: não combinar setOwnedByMe(false) com setIncludeFolders(true),
  // pois a inclusão de pastas pode anular o filtro de arquivos compartilhados comigo.
  const sharedWithMeView = new pickerApi.DocsView(pickerApi.ViewId.DOCS)
    .setSelectFolderEnabled(false)
  if (typeof sharedWithMeView.setOwnedByMe === 'function') {
    sharedWithMeView.setOwnedByMe(false)
  }
  applyOptionalViewConfig(sharedWithMeView, { label: 'Compartilhados comigo', mode: listMode })

  const sharedDrivesView = new pickerApi.DocsView(pickerApi.ViewId.DOCS)
    .setIncludeFolders(true)
    .setSelectFolderEnabled(false)
  if (typeof sharedDrivesView.setEnableDrives === 'function') {
    sharedDrivesView.setEnableDrives(true)
  }
  applyOptionalViewConfig(sharedDrivesView, { label: 'Drives compartilhados', mode: listMode })

  const editableDocsView = applyOptionalViewConfig(
    new pickerApi.DocsView(pickerApi.ViewId.DOCS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false)
      .setMimeTypes(EDITABLE_PICKER_MIMES),
    { label: 'Docs e Textos', mode: listMode }
  )

  const allDocsView = applyOptionalViewConfig(
    new pickerApi.DocsView(pickerApi.ViewId.DOCS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false),
    { label: 'Todos no Drive' }
  )

  return new Promise((resolve, reject) => {
    let settled = false
    try {
      const builder = new pickerApi.PickerBuilder()
        .setOAuthToken(token)
        .setDeveloperKey(developerKey)
        .setOrigin(effectiveOrigin)
        .setLocale('pt-BR')
        .setTitle(title || 'Escolher arquivo(s) do Google Drive para editar')
        .addView(nativeDocsView)
        .addView(sharedWithMeView)
        .addView(sharedDrivesView)
        .addView(editableDocsView)
        .addView(allDocsView)
        .setCallback((data) => {
          if (settled) return
          if (data?.action === pickerApi.Action.PICKED) {
            settled = true
            resolve({
              cancelled: false,
              files: normalizePickedGoogleDriveDocs(data.docs || [])
            })
          } else if (data?.action === pickerApi.Action.CANCEL) {
            settled = true
            resolve({ cancelled: true, files: [] })
          }
        })

      if (appId) {
        builder.setAppId(String(appId))
      }
      if (pickerApi.Feature?.SUPPORT_DRIVES) {
        builder.enableFeature(pickerApi.Feature.SUPPORT_DRIVES)
      }
      if (multiselect !== false && pickerApi.Feature?.MULTISELECT_ENABLED) {
        builder.enableFeature(pickerApi.Feature.MULTISELECT_ENABLED)
      }

      const picker = builder.build()
      picker.setVisible(true)
    } catch (err) {
      if (!settled) {
        settled = true
        reject(err)
      }
    }
  })
}
