/**
 * @license
 * FZL CAQDAS — Controladores Reativos Especializados para Pesquisa Qualitativa
 *
 * Estende e especializa os controllers headless do ecossistema FZL:
 * - FzlPersonalCloudDocsController -> CaqdasPersonalCloudDocsController (envio direto e sincronização com Google Docs / OneDrive)
 * - FzlDocxReaderController -> CaqdasDocxCodingController (decomposição em Unidades de Registro de Bardin)
 * - FzlBookmarksController -> CaqdasBookmarksController (favoritos e destaque de documentos do corpus)
 */

import { authService } from 'fzl-fund-appshell--lit'
import {
  FzlPersonalCloudDocsController,
  FzlDocxReaderController,
  FzlBookmarksController,
  FzlSocialAuthController
} from '@fzl/webcomponents-lit/controllers'
import { researchStorage } from '../services/storage-service.js'
import { userData } from '../services/user-data-service.js'
import { extractGoogleCloudProjectNumber, isPlausibleGoogleAccessToken } from '../services/google-docs-utils.js'
import { hydrateLegislationDocument } from '../services/legislation-service.js'
import { openGoogleDrivePicker } from '../services/google-picker-service.js'

const DRIVE_SESSION_TOKEN_KEY = 'fzl-caqdas:drive-session-token'
// Uma única busca/criação da pasta inicial por provedor por vez, compartilhada entre
// todas as instâncias do controller. Evita pastas duplicadas quando vários uploads
// começam em paralelo antes de o ID da pasta estar salvo.
const homeFolderInflight = new Map()

export function clearCachedCloudTokens() {
  try {
    sessionStorage.removeItem(DRIVE_SESSION_TOKEN_KEY)
  } catch {
    // Ignore storage unavailability
  }
  try {
    localStorage.removeItem(DRIVE_SESSION_TOKEN_KEY)
  } catch {
    // Ignore storage unavailability
  }
}

/**
 * Controller especializado para envio e sincronização de documentos do Corpus
 * com a nuvem pessoal do pesquisador (Google Docs / Google Drive e OneDrive).
 */
export class CaqdasPersonalCloudDocsController extends FzlPersonalCloudDocsController {
  constructor(host, options = {}) {
    const cloudCfg = researchStorage.getCloudSyncConfig()
    const socialCfg = authService.getSocialAuthConfig?.() || {}
    super(host, {
      convertToGoogleDocs: false,
      googleDriveFolderId: cloudCfg.googleDriveFolderId || undefined,
      oneDriveFolderId: cloudCfg.oneDriveFolderId || undefined,
      authConfig: {
        googleClientId: cloudCfg.googleClientId || socialCfg.googleClientId || undefined,
        microsoftClientId: cloudCfg.microsoftClientId || socialCfg.microsoftClientId || undefined,
        microsoftTenantId: cloudCfg.microsoftTenantId || socialCfg.microsoftTenantId || 'common',
        requestDriveScope: true
      },
      ...options
    })
    this._runtimeCloudTokens = new Map()
    this._driveScopeProbe = new Map()
    this._preloadGoogleGsi()
  }

  _preloadGoogleGsi() {
    if (typeof document === 'undefined') return
    const cfg = researchStorage.getCloudSyncConfig()
    const socialCfg = authService.getSocialAuthConfig?.() || {}
    if (!(cfg.googleClientId || socialCfg.googleClientId)) return
    if (document.getElementById('fzl-google-gsi-sdk')) return
    const script = document.createElement('script')
    script.id = 'fzl-google-gsi-sdk'
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    document.head.appendChild(script)
  }

  get currentUser() {
    return super.currentUser || authService.getCurrentUser?.() || null
  }

  get isAuthenticated() {
    return Boolean(this.currentUser)
  }

  _getSessionCachedToken(provider, email = '') {
    const cacheKey = `${provider}:${email || ''}`
    const mem = this._runtimeCloudTokens.get(cacheKey)
    if (mem && mem.expiresAt > Date.now() + 60_000) {
      return mem.token
    }
    for (const store of [typeof sessionStorage !== 'undefined' ? sessionStorage : null, typeof localStorage !== 'undefined' ? localStorage : null]) {
      if (!store) continue
      try {
        const raw = store.getItem(DRIVE_SESSION_TOKEN_KEY)
        if (!raw) continue
        const parsed = JSON.parse(raw)
        if (
          parsed &&
          parsed.key === cacheKey &&
          parsed.token &&
          Number(parsed.expiresAt || 0) > Date.now() + 60_000
        ) {
          this._runtimeCloudTokens.set(cacheKey, parsed)
          return parsed.token
        }
      } catch {
        // Ignore parse errors
      }
    }
    return ''
  }

  _saveSessionCachedToken(provider, email = '', token = '', expiresInSec = 3500) {
    if (!token) return
    const cacheKey = `${provider}:${email || ''}`
    const ttlMs = Math.max(120, Number(expiresInSec) || 3500) * 1000
    const entry = {
      key: cacheKey,
      token,
      expiresAt: Date.now() + ttlMs
    }
    this._runtimeCloudTokens.set(cacheKey, entry)
    try {
      sessionStorage.setItem(DRIVE_SESSION_TOKEN_KEY, JSON.stringify(entry))
    } catch {
      // Ignore storage quota errors
    }
    try {
      localStorage.setItem(DRIVE_SESSION_TOKEN_KEY, JSON.stringify(entry))
    } catch {
      // Ignore storage quota errors
    }
  }

  _invalidateCloudTokens(provider = null, email = '') {
    if (!provider) {
      this._runtimeCloudTokens.clear()
      this._driveScopeProbe.clear()
      clearCachedCloudTokens()
    } else {
      const prefix = `${provider}:`
      for (const k of Array.from(this._runtimeCloudTokens.keys())) {
        if (k.startsWith(prefix)) this._runtimeCloudTokens.delete(k)
      }
      this._driveScopeProbe.clear()
      try {
        const raw = sessionStorage.getItem(DRIVE_SESSION_TOKEN_KEY)
        const parsed = raw ? JSON.parse(raw) : null
        if (parsed?.key === `${provider}:${email || ''}` || parsed?.key?.startsWith(prefix)) {
          clearCachedCloudTokens()
        }
      } catch {
        clearCachedCloudTokens()
      }
    }
    if (!this.authController.currentUser && this.authController.accessToken) {
      this.authController.logout()
    }
  }

