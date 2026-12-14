import { app } from 'electron'
import { join } from 'node:path'
import { defaultScConnection, normalizeScConnection, type ScConnectionState } from '../../shared/scConnection'
import { ScConnection } from '../sc/connection'
import { probeScAudio } from '../sc/mediaRelay'
import { scMediaFetch } from '../sc/mediaFetch'
import { scSession } from '../sc/scAuth'
import type { SoundCloud } from '../sc/soundcloud'
import { jsonFile } from '../system/jsonFile'
import { handle } from './handlers'

export async function registerScConnection(sc: SoundCloud, mock: boolean, mockDown: boolean, log: (msg: string) => void) {
  const saved = jsonFile<unknown>('soundcloud-connection.json', () => defaultScConnection)
  const session = scSession()
  const roots = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'build')
  const fetchMedia = (url: string, init?: RequestInit) => scMediaFetch(session, url, init)
  const conn = new ScConnection(session, roots, saved.write, () => sc.resetConnection(), log, fetchMedia)
  let mockState: ScConnectionState = defaultScConnection
  let pending: ReturnType<typeof checkConnection> | undefined
  app.once('before-quit', () => conn.stop())
  if (!mock) await conn.restore(saved.read())
  handle('sc:connection', (config) => {
    if (config) pending = undefined
    if (mock) return config ? (mockState = normalizeScConnection(config)) : mockState
    return config ? conn.set(config) : conn.state()
  })
  async function checkConnection() {
    if (mock) {
      const works = !mockDown || mockState.mode !== 'system'
      return { site: works, catalog: works, audio: works }
    }
    const start = Date.now()
    const mode = conn.state().mode
    if (conn.state().error) throw new Error(conn.state().error)
    const failure = (stage: string, reason: unknown) => {
      const code = String((reason as Error)?.message).match(/ERR_[A-Z_]+/)?.[0]
      const detail = code ?? ((reason as Error)?.name === 'TimeoutError' ? 'таймаут' : 'ошибка ответа')
      log(`soundcloud: проверка ${mode}, ${stage} — ${detail}, ${Date.now() - start} мс`)
    }
    sc.resetConnection()
    const site = session.fetch('https://soundcloud.com/robots.txt', {
      signal: AbortSignal.timeout(7000), credentials: 'omit', cache: 'no-store'
    }).then(async (r) => {
      const ok = r.ok && /text\/plain/i.test(r.headers.get('content-type') ?? '')
      await r.body?.cancel()
      return ok
    }).catch((e) => { failure('сайт', e); return false })
    const tracks = await sc.search('music', 4).catch((e) => { failure('поиск', e); return null })
    const candidates = (tracks ?? []).filter((t) => t.available).slice(0, 2)
    let audio = false
    for (const track of candidates) {
      try {
        const url = await sc.streamUrl(track)
        if (await probeScAudio(fetchMedia, url, AbortSignal.timeout(7000))) {
          audio = true
          break
        }
      } catch (e) { failure('звук', e) }
    }
    const status = { site: await site, catalog: tracks !== null, audio, audioTested: candidates.length > 0 }
    log(`soundcloud: проверка подключения ${mode} (сайт ${status.site}, каталог ${status.catalog}, звук ${status.audioTested ? status.audio : 'пропущен'}), ${Date.now() - start} мс`)
    return status
  }
  handle('sc:checkConnection', () => {
    if (!pending) {
      const job = checkConnection().finally(() => { if (pending === job) pending = undefined })
      pending = job
    }
    return pending
  })
  return {
    mockConnected: () => !mockDown || mockState.mode !== 'system',
    mediaUrl: (url: string) => mock ? url : conn.mediaUrl(url)
  }
}
