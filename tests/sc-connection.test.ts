import { describe, expect, it, vi } from 'vitest'
import { runInNewContext } from 'node:vm'
import { ChildProcess } from 'node:child_process'
import * as localProxy from '../src/main/sc/localProxy'
import { normalizeScConnection, scMediaSource } from '../src/shared/scConnection'
import { ScConnection, scProxyConfig } from '../src/main/sc/connection'
import { fetchScMedia, probeScAudio, startScMediaRelay } from '../src/main/sc/mediaRelay'

const audio = 'https://cf-media.sndcdn.com/folder/song.mp3?sig=abc'
const proxy = { mode: 'proxy', proxy: 'socks5://127.0.0.1:1080' } as const

describe('маршруты SoundCloud', () => {
  it('переносит прежние встроенные режимы в авто, сохраняя адрес личного прокси', () => {
    for (const mode of ['local', 'alternate', 'zapret', 'auto']) {
      expect(normalizeScConnection({ mode, proxy: proxy.proxy, zapretAlternate: true })).toEqual({ mode: 'auto', proxy: proxy.proxy })
    }
    expect(normalizeScConnection({ mode: 'system', proxy: '' })).toEqual({ mode: 'system', proxy: '' })
  })

  it('восстанавливает авто после запуска и одного сбоя без перезапуска по кругу', async () => {
    const children: ChildProcess[] = []
    const start = vi.spyOn(localProxy, 'startLocalScProxy').mockImplementation(async () => {
      const child = new ChildProcess()
      vi.spyOn(child, 'kill').mockReturnValue(false)
      children.push(child)
      return { child, url: 'http://127.0.0.1:12345' }
    })
    const crash = (child: ChildProcess) => {
      Object.assign(child, { exitCode: 1 })
      child.emit('exit', 1, null)
    }
    const session = {
      setProxy: vi.fn(async () => {}),
      closeAllConnections: vi.fn(async () => {}),
      resolveProxy: vi.fn(async () => 'PROXY 127.0.0.1:12345')
    }
    const save = vi.fn()
    const changed = vi.fn()
    const conn = new ScConnection(session, '', save, changed, vi.fn(), vi.fn())
    try {
      await conn.restore({ mode: 'zapret', proxy: '' })
      const restored = conn.state()
      expect(restored).toMatchObject({ mode: 'auto', mediaBase: expect.stringMatching(/^http:\/\/127\.0\.0\.1:/) })
      crash(children[0])
      await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(2))
      expect(children[0].kill).not.toHaveBeenCalled()
      expect(conn.state()).toEqual(restored)
      crash(children[1])
      await new Promise(resolve => setImmediate(resolve))
      expect(start).toHaveBeenCalledTimes(2)
      expect(conn.state().error).toContain('Переподключить')
      expect(save).not.toHaveBeenCalled()
    } finally { conn.stop(); start.mockRestore() }
  })

  it('принимает только один прокси с явным портом', () => {
    expect(normalizeScConnection(proxy)).toEqual(proxy)
    expect(normalizeScConnection({ ...proxy, proxy: 'https://Music.Example:443/' }).proxy).toBe('https://music.example:443')
    for (const bad of ['https://foo', 'https://foo:0', 'http://a:100000', 'socks5://a:88;DIRECT', 'http://x:y@foo:80', 'https://foo:80/path']) {
      expect(() => normalizeScConnection({ ...proxy, proxy: bad })).toThrow()
    }
  })

  it('маршрутизирует сайт, каталог, аудио и CAPTCHA, оставляя ВК и вход Google напрямую', () => {
    const config = scProxyConfig(proxy.proxy)
    const code = Buffer.from(config.pacScript!.split(',')[1], 'base64').toString()
    const find = runInNewContext(code + '\nFindProxyForURL', { dnsDomainIs: (h: string, d: string) => h.endsWith(d) })
    for (const host of ['soundcloud.com', 'secure.soundcloud.com', 'API-V2.SOUNDCLOUD.COM.', 'cf-media.sndcdn.com', 'a.soundcloud.cloud', 'www.google.com', 'recaptcha.google.com', 'www.gstatic.com', 'www.recaptcha.net']) {
      expect(find('', host)).toBe('SOCKS5 127.0.0.1:1080')
    }
    for (const host of ['vk.com', 'accounts.google.com', 'mail.google.com', 'appleid.apple.com', 'www.google.com.example.com', 'other.gstatic.com', 'example-soundcloud.com', 'sndcdn.com.example.com']) {
      expect(find('', host)).toBe('DIRECT')
    }
  })

  it('откатывает маршрут при ошибке применения и даёт повторить', async () => {
    const session = {
      setProxy: vi.fn(async () => {}),
      closeAllConnections: vi.fn(async () => {}),
      resolveProxy: vi.fn(async () => 'DIRECT')
    }
    const save = vi.fn()
    const changed = vi.fn()
    const conn = new ScConnection(session, '', save, changed, vi.fn(), vi.fn())
    try {
      await expect(conn.set(proxy)).rejects.toThrow()
      expect(session.setProxy).toHaveBeenLastCalledWith({ mode: 'system' })
      expect(save).not.toHaveBeenCalled()
      session.resolveProxy.mockResolvedValue('SOCKS5 127.0.0.1:1080')
      expect(await conn.set(proxy)).toMatchObject({ ...proxy, mediaBase: expect.stringMatching(/^http:\/\/127\.0\.0\.1:/) })
      expect(save).toHaveBeenCalledWith(proxy)
      expect(changed).toHaveBeenCalledTimes(1)
      const standard = { mode: 'system', proxy: proxy.proxy } as const
      expect(await conn.set(standard)).toMatchObject(standard)
      expect(save).toHaveBeenLastCalledWith(standard)
      expect(session.setProxy).toHaveBeenLastCalledWith({ mode: 'system' })
      expect(conn.mediaUrl(audio)).toBe(audio)
    } finally { conn.stop() }
  })
})

