import { createSupabaseSignalingAdapter as createSharedSupabaseAdapter } from '@fzl/webcomponents-lit/webrtc'

/**
 * Adaptador de sinalização em tempo real usando Supabase Realtime Broadcast (+ Presence)
 * com prefixo de canal próprio do FZL CAQDAS.
 */
export function createSupabaseSignalingAdapter(options) {
  return createSharedSupabaseAdapter({
    channelPrefix: 'caqdas-meeting',
    ...options
  })
}
