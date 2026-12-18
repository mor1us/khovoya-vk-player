import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { createConnection, Socket } from 'node:net'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it, vi } from 'vitest'
import { publicIPv4, scConnectHost, scDialer, startScTunnel } from '../src/main/sc/autoRoute'
import { startLocalScProxy } from '../src/main/sc/localProxy'

describe('Автоподключение SoundCloud', () => {
  it('ограничивает туннель адресами SoundCloud и точными хостами CAPTCHA', () => {
    expect(scConnectHost('api-v2.Soundcloud.com:443')).toBe('api-v2.soundcloud.com')
    expect(scConnectHost('cf-media.sndcdn.com:443')).toBe('cf-media.sndcdn.com')
    for (const host of ['www.google.com', 'recaptcha.google.com', 'www.gstatic.com', 'www.recaptcha.net']) {
      expect(scConnectHost(host + ':443')).toBe(host)
    }
    for (const host of ['vk.com:443', 'accounts.google.com:443', 'www.google.com.bad.ru:443', 'other.gstatic.com:443', '127.0.0.1:443', 'soundcloud.com:80', 'soundcloud.com.bad.ru:443', 'x@y.soundcloud.com:443']) {
      expect(scConnectHost(host)).toBeUndefined()
    }
    for (const ip of ['127.1.1.1', '192.168.3.7', '169.254.169.254', '10.0.0.1', '::1', '172.18.30.11', '0.0.0.0', '224.1.1.1']) expect(publicIPv4(ip)).toBe(false)
  })

  it('при успешном соединении не запрашивает системный DNS', async () => {
    const backup = vi.fn()
    const dial = scDialer(async () => new Socket(), vi.fn(), async () => ['1.2.3.4'], backup)
    const socket = await dial('soundcloud.com', () => false)
    expect(socket).toBeInstanceOf(Socket)
    socket?.destroy()
    expect(backup).not.toHaveBeenCalled()
  })

  it('после таймаута использует другой адрес и помнит результат', async () => {
    const connect = vi.fn().mockRejectedValueOnce(new Error('таймаут')).mockImplementation(async () => new Socket())
    const fallback = vi.fn(async () => ['127.0.0.1', '1.2.3.4', '2.3.4.5'])
    const dial = scDialer(connect, vi.fn(), async () => ['1.2.3.4'], fallback)
    const first = await dial('soundcloud.com', () => false)
    const second = await dial('soundcloud.com', () => false)
    expect(connect.mock.calls).toEqual([['1.2.3.4'], ['2.3.4.5'], ['2.3.4.5']])
    expect(fallback).toHaveBeenCalledOnce()
    first?.destroy()
    second?.destroy()
  })

  it('при обрыве до первого ответа выбирает другой узел для следующего запроса', async () => {
    const connect = vi.fn(async (_ip: string) => new Socket())
    const dial = scDialer(connect, vi.fn(), async () => ['1.2.3.4', '2.3.4.5'], vi.fn())
    const first = await dial('soundcloud.com', () => false)
    const closed = once(first!, 'close')
    first!.destroy()
    await closed
    const second = await dial('soundcloud.com', () => false)
    second?.destroy()
    expect(connect.mock.calls).toEqual([['1.2.3.4'], ['2.3.4.5']])
  })

  it('объединяет параллельные запросы DNS и не зацикливается при сбое', async () => {
    const primary = vi.fn(async () => ['127.0.0.1'])
    const backup = vi.fn(async () => { throw new Error('недоступно') })
    const connect = vi.fn()
    const dial = scDialer(connect, vi.fn(), primary, backup)
    await Promise.all([dial('soundcloud.com', () => false), dial('soundcloud.com', () => false)])
    expect(connect).not.toHaveBeenCalled()
    expect(primary).toHaveBeenCalledOnce()
    expect(backup).toHaveBeenCalledOnce()
  })

  it('отказывает постороннему домену до обращения к прокси', async () => {
    const service = await startScTunnel(1, vi.fn())
    const socket = createConnection(+new URL(service.url).port, '127.0.0.1')
    try {
      socket.write('CONNECT vk.com:443 HTTP/1.1\r\nHost: vk.com:443\r\n\r\n')
      expect(String((await once(socket, 'data'))[0])).toContain('403 Forbidden')
    } finally { socket.destroy(); service.close() }
  })

  it.skipIf(process.env.KHVOYA_SC_PROBE !== '1')('открывает сайт, API и скрипт CAPTCHA через комплект Windows', async () => {
    const signal = new AbortController()
    try {
      const service = await startLocalScProxy(resolve('build'), signal.signal, console.log)
      const probes = [
        ['https://soundcloud.com/robots.txt', '200'],
        ['https://api-v2.soundcloud.com/', '401'],
        ['https://www.google.com/recaptcha/api.js', '200']
      ]
      const results = await Promise.all(probes.map(async ([url]) => {
        try {
          const { stdout } = await promisify(execFile)('curl.exe', ['--disable', '--proxy', service.url, '--noproxy', '', '--max-time', '10', '-sS', '-o', 'NUL', '-w', '%{http_code}', url], { windowsHide: true })
          return [url, stdout]
        } catch { return [url, 'нет ответа'] }
      }))
      expect(results).toEqual(probes)
    } finally { signal.abort() }
  }, 35000)
})
