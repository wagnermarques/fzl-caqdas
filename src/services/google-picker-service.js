/**
 * Carregador dinâmico e wrapper do Google Picker API para seleção de arquivos
 * pré-existentes no Google Drive mantendo o escopo OAuth não-sensível `drive.file`.
 */
import { extractPickerCallbackPayload } from './google-docs-utils.js'

const GAPI_SCRIPT_ID = 'fzl-google-gapi-sdk'
const GAPI_SCRIPT_URL = 'https://apis.google.com/js/api.js'
const PICKER_HELPER_ID = 'fzl-google-picker-helper'
const PICKER_DOM_SELECTOR = '.picker-dialog, .picker-dialog-bg, .picker-modal-background'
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
let activePickerSession = null
let pickerSessionSeq = 0

function cleanupPickerDomArtifacts(expectedSessionSeq = pickerSessionSeq) {
  if (typeof document === 'undefined') return
  document.getElementById(PICKER_HELPER_ID)?.remove()
  if (expectedSessionSeq !== pickerSessionSeq) return
  document.querySelectorAll(PICKER_DOM_SELECTOR).forEach((el) => el.remove())
}

function teardownPicker(picker, sessionSeq) {
  try {
    picker?.setVisible?.(false)
  } catch {
    // Ignore Picker visibility errors during teardown
  }
  try {
    picker?.dispose?.()
  } catch {
    // Ignore Picker dispose errors
  }
  cleanupPickerDomArtifacts(sessionSeq)
  if (typeof setTimeout === 'function') {
    setTimeout(() => cleanupPickerDomArtifacts(sessionSeq), 0)
  }
}

function createHelperButton(text, { primary = false, subtle = false, onClick } = {}) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.textContent = text
  Object.assign(btn.style, {
    font: 'inherit',
    fontSize: '12px',
    fontWeight: '600',
    padding: '5px 10px',
    borderRadius: '8px',
    cursor: 'pointer',
    border: primary ? '1px solid #006a6a' : '1px solid #cbd5e1',
    background: primary ? '#006a6a' : subtle ? '#f8fafc' : '#ffffff',
    color: primary ? '#ffffff' : '#0f172a'
  })
  if (onClick) {
    btn.addEventListener('click', onClick)
  }
  return btn
}

function mountPickerHelperBar({ onClose, onRecoverDrive, onPasteUrl } = {}) {
  if (typeof document === 'undefined' || !document.body) {
    return { element: null, expandHelp: () => {}, remove: () => {} }
  }
  document.getElementById(PICKER_HELPER_ID)?.remove()

  const root = document.createElement('div')
  root.id = PICKER_HELPER_ID
  root.setAttribute('role', 'region')
  root.setAttribute('aria-label', 'Ajuda do seletor Google Drive')
  Object.assign(root.style, {
    position: 'fixed',
    top: '10px',
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: '2147483647',
    maxWidth: 'min(760px, calc(100vw - 24px))',
    background: '#ffffff',
    border: '1px solid #99d5d0',
    borderRadius: '12px',
    boxShadow: '0 10px 28px rgba(15, 23, 42, 0.22)',
    padding: '8px 12px',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    color: '#0f172a',
    fontSize: '13px',
    boxSizing: 'border-box'
  })

  const topRow = document.createElement('div')
  Object.assign(topRow.style, {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
    flexWrap: 'wrap'
  })

  const label = document.createElement('span')
  label.textContent = 'Seletor Google Drive'
  Object.assign(label.style, {
    fontWeight: '700',
    color: '#006a6a'
  })

  const topActions = document.createElement('div')
  Object.assign(topActions.style, {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap'
  })

  const drawer = document.createElement('div')
  drawer.style.display = 'none'
  Object.assign(drawer.style, {
    marginTop: '8px',
    paddingTop: '8px',
    borderTop: '1px solid #e2e8f0',
    fontSize: '12.5px',
    lineHeight: '1.45',
    color: '#334155'
  })

  const helpMsg = document.createElement('p')
  helpMsg.textContent =
    'Se o Google Picker pedir "Fazer login" ou o botão "Selecionar" não responder na janela aberta, cookies de terceiros estão bloqueados (no Brave, clique no ícone do leão laranja no canto superior direito e desative os Escudos para este site; no Chrome/Safari, permita cookies de terceiros).'
  Object.assign(helpMsg.style, {
    margin: '0 0 8px 0'
  })

  const drawerActions = document.createElement('div')
  Object.assign(drawerActions.style, {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap'
  })

  const recoverBtn = createHelperButton('Verificar arquivo selecionado no Drive', {
    primary: true,
    onClick: () => onRecoverDrive?.()
  })
  const pasteBtn = createHelperButton('Colar link do Google Docs', {
    onClick: () => onPasteUrl?.()
  })
  const drawerCloseBtn = createHelperButton('Fechar seletor', {
    subtle: true,
    onClick: () => onClose?.()
  })
  drawerActions.append(recoverBtn, pasteBtn, drawerCloseBtn)
  drawer.append(helpMsg, drawerActions)

  const expandHelp = () => {
    drawer.style.display = 'block'
    toggleHelpBtn.textContent = 'Ocultar ajuda'
  }

  const toggleHelpBtn = createHelperButton('Pediu "Fazer login" ou não seleciona?', {
    subtle: true,
    onClick: () => {
      if (drawer.style.display === 'none') {
        expandHelp()
      } else {
        drawer.style.display = 'none'
        toggleHelpBtn.textContent = 'Pediu "Fazer login" ou não seleciona?'
      }
    }
  })

  const closeBtn = createHelperButton('✕ Fechar seletor', {
    onClick: () => onClose?.()
  })

  topActions.append(toggleHelpBtn, closeBtn)
  topRow.append(label, topActions)
  root.append(topRow, drawer)
  document.body.appendChild(root)

  return {
    element: root,
    expandHelp,
    remove: () => root.remove()
  }
}

