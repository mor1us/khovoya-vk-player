import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createConnection, createServer } from 'node:net'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const loopback = '127.0.0.1'

export async function startLocalScProxy(resources: string, alternate: boolean, signal: AbortSignal) {
  const bin = join(resources, 'byedpi', 'ciadpi.exe')
  if (process.platform !== 'win32' || !existsSync(bin)) throw new Error('Встроенный обход недоступен в этой сборке Хвои')
  const port = await new Promise<number>((resolve, reject) => {
    const reserved = createServer().once('error', reject).listen(0, loopback, () => {
      const address = reserved.address()
      reserved.close(() => typeof address === 'object' && address ? resolve(address.port) : reject(new Error('Нет свободного порта')))
    })
  })
  signal.throwIfAborted()
  const args = ['--ip', loopback, '--port', String(port), '--no-udp', '--split', alternate ? '3+s' : '1+s']
  const child = spawn(bin, args, { windowsHide: true, stdio: 'ignore' })
  let failed = false
  const stop = () => child.kill()
  child.on('error', () => { failed = true })
  child.once('exit', () => { failed = true; signal.removeEventListener('abort', stop) })
  signal.addEventListener('abort', stop, { once: true })
  try {
    for (let attempt = 0; attempt < 20; attempt++) {
      if (failed) break
      await delay(50, undefined, { signal })
      if (await socksReady(port) && !failed) return { url: 'socks5://' + loopback + ':' + port, child }
    }
    throw new Error('Не удалось запустить встроенный обход SoundCloud')
  } catch (e) {
    signal.removeEventListener('abort', stop)
    stop()
    throw e
  }
}

function socksReady(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection(port, loopback)
    const done = (ready: boolean) => { socket.destroy(); resolve(ready) }
    socket.setTimeout(150, () => done(false))
    socket.once('error', () => done(false))
    socket.once('close', () => done(false))
    socket.once('connect', () => socket.write(Buffer.from([5, 1, 0])))
    let response = Buffer.alloc(0)
    socket.on('data', (data) => {
      response = Buffer.concat([response, data])
      if (response.length >= 2) done(response[0] === 5 && response[1] === 0)
    })
  })
}

export type LocalScProxy = { url: string; child: ChildProcess }
