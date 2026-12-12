import { ask } from './Dialog'
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import type { Playlist, Track } from '../../shared/types'
import { useLibrary } from '../store/library'
import { useWave } from '../store/wave'
import { useUi } from '../store/ui'
import { mainName } from './Artists'
import { useDownloads } from '../store/downloads'
import { player } from '../store/playerInstance'
import { addToPlaylist, createPlaylistWith, removeFromPlaylist } from '../store/playlists'
import { playlistKey } from '../store/playlistLogic'
import { canOpenSource, openSource } from '../store/sourceNav'
import { sourceParts } from './source'
import { SrcBadge } from './SrcBadge'
import * as I from './icons'

type M = { tracks: Track[]; x: number; y: number; ctxPlaylist?: Playlist } | null
export const useMenu = create<{ m: M; open(m: M): void }>((set) => ({ m: null, open: (m) => set({ m }) }))

export function openTrackMenu(e: React.MouseEvent, tracks: Track[], ctxPlaylist?: Playlist) {
  e.preventDefault(); e.stopPropagation()
  useMenu.getState().open({ tracks, x: e.clientX, y: e.clientY, ctxPlaylist })
}

export function TrackMenu() {
  const m = useMenu((s) => s.m)
  const playlists = useLibrary((s) => s.playlists)
  const [expandedFor, setExpandedFor] = useState<M>(null)
  const sub = !!m && expandedFor === m
  useEffect(() => {
    if (!m) return
    const close = () => useMenu.getState().open(null)
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('click', close); window.addEventListener('blur', close); window.addEventListener('keydown', esc); window.addEventListener('resize', close)
    return () => { window.removeEventListener('click', close); window.removeEventListener('blur', close); window.removeEventListener('keydown', esc); window.removeEventListener('resize', close) }
  }, [m])
  if (!m) return null
  const { tracks } = m
  const one = tracks.length === 1 ? tracks[0] : null
  const artist = one && (one.src === 'sc'
    ? { src: 'sc' as const, name: one.artistProfileName || one.artist, id: one.artistId }
    : { src: 'vk' as const, name: one.artists?.[0]?.name ?? mainName(one.artist), id: one.artists?.[0]?.id })
  const lib = useLibrary.getState()
  const inMine = one ? lib.isMine(one.id) : false
  const source = player.getState().source
  const isCurrent = !!one && player.getState().current?.id === one.id
  const vkOnly = tracks.every((t) => t.src !== 'sc') // в ВК можно добавить только треки ВК
  const toast = useUi.getState().toast
  const run = (f: () => Promise<unknown> | void) => { useMenu.getState().open(null); Promise.resolve(f()).catch((e) => toast((e as Error).message)) }
  const width = Math.min(256, window.innerWidth - 16)
  const left = Math.max(8, Math.min(m.x, window.innerWidth - width - 8))
  const top = Math.max(8, Math.min(m.y, window.innerHeight - 328))
  return (
    <div className="menu track-menu" style={{ left, top, width, maxHeight: window.innerHeight - top - 8 }} onClick={(e) => e.stopPropagation()}>
      {tracks.length > 1 && <div className="lbl">Выбрано: {tracks.length}</div>}
      <button onClick={() => run(() => player.getState().append(tracks.filter((t) => t.available)))}><span className="ico"><I.IQueue size={15} /></span>В конец очереди</button>
      {one && vkOnly && <button onClick={() => run(async () => {
        toast(await useWave.getState().toggleLike(one))
      })}><span className="ico"><I.IHeart size={15} on={inMine} /></span>{inMine ? 'Убрать из моей музыки' : 'Добавить в мою музыку'}</button>}
      <button aria-expanded={sub} onClick={() => setExpandedFor(sub ? null : m)}><span className="ico"><I.IPlus size={15} /></span>Добавить в плейлист <I.IForward size={14} /></button>
      {sub && <div className="sub">
        {vkOnly && <button onClick={() => run(async () => { const name = await ask('Новый плейлист ВК', '', 'Создать'); if (name) await createPlaylistWith(name, tracks) })}><span className="ico"><I.IPlus size={15} /></span>Новый плейлист ВК</button>}
        <button onClick={() => run(async () => { const name = await ask('Новый плейлист Хвои (ВК + SoundCloud)', '', 'Создать'); if (name) await createPlaylistWith(name, tracks, true) })}><span className="ico"><I.IPlus size={15} /></span>Новый плейлист Хвои</button>
        {playlists.filter((p) => p.isMine && (vkOnly || p.local)).map((p) => <button key={playlistKey(p)} onClick={() => run(() => addToPlaylist(p, tracks))}>{p.local ? <span className="khb">ХВОЯ</span> : <span className="ico" />}{p.title}</button>)}
      </div>}
      {m.ctxPlaylist?.isMine && <button onClick={() => run(() => removeFromPlaylist(m.ctxPlaylist!, tracks))} className="bad"><span className="ico"><I.IX size={14} /></span>Убрать из этого плейлиста</button>}
      <div className="sep" />
      <button onClick={() => run(() => useDownloads.getState().start(tracks))}><span className="ico"><I.IDown size={15} /></span>Скачать{tracks.length > 1 ? ` (${tracks.length})` : ''}</button>
      {one && <button onClick={() => run(() => { useUi.getState().setSearchWhere('sc'); useUi.getState().submit(`${one.artist.split(/,|&| feat/i)[0].trim()} ${one.title.replace(/\(.*?\)|\[.*?\]/g, '').trim()} remix`) })}><span className="ico"><I.ISearch size={15} /></span>Найти ремиксы на SoundCloud</button>}
      {one?.link && <button onClick={() => run(() => { window.open(one.link, '_blank') })}><span className="ico"><SrcBadge src="sc" /></span>Открыть на SoundCloud</button>}
      {one?.album && <button onClick={() => run(() => useUi.getState().openPlaylist({ id: one.album!.id, ownerId: one.album!.ownerId, accessKey: one.album!.accessKey, title: one.album!.title, count: 0, coverUrls: one.coverUrl ? [one.coverUrl] : [], isMine: false, updatedAt: 0 }))}><span className="ico"><I.IList size={15} /></span>Перейти к альбому «{one.album.title}»</button>}
      {one && isCurrent && canOpenSource(source) && <button onClick={() => run(() => openSource(source))}><span className="ico"><I.IBack size={15} /></span>Перейти туда, откуда играет: {sourceParts(source).name}</button>}
      {artist && <button onClick={() => run(() => useUi.getState().openArtist(artist))}><span className="ico"><I.IUser size={15} /></span>Открыть «{artist.name}»</button>}
    </div>
  )
}
