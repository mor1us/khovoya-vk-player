import { create } from 'zustand'
import type { Playlist, ScMe, ScPlaylistRef, Track } from '../../shared/types'

export type { ScMe, ScPlaylistRef }

/**
 * SoundCloud в Хвое: лайки (на компе + из аккаунта, если вошёл), плейлисты и лента аккаунта.
 * Лайк сердечком сохраняется на компе всегда, а при входе — ещё и на SoundCloud.
 */
type Sc = {
  likes: Track[]          // лайки в Хвое (на компе)
  accLikes: Track[]       // лайки из аккаунта SoundCloud
  me: ScMe | null
  accPlaylists: Playlist[]
  feed: Track[] | null
  loaded: boolean
  accError: string
  load(): Promise<Track[]>
  loadAccount(force?: boolean): Promise<void>
  loadFeed(): Promise<void>
  login(): Promise<void>
  logout(): Promise<void>
  allLikes(): Track[]
  isLiked(id: string): boolean
  toggle(t: Track): Promise<boolean>
}

const strip = (t: Track): Track => ({ ...t, url: '' }) // ссылки на поток живут недолго — не храним
export const asPlaylist = (p: ScPlaylistRef): Playlist => ({ id: p.id, ownerId: 0, title: p.title, count: p.count, coverUrls: p.cover ? [p.cover] : [], isMine: false, updatedAt: 0, sc: true, subtitle: p.mine ? 'твой плейлист SoundCloud' : p.author ? `SoundCloud · ${p.author}` : 'лайкнутый плейлист SoundCloud' })

let accountRevision = 0
let accountRequest = 0
let feedRequest = 0
let accountLikesRevision = 0
let loadingLikes: Promise<Track[]> | null = null
let localWrites: Promise<unknown> = Promise.resolve()
const toggles = new Map<string, Promise<boolean>>()

const withLike = (tracks: Track[], id: string, value?: Track) => {
  const others = tracks.filter((t) => t.id !== id)
  return value ? [value, ...others] : others
}

export const useSc = create<Sc>((set, get) => ({
  likes: [], accLikes: [], me: null, accPlaylists: [], feed: null, loaded: false, accError: '',
  async load() {
    if (get().loaded) return get().allLikes()
    if (loadingLikes) return loadingLikes
    loadingLikes = window.api.invoke('scl:get').then((tracks) => {
      set({ likes: (tracks ?? []).filter((t) => t?.src === 'sc'), loaded: true })
      if (!get().me) void get().loadAccount()
      return get().allLikes()
    }).catch(() => get().allLikes()).finally(() => { loadingLikes = null })
    return loadingLikes
  },
  async loadAccount(force) {
    const request = ++accountRequest
    const active = () => request === accountRequest
    try {
      const me = await window.api.invoke('scacc:me')
      if (!active()) return
      const changed = get().me?.id !== me?.id
      if (changed) {
        accountRevision++
        set({ accLikes: [], accPlaylists: [], feed: null })
      }
      set({ me, accError: '' })
      if (!me || (!force && !changed && get().accLikes.length)) return
      const likesRevision = accountLikesRevision
      const [likes, pls] = await Promise.allSettled([
        window.api.invoke('scacc:likes'),
        window.api.invoke('scacc:playlists')
      ])
      if (!active()) return
      if (likes.status === 'fulfilled' && likesRevision === accountLikesRevision) set({ accLikes: likes.value })
      if (likes.status === 'rejected') set({ accError: (likes.reason as Error).message })
      if (pls.status === 'fulfilled') set({ accPlaylists: pls.value.map(asPlaylist) })
    } catch (e) { if (active()) set({ accError: (e as Error).message }) }
  },
  async loadFeed() {
    if (!get().me) return
    const revision = accountRevision
    const request = ++feedRequest
    const active = () => revision === accountRevision && request === feedRequest
    set({ feed: null })
    try { const feed = await window.api.invoke('scacc:feed'); if (active()) set({ feed }) }
    catch (e) { if (active()) set({ feed: [], accError: (e as Error).message }) }
  },
  async login() {
    const me = await window.api.invoke('scacc:login')
    if (me?.id !== get().me?.id) {
      accountRevision++
      set({ accLikes: [], accPlaylists: [], feed: null })
    }
    set({ me, accError: '' })
    await get().loadAccount(true)
  },
  async logout() {
    await window.api.invoke('scacc:logout')
    accountRevision++
    accountRequest++
    set({ me: null, accLikes: [], accPlaylists: [], feed: null, accError: '' })
  },
  allLikes() {
    const acc = get().accLikes
    const ids = new Set(acc.map((t) => t.id))
    return [...get().likes.filter((t) => !ids.has(t.id)), ...acc]
  },
  isLiked(id) { return get().likes.some((t) => t.id === id) || get().accLikes.some((t) => t.id === id) },
  toggle(t) {
    const prior = toggles.get(t.id)
    const revision = accountRevision
    const result = (prior?.catch(() => {}) ?? Promise.resolve()).then(async () => {
      const local = localWrites.then(async () => {
        await get().load()
        if (!get().loaded) throw new Error('Не удалось прочитать лайки Хвои')
        const on = !get().isLiked(t.id)
        const likes = withLike(get().likes, t.id, on ? strip(t) : undefined)
        await window.api.invoke('scl:set', likes)
        set({ likes })
        return on
      })
      localWrites = local.catch(() => {})
      const on = await local
      if (revision !== accountRevision || !get().me) return on
      const previous = get().accLikes.find((item) => item.id === t.id)
      accountLikesRevision++
      set({ accLikes: withLike(get().accLikes, t.id, on ? strip(t) : undefined) })
      try { await window.api.invoke('scacc:like', t, on) }
      catch (e) {
        if (revision === accountRevision) set({ accLikes: withLike(get().accLikes, t.id, previous) })
        throw new Error((on ? 'В Хвое лайк сохранён, а на SoundCloud — нет: ' : 'В Хвое лайк снят, а на SoundCloud — нет: ') + (e as Error).message, { cause: e })
      } finally { accountLikesRevision++ }
      return on
    }).finally(() => { if (toggles.get(t.id) === result) toggles.delete(t.id) })
    toggles.set(t.id, result)
    return result
  }
}))
