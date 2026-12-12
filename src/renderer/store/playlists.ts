import { create } from 'zustand'
import type { Playlist, Track } from '../../shared/types'
import { optimistic, planAdd, moveItem, playlistKey } from './playlistLogic'
import { useLibrary } from './library'
import { useUi } from './ui'
import { localCreate, localDelete, localRename, localSetTracks, localTracks } from './localPlaylists'

/** Обновить карточку плейлиста Хвои в списке (число треков, обложки). */
function syncLocal(p: Playlist | null) {
  if (!p) return
  const lib = useLibrary.getState()
  const key = playlistKey(p)
  lib.setPlaylists(lib.playlists.some((x) => playlistKey(x) === key) ? lib.playlists.map((x) => (playlistKey(x) === key ? p : x)) : [p, ...lib.playlists])
}
const hasSc = (ts: Track[]) => ts.some((t) => t.src === 'sc')

/** ВК может выдать одинаковый номер плейлиста у разных владельцев. */
export const usePlTracks = create<{ byId: Record<string, Track[]>; loading: Record<string, boolean> }>(() => ({ byId: {}, loading: {} }))
const pending = new Map<string, Promise<Track[]>>()

export async function loadPlaylistTracks(p: Playlist, force = false): Promise<Track[]> {
  const key = playlistKey(p)
  const s = usePlTracks.getState()
  if (p.local) { const tracks = localTracks(p.id); setTracks(p, tracks); return tracks }
  if (s.byId[key] && !force) return s.byId[key]
  const existing = pending.get(key)
  if (existing) return existing
  usePlTracks.setState({ loading: { ...s.loading, [key]: true } })
  const request = (p.sc ? window.api.invoke('scacc:playlistTracks', p.id) : window.api.invoke('vk:playlistTracks', p))
    .then((tracks) => {
      if (pending.get(key) !== request) return []
      setTracks(p, tracks)
      return tracks
    }).finally(() => {
      if (pending.get(key) !== request) return
      pending.delete(key)
      usePlTracks.setState((x) => ({ loading: { ...x.loading, [key]: false } }))
    })
  pending.set(key, request)
  return request
}

export function clearPlaylistCache() {
  pending.clear()
  usePlTracks.setState({ byId: {}, loading: {} })
}

const setTracks = (playlist: Playlist, tracks: Track[]) => usePlTracks.setState((x) => ({ byId: { ...x.byId, [playlistKey(playlist)]: tracks } }))
const bumpCount = (playlist: Playlist, d: number) => useLibrary.getState().setPlaylists(useLibrary.getState().playlists.map((p) => (playlistKey(p) === playlistKey(playlist) ? { ...p, count: Math.max(0, p.count + d) } : p)))
const fail = (m: string) => useUi.getState().toast(m)

export async function addToPlaylist(p: Playlist, tracks: Track[]): Promise<{ duplicate: boolean }> {
  if (!p.local && hasSc(tracks)) {
    const vk = tracks.filter((t) => t.src !== 'sc')
    fail('Треки SoundCloud в плейлист ВК не добавить — для них нужен плейлист Хвои')
    if (!vk.length) return { duplicate: false }
    tracks = vk
  }
  if (p.local) {
    let duplicate = false
    let added = false
    try {
      const saved = await localSetTracks(p.id, (current) => {
        const plan = planAdd(current.map((t) => t.id), tracks.map((t) => t.id))
        duplicate = plan.duplicate
        added = plan.toAdd.length > 0
        return added ? [...current, ...tracks.filter((t) => plan.toAdd.includes(t.id))] : current
      })
      if (!saved) throw new Error('Плейлист удалён')
      setTracks(p, localTracks(p.id)); syncLocal(saved)
      fail(added ? `Добавлено в «${p.title}»` : 'Уже есть в плейлисте')
    } catch { fail('Не удалось сохранить плейлист Хвои') }
    return { duplicate }
  }
  const current = usePlTracks.getState().byId[playlistKey(p)] ?? (await loadPlaylistTracks(p).catch(() => []))
  const { toAdd, duplicate } = planAdd(current.map((t) => t.id), tracks.map((t) => t.id))
  if (duplicate) fail(toAdd.length ? 'Часть треков уже есть в плейлисте — добавляю остальные' : 'Уже есть в плейлисте')
  if (!toAdd.length) return { duplicate: true }
  const add = tracks.filter((t) => toAdd.includes(t.id))
  const ok = await optimistic(
    () => { setTracks(p, [...current, ...add]); bumpCount(p, add.length); return current },
    () => window.api.invoke('pl:addTracks', p, toAdd),
    (prev) => { setTracks(p, prev); bumpCount(p, -add.length) }
  )
  if (ok) useUi.getState().toast(`Добавлено в «${p.title}»`)
  else fail('ВК не дал добавить трек. Попробуй ещё раз.')
  return { duplicate }
}

