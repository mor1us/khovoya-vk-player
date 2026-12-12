import { create } from 'zustand'
import type { Track, Playlist } from '../../shared/types'
import { loadLocal, localPlaylists } from './localPlaylists'

export type ForYou = { title: string; big?: boolean; playlists: Playlist[] }

type Lib = {
  forYou: ForYou[] | null
  forYouFailed: boolean
  loadForYou(force?: boolean): Promise<void>
  mine: Track[]
  mineLoaded: boolean
  playlists: Playlist[]
  error: string | null
  loadMine(force?: boolean): Promise<Track[]>
  loadPlaylists(force?: boolean): Promise<Playlist[]>
  isMine(id: string): boolean
  setMine(t: Track[]): void
  setPlaylists(p: Playlist[]): void
  resetAccount(): void
}

let accountRevision = 0
let forYouRequest: Promise<void> | null = null

export const useLibrary = create<Lib>((set, get) => ({
  forYou: null,
  forYouFailed: false,
  loadForYou(force) {
    if (forYouRequest) return forYouRequest
    if (get().forYou && !force) return Promise.resolve()
    const revision = accountRevision
    set({ forYouFailed: false })
    forYouRequest = window.api.invoke('vk:forYou').then((forYou) => {
      if (revision === accountRevision) set({ forYou })
    }).catch(() => {
      if (revision === accountRevision) set({ forYouFailed: true })
    }).finally(() => {
      if (revision === accountRevision) forYouRequest = null
    })
    return forYouRequest
  },
  mine: [], mineLoaded: false, playlists: [], error: null,
  async loadMine(force) {
    if (get().mineLoaded && !force) return get().mine
    const revision = accountRevision
    try { const mine = await window.api.invoke('vk:myTracks'); if (revision === accountRevision) set({ mine, mineLoaded: true, error: null }) }
    catch (e) { if (revision === accountRevision) set({ error: (e as Error).message }) }
    return get().mine
  },
  async loadPlaylists(force) {
    if (get().playlists.length && !force) return get().playlists
    const revision = accountRevision
    await loadLocal().catch(() => {})
    if (revision !== accountRevision) return get().playlists
    try { const remote = await window.api.invoke('vk:playlists'); if (revision === accountRevision) set({ playlists: [...localPlaylists(), ...remote] }) }
    catch (e) { if (revision === accountRevision) set({ error: (e as Error).message, playlists: [...localPlaylists(), ...get().playlists.filter((x) => !x.local)] }) }
    return get().playlists
  },
  isMine(id) { return get().mine.some((t) => t.id === id) },
  setMine(mine) { set({ mine }) },
  setPlaylists(playlists) { set({ playlists }) },
  resetAccount() {
    accountRevision++
    forYouRequest = null
    set({ forYou: null, forYouFailed: false, mine: [], mineLoaded: false, playlists: [], error: null })
  }
}))