  async _inspectGoogleToken(token) {
    if (!isPlausibleGoogleAccessToken(token)) {
      return { valid: false, hasDriveScope: false, expiresIn: 0 }
    }
    try {
      const res = await fetch(
        `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(token)}`
      )
      if (!res.ok) {
        return { valid: false, hasDriveScope: false, expiresIn: 0 }
      }
      const data = await res.json()
      const scopeStr = String(data?.scope || '')
      const hasDriveScope = scopeStr
        .split(/\s+/)
        .some((s) => s === 'https://www.googleapis.com/auth/drive' || s.startsWith('https://www.googleapis.com/auth/drive.'))
      return {
        valid: true,
        hasDriveScope,
        expiresIn: Number(data?.expires_in || 3500)
      }
    } catch {
      return { valid: true, hasDriveScope: null, expiresIn: 3500 }
    }
  }

  _parseGoogleApiError(status, rawText = '') {
    let parsed = null
    const text = String(rawText || '')
    try {
      parsed = JSON.parse(text)
    } catch {
      const braceIdx = text.indexOf('{')
      if (braceIdx !== -1) {
        try {
          parsed = JSON.parse(text.slice(braceIdx))
        } catch {
          parsed = null
        }
      }
    }

    const errObj = parsed?.error || {}
    const reasons = [
      ...(Array.isArray(errObj.errors) ? errObj.errors.map((e) => e?.reason) : []),
      ...(Array.isArray(errObj.details) ? errObj.details.map((d) => d?.reason) : []),
      errObj.status
    ]
      .filter(Boolean)
      .map((r) => String(r))

    const apiMessage = String(errObj.message || text || '')
    const code = Number(errObj.code || status || 0)

    let activationUrl = ''
    if (Array.isArray(errObj.details)) {
      for (const detail of errObj.details) {
        if (detail?.metadata?.activationUrl) {
          activationUrl = String(detail.metadata.activationUrl)
          break
        }
        if (Array.isArray(detail?.links) && detail.links[0]?.url) {
          activationUrl = String(detail.links[0].url)
          break
        }
      }
    }

    const isInsufficientScope =
      code === 401 ||
      reasons.some((r) => r === 'insufficientPermissions' || r === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' || r === 'authError') ||
      /insufficient.*(permission|scope)|ACCESS_TOKEN_SCOPE_INSUFFICIENT|Invalid Credentials/i.test(apiMessage)

    const isApiDisabled =
      reasons.some((r) => r === 'accessNotConfigured' || r === 'SERVICE_DISABLED') ||
      /has not been used in project|Drive API.*disabled|Enable it by visiting/i.test(apiMessage)

    return {
      status: code,
      reasons,
      message: apiMessage,
      activationUrl,
      isInsufficientScope,
      isApiDisabled
    }
  }

  _createDriveApiError(errInfo, provider = 'google-drive') {
    const err = new Error(this._formatCloudError(provider, errInfo, errInfo?.message))
    err.isDriveScopeError = Boolean(errInfo?.isInsufficientScope)
    err.isApiDisabled = Boolean(errInfo?.isApiDisabled)
    err.status = errInfo?.status || 403
    return err
  }

  _formatCloudError(provider, errInfo, fallbackText = '') {
    if (provider === 'google-drive') {
      if (errInfo?.isApiDisabled) {
        return 'A Google Drive API não está ativada no projeto Google Cloud deste Client ID (erro 403 accessNotConfigured). Ative a "Google Drive API" no Google Cloud Console ou informe outro Client ID / token OAuth em Configurações > Persistência & Sincronização.'
      }
      if (errInfo?.isInsufficientScope) {
        return 'Sua sessão Google atual não possui permissão de escrita no Google Drive (escopo drive.file). Autorize o acesso ao Google Drive no popup de permissão ou reconecte sua conta.'
      }
    }
    const cleanMsg = errInfo?.message || fallbackText || 'Erro desconhecido na nuvem.'
    return cleanMsg
  }

  /**
   * Garante que a configuração de Client IDs do authController interno acompanhe
   * dinamicamente o AppShell (appshell.config.js) e a configuração local.
   */
  _syncInternalAuthConfig() {
    const cloudCfg = researchStorage.getCloudSyncConfig()
    const socialCfg = authService.getSocialAuthConfig?.() || {}
    this.authController.configure(
      {
        googleClientId: cloudCfg.googleClientId || socialCfg.googleClientId || '',
        microsoftClientId: cloudCfg.microsoftClientId || socialCfg.microsoftClientId || '',
        microsoftTenantId: cloudCfg.microsoftTenantId || socialCfg.microsoftTenantId || 'common',
        requestDriveScope: true
      },
      false
    )
    return cloudCfg
  }

  async probeSessionDriveScope() {
    const cloudCfg = researchStorage.getCloudSyncConfig()
    const appUser = authService.getCurrentUser?.()
    const email = appUser?.email || ''

    const cached = this._getSessionCachedToken('google-drive', email)
    if (cached) return { status: 'ready', hasDriveScope: true }

    if (cloudCfg.googleAuthToken && isPlausibleGoogleAccessToken(cloudCfg.googleAuthToken)) {
      const manualToken = cloudCfg.googleAuthToken
      if (this._driveScopeProbe.has(manualToken)) {
        const ok = this._driveScopeProbe.get(manualToken)
        return { status: ok ? 'manual-token' : 'needs-drive-scope', hasDriveScope: ok }
      }
      const info = await this._inspectGoogleToken(manualToken)
      const ok = Boolean(info.valid && info.hasDriveScope === true)
      this._driveScopeProbe.set(manualToken, ok)
      return { status: ok ? 'manual-token' : 'needs-drive-scope', hasDriveScope: ok }
    }

    if (!appUser) return { status: 'not-signed-in', hasDriveScope: false }
    if (appUser.provider !== 'google') return { status: 'non-google', hasDriveScope: false }

    const candidate = appUser.socialAccessToken || ''
    if (!candidate) {
      this._driveScopeProbe.set(email, false)
      return { status: 'needs-drive-scope', hasDriveScope: false }
    }
    if (this._driveScopeProbe.has(candidate)) {
      const ok = this._driveScopeProbe.get(candidate)
      return { status: ok ? 'ready' : 'needs-drive-scope', hasDriveScope: ok }
    }

    const info = await this._inspectGoogleToken(candidate)
    const ok = Boolean(info.valid && info.hasDriveScope === true)
    this._driveScopeProbe.set(candidate, ok)
    if (ok) {
      this._saveSessionCachedToken('google-drive', email, candidate, info.expiresIn)
      return { status: 'ready', hasDriveScope: true }
    }
    return { status: 'needs-drive-scope', hasDriveScope: false }
  }

  /**
   * Solicita autorização explícita de Google Drive (drive.file) diretamente a partir do gesto de clique.
   */
  async authorizeGoogleDrive() {
    this._syncInternalAuthConfig()
    const token = await this.resolveCloudAccessToken('google-drive', { forceRefresh: true })
    if (!token) {
      throw new Error('Não foi possível obter autorização OAuth2 para o Google Drive.')
    }
    if (researchStorage.getCloudSyncConfig().googleAuthToken) {
      researchStorage.saveCloudSyncConfig({ googleAuthToken: '' })
    }
    return token
  }

  /**
   * Executa diagnóstico completo da conexão com Google Drive / Docs (login, escopo e API no GCP).
   */
  async diagnoseGoogleDriveConnection() {
    const cloudCfg = this._syncInternalAuthConfig()
    const appUser = authService.getCurrentUser?.()
    const email = appUser?.email || ''
    const manualToken = isPlausibleGoogleAccessToken(cloudCfg.googleAuthToken) ? cloudCfg.googleAuthToken : ''
    const sessionToken = this._getSessionCachedToken('google-drive', email)

    if (!manualToken && !sessionToken && !appUser) {
      return {
        step: 'no-auth',
        hasDriveScope: false,
        message: 'Nenhum usuário conectado. Faça login com Google para testar a integração com Google Docs.'
      }
    }

    const candidateToken =
      sessionToken ||
      manualToken ||
      (appUser?.provider === 'google' ? appUser.socialAccessToken || '' : '')

    if (!candidateToken) {
      return {
        step: 'missing-scope',
        email,
        hasDriveScope: false,
        message: 'Sessão sem Access Token do Google Drive. Clique em "Autorizar Google Drive" para conceder permissão.'
      }
    }

    const tokenInfo = await this._inspectGoogleToken(candidateToken)
    if (!tokenInfo.valid || tokenInfo.hasDriveScope === false) {
      this._driveScopeProbe.set(candidateToken, false)
      return {
        step: 'missing-scope',
        email,
        hasDriveScope: false,
        message: 'O token atual não possui o escopo drive.file (ou expirou). Clique em "Autorizar Google Drive".'
      }
    }

    try {
      const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)', {
        headers: { Authorization: `Bearer ${candidateToken}` }
      })
      if (res.ok) {
        const data = await res.json()
        this._saveSessionCachedToken('google-drive', email, candidateToken, tokenInfo.expiresIn)
        return {
          step: 'ok',
          email: data?.user?.emailAddress || email,
          driveUser: data?.user?.displayName || appUser?.name || '',
          hasDriveScope: true,
          message: `Google Drive API e permissão Google Docs ativas para ${data?.user?.emailAddress || email}.`
        }
      }

