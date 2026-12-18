import { lookup } from 'node:dns/promises'
import { createServer } from 'node:http'
import { isIPv4, type Socket } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { SocksClient } from 'socks'
import { scDomains, scCaptchaHosts } from '../../shared/scConnection'

type Lookup = (host: string) => Promise<string[]>
type Dial = (ip: string) => Promise<Socket>
type Log = (msg: string) => void

export function scConnectHost(authority: string) {
  const match = /^([a-z0-9-]+(?:\.[a-z0-9-]+)*):443$/i.exec(authority)
  const host = match?.[1].toLowerCase()
  if (!host || host.length > 253) return
  if (scDomains.some(domain => host === domain || host.endsWith('.' + domain))) return host
  if (scCaptchaHosts.some(domain => host === domain)) return host
}

// Не направляем запросы в локальную сеть, даже если DNS возвращает заглушку.
export function publicIPv4(address: string) {
  if (!isIPv4(address)) return false
  const [a, b, c] = address.split('.').map(Number)
  return a > 0 && a < 224 && a !== 10 && a !== 127 && !(a === 100 && b >= 64 && b < 128) &&
    !(a === 169 && b === 254) && !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) && !(a === 203 && b === 0 && c === 113)
}

async function systemAddresses(host: string) {
  const addresses = lookup(host, { family: 4, all: true }).then(list => list.map(item => item.address))
  return Promise.race([addresses, delay(900, [] as string[], { ref: false })])
}

async function secureAddresses(host: string) {
  // Только имя узла. Путь, запрос, куки и токен SoundCloud в DNS не отправляются.
  const response = await fetch('https://cloudflare-dns.com/dns-query?type=A&name=' + encodeURIComponent(host), {
    signal: AbortSignal.timeout(1400), redirect: 'error', credentials: 'omit', headers: { Accept: 'application/dns-json' }
  })
  if (!response.ok) { await response.body?.cancel(); return [] }
  const answer = await response.json() as { Answer?: { type: number; data: string }[] }
  return (answer.Answer ?? []).filter(a => a.type === 1 && typeof a.data === 'string').map(a => a.data)
}

function cached(lookup: Lookup) {
  const entries = new Map<string, { until: number; job: Promise<string[]> }>()
  return (host: string) => {
    const entry = entries.get(host)
    if (entry && entry.until > Date.now()) return entry.job
    if (entries.size >= 128) entries.delete(entries.keys().next().value!)
    const job = lookup(host).catch(() => []).then(list => {
      const addresses = [...new Set(list.filter(publicIPv4))]
      const current = entries.get(host)
      if (!addresses.length && current?.job === job) current.until = Date.now() + 5000
      return addresses
    })
    entries.set(host, { until: Date.now() + 60_000, job })
    return job
  }
}

/** До передачи TLS можно безопасно сменить адрес. После неё повторы остаются у самого плеера. */
export function scDialer(dial: Dial, log: Log, secure = secureAddresses, system = systemAddresses) {
  const primary = cached(secure)
  const secondary = cached(system)
  const preferred = new Map<string, { ip: string; until: number }>()
  return async (host: string, cancelled: () => boolean) => {
    const tried = new Set<string>()
    const last = preferred.get(host)
    const connect = async (ip: string | undefined) => {
      if (!ip || tried.has(ip) || cancelled()) return
      tried.add(ip)
      try {
        const socket = await dial(ip)
        if (cancelled()) { socket.destroy(); return }
        if (preferred.size >= 128) preferred.delete(preferred.keys().next().value!)
        const choice = { ip, until: last?.ip === ip && last.until > Date.now() ? last.until : Date.now() + 60_000 }
        preferred.set(host, choice)
        const initial = socket.bytesRead
        socket.once('close', () => {
          if (socket.bytesRead !== initial || preferred.get(host) !== choice) return
          // После неудачного обмена следующий запрос пойдёт к другому узлу CDN.
          const index = addresses.indexOf(ip)
          if (index >= 0 && addresses.length > 1) addresses.push(...addresses.splice(index, 1))
          preferred.delete(host)
          log('soundcloud: автоподключение — сервер не ответил после соединения')
        })
        return socket
      } catch { return }
    }
    const addresses = await primary(host)
    const first = last && last.until > Date.now() ? last.ip : addresses[0]
    const direct = await connect(first)
    if (direct) return direct
    if (cancelled()) return
    const next = addresses.find(ip => !tried.has(ip)) ?? (await secondary(host)).find(ip => !tried.has(ip))
    const result = await connect(next)
    if (!cancelled()) log('soundcloud: автоподключение — ' + (result ? 'доступен запасной адрес' : tried.size ? 'нет соединения с сервером' : 'DNS не вернул адрес'))
    return result
  }
}

// CONNECT оставляет проверку сертификатов у Chromium. Хвоя не расшифровывает трафик.
export async function startScTunnel(socksPort: number, log: Log) {
  const dial = scDialer(async ip => {
    const { socket } = await SocksClient.createConnection({
      command: 'connect', proxy: { host: '127.0.0.1', port: socksPort, type: 5 },
      destination: { host: ip, port: 443 }, timeout: 1600
    })
    return socket
  }, log)
  const sockets = new Set<Socket>()
  const server = createServer({ headersTimeout: 5000 }, (_req, res) => res.writeHead(403).end())
  server.maxConnections = 64
  server.on('connection', socket => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    socket.on('error', () => socket.destroy())
    socket.setTimeout(60_000, () => socket.destroy())
  })
  server.on('connect', (req, client, head) => {
    const host = scConnectHost(req.url ?? '')
    if (!host) { client.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return }
    void dial(host, () => client.destroyed).then(remote => {
      if (!remote) { client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); return }
      remote.on('error', () => client.destroy())
      remote.once('close', () => client.end())
      client.once('close', () => remote.destroy())
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) remote.write(head)
      client.pipe(remote).pipe(client)
    }).catch(() => client.destroy())
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve() })
  })
  const address = server.address()
  if (!address || typeof address === 'string') { server.close(); throw new Error('Не удалось запустить подключение') }
  return {
    url: 'http://127.0.0.1:' + address.port,
    close() { server.close(); for (const socket of sockets) socket.destroy() }
  }
}
