import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { scMediaSource, scMediaTarget } from '../../shared/scConnection'

type MediaFetch = (url: string, init?: RequestInit) => Promise<Response>

const redirects = new Set([301, 302, 303, 307, 308])
const mimeHls = 'application/vnd.apple.mpegurl'
const isPlaylist = (url: URL, response: Response) => /\.m3u8$/i.test(url.pathname) || /mpegurl/i.test(response.headers.get('content-type') ?? '')

export async function fetchScMedia(fetchMedia: MediaFetch, raw: string, init: RequestInit) {
  let url = scMediaTarget(raw)
  for (let hop = 0; hop < 6 && url; hop++) {
    const response = await fetchMedia(url.href, { ...init, credentials: 'omit', redirect: 'manual' })
    if (!redirects.has(response.status)) return { url, response }
    const location = response.headers.get('location')
    await response.body?.cancel()
    url = location ? scMediaTarget(new URL(location, url).href) : null
  }
  throw new Error('Неверный адрес аудио SoundCloud')
}

export function rewriteScPlaylist(text: string, url: URL, base: string) {
  const map = (ref: string) => {
    const remote = new URL(ref, url).href
    // Недоверенную ссылку также оставляем внутри ретранслятора, где она получит отказ.
    const routed = scMediaSource(remote, base)
    return routed === remote ? base + '/blocked' : routed
  }
  return text.split(/\r?\n/).map((line) => {
    if (!line.trim()) return line
    if (line.startsWith('#')) return line.replace(/\bURI="([^"]+)"/g, (_match, ref: string) => 'URI="' + map(ref) + '"')
    return map(line.trim())
  }).join('\n')
}

async function playlistText(response: Response) {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text + decoder.decode()
      text += decoder.decode(value, { stream: true })
      if (text.length > 1024 * 1024) throw new Error('Список фрагментов слишком велик')
    }
  } finally { await reader.cancel().catch(() => {}) }
}

/** Проверяем получение звука, в HLS доходим до первого фрагмента. */
export async function probeScAudio(fetchMedia: MediaFetch, first: string, signal: AbortSignal) {
  let next = first
  for (let depth = 0; depth < 4; depth++) {
    const { url, response } = await fetchScMedia(fetchMedia, next, { signal, headers: /\.m3u8(?:[?#]|$)/i.test(next) ? {} : { Range: 'bytes=0-2047' } })
    if (!response.ok) { await response.body?.cancel(); return false }
    if (isPlaylist(url, response)) {
      const item = (await playlistText(response)).split(/\r?\n/).map((line) => line.trim()).find((line) => line && !line.startsWith('#'))
      if (!item) return false
      next = new URL(item, url).href
      continue
    }
    const type = response.headers.get('content-type') ?? ''
    const reader = response.body?.getReader()
    if (!reader) return false
    try { return !/^(?:text\/|image\/|application\/(?:json|xml))/i.test(type) && !!(await reader.read()).value?.length }
    finally { await reader.cancel().catch(() => {}) }
  }
  return false
}

/** Закрытый адрес на компьютере для двух дек плеера, обложек и FFmpeg. */
export async function startScMediaRelay(fetchMedia: MediaFetch) {
  const token = randomBytes(24).toString('hex')
  let authority = ''
  let base = ''
  const serve = async (req: IncomingMessage, res: ServerResponse) => {
    const prefix = '/' + token + '/'
    if (req.headers.host !== authority || !req.url?.startsWith(prefix) ||
        (req.method !== 'GET' && req.method !== 'HEAD')) { res.writeHead(404).end(); return }
    const target = scMediaTarget('https://' + req.url.slice(prefix.length))
    if (!target) { res.writeHead(404).end(); return }
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    const headers: Record<string, string> = {}
    if (req.headers.range && /^bytes=\d*-\d*$/.test(req.headers.range)) headers.Range = req.headers.range
    const timer = setTimeout(() => controller.abort(), 12_000)
    const route = await fetchScMedia(fetchMedia, target.href, { signal: controller.signal, method: req.method, headers }).finally(() => clearTimeout(timer))
    const { url, response } = route
    res.setTimeout(30_000, () => res.destroy())
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Accept-Ranges')
    res.setHeader('Cache-Control', 'no-store')
    if (response.ok && isPlaylist(url, response) && req.method === 'GET') {
      const timeout = setTimeout(() => controller.abort(), 12_000)
      try { res.writeHead(200, { 'Content-Type': mimeHls }).end(rewriteScPlaylist(await playlistText(response), url, base)) }
      finally { clearTimeout(timeout) }
      return
    }
    for (const name of ['Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges']) {
      const value = response.headers.get(name)
      // Fetch распаковывает сжатый ответ, исходная длина в таком случае уже неверна.
      if (value && !(name === 'Content-Length' && response.headers.has('content-encoding'))) res.setHeader(name, value)
    }
    res.writeHead(response.status)
    if (response.body) await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), res)
    else res.end()
  }
  const server = createServer((req, res) => void serve(req, res).catch(() => {
    if (res.destroyed) return
    if (res.headersSent) res.destroy()
    else res.writeHead(502, { 'Access-Control-Allow-Origin': '*' }).end()
  }))
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve() })
  })
  const address = server.address()
  if (!address || typeof address === 'string') { server.close(); throw new Error('Не удалось открыть поток SoundCloud') }
  authority = '127.0.0.1:' + address.port
  base = 'http://' + authority + '/' + token
  return { base, close: () => { server.close(); server.closeAllConnections() } }
}
