import type { ProxyConfig, Session } from 'electron'
import { defaultScConnection, normalizeScConnection, scDomains, scCaptchaHosts, scMediaSource, type ScConnectionConfig, type ScConnectionState } from '../../shared/scConnection'
import { startLocalScProxy, type LocalScProxy } from './localProxy'
import { startScMediaRelay } from './mediaRelay'

/** Маршрут сессии SoundCloud, включая необходимые хосты reCAPTCHA. Сервисы входа Google/Apple идут напрямую. */
export function scProxyConfig(proxy: string): ProxyConfig {
  const [scheme, host] = proxy.split('://')
  const directive = (scheme === 'http' ? 'PROXY' : scheme.toUpperCase()) + ' ' + host
  const domains = JSON.stringify(scDomains)
  const script = `function FindProxyForURL(url, host) {
    host = host.toLowerCase().replace(/\\.$/, '');
    var domains = ${domains};
    var captchaHosts = ${JSON.stringify(scCaptchaHosts)};
    if (captchaHosts.indexOf(host) !== -1) return ${JSON.stringify(directive)};
    for (var i = 0; i < domains.length; i++) {
      if (host === domains[i] || dnsDomainIs(host, '.' + domains[i])) return ${JSON.stringify(directive)};
    }
    return 'DIRECT';
  }`
  return { mode: 'pac_script', pacScript: 'data:application/x-ns-proxy-autoconfig;base64,' + Buffer.from(script).toString('base64') }
}

export class ScConnection {
  private config: ScConnectionConfig = defaultScConnection
  private local: LocalScProxy | null = null
  private route: ProxyConfig = { mode: 'system' }
  private relay: Awaited<ReturnType<typeof startScMediaRelay>> | null = null
  private queue = Promise.resolve()
  private lifecycle = new AbortController()
  private error: string | undefined
  private lastRestart = 0

  constructor(
    private session: Pick<Session, 'setProxy' | 'closeAllConnections' | 'resolveProxy'>,
    private resources: string,
    private persist: (config: ScConnectionConfig) => void,
    private changed: () => void,
    private log: (msg: string) => void,
    private fetchMedia: (url: string, init?: RequestInit) => Promise<Response>
  ) {}

  state(): ScConnectionState {
    return { ...this.config, mediaBase: this.route.mode === 'pac_script' && !this.error ? this.relay?.base : undefined, error: this.error }
  }

  async restore(saved: unknown) {
    try { await this.set(saved, false) }
    catch {
      this.error = 'Не удалось восстановить подключение SoundCloud. Выбери способ заново.'
      this.log('soundcloud: способ подключения не восстановлен')
    }
  }

  set(raw: unknown, persist = true): Promise<ScConnectionState> {
    const config = normalizeScConnection(raw)
    const job = this.queue.then(() => this.apply(config, persist))
    this.queue = job.then(() => {}, () => {})
    return job
  }

  stop() {
    this.lifecycle.abort()
    this.relay?.close()
  }

  mediaUrl(raw: string) { return scMediaSource(raw, this.state().mediaBase) }

  private async apply(config: ScConnectionConfig, persist: boolean) {
    const signal = this.lifecycle.signal
    signal.throwIfAborted()
    if (this.config.mode === config.mode && this.config.proxy === config.proxy && !this.error && config.mode !== 'auto') return this.state()
    let child: LocalScProxy | null = null
    let relay = this.relay
    let route: ProxyConfig = { mode: 'system' }
    try {
      if (config.mode === 'auto') child = await startLocalScProxy(this.resources, signal, this.log)
      const proxy = child?.url ?? (config.mode === 'proxy' ? config.proxy : '')
      if (proxy) {
        route = scProxyConfig(proxy)
        relay ??= await startScMediaRelay(this.fetchMedia)
      }
      signal.throwIfAborted()
      await this.session.setProxy(route)
      if (proxy) {
        const hosts = ['soundcloud.com', 'secure.soundcloud.com', 'api-v2.soundcloud.com', 'cf-media.sndcdn.com', ...scCaptchaHosts]
        const routes = await Promise.all(hosts.map(host => this.session.resolveProxy('https://' + host)))
        if (routes.some(value => !value.includes(proxy.split('://')[1]))) throw new Error('Маршрут SoundCloud не применился')
      }
      await this.session.closeAllConnections()
      signal.throwIfAborted()
      if (child && child.child.exitCode !== null) throw new Error('Встроенный обход остановился при запуске')
      if (persist) this.persist(config)
    } catch (e) {
      child?.child.kill()
      if (relay !== this.relay) relay?.close()
      await this.session.setProxy(this.route).catch(() => {})
      this.log(`soundcloud: не удалось включить способ подключения (${config.mode})`)
      const message = (e as Error).message
      throw new Error(/^Встроенный обход|^Не удалось запустить встроенный обход/.test(message) ? message : 'Не удалось применить подключение SoundCloud. Попробуй другой способ.', { cause: e })
    }
    const old = this.local
    this.local = child
    this.relay = relay
    this.route = route
    this.config = config
    this.error = undefined
    if (old && old.child.exitCode === null && old.child.signalCode === null) old.child.kill()
    if (child) child.child.once('exit', () => this.recover(child))
    this.changed()
    this.log(`soundcloud: способ подключения изменён (${config.mode})`)
    return this.state()
  }

  private recover(stopped: LocalScProxy) {
    if (this.local !== stopped || this.lifecycle.signal.aborted) return
    this.error = 'Автоподключение остановилось. Нажми «Переподключить».'
    this.log('soundcloud: локальный прокси остановился')
    // Учитываем смену режима во время перезапуска и не уходим в цикл при отказе Windows.
    this.queue = this.queue.then(async () => {
      if (this.local !== stopped || this.lifecycle.signal.aborted || Date.now() - this.lastRestart < 60_000) return
      this.lastRestart = Date.now()
      await this.apply(this.config, false)
    }).catch(() => this.log('soundcloud: не удалось восстановить локальный прокси'))
  }
}