      const rawErr = await res.text()
      const errInfo = this._parseGoogleApiError(res.status, rawErr)
      if (errInfo.isApiDisabled) {
        return {
          step: 'api-disabled',
          email,
          hasDriveScope: true,
          activationUrl: errInfo.activationUrl || 'https://console.cloud.google.com/apis/library/drive.googleapis.com',
          message: this._formatCloudError('google-drive', errInfo, rawErr)
        }
      }
      if (errInfo.isInsufficientScope) {
        this._driveScopeProbe.set(candidateToken, false)
        return {
          step: 'missing-scope',
          email,
          hasDriveScope: false,
          message: this._formatCloudError('google-drive', errInfo, rawErr)
        }
      }
      return {
        step: 'error',
        email,
        hasDriveScope: Boolean(tokenInfo.hasDriveScope),
        message: errInfo.message || `Erro HTTP ${res.status} ao consultar Google Drive API.`
      }
    } catch (err) {
      return {
        step: 'error',
        email,
        hasDriveScope: Boolean(tokenInfo.hasDriveScope),
        message: `Falha de rede ao consultar Google Drive API: ${err?.message || err}`
      }
    }
  }

  /**
   * Resolve um token OAuth2 válido com escopo de escrita em nuvem (Google Drive / OneDrive),
   * preservando o gesto do usuário quando um token de login antigo não possui escopo `drive.file`.
   */
  async resolveCloudAccessToken(provider, { forceRefresh = false } = {}) {
    const cloudCfg = this._syncInternalAuthConfig()
    const appUser = authService.getCurrentUser?.()
    const userEmail = appUser?.email || ''

    if (provider === 'google-drive' || provider === 'google') {
      const manualToken = isPlausibleGoogleAccessToken(cloudCfg.googleAuthToken) ? cloudCfg.googleAuthToken : ''
      if (forceRefresh) {
        this._invalidateCloudTokens('google-drive', userEmail)
      } else {
        const cached = this._getSessionCachedToken('google-drive', userEmail)
        if (cached) return cached
        if (manualToken) return manualToken

        if (appUser?.provider === 'google') {
          const candidate = appUser.socialAccessToken || ''
          const probedResult = candidate ? this._driveScopeProbe.get(candidate) : undefined
          if (candidate && probedResult === true) {
            return candidate
          }
          if (candidate && probedResult === undefined) {
            const info = await this._inspectGoogleToken(candidate)
            const hasScope = Boolean(info.valid && info.hasDriveScope !== false)
            this._driveScopeProbe.set(candidate, hasScope)
            if (hasScope) {
              this._saveSessionCachedToken('google-drive', userEmail, candidate, info.expiresIn)
              return candidate
            }
          }
        }
      }

      if (this.authController.accessToken) {
        this._invalidateCloudTokens('google-drive', userEmail)
      }
      const freshToken = (await this.authController.requestCloudAccessToken('google')) || ''
      if (freshToken) {
        const info = await this._inspectGoogleToken(freshToken)
        if (!info.valid || info.hasDriveScope === false) {
          throw new Error(
            'A permissão de acesso ao Google Drive (escopo drive.file) não foi concedida na tela de consentimento do Google.'
          )
        }
        this._driveScopeProbe.set(freshToken, true)
        this._saveSessionCachedToken('google-drive', userEmail, freshToken, info.expiresIn)
      }
      return freshToken
    }

    const storedAppToken = typeof authService.getAccessToken === 'function' ? await authService.getAccessToken() : ''
    const isJwtCredential = typeof storedAppToken === 'string' && storedAppToken.split('.').length === 3

    if (provider === 'onedrive' || provider === 'microsoft') {
      if (cloudCfg.oneDriveAuthToken && !forceRefresh) return cloudCfg.oneDriveAuthToken
      if (forceRefresh) {
        this._invalidateCloudTokens('onedrive', userEmail)
      } else {
        const cached = this._getSessionCachedToken('onedrive', userEmail)
        if (cached) return cached
        if (appUser?.provider === 'microsoft') {
          const candidate = appUser.socialAccessToken || (storedAppToken && !isJwtCredential ? storedAppToken : '')
          if (candidate) {
            this._saveSessionCachedToken('onedrive', userEmail, candidate, 3500)
            return candidate
          }
        }
      }
      const freshToken = (await this.authController.requestCloudAccessToken('microsoft')) || ''
      if (freshToken) {
        this._saveSessionCachedToken('onedrive', userEmail, freshToken, 3500)
      }
      return freshToken
    }

    return ''
  }

  /**
   * Localiza ou cria automaticamente a pasta inicial configurada (padrão APP-CAQDAS-HOME-DIR)
   * no Google Drive ou no OneDrive e salva seu ID real nas configurações locais.
   */
  async ensureCloudHomeFolderId(provider, token) {
    const cfg = researchStorage.getCloudSyncConfig()
    const cached = provider === 'onedrive' ? cfg.oneDriveFolderId : provider === 'google-drive' ? cfg.googleDriveFolderId : ''
    if (cached || !token) return cached || ''
    const key = `${provider}:${researchStorage.getHomeDirName()}`
    if (!homeFolderInflight.has(key)) {
      const pending = this._resolveCloudHomeFolderId(provider, token).finally(() => homeFolderInflight.delete(key))
      homeFolderInflight.set(key, pending)
    }
    return homeFolderInflight.get(key)
  }

  async _resolveCloudHomeFolderId(provider, token) {
    const cloudCfg = researchStorage.getCloudSyncConfig()
    const homeDirName = researchStorage.getHomeDirName()

    if (provider === 'google-drive') {
      if (cloudCfg.googleDriveFolderId) return cloudCfg.googleDriveFolderId
      if (!token) return ''

      const escapedName = homeDirName.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
      const query = encodeURIComponent(
        `name='${escapedName}' and mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false`
      )
      // Com o escopo drive.file só aparecem pastas criadas por este cliente OAuth.
      // Se houver mais de uma, usa sempre a mais antiga para todos os dispositivos convergirem.
      const searchRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,createdTime)&orderBy=createdTime&pageSize=10`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )

      if (searchRes.ok) {
        const searchData = await searchRes.json()
        const candidates = (searchData?.files || []).map((f) => f.id)
        let foundId = candidates[0]
        if (candidates.length > 1) {
          console.warn(`[CAQDAS] ${candidates.length} pastas "${homeDirName}" visíveis no Google Drive; usando a mais antiga que contém arquivos.`)
          for (const id of candidates) {
            const q = encodeURIComponent(`'${id}' in parents and trashed=false`)
            const childRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&pageSize=1`, {
              headers: { Authorization: `Bearer ${token}` }
            })
            if (childRes.ok && ((await childRes.json())?.files || []).length > 0) {
              foundId = id
              break
            }
          }
        }
        if (foundId) {
          researchStorage.saveCloudSyncConfig({ googleDriveFolderId: foundId })
          return foundId
        }
      } else {
        const errText = await searchRes.text()
        const errInfo = this._parseGoogleApiError(searchRes.status, errText)
        if (searchRes.status === 401 || searchRes.status === 403) {
          throw this._createDriveApiError(errInfo, 'google-drive')
        }
        console.warn('[CAQDAS] Consulta à pasta no Google Drive retornou erro:', searchRes.status, errText)
        return ''
      }

      const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: homeDirName,
          mimeType: 'application/vnd.google-apps.folder'
        })
      })
      if (createRes.ok) {
        const created = await createRes.json()
        if (created?.id) {
          researchStorage.saveCloudSyncConfig({ googleDriveFolderId: created.id })
          return created.id
        }
      } else {
        const errText = await createRes.text()
        const errInfo = this._parseGoogleApiError(createRes.status, errText)
        if (createRes.status === 401 || createRes.status === 403) {
          throw this._createDriveApiError(errInfo, 'google-drive')
        }
        console.warn('[CAQDAS] Criação da pasta no Google Drive falhou:', createRes.status, errText)
      }
      return ''
    }

    if (provider === 'onedrive') {
      if (cloudCfg.oneDriveFolderId) return cloudCfg.oneDriveFolderId
      if (!token) return ''

      const encodedDir = encodeURIComponent(homeDirName)
      const lookupRes = await fetch(`https://graph.microsoft.com/v1.0/me/drive/root:/${encodedDir}?$select=id,name`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      if (lookupRes.ok) {
        const existing = await lookupRes.json()
        if (existing?.id) {
          researchStorage.saveCloudSyncConfig({ oneDriveFolderId: existing.id })
          return existing.id
        }
      } else if (lookupRes.status === 404) {
        const createRes = await fetch('https://graph.microsoft.com/v1.0/me/drive/root/children', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            name: homeDirName,
            folder: {},
            '@microsoft.graph.conflictBehavior': 'rename'
          })
        })
        if (createRes.ok) {
          const created = await createRes.json()
          if (created?.id) {
            researchStorage.saveCloudSyncConfig({ oneDriveFolderId: created.id })
            return created.id
          }
        } else if (createRes.status === 401 || createRes.status === 403) {
          const err = new Error('Permissão insuficiente ou expirada para criar pasta no Microsoft OneDrive.')
          err.isDriveScopeError = true
          throw err
        }
      } else if (lookupRes.status === 401 || lookupRes.status === 403) {
        const err = new Error('Permissão insuficiente ou expirada para acessar o Microsoft OneDrive.')
        err.isDriveScopeError = true
        throw err
      }
      return ''
    }

    return ''
  }

  /**
   * Aplica automaticamente a configuração ativa de persistência (GDrive, OneDrive, Local ou REST)
   * e a pasta padrão inicial (APP-CAQDAS-HOME-DIR) nos 5 web components do fluxo.
   */
  configurePersistenceComponents({
    fileManager,
    documentPicker,
    cameraCapture,
    chapterViewGroup,
    chapterViews = []
  } = {}) {
    const cloudCfg = this._syncInternalAuthConfig()
    const homeDirName = researchStorage.getHomeDirName()
    const user = this.currentUser
    const isAuthenticated = researchStorage.isCloudAuthenticated(user)
    if (!isAuthenticated) {
      this._invalidateCloudTokens(null, '')
    }
    const rawProvider = isAuthenticated ? (cloudCfg.provider || 'local') : 'local'
    const effectiveProvider = rawProvider === 'local' ? 'rest' : rawProvider
    const allowCloudUpload = isAuthenticated && (rawProvider === 'google-drive' || rawProvider === 'onedrive')

    const googleTokenProvider = allowCloudUpload
      ? async () => {
          let token = await this.resolveCloudAccessToken('google-drive')
          if (token && !researchStorage.getCloudSyncConfig().googleDriveFolderId) {
            try {
              const folderId = await this.ensureCloudHomeFolderId('google-drive', token)
              if (folderId) {
                if (fileManager) fileManager.googleDriveFolderId = folderId
                if (documentPicker) documentPicker.googleDriveFolderId = folderId
              }
            } catch (err) {
              if (err?.isDriveScopeError && !researchStorage.getCloudSyncConfig().googleAuthToken) {
                token = await this.resolveCloudAccessToken('google-drive', { forceRefresh: true })
                if (token) {
                  const folderId = await this.ensureCloudHomeFolderId('google-drive', token)
                  if (folderId) {
                    if (fileManager) fileManager.googleDriveFolderId = folderId
                    if (documentPicker) documentPicker.googleDriveFolderId = folderId
                  }
                }
              } else {
                throw err
              }
            }
          }
          return token
        }
      : undefined

    const oneDriveTokenProvider = allowCloudUpload
      ? async () => {
          const token = await this.resolveCloudAccessToken('onedrive')
          if (token && !researchStorage.getCloudSyncConfig().oneDriveFolderId) {
            const folderId = await this.ensureCloudHomeFolderId('onedrive', token)
            if (folderId) {
              if (fileManager) fileManager.oneDriveFolderId = folderId
              if (documentPicker) documentPicker.oneDriveFolderId = folderId
            }
          }
          return token
        }
      : undefined

    for (const el of [fileManager, documentPicker]) {
      if (!el) continue
      if (typeof el.bindSocialAuth === 'function' && allowCloudUpload && cloudCfg.autoConfigureByAuthProvider !== false) {
        el.bindSocialAuth(this.authController, {
          convertToGoogleDocs: false,
          googleDriveFolderId: cloudCfg.googleDriveFolderId || undefined,
          oneDriveFolderId: cloudCfg.oneDriveFolderId || undefined
        })
      } else {
        el.uploadController?.unbindSocialAuth?.()
      }

      el.storageProvider = effectiveProvider
      el.googleDriveFolderId = allowCloudUpload ? (cloudCfg.googleDriveFolderId || '') : ''
      el.oneDriveFolderId = allowCloudUpload ? (cloudCfg.oneDriveFolderId || '') : ''
      el.googleDriveConvertToDocs = false
      el.googleAuthToken = allowCloudUpload ? (cloudCfg.googleAuthToken || '') : ''
      el.oneDriveAuthToken = allowCloudUpload ? (cloudCfg.oneDriveAuthToken || '') : ''
      el.googleTokenProvider = googleTokenProvider
      el.oneDriveTokenProvider = oneDriveTokenProvider
      if (el.dataset) {
        el.dataset.storageProvider = rawProvider
        el.dataset.homeDir = homeDirName
        el.dataset.cloudAuthenticated = String(isAuthenticated)
      }
    }

    if (fileManager) {
      if (!fileManager.currentFolder || fileManager.currentFolder === '/') {
        fileManager.currentFolder = `/${homeDirName}`
      }
      fileManager.uploadHandler = allowCloudUpload
        ? async (managedFile) => {
            const rawFile = await this._resolveUploadFilePayload(managedFile)
            const result = await this.uploadToPersonalCloud(rawFile, {
              convertToGoogleDocs: false,
              folderId: rawProvider === 'onedrive' ? cloudCfg.oneDriveFolderId : cloudCfg.googleDriveFolderId,
              context: { docId: managedFile.id, folder: managedFile.folder }
            })
            if (!result.success) {
              throw new Error(result.error || 'Falha ao sincronizar arquivo na nuvem.')
            }
            researchStorage.updateDocument(managedFile.id, {
              status: 'synced',
              storageProvider: result.provider,
              externalViewerUrl: result.externalViewerUrl,
              externalViewerLabel: result.externalViewerLabel,
              googleDriveFileId: result.fileId,
              syncedAt: Date.now()
            })
            return result
          }
        : async () => {
            const msg = !isAuthenticated
              ? 'Você não está conectado. Faça login com Google ou Microsoft para enviar arquivos à nuvem.'
              : 'O destino está em Armazenamento Local. Selecione Google Drive ou OneDrive para sincronizar na nuvem.'
            throw new Error(msg)
          }
    }

    for (const el of [cameraCapture, chapterViewGroup, ...(chapterViews || [])]) {
      if (!el?.dataset) continue
      el.dataset.storageProvider = rawProvider
      el.dataset.homeDir = homeDirName
      el.dataset.cloudAuthenticated = String(isAuthenticated)
    }
  }

  /**
   * Resolve o objeto File real (priorizando o arquivo binário salvo no IndexedDB/memória)
   * antes de recorrer a conteúdo textual, evitando o envio de stubs só com o nome do arquivo.
   */
  async _resolveUploadFilePayload(item) {
    if (!item) {
      throw new Error('Documento inválido para upload.')
    }
    if (item.file instanceof File || (item.file && typeof item.file.arrayBuffer === 'function')) {
      return item.file
    }
    const storedFile = await researchStorage.getBinaryFileAsync(item.id)
    if (storedFile) {
      return storedFile
    }

    const title = String(item.title || item.name || 'documento')
    const ext = String(
      item.extension ||
        (title.includes('.') ? title.slice(title.lastIndexOf('.')) : item.type === 'docx' ? '.docx' : '.txt')
    ).toLowerCase()
    const isBinaryFormat = researchStorage.isBinaryDocumentMeta(item)
    let text = typeof item.content === 'string' ? item.content : typeof item.textContent === 'string' ? item.textContent : ''

    if (!isBinaryFormat && !text.trim() && (item.type === 'legislation' || item.legislation)) {
      const hydrated = await hydrateLegislationDocument(item)
      if (hydrated?.ok && typeof hydrated.doc?.content === 'string' && hydrated.doc.content.trim()) {
        text = hydrated.doc.content
      } else if (hydrated?.message) {
        throw new Error(hydrated.message)
      }
    }

    if (isBinaryFormat || !text.trim()) {
      throw new Error(
        `O arquivo original "${title}" não está em cache neste navegador. Reimporte o arquivo em Fontes > Upload & Importação para enviá-lo na íntegra.`
      )
    }

    const hasDotExtension = /\.[a-z0-9]{2,5}$/i.test(title)
    const fileName = hasDotExtension ? title : `${title}${ext || '.txt'}`
    return new File([text], fileName, { type: 'text/plain; charset=UTF-8' })
  }

  /**
   * Sobrescreve o envio à nuvem pessoal para suportar a sessão do AppShell (authService)
   * e o provedor de persistência selecionado (Google Drive ou OneDrive), garantindo
   * validação de escopo Drive, recuperação automática de 401/403 por escopo insuficiente
   * e resolução da pasta inicial configurada (APP-CAQDAS-HOME-DIR).
   */
  /** Provedor de nuvem ativo, com a mesma regra usada no envio de arquivos. */
  _activeCloudProvider() {
    const cloudCfg = this._syncInternalAuthConfig()
    const user = this.currentUser
    const useOneDrive =
      cloudCfg.provider === 'onedrive' || (cloudCfg.provider !== 'google-drive' && user?.provider === 'microsoft')
    return useOneDrive ? 'onedrive' : 'google-drive'
  }

  /**
   * Lista os arquivos da pasta inicial na nuvem (somente os que este app consegue ver:
   * com drive.file, os criados por ele). Não abre janela de login se `interactive` for false
   * e não houver token em cache.
   * @returns {Promise<{ success: boolean, provider: string, folderId?: string, files?: Array, error?: string }>}
   */
  async listCloudHomeFiles({ interactive = true } = {}) {
    const provider = this._activeCloudProvider()
    try {
      if (!interactive) {
        const probe = provider === 'google-drive' ? await this.probeSessionDriveScope() : { hasDriveScope: true }
        if (!probe.hasDriveScope) return { success: false, provider, error: 'sem-token' }
      }
      const token = await this.resolveCloudAccessToken(provider)
      if (!token) return { success: false, provider, error: 'Sem token de acesso à nuvem.' }
      const folderId = await this.ensureCloudHomeFolderId(provider, token)
      if (!folderId) return { success: false, provider, error: 'Pasta inicial não encontrada na nuvem.' }

      const files = []
      if (provider === 'google-drive') {
        // Inclui eventuais pastas duplicadas com o mesmo nome criadas por este app.
        const escapedName = researchStorage.getHomeDirName().replace(/\\/g, '\\\\').replace(/'/g, "\\'")
        const folderQuery = encodeURIComponent(
          `name='${escapedName}' and mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false`
        )
        const foldersRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${folderQuery}&fields=files(id)&pageSize=20`, {
          headers: { Authorization: `Bearer ${token}` }
        })
        const folderIds = new Set([folderId])
        if (foldersRes.ok) ((await foldersRes.json())?.files || []).forEach((f) => folderIds.add(f.id))
        const parentsClause = [...folderIds].map((id) => `'${id}' in parents`).join(' or ')
        let pageToken = ''
        do {
          const q = encodeURIComponent(`(${parentsClause}) and trashed=false`)
          const url =
            `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=200` +
            `&fields=nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,webViewLink)` +
            (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '')
          const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
          if (!res.ok) return { success: false, provider, error: `HTTP ${res.status}` }
          const data = await res.json()
          for (const f of data.files || []) {
            files.push({
              id: f.id,
              name: f.name,
              mimeType: f.mimeType || '',
              size: Number(f.size || 0),
              createdTime: f.createdTime,
              webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`
            })
          }
          pageToken = data.nextPageToken || ''
        } while (pageToken)
      } else {
        let url = `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(folderId)}/children?$select=id,name,size,file,folder,webUrl,createdDateTime&$top=200`
        while (url) {
          const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
          if (!res.ok) return { success: false, provider, error: `HTTP ${res.status}` }
          const data = await res.json()
          for (const f of data.value || []) {
            files.push({
              id: f.id,
              name: f.name,
              mimeType: f.folder ? 'folder' : f.file?.mimeType || '',
              size: Number(f.size || 0),
              createdTime: f.createdDateTime,
              webViewLink: f.webUrl
            })
          }
          url = data['@odata.nextLink'] || ''
        }
      }
      return { success: true, provider, folderId, files }
    } catch (err) {
      return { success: false, provider, error: err?.message || String(err) }
    }
  }

  /**
   * Retorna a Google API Key configurada pelo usuário ou pelas variáveis de build para o Google Picker.
   */
  getEffectiveGoogleApiKey() {
    const cloudCfg = researchStorage.getCloudSyncConfig()
    const envKey =
      typeof import.meta !== 'undefined'
        ? import.meta.env?.VITE_GOOGLE_API_KEY || import.meta.env?.VITE_APPSHELL_SOCIAL_AUTH_GOOGLE_API_KEY || ''
        : ''
    return String(cloudCfg.googleApiKey || envKey || '').trim()
  }

  /**
   * Retorna o número do projeto Google Cloud (App ID) extraído do Google Client ID configurado.
   */
  getEffectiveGoogleAppId() {
    const cloudCfg = researchStorage.getCloudSyncConfig()
    const socialCfg = authService.getSocialAuthConfig?.() || {}
    const clientId = String(cloudCfg.googleClientId || socialCfg.googleClientId || '').trim()
    return extractGoogleCloudProjectNumber(clientId)
  }

  /**
   * Abre o Google Drive Picker oficial para selecionar arquivos pré-existentes no Drive
   * (concedendo permissão `drive.file` ao item escolhido pelo usuário).
   */
  async pickGoogleDriveFiles({ title, multiselect = true } = {}) {
    const apiKey = this.getEffectiveGoogleApiKey()
    if (!apiKey) {
      return { success: false, needsApiKey: true, error: 'missing-api-key', files: [] }
    }
    try {
      const token = await this.resolveCloudAccessToken('google-drive')
      if (!token) {
        return { success: false, error: 'sem-token', files: [] }
      }
      const appId = this.getEffectiveGoogleAppId()
      const res = await openGoogleDrivePicker({
        accessToken: token,
        apiKey,
        appId,
        title,
        multiselect
      })
      return {
        success: true,
        cancelled: Boolean(res?.cancelled),
        recoverViaDriveList: Boolean(res?.recoverViaDriveList),
        openUrlFallback: Boolean(res?.openUrlFallback),
        files: res?.files || []
      }
    } catch (err) {
      return { success: false, error: err?.message || String(err), files: [] }
    }
  }

  /**
   * Lista os arquivos na pasta inicial do Google Drive (`/APP-CAQDAS-HOME-DIR`) e todos os
   * Google Docs autorizados ao app (ex.: selecionados via Google Picker) para edição.
   * @returns {Promise<{ success: boolean, folderId?: string, files: Array, error?: string }>}
   */
  async listGoogleDriveEditableFiles({ interactive = true } = {}) {
    try {
      if (!interactive) {
        const probe = await this.probeSessionDriveScope()
        if (!probe.hasDriveScope) return { success: false, error: 'sem-token', files: [] }
      }
      const token = await this.resolveCloudAccessToken('google-drive')
      if (!token) return { success: false, error: 'Sem token de acesso ao Google Drive.', files: [] }
      const folderId = await this.ensureCloudHomeFolderId('google-drive', token)
      if (!folderId) return { success: false, error: 'Pasta inicial não encontrada no Google Drive.', files: [] }

      const escapedName = researchStorage.getHomeDirName().replace(/\\/g, '\\\\').replace(/'/g, "\\'")
      const folderQuery = encodeURIComponent(
        `name='${escapedName}' and mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false`
      )
      const foldersRes = await fetch(`https://www.googleapis.com/drive/v3/files?q=${folderQuery}&fields=files(id)&pageSize=20`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      const folderIds = new Set([folderId])
      if (foldersRes.ok) ((await foldersRes.json())?.files || []).forEach((f) => folderIds.add(f.id))
      const parentsClause = [...folderIds].map((id) => `'${id}' in parents`).join(' or ')

      const files = []
      const seenIds = new Set()
      const pushDriveFile = (f) => {
        if (!f?.id || seenIds.has(f.id)) return
        const mime = String(f.mimeType || '')
        const name = String(f.name || '')
        if (mime === 'application/vnd.google-apps.folder' || mime === 'folder') return
        if (name === '.caqdas-dados' || /^\.caqdas-.*\.json$/i.test(name)) return
        seenIds.add(f.id)
        files.push({
          id: f.id,
          name,
          mimeType: mime,
          size: Number(f.size || 0),
          createdTime: f.createdTime || '',
          modifiedTime: f.modifiedTime || '',
          webViewLink:
            f.webViewLink ||
            (mime === 'application/vnd.google-apps.document'
              ? `https://docs.google.com/document/d/${encodeURIComponent(f.id)}/edit`
              : `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/view`)
        })
      }

      let pageToken = ''
      do {
        const q = encodeURIComponent(`(${parentsClause}) and trashed=false`)
        const url =
          `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=200&orderBy=modifiedTime%20desc` +
          `&fields=nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,webViewLink)` +
          (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '')
        const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
        if (!res.ok) return { success: false, error: `HTTP ${res.status}`, files: [] }
        const data = await res.json()
        for (const f of data.files || []) pushDriveFile(f)
        pageToken = data.nextPageToken || ''
      } while (pageToken)

      // Também inclui arquivos autorizados ao app em qualquer pasta do Drive (ex.: selecionados via Picker).
      const docsQuery = encodeURIComponent("mimeType!='application/vnd.google-apps.folder' and trashed=false")
      const docsUrl =
        `https://www.googleapis.com/drive/v3/files?q=${docsQuery}&pageSize=200&orderBy=modifiedTime%20desc` +
        '&supportsAllDrives=true&includeItemsFromAllDrives=true' +
        '&fields=files(id,name,mimeType,size,createdTime,modifiedTime,webViewLink)'
      const docsRes = await fetch(docsUrl, { headers: { Authorization: `Bearer ${token}` } })
      if (docsRes.ok) {
        const docsData = await docsRes.json()
        for (const f of docsData.files || []) pushDriveFile(f)
      }

      return { success: true, folderId, files }
    } catch (err) {
      return { success: false, error: err?.message || String(err), files: [] }
    }
  }

  /**
   * Cria um novo documento em branco do Google Docs dentro de `/APP-CAQDAS-HOME-DIR`.
   * @returns {Promise<{ success: boolean, file?: object, error?: string }>}
   */
  async createGoogleDocInHomeFolder(title) {
    const cleanTitle = String(title || '').trim() || `Documento CAQDAS ${new Date().toISOString().slice(0, 10)}`
    try {
      const token = await this.resolveCloudAccessToken('google-drive')
      if (!token) return { success: false, error: 'Sem token de acesso ao Google Drive.' }
      const folderId = await this.ensureCloudHomeFolderId('google-drive', token)
      if (!folderId) return { success: false, error: 'Pasta inicial não encontrada no Google Drive.' }

      const res = await fetch(
        'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,webViewLink,modifiedTime',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            name: cleanTitle,
            mimeType: 'application/vnd.google-apps.document',
            parents: [folderId]
          })
        }
      )
      if (!res.ok) {
        const text = await res.text()
        const errInfo = this._parseGoogleApiError(res.status, text)
        return { success: false, error: this._formatCloudError('google-drive', errInfo, `HTTP ${res.status}`) }
      }
      const created = await res.json()
      return {
        success: true,
        file: {
          id: created.id,
          name: created.name || cleanTitle,
          mimeType: created.mimeType || 'application/vnd.google-apps.document',
          modifiedTime: created.modifiedTime || new Date().toISOString(),
          webViewLink:
            created.webViewLink || `https://docs.google.com/document/d/${encodeURIComponent(created.id)}/edit`
        }
      }
    } catch (err) {
      return { success: false, error: err?.message || String(err) }
    }
  }

  /**
   * Baixa o conteúdo de um arquivo sincronizado para guardar uma cópia local (IndexedDB).
   * @returns {Promise<File|null>}
   */
  async downloadCloudFile(doc) {
    const provider = doc?.storageProvider === 'onedrive' ? 'onedrive' : 'google-drive'
    const fileId = doc?.googleDriveFileId
    if (!fileId) return null
    const url =
      provider === 'onedrive'
        ? `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(fileId)}/content`
        : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await this.resolveCloudAccessToken(provider, { forceRefresh: attempt > 0 })
      if (!token) return null
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      if (res.ok) {
        const blob = await res.blob()
        return new File([blob], doc.title || fileId, { type: blob.type || doc.mimeType || 'application/octet-stream' })
      }
      if (res.status !== 401) return null
    }
    return null
  }

  /**
   * Renomeia um arquivo já sincronizado no Google Drive ou OneDrive.
   * @returns {Promise<{ success: boolean, error?: string }>}
   */
  async renameCloudFile(provider, fileId, newName) {
    if (!fileId || !newName) return { success: false, error: 'Arquivo remoto não identificado.' }
    const isOneDrive = provider === 'onedrive'
    const url = isOneDrive
      ? `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(fileId)}`
      : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name`

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const token = await this.resolveCloudAccessToken(isOneDrive ? 'onedrive' : 'google-drive', {
          forceRefresh: attempt > 0
        })
        if (!token) return { success: false, error: 'Sem token de acesso à nuvem.' }
        const res = await fetch(url, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: newName })
        })
        if (res.ok) return { success: true }
        if (res.status === 401 && attempt === 0) continue
        return { success: false, error: `HTTP ${res.status}` }
      } catch (err) {
        return { success: false, error: err?.message || String(err) }
      }
    }
    return { success: false, error: 'Falha de autenticação.' }
  }

  async uploadToPersonalCloud(file, options = {}) {
    const cloudCfg = this._syncInternalAuthConfig()
    const user = this.currentUser

    if (!user && !cloudCfg.googleAuthToken && !cloudCfg.oneDriveAuthToken) {
      return super.uploadToPersonalCloud(file, options)
    }

    const useOneDrive =
      cloudCfg.provider === 'onedrive' ||
      (cloudCfg.provider !== 'google-drive' && user?.provider === 'microsoft')
    const targetCloud = useOneDrive ? 'onedrive' : 'google-drive'
    const hasManualToken = useOneDrive ? Boolean(cloudCfg.oneDriveAuthToken) : Boolean(cloudCfg.googleAuthToken)

    for (let attempt = 0; attempt < 2; attempt++) {
      let token = ''
      try {
        token = await this.resolveCloudAccessToken(targetCloud, { forceRefresh: attempt > 0 })
      } catch (err) {
        return {
          success: false,
          provider: targetCloud,
          error: err?.message || `Falha na autenticação ${useOneDrive ? 'Microsoft OneDrive' : 'Google Drive'}.`
        }
      }

      if (!token) {
        return {
          success: false,
          provider: targetCloud,
          error: `Autenticação ${useOneDrive ? 'Microsoft OneDrive' : 'Google Drive'} necessária para enviar o documento.`
        }
      }

      let resolvedFolderId = options.folderId || ''
      if (!resolvedFolderId) {
        try {
          resolvedFolderId = await this.ensureCloudHomeFolderId(targetCloud, token)
        } catch (err) {
          if (attempt === 0 && err?.isDriveScopeError && !hasManualToken) {
            this._invalidateCloudTokens(targetCloud, user?.email || '')
            continue
          }
          return {
            success: false,
            provider: targetCloud,
            error: err?.message || 'Não foi possível preparar a pasta de destino na nuvem.'
          }
        }
      }

      const overrideConfig =
        targetCloud === 'google-drive'
          ? {
              provider: 'google-drive',
              googleDriveConvertToDocs: false,
              googleDriveFolderId: resolvedFolderId || undefined,
              googleAuthToken: token
            }
          : {
              provider: 'onedrive',
              oneDriveFolderId: resolvedFolderId || undefined,
              oneDriveAuthToken: token
            }

      const result = await this.uploadFile(file, overrideConfig, options.context)

      if (result.success) {
        const effectiveUser = user || {
          name: 'Pesquisador',
          email: '',
          provider: useOneDrive ? 'microsoft' : 'google'
        }
        await this.onPersonalDocUploaded(file, result, effectiveUser)
        this.emitHostEvent('fzl-personal-cloud-uploaded', { file, result, user: effectiveUser })
        return result
      }

      const errInfo = targetCloud === 'google-drive' ? this._parseGoogleApiError(null, result.error || '') : null
      if (attempt === 0 && targetCloud === 'google-drive' && errInfo?.isInsufficientScope && !hasManualToken) {
        this._invalidateCloudTokens('google-drive', user?.email || '')
        continue
      }

      return {
        ...result,
        error: this._formatCloudError(targetCloud, errInfo, result.error)
      }
    }

    return {
      success: false,
      provider: targetCloud,
      error: 'Não foi possível concluir o envio para a nuvem.'
    }
  }

  /**
   * Hook protegido acionado automaticamente quando o upload para o Google Docs
   * ou OneDrive é concluído com sucesso. Registra a URL externa e o status
   * 'synced' no armazenamento do projeto de pesquisa.
   */
  async onPersonalDocUploaded(file, result, user) {
    await super.onPersonalDocUploaded(file, result, user)

    const docs = researchStorage.getDocuments()
    let targetDoc = docs.find((d) => d.title === file.name || d.id === result.fileId)

    if (targetDoc) {
      researchStorage.updateDocument(targetDoc.id, {
        status: 'synced',
        storageProvider: result.provider,
        externalViewerUrl: result.externalViewerUrl,
        externalViewerLabel: result.externalViewerLabel,
        googleDriveFileId: result.fileId,
        syncedBy: user.email,
        syncedAt: Date.now()
      })
    } else {
      // Se for um novo documento importado diretamente pela nuvem
      const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')) : '.txt'
      targetDoc = researchStorage.addDocument({
        title: file.name,
        participant: user.name || 'Pesquisador',
        group: 'Nuvem Pessoal',
        folder: researchStorage.formatPersistenceFolder('documentos'),
        type: ext === '.docx' ? 'docx' : ext === '.pdf' ? 'pdf' : 'interview',
        extension: ext,
        size: file.size,
        status: 'synced',
        storageProvider: result.provider,
        externalViewerUrl: result.externalViewerUrl,
        externalViewerLabel: result.externalViewerLabel,
        googleDriveFileId: result.fileId,
        syncedBy: user.email,
        syncedAt: Date.now(),
        tags: ['nuvem', result.provider],
        quotations: []
      })
    }
  }

  /**
   * Sincroniza sob demanda um documento já existente no corpus local
   * com a nuvem configurada (Google Docs/Drive ou OneDrive).
   */
  async syncCorpusDocument(doc, options = {}) {
    let file
    try {
      file = await this._resolveUploadFilePayload(doc)
    } catch (err) {
      const targetCloud = researchStorage.getEffectivePersistenceProvider(this.currentUser) === 'onedrive' ? 'onedrive' : 'google-drive'
      return {
        success: false,
        provider: targetCloud,
        error: err?.message || 'Arquivo original indisponível para envio.'
      }
    }

    const result = await this.uploadToPersonalCloud(file, {
      convertToGoogleDocs: false,
      folderId: options.folderId,
      context: { docId: doc.id, participant: doc.participant }
    })

    if (result.success && result.externalViewerUrl) {
      researchStorage.updateDocument(doc.id, {
        status: 'synced',
        storageProvider: result.provider,
        externalViewerUrl: result.externalViewerUrl,
        externalViewerLabel: result.externalViewerLabel,
        googleDriveFileId: result.fileId,
        syncedAt: Date.now()
      })
    }

    return result
  }
}

/**
 * Controller especializado para leitura e decomposição de documentos Word (.docx)
 * e transcrições em Unidades de Registro (UR) segundo a metodologia de Bardin.
 */
export class CaqdasDocxCodingController extends FzlDocxReaderController {
  /**
   * Converte os parágrafos e seções em Unidades de Registro (UR) de Bardin
   * indexadas e prontas para categorização qualitativa.
   */
  toRegistrationUnits() {
    const verses = this.toStudyVerses()
    return verses.map((v, index) => ({
      urId: `ur-${index + 1}`,
      codeIndex: index + 1,
      label: `UR §${index + 1}`,
      text: v.text,
      type: v.type,
      wordCount: v.text.split(/\s+/).filter(Boolean).length
    }))
  }
}

/**
 * Controller especializado para gestão de marcadores e favoritos de documentos
 * do corpus de pesquisa com sincronização cross-tab e persistência local.
 */
export class CaqdasBookmarksController extends FzlBookmarksController {
  constructor(host, options = {}) {
    super(host, {
      storageKey: 'document_bookmarks',
      userData,
      ...options
    })
  }

  /**
   * Marca ou desmarca um documento do corpus como prioritário para análise.
   */
  toggleCorpusBookmark(doc) {
    if (this.isBookmarked(doc.id)) {
      this.remove(doc.id)
      return false
    }
    this.add({
      id: doc.id,
      name: doc.title,
      category: doc.type === 'pdf' ? 'pdf' : 'text',
      extension: doc.extension || '.txt',
      size: doc.size,
      tags: doc.tags || [],
      notes: `Participante: ${doc.participant || 'N/A'}`
    })
    return true
  }
}
