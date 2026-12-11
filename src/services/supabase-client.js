import { createClient } from '@supabase/supabase-js'

const STORAGE_KEY = 'fzl_caqdas_supabase_cfg_v1'

const envUrl = String(import.meta.env?.VITE_SUPABASE_URL || '').trim()
const envAnonKey = String(import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim()

function readLocalConfig() {
  if (typeof localStorage === 'undefined') return { url: '', anonKey: '' }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { url: '', anonKey: '' }
    const parsed = JSON.parse(raw)
    return {
      url: String(parsed?.url || '').trim(),
      anonKey: String(parsed?.anonKey || '').trim()
    }
  } catch {
    return { url: '', anonKey: '' }
  }
}

export function getSupabaseConfig() {
  if (envUrl && envAnonKey) {
    return { url: envUrl, anonKey: envAnonKey, source: 'env' }
  }
  const local = readLocalConfig()
  if (local.url && local.anonKey) {
    return { url: local.url, anonKey: local.anonKey, source: 'local' }
  }
  return { url: '', anonKey: '', source: 'none' }
}

let cachedClient = null
let cachedKey = ''

export function getSupabaseClient() {
  const cfg = getSupabaseConfig()
  if (!cfg.url || !cfg.anonKey) return null
  const key = `${cfg.url}::${cfg.anonKey}`
  if (cachedClient && cachedKey === key) return cachedClient
  cachedClient = createClient(cfg.url, cfg.anonKey)
  cachedKey = key
  return cachedClient
}

export function saveLocalSupabaseConfig({ url = '', anonKey = '' } = {}) {
  const cleanUrl = String(url || '').trim().replace(/\/+$/, '')
  const cleanKey = String(anonKey || '').trim()
  if (typeof localStorage !== 'undefined') {
    if (cleanUrl && cleanKey) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ url: cleanUrl, anonKey: cleanKey }))
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
  }
  cachedClient = null
  cachedKey = ''
  return getSupabaseClient()
}

// Compatível com o padrão do biblereaderapp: cliente inicial (null quando não configurado).
export const supabase = getSupabaseClient()