/**
 * Fecha imediatamente qualquer janela ativa do Google Picker aberta pelo app.
 */
export function closeActiveGoogleDrivePicker() {
  if (activePickerSession) {
    activePickerSession.close()
  } else {
    cleanupPickerDomArtifacts(pickerSessionSeq)
  }
}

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
  closeActiveGoogleDrivePicker()
  const sessionSeq = ++pickerSessionSeq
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
    let picker = null
    let lostFocusWhileOpen = false
    let helperBar = null

    const onWindowBlur = () => {
      if (!settled) lostFocusWhileOpen = true
    }

    const onWindowFocus = () => {
      if (!settled && lostFocusWhileOpen) {
        helperBar?.expandHelp?.()
      }
    }

    const onKeyDown = (e) => {
      if (!settled && e.key === 'Escape') {
        e.preventDefault?.()
        finish({ cancelled: true, files: [] })
      }
    }

    const cleanupSession = () => {
      window.removeEventListener('blur', onWindowBlur)
      window.removeEventListener('focus', onWindowFocus)
      window.removeEventListener('keydown', onKeyDown, true)
      if (activePickerSession === currentSession) {
        activePickerSession = null
      }
      helperBar?.remove?.()
      teardownPicker(picker, sessionSeq)
    }

    const finish = (result) => {
      if (settled) return
      settled = true
      cleanupSession()
      resolve(result)
    }

    const currentSession = {
      close: () => finish({ cancelled: true, files: [] })
    }
    activePickerSession = currentSession

    window.addEventListener('blur', onWindowBlur)
    window.addEventListener('focus', onWindowFocus)
    window.addEventListener('keydown', onKeyDown, true)

    helperBar = mountPickerHelperBar({
      onClose: () => finish({ cancelled: true, files: [] }),
      onRecoverDrive: () => finish({ cancelled: false, recoverViaDriveList: true, files: [] }),
      onPasteUrl: () => finish({ cancelled: true, openUrlFallback: true, files: [] })
    })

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
          const payload = extractPickerCallbackPayload(data, pickerApi)
          if (payload.type === 'picked') {
            finish({
              cancelled: false,
              files: payload.files
            })
          } else if (payload.type === 'cancel') {
            finish({ cancelled: true, files: [] })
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

      picker = builder.build()
      picker.setVisible(true)
    } catch (err) {
      if (!settled) {
        settled = true
        cleanupSession()
        reject(err)
      }
    }
  })
}
