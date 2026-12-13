import { useEffect, useRef, useState } from 'react'
import type { Playlist, ScArtist, Track } from '../../shared/types'
import { uniqueBy } from '../../shared/list'
import { useUi } from '../store/ui'
import { player } from '../store/playerInstance'
import { VirtualTrackList } from '../ui/VirtualTrackList'
import { Crates } from '../ui/Crates'
import { SrcBadge } from '../ui/TrackRow'
import { Cover } from '../ui/Cover'
import { KEYWORDS, TAGS, withKeyword, activeKeyword } from '../ui/searchTags'
import { mergeSources } from '../ui/mergeSearch'
import { asPlaylist } from '../store/sc'
import { ScLink, isScUrl } from './ScLink'
import { useHScroll, Arrows } from '../ui/HScroll'
import { isPhone } from '../ui/layout'
import { ScConnectionButtons } from '../ui/ScConnection'
import { useScConnection } from '../store/scConnection'

type Where = 'all' | 'vk' | 'sc'

/** Ссылка SoundCloud — открываем её, иначе обычный поиск. */
export function Search() {
  const q = useUi((s) => s.submitted)
  return isScUrl(q) ? <ScLink url={q} /> : <SearchResults key={q} q={q} />
}

function SearchResults({ q }: { q: string }) {
  const [res, setRes] = useState<{ tracks: Track[]; playlists: Playlist[] } | null>(null)
  const [err, setErr] = useState('')
  const [byDate, setByDate] = useState(false)
  const [sc, setSc] = useState<Track[] | null>(null)
  const [scErr, setScErr] = useState('')
  const [scPl, setScPl] = useState<Playlist[]>([])
  const [scPeople, setScPeople] = useState<{ query: string; users: ScArtist[] }>()
  const where = useUi((s) => s.searchWhere)
  const scRevision = useScConnection((s) => s.revision)
  const showScPeople = where !== 'vk' && !isPhone()
  const [noMixes, setNoMixes] = useState(localStorage.getItem('noMixes') === '1')
  const toggleNoMixes = () => { localStorage.setItem('noMixes', noMixes ? '0' : '1'); setNoMixes(!noMixes) }
  const pickWhere = (w: Where) => useUi.getState().setSearchWhere(w)
  const kw = activeKeyword(q)
  const scroll = useRef<HTMLDivElement>(null)
  const vkRow = useHScroll()
  const scRow = useHScroll()
  useEffect(() => {
    if (!q) return
    let alive = true
    setRes(null); setErr('')
    window.api.invoke('vk:search', q, 0, byDate)
      .then((r) => alive && setRes(r)).catch((e) => alive && setErr((e as Error).message))
    return () => { alive = false }
  }, [q, byDate])
  useEffect(() => { // SoundCloud ищем параллельно; не ответил — просто показываем ВК
    if (!q) return
    let alive = true
    setSc(null); setScErr('')
    window.api.invoke('sc:search', q).then((r) => alive && setSc(byDate ? [...r].sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0)) : r)).catch((e) => { if (alive) { setSc([]); setScErr((e as Error).message) } })
    return () => { alive = false }
  }, [q, byDate, scRevision])
  useEffect(() => { // плейлисты SoundCloud — отдельным рядом
    if (!q) return
    let alive = true
    setScPl([])
    window.api.invoke('sc:searchPlaylists', q).then((r) => alive && setScPl(r.map(asPlaylist))).catch(() => {})
    return () => { alive = false }
  }, [q, scRevision])
  useEffect(() => {
    if (!q || !showScPeople) return
    let alive = true
    setScPeople(undefined)
    window.api.invoke('sc:users', q, 6).then((users) => { if (alive) setScPeople({ query: q, users }) }).catch(() => {})
    return () => { alive = false }
  }, [q, showScPeople, scRevision])
  const vkTracks = res?.tracks ?? []
  const scTracks = sc ?? []
  const pending = (where !== 'sc' && !res && !err) || (where !== 'vk' && sc === null)
  const hasTrackResponse = (where !== 'sc' && !!res) || (where !== 'vk' && sc !== null && !scErr)
  const merged = where === 'vk' ? vkTracks : where === 'sc' ? scTracks : mergeSources(vkTracks, scTracks)
  const tracks = noMixes ? merged.filter((t) => !t.duration || t.duration <= 15 * 60) : merged // без часовых диджей-сетов
  // артисты из выдачи: у каждого значок, откуда он — ВК или SoundCloud
  const profiles = tracks.flatMap((t) => {
    const src: 'vk' | 'sc' = t.src ?? 'vk'
    const refs = src === 'sc' ? [{ name: t.artistProfileName || t.artist, id: t.artistId }] : t.artists?.length ? t.artists : t.artist.split(/,\s*|\s+(?:feat\.?|ft\.?)\s+/i).map((name) => ({ name: name.trim(), id: undefined }))
    return refs.map((a) => ({ ...a, src, cover: t.coverUrl, key: src + ':' + (a.id ?? a.name.toLowerCase()) }))
  })
  const foundPeople = showScPeople && scPeople?.query === q
    ? scPeople.users.map((a) => ({ name: a.name, id: a.id, src: 'sc' as const, link: a.link, cover: a.avatar, key: 'sc:' + (a.id ?? a.name.toLowerCase()) }))
    : []
  const trackProfiles = [...new Map(profiles.map((a) => [a.key, a])).values()]
  const artists = uniqueBy([...foundPeople, ...trackProfiles], (a) => a.key).slice(0, 10)
  return (
    <div className="page fill">
      <div className="ph"><h1>«{q}»</h1>{hasTrackResponse && <span className="cnt">{tracks.length} треков</span>}<span className="sp" />
        <div className="seg src">
          <button className={where === 'all' ? 'on' : ''} onClick={() => pickWhere('all')}>Везде</button>
          <button className={where === 'vk' ? 'on' : ''} onClick={() => pickWhere('vk')}><SrcBadge src="vk" />{err ? '—' : res ? vkTracks.length : '…'}</button>
          <button className={where === 'sc' ? 'on' : ''} onClick={() => pickWhere('sc')}><SrcBadge src="sc" />{scErr ? '—' : sc ? scTracks.length : '…'}</button>
        </div>
      </div>
      <div className="tags" style={{ marginBottom: 14 }}>
        <span className={'tag' + (!kw ? ' on' : '')} onClick={() => useUi.getState().submit(withKeyword(q, null))}>Все</span>
        {KEYWORDS.map((k) => <span key={k.q} className={'tag' + (kw === k.q ? ' on' : '')} onClick={() => useUi.getState().submit(withKeyword(q, kw === k.q ? null : k.q))}>{k.label}</span>)}
        <span className="tag-sep" />
        <span className={'tag' + (byDate ? ' on' : '')} onClick={() => setByDate(!byDate)}>Сначала новые</span>
        <span className={'tag' + (noMixes ? ' on' : '')} title="Убрать треки длиннее 15 минут (диджей-сеты, миксы)" onClick={toggleNoMixes}>Без миксов</span>
      </div>
      <div className="pagescroll" ref={scroll}>
      {err && where !== 'sc' && <div className="empty-state">{err}</div>}
      {scErr && where !== 'vk' && <div className="scdown sc-connection-banner"><SrcBadge src="sc" /><span>{scErr}</span><ScConnectionButtons /></div>}
      {artists.length > 0 && <div className="artists">{artists.map((a) => (
        <button key={a.key} className={a.src} title={a.src === 'sc' ? 'Профиль SoundCloud' : 'Артист ВКонтакте'}
          onClick={() => useUi.getState().openArtist(a)}>
          <Cover className="av" url={a.cover} seed={a.key} /><SrcBadge src={a.src} />{a.name}
        </button>))}</div>}
        {where !== 'sc' && res && res.playlists.length > 0 && <><div className="h"><h3><SrcBadge src="vk" />Плейлисты ВК</h3><Arrows s={vkRow} /></div><Crates list={res.playlists} rowRef={vkRow.ref} /><div style={{ height: 16 }} /></>}
        {where !== 'vk' && scPl.length > 0 && <><div className="h"><h3><SrcBadge src="sc" />Плейлисты SoundCloud</h3><Arrows s={scRow} /></div><Crates list={scPl} rowRef={scRow.ref} /><div style={{ height: 16 }} /></>}
        {tracks.length > 0 && <><div className="h"><h3>Треки</h3></div><VirtualTrackList tracks={tracks} showSrc scroller={scroll} onPlay={(t) => void player.getState().playList(tracks, t.id, `search:${q}`)} /></>}
        {!tracks.length && pending && [0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton" />)}
        {!tracks.length && !pending && hasTrackResponse && <>
          <div className="tags" style={{ marginBottom: 12 }}>{TAGS.slice(0, 8).map((t) => <span key={t} className="tag" onClick={() => useUi.getState().submit(t)}>#{t}</span>)}</div>
          <div className="empty-state">{artists.length ? 'Треки не найдены' : 'Ничего не нашлось'}</div>
        </>}
      </div>
    </div>
  )
}