export async function removeFromPlaylist(p: Playlist, tracks: Track[]) {
  const current = usePlTracks.getState().byId[playlistKey(p)] ?? []
  const ids = new Set(tracks.map((t) => t.id))
  if (p.local) {
    try { syncLocal(await localSetTracks(p.id, (tracks) => tracks.filter((t) => !ids.has(t.id)))); setTracks(p, localTracks(p.id)) }
    catch { fail('Не удалось убрать трек из плейлиста Хвои') }
    return
  }
  const ok = await optimistic(
    () => { setTracks(p, current.filter((t) => !ids.has(t.id))); bumpCount(p, -ids.size); return current },
    () => window.api.invoke('pl:removeTracks', p, [...ids]),
    (prev) => { setTracks(p, prev); bumpCount(p, ids.size) }
  )
  if (!ok) fail('Не получилось убрать трек из плейлиста')
}

export async function reorderInPlaylist(p: Playlist, id: string, to: number) {
  if (p.local) {
    try {
      syncLocal(await localSetTracks(p.id, (current) => {
        const map = new Map(current.map((t) => [t.id, t]))
        return moveItem(current.map((t) => t.id), id, to).list.map((key) => map.get(key)!)
      }))
      setTracks(p, localTracks(p.id))
    } catch { fail('Не удалось сохранить порядок плейлиста Хвои') }
    return
  }
  const current = usePlTracks.getState().byId[playlistKey(p)] ?? []
  const mv = moveItem(current.map((t) => t.id), id, to)
  const map = new Map(current.map((t) => [t.id, t]))
  const track = map.get(id)
  if (!track) return
  const ok = await optimistic(
    () => { setTracks(p, mv.list.map((x) => map.get(x)!)); return current },
    () => window.api.invoke('pl:reorder', track, mv.before, mv.after, p),
    (prev) => setTracks(p, prev)
  )
  if (!ok) fail('ВК не дал поменять порядок')
}

/** local — плейлист Хвои. С треками SoundCloud создаём его сами: ВК их не примет. */
export async function createPlaylistWith(title: string, tracks: Track[], local = false): Promise<Playlist | null> {
  try {
    if (local || hasSc(tracks)) {
      const p = await localCreate(title, tracks)
      setTracks(p, localTracks(p.id)); syncLocal(p)
      useUi.getState().toast(`Плейлист Хвои «${title}» создан`)
      return p
    }
    const p = await window.api.invoke('pl:create', title)
    useLibrary.getState().setPlaylists([p, ...useLibrary.getState().playlists])
    setTracks(p, [])
    if (tracks.length) await addToPlaylist(p, tracks)
    return p
  } catch (e) { fail((e as Error).message || 'Не удалось создать плейлист'); return null }
}

export async function renamePlaylist(p: Playlist, title: string) {
  if (p.local) {
    try { syncLocal(await localRename(p.id, title)) }
    catch { fail('Не удалось переименовать плейлист Хвои') }
    return
  }
  const prev = useLibrary.getState().playlists
  const ok = await optimistic(
    () => { useLibrary.getState().setPlaylists(prev.map((x) => (playlistKey(x) === playlistKey(p) ? { ...x, title } : x))); return prev },
    () => window.api.invoke('pl:edit', p, title),
    (x) => useLibrary.getState().setPlaylists(x)
  )
  if (!ok) fail('Не удалось переименовать')
}

export async function deletePlaylist(p: Playlist) {
  if (p.local) {
    try {
      await localDelete(p.id)
      const lib = useLibrary.getState()
      lib.setPlaylists(lib.playlists.filter((x) => playlistKey(x) !== playlistKey(p)))
      return true
    } catch { fail('Не удалось удалить плейлист Хвои'); return false }
  }
  const prev = useLibrary.getState().playlists
  const ok = await optimistic(
    () => { useLibrary.getState().setPlaylists(prev.filter((x) => playlistKey(x) !== playlistKey(p))); return prev },
    () => window.api.invoke('pl:delete', p),
    (x) => useLibrary.getState().setPlaylists(x)
  )
  if (!ok) fail('Не удалось удалить плейлист')
  return ok
}
