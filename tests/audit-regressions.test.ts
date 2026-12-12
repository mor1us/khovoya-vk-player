import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Playlist, Track } from '../src/shared/types'
import { Queue } from '../src/renderer/player/queue'
import type { PlayerState } from '../src/renderer/store/player'

vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
})
vi.mock('../src/renderer/store/playerInstance', () => ({ player: {} }))

import { bindWave } from '../src/renderer/store/wave'
import { useLibrary } from '../src/renderer/store/library'
import { clearPlaylistCache, loadPlaylistTracks } from '../src/renderer/store/playlists'
import { localCreate, localSetTracks, localTracks } from '../src/renderer/store/localPlaylists'
import { waitForWavePair } from '../src/renderer/wave/picker'

const makeTrack = (id: string): Track => ({ id, ownerId: 1, vkId: 1, title: id, artist: 'A', duration: 60, available: true, url: '' })
const playlist: Playlist = { id: 9, ownerId: 1, title: 'Плейлист', count: 1, coverUrls: [], isMine: false, updatedAt: 0 }

describe('источники очереди и сохранённые данные', () => {
  const invoke = vi.fn()
  beforeEach(() => {
    invoke.mockReset().mockResolvedValue(undefined)
    vi.stubGlobal('window', { api: { invoke } })
    useLibrary.getState().resetAccount()
    clearPlaylistCache()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('отбрасывает готовую пачку Волны, когда уже играет новый плейлист', async () => {
    const append = vi.fn()
    let finish!: (tracks: Track[]) => void
    const load = vi.fn(() => new Promise<Track[]>((resolve) => { finish = resolve }))
    let source = 'wave:mix'
    let queue = new Queue([makeTrack('a')], 0, source)
    const wave = bindWave(load, { getState: () => ({ source, queue, append }) as unknown as PlayerState })
    const filling = wave.onQueueLow(2)
    await wave.onQueueLow(2)
    expect(load).toHaveBeenCalledTimes(1)
    source = 'pl:Плейлист'
    queue = new Queue([makeTrack('b')], 0, source)
    finish([makeTrack('новый')])
    await filling
    expect(append).not.toHaveBeenCalled()
  })

  it('использует готовую пачку, если второй сервис не успел ответить', async () => {
    vi.useFakeTimers()
    try {
      let finishSlow!: (tracks: string[]) => void
      const slow = new Promise<string[]>((resolve) => { finishSlow = resolve })
      const result = waitForWavePair([slow, Promise.resolve(['sc'])], 1, 200)
      await vi.advanceTimersByTimeAsync(200)
      const pair = await result
      finishSlow(['vk'])
      await Promise.resolve()
      expect(pair).toEqual([[], ['sc']])
    } finally { vi.useRealTimers() }
  })

  it('хранит отдельно одинаковые номера плейлистов у разных владельцев и сервисов', async () => {
    invoke.mockImplementation(async (channel: string, value: Playlist) =>
      [makeTrack(channel === 'scacc:playlistTracks' ? 'sc' : String(value.ownerId))])
    const owned = { ...playlist, ownerId: 2 }
    const sc = { ...playlist, sc: true }
    expect((await loadPlaylistTracks(playlist))[0].id).toBe('1')
    expect((await loadPlaylistTracks(owned))[0].id).toBe('2')
    expect((await loadPlaylistTracks(sc))[0].id).toBe('sc')
    expect((await loadPlaylistTracks(playlist))[0].id).toBe('1')
    expect(invoke).toHaveBeenCalledTimes(3)
  })

  it('восстанавливает «Для тебя» после сетевой ошибки и не принимает ответ после выхода', async () => {
    const data = [{ title: 'Сборник', playlists: [playlist] }]
    invoke.mockRejectedValueOnce(new Error('нет сети')).mockResolvedValueOnce(data)
    const library = useLibrary.getState()
    await library.loadForYou()
    expect(useLibrary.getState()).toMatchObject({ forYou: null, forYouFailed: true })
    await library.loadForYou()
    expect(useLibrary.getState().forYou).toEqual(data)
    let finish!: (items: typeof data) => void
    invoke.mockImplementationOnce(() => new Promise<typeof data>((resolve) => { finish = resolve }))
    const pending = library.loadForYou(true)
    library.resetAccount()
    finish(data)
    await pending
    expect(useLibrary.getState().forYou).toBeNull()
  })

  it('сохраняет старый локальный плейлист при отказе диска и позволяет повторить запись', async () => {
    invoke.mockImplementation(async (channel: string) => channel === 'lpl:get' ? [] : undefined)
    const first = makeTrack('a')
    const second = makeTrack('b')
    const p = await localCreate('Список', [first])
    invoke.mockRejectedValueOnce(new Error('диск недоступен'))
    await expect(localSetTracks(p.id, (tracks) => [...tracks, second])).rejects.toThrow('диск недоступен')
    expect(localTracks(p.id)).toEqual([first])
    await localSetTracks(p.id, (tracks) => [...tracks, second])
    expect(localTracks(p.id)).toEqual([first, second])
  })
})
