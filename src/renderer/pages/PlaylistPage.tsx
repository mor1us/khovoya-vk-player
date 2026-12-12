import { PlaylistActions } from '../ui/PlaylistActions'
import { rememberPlaylist } from '../store/sourceNav'
import { ask, confirmAsk } from '../ui/Dialog'
import { useEffect, useMemo, useState } from 'react'
import type { Track } from '../../shared/types'
import { useUi } from '../store/ui'
import { useLibrary } from '../store/library'
import { usePlTracks, loadPlaylistTracks, reorderInPlaylist, renamePlaylist, deletePlaylist } from '../store/playlists'
import { playlistKey } from '../store/playlistLogic'
import { useDownloads } from '../store/downloads'
import { player } from '../store/playerInstance'
import { Cover } from '../ui/Cover'
import { VirtualTrackList } from '../ui/VirtualTrackList'
import { fmtTotal, plural } from '../ui/format'
import { playPlaylist } from '../ui/Crates'
import { isPhone } from '../ui/layout'
import * as I from '../ui/icons'

type Sort = 'default' | 'title' | 'artist' | 'added'

export function PlaylistPage() {
  const phone = isPhone()
  const ref = useUi((s) => s.playlist)
  const key = ref ? playlistKey(ref) : ''
  const p = useLibrary((s) => s.playlists.find((x) => playlistKey(x) === key)) ?? ref
  const tracks = usePlTracks((s) => s.byId[key])
  const loading = usePlTracks((s) => s.loading[key])
  const [q, setQ] = useState('')
  const [phoneSort, setPhoneSort] = useState<Sort>('default')
  const [failure, setFailure] = useState<{ key: string; message: string }>()
  const err = failure?.key === key ? failure.message : ''
  useEffect(() => {
    let active = true
    if (ref) void loadPlaylistTracks(ref).then(() => { if (active) setFailure(undefined) })
      .catch((e) => { if (active) setFailure({ key, message: (e as Error).message }) })
    return () => { active = false }
  }, [ref, key])

  const list = useMemo(() => {
    let l: Track[] = tracks ?? []
    const s = q.trim().toLowerCase()
    if (s) l = l.filter((t) => (t.artist + ' ' + t.title).toLowerCase().includes(s))
    const cmp = { title: (a: Track, b: Track) => a.title.localeCompare(b.title, 'ru'), artist: (a: Track, b: Track) => a.artist.localeCompare(b.artist, 'ru'), added: (a: Track, b: Track) => (b.addedAt ?? 0) - (a.addedAt ?? 0) }
    if (phone && phoneSort !== 'default') l = [...l].sort(cmp[phoneSort])
    return l
  }, [tracks, q, phone, phoneSort])

  if (!p) return <div className="page"><div className="empty-state">Плейлист не найден</div></div>
  const total = (tracks ?? []).reduce((a, t) => a + t.duration, 0)
  const canReorder = p.isMine && !q && (!phone || phoneSort === 'default')

  async function edit() {
    const name = await ask('Название плейлиста', p!.title, 'Сохранить')
    if (name?.trim() && name.trim() !== p!.title) await renamePlaylist(p!, name.trim())
  }
  async function remove() {
    if (await confirmAsk(`Удалить плейлист «${p!.title}»?`, 'Удалить', true) && await deletePlaylist(p!)) useUi.getState().go('playlists')
  }

  return (
    <div className="page fill">
      <button className="back" onClick={() => useUi.getState().back()}><I.IBack size={16} />Назад</button>
      <div className="plhead">
        <Cover className="big" url={p.coverUrls[0]} seed={'pl' + p.id} />
        <div className="info">
          <span className="k">{p.sc ? 'Плейлист SoundCloud' : p.local ? 'Плейлист Хвои · ВК + SoundCloud' : p.isMine ? 'Твой плейлист' : 'Плейлист'}</span>
          <h1 title={p.title}>{p.title}</h1>
          <span className="meta">{p.count} {plural(p.count, 'трек', 'трека', 'треков')}{total ? ` · ${fmtTotal(total)}` : ''}</span>
          <div className="btns">
            <button className="btn-s g" onClick={() => void playPlaylist(p)}><I.IPlay size={14} />Играть</button>
            <button className="btn-s" onClick={() => void playPlaylist(p, true)}><I.IShuffle size={14} />Перемешать</button>
            {!p.sc && !p.local && <button className="btn-s" disabled={!tracks?.some((t) => t.available)} onClick={() => tracks && void useDownloads.getState().start(tracks)}><I.IDown size={14} />Скачать всё</button>}
            {(p.sc || p.local) && tracks && <PlaylistActions title={p.title} tracks={tracks} local={!!p.sc} />}
            {p.isMine && <button className="btn-s" onClick={() => void edit()}>Переименовать</button>}
            {p.isMine && <button className="btn-s" onClick={() => void remove()}>Удалить</button>}
          </div>
        </div>
      </div>
      <div className="ph" style={{ marginBottom: 10 }}>
        <input className="filter" placeholder="Поиск в плейлисте" value={q} onChange={(e) => setQ(e.target.value)} />
        {phone && <select className="filter" value={phoneSort} onChange={(e) => setPhoneSort(e.target.value as Sort)}>
          <option value="default">{p.sc ? 'Как на SoundCloud' : p.local ? 'Как в плейлисте' : 'Как в ВК'}</option><option value="added">По дате добавления</option><option value="title">По названию</option><option value="artist">По артисту</option>
        </select>}
        {p.isMine && (canReorder || phone) && <span className="hint">{canReorder ? 'Перетаскивай треки, чтобы поменять порядок' : 'Порядок меняется только при сортировке по умолчанию'}</span>}
      </div>
      {err && <div className="empty-state">{err}</div>}
      {loading && !tracks && [0, 1, 2, 3].map((i) => <div key={i} className="skeleton" />)}
      {tracks && (list.length
        ? <VirtualTrackList tracks={list} ctxPlaylist={p} showSrc={p.local || p.sc} onPlay={(t) => { rememberPlaylist(p); void player.getState().playList(list, t.id, `pl:${p.title}`) }} onReorder={canReorder ? (id, to) => void reorderInPlaylist(p, id, to) : undefined} />
        : <div className="empty-state">{q ? 'Ничего не нашлось' : 'В плейлисте пока пусто. Перетащи сюда треки или добавь через меню «…»'}</div>)}
    </div>
  )
}