describe('локальный поток SoundCloud', () => {
  it('передаёт фрагменты, Range и подпись, ограничивает адреса и закрывает доступ без ключа', async () => {
    const fetchMedia = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('first.m3u8')) return new Response('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key"\nsong.mp3?sig=abc\nhttps://blocked.example/other.mp3\n')
      const range = new Headers(init?.headers).get('range')
      return new Response('123', { status: range ? 206 : 200, headers: { 'Content-Type': 'audio/mpeg', 'Content-Range': 'bytes 4-6/7' } })
    })
    const relay = await startScMediaRelay(fetchMedia)
    try {
      const playlist = scMediaSource('https://cf-media.sndcdn.com/folder/first.m3u8', relay.base)
      const text = await (await fetch(playlist)).text()
      expect(text).toContain(scMediaSource(audio, relay.base))
      expect(text).toContain('URI="' + relay.base + '/cf-media.sndcdn.com/folder/key"')
      expect(text).toContain(relay.base + '/blocked')
      const part = await fetch(scMediaSource(audio, relay.base), { headers: { Range: 'bytes=4-6' } })
      expect(part.status).toBe(206)
      expect(part.headers.get('Content-Range')).toBe('bytes 4-6/7')
      expect(await part.text()).toBe('123')
      expect(fetchMedia).toHaveBeenLastCalledWith(audio, expect.objectContaining({ credentials: 'omit', headers: { Range: 'bytes=4-6' } }))
      const bad = await fetch(new URL(relay.base).origin + '/fake/cf-media.sndcdn.com/foo.mp3')
      expect(bad.status).toBe(404)
      const outside = await fetch(relay.base + '/127.0.0.1/here')
      expect(outside.status).toBe(404)
    } finally { relay.close() }
  })

  it('отклоняет редирект за пределы SoundCloud', async () => {
    const fetchMedia = vi.fn(async () => Response.redirect('https://example.org/out'))
    await expect(fetchScMedia(fetchMedia, audio, {})).rejects.toThrow()
    expect(fetchMedia).toHaveBeenCalledTimes(1)
  })

  it('проверяет звук по фрагменту и не считает HTML аудио', async () => {
    const fetchMedia = vi.fn(async (url: string) => url.endsWith('.m3u8')
      ? new Response('#EXTM3U\nsong.mp3?sig=abc\n')
      : new Response('123', { headers: { 'content-type': 'audio/mpeg' } }))
    const signal = AbortSignal.timeout(1000)
    expect(await probeScAudio(fetchMedia, 'https://cf-media.sndcdn.com/folder/first.m3u8', signal)).toBe(true)
    expect(fetchMedia).toHaveBeenLastCalledWith(audio, expect.objectContaining({ headers: { Range: 'bytes=0-2047' } }))
    expect(await probeScAudio(async () => new Response('<html/>'), audio, signal)).toBe(false)
  })
})
