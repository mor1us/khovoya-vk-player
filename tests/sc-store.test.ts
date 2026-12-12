import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSc } from '../src/renderer/store/sc'
import type { Track } from '../src/shared/types'

const track: Track = { id: 'sc_1', ownerId: 0, vkId: 1, title: 'Song', artist: 'Band', duration: 100, url: '', available: true, src: 'sc' }

describe('SoundCloud likes store', () => {
  const invoke = vi.fn()

  beforeEach(() => {
    invoke.mockReset().mockResolvedValue(undefined)
    vi.stubGlobal('window', { api: { invoke } })
    useSc.setState({ likes: [], accLikes: [track], me: { id: 7, name: 'User' }, loaded: true, accError: '' })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('restores account like state when unlike fails on SoundCloud', async () => {
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'scacc:like') throw new Error('нет связи')
      return undefined
    })
    await expect(useSc.getState().toggle(track)).rejects.toThrow('В Хвое лайк снят, а на SoundCloud — нет')
    expect(useSc.getState().accLikes).toEqual([track])
    expect(useSc.getState().isLiked(track.id)).toBe(true)
  })

  it('keeps the successful change on a different like when a pending unlike fails', async () => {
    const other = { ...track, id: 'sc_2', vkId: 2 }
    let reject!: (error: Error) => void
    invoke.mockImplementation(async (channel: string, item: Track) => {
      if (channel === 'scacc:like' && item.id === track.id) return new Promise((_resolve, fail) => { reject = fail })
    })
    const failed = useSc.getState().toggle(track)
    const handled = expect(failed).rejects.toThrow('нет связи')
    await vi.waitFor(() => expect(reject).toBeTypeOf('function'))
    await expect(useSc.getState().toggle(other)).resolves.toBe(true)
    reject(new Error('нет связи'))
    await handled
    expect(useSc.getState().accLikes.map((t) => t.id)).toEqual([track.id, other.id])
  })

  it('ignores a feed response that arrives after logout', async () => {
    let resolve!: (tracks: Track[]) => void
    invoke.mockImplementation(async (channel: string) => {
      if (channel === 'scacc:feed') return new Promise<Track[]>((done) => { resolve = done })
    })
    const feed = useSc.getState().loadFeed()
    await useSc.getState().logout()
    resolve([track])
    await feed
    expect(useSc.getState()).toMatchObject({ me: null, feed: null })
  })

  it('keeps the previous likes when their file cannot be saved', async () => {
    useSc.setState({ likes: [track], me: null, accLikes: [] })
    invoke.mockRejectedValueOnce(new Error('диск недоступен'))
    await expect(useSc.getState().toggle(track)).rejects.toThrow('диск недоступен')
    expect(useSc.getState().likes).toEqual([track])
  })
})
