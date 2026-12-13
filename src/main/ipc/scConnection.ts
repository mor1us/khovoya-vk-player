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
  app.once('before-quit', () => conn.stop())
  if (!mock) await conn.restore(saved.read())
  handle('sc:connection', (config) => {
    if (mock) return config ? (mockState = normalizeScConnection(config)) : mockState
    return config ? conn.set(config) : conn.state()
  })
  handle('sc:checkConnection', async () => {
    if (mock) {
      const works = !mockDown || mockState.mode !== 'system'
      return { site: works, catalog: works, audio: works }
    }
    sc.resetConnection()
    const site = session.fetch('https://soundcloud.com/robots.txt', {
      signal: AbortSignal.timeout(7000), credentials: 'omit'
    }).then(async (r) => {
      const ok = r.ok && /text\/plain/i.test(r.headers.get('content-type') ?? '')
      await r.body?.cancel()
      return ok
    }).catch(() => false)
    const tracks = await sc.search('music', 4).catch(() => null)
    let audio = false
    for (const track of (tracks ?? []).filter((t) => t.available).slice(0, 2)) {
      try {
        const url = await sc.streamUrl(track)
        if (await probeScAudio(fetchMedia, url, AbortSignal.timeout(7000))) {
          audio = true
          break
        }
      } catch { /* у тестового трека может истечь ссылка, берём следующий */ }
    }
    const status = { site: await site, catalog: tracks !== null, audio }
    log(`soundcloud: проверка подключения (сайт ${status.site}, каталог ${status.catalog}, звук ${status.audio})`)
    return status
  })
  return {
    mockConnected: () => !mockDown || mockState.mode !== 'system',
    mediaUrl: (url: string) => mock ? url : conn.mediaUrl(url)
  }
}
