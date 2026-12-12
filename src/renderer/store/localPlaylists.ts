import type { LocalPl, Playlist, Track } from '../../shared/types'

/** Плейлисты Хвои: на компе, без ограничений ВК — можно смешивать треки ВК и SoundCloud. */
export type { LocalPl }

let list: LocalPl[] = []
let loaded = false
let loading: Promise<LocalPl[]> | null = null
let writes: Promise<unknown> = Promise.resolve()

const strip = (t: Track): Track => (t.src === 'sc' ? { ...t, url: '' } : t)

export async function loadLocal(): Promise<LocalPl[]> {
  if (loaded) return list
  if (loading) return loading
  loading = window.api.invoke('lpl:get').then((items) => {
    list = (items ?? []).filter((x) => x && typeof x.id === 'number')
    loaded = true
    return list
  }).finally(() => { loading = null })
  return loading
}

function update<T>(change: (current: LocalPl[]) => { next: LocalPl[]; value: T }): Promise<T> {
  const task = writes.then(async () => {
    const current = await loadLocal()
    const { next, value } = change(current)
    if (next !== current) {
      await window.api.invoke('lpl:set', next)
      list = next
    }
    return value
  })
  writes = task.catch(() => {})
  return task
}

export function asPlaylist(l: LocalPl): Playlist {
  const covers = [...new Set(l.tracks.map((t) => t.coverUrl).filter(Boolean) as string[])].slice(0, 4)
  return { id: l.id, ownerId: 0, title: l.title, count: l.tracks.length, coverUrls: covers, isMine: true, updatedAt: l.updatedAt, local: true }
}

export const localPlaylists = (): Playlist[] => list.map(asPlaylist)
export const localTracks = (id: number): Track[] => list.find((x) => x.id === id)?.tracks ?? []

/** id — отрицательные, чтобы не пересекаться с плейлистами ВК. */
export function localCreate(title: string, tracks: Track[] = []): Promise<Playlist> {
  return update((current) => {
    const now = Date.now()
    const id = current.reduce((candidate, item) => Math.min(candidate, item.id - 1), -now)
    const playlist: LocalPl = { id, title, tracks: tracks.map(strip), updatedAt: Math.floor(now / 1000) }
    return { next: [playlist, ...current], value: asPlaylist(playlist) }
  })
}

function edit(id: number, change: (item: LocalPl) => LocalPl): Promise<Playlist | null> {
  return update((current) => {
    const item = current.find((x) => x.id === id)
    if (!item) return { next: current, value: null }
    const next = change(item)
    return { next: next === item ? current : current.map((x) => x.id === id ? next : x), value: asPlaylist(next) }
  })
}

export function localSetTracks(id: number, change: (tracks: Track[]) => Track[]) {
  return edit(id, (item) => {
    const tracks = change(item.tracks)
    return tracks === item.tracks ? item : { ...item, tracks: tracks.map(strip), updatedAt: Math.floor(Date.now() / 1000) }
  })
}

export function localRename(id: number, title: string) { return edit(id, (item) => ({ ...item, title })) }
export function localDelete(id: number) { return update((current) => ({ next: current.filter((x) => x.id !== id), value: undefined })) }
