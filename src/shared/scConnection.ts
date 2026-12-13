export type ScConnectionMode = 'system' | 'local' | 'alternate' | 'proxy' | 'zapret'
export type ZapretAction = 'status' | 'start' | 'alternate'
export type ZapretStatus = {
  running: boolean | null
  version: string
  started?: boolean
}
export type ScConnectionConfig = { mode: ScConnectionMode; proxy: string; zapretAlternate?: boolean }
export type ScConnectionState = ScConnectionConfig & { mediaBase?: string; error?: string }
export type ScConnectionCheck = { site: boolean; catalog: boolean; audio: boolean; audioTested?: boolean }

export const defaultScConnection: ScConnectionConfig = { mode: 'system', proxy: '' }
export const scDomains = ['soundcloud.com', 'sndcdn.com', 'soundcloud.cloud'] as const

export function scMediaSource(raw: string, base: string | undefined) {
  if (!base) return raw
  const url = scMediaTarget(raw)
  return url ? base + '/' + url.host + url.pathname + url.search : raw
}

export function scMediaTarget(raw: string): URL | null {
  try {
    const url = new URL(raw)
    if (url.protocol === 'https:' && !url.port && !url.username && !url.password &&
        (url.hostname.endsWith('.sndcdn.com') || url.hostname.endsWith('.soundcloud.cloud') ||
         url.hostname === 'media.soundcloud.com')) return url
  } catch { /* неверный адрес */ }
  return null
}

export function normalizeScConnection(value: unknown): ScConnectionConfig {
  if (!value || typeof value !== 'object') throw new Error('Выбери способ подключения SoundCloud')
  const v = value as Partial<ScConnectionConfig>
  if (v.mode !== 'system' && v.mode !== 'local' && v.mode !== 'alternate' && v.mode !== 'proxy' && v.mode !== 'zapret') {
    throw new Error('Выбери способ подключения SoundCloud')
  }
  const raw = typeof v.proxy === 'string' ? v.proxy.trim() : ''
  const profile = v.mode === 'zapret' && v.zapretAlternate === true ? { zapretAlternate: true } : {}
  if (!raw && v.mode !== 'proxy') return { mode: v.mode, proxy: '', ...profile }
  // Требуем явный порт, включая стандартный 443, который URL убирает из .port.
  const format = /^(https?|socks5):\/\/(\[[\da-f:]+\]|[\w.-]+):(\d{1,5})\/?$/i.exec(raw)
  try {
    if (format && +format[3] > 0) {
      const url = new URL(raw)
      if (+format[3] <= 65535) return { mode: v.mode, proxy: format[1].toLowerCase() + '://' + url.hostname + ':' + +format[3], ...profile }
    }
  } catch { /* покажем одну подсказку для любого неверного адреса */ }
  throw new Error('Введи адрес и порт прокси, например socks5://127.0.0.1:1080. Поддерживаются SOCKS5, HTTP и HTTPS без пароля.')
}
