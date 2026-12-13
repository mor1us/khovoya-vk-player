import { useEffect, useState } from 'react'
import { useUi } from './store/ui'
import { useLibrary } from './store/library'
import { useWave, bindWave } from './store/wave'
import { player, playerHooks, usePlayer } from './store/playerInstance'
import { useStats } from './store/stats'
import { bindMedia } from './player/media'
import { Stage, MiniBar, toggleCurrentLike, dislikeCurrentTrack } from './ui/Stage'
import { TopBar, searchRef } from './ui/TopBar'
import { BottomBar } from './ui/BottomBar'
import { PhoneHeader } from './ui/PhoneHeader'
import { PhoneStage } from './ui/PhoneStage'
import { isPhone } from './ui/layout'
import { Login } from './pages/Login'
import { Pages } from './pages/Pages'
import { DialogHost } from './ui/Dialog'
import { applySettings } from './store/settings'
import { bindDiscord } from './store/discord'
import { useSc } from './store/sc'
import { loadScConnection } from './store/scConnection'
import { useHistory } from './store/history'
import { bindUpdates } from './store/updates'
import { UpdateBanner } from './ui/UpdateBanner'
import { Tooltips } from './ui/Tooltip'
import { bindDownloads } from './store/downloads'
import { useArtistSubscriptions } from './store/artistSubscriptions'
import { clearPlaylistCache } from './store/playlists'
import type { EventMap } from '../shared/ipc'

let booted = false
function boot() {
  if (booted) return
  booted = true
  player.getState().restore()
  bindDownloads()
  bindDiscord()
  bindUpdates()
  bindMedia(player, () => searchRef.current?.focus())
  const w = bindWave()
  playerHooks.trackChange.push(w.onTrackChange)
  playerHooks.queueLow.push((r) => void w.onQueueLow(r))
  playerHooks.notice.push((m) => useUi.getState().toast(m))
  playerHooks.trackStart.push((track) => { useHistory.getState().add(track); useStats.getState().played(track.id) })
  setInterval(() => { if (player.getState().playing) player.getState().persist() }, 5000)
  window.addEventListener('beforeunload', () => player.getState().persist())
  const applyWindowActivity = ({ background, renderIdle }: EventMap['sys:state']) => {
    const { current, position } = player.getState()
    useUi.setState((s) => ({
      background,
      idlePlayback: renderIdle ? s.idlePlayback ?? { trackId: current?.id, position } : null
    }))
    document.documentElement.classList.toggle('paused-ui', renderIdle)
  }
  window.api.on('sys:state', applyWindowActivity)
  if (!isPhone()) {
    applyWindowActivity({ background: document.hidden, renderIdle: document.hidden || !document.hasFocus() })
    void loadScConnection()
  }
  window.api.invoke('settings:get').then(applySettings).catch(() => {})
  window.api.on('tray:cmd', (c: string) => { if (c === 'toggle') void player.getState().toggle(); if (c === 'next') void player.getState().next(); if (c === 'previous') void player.getState().prev(); if (c === 'pause') player.getState().pause(); if (c === 'like') toggleCurrentLike(); if (c === 'dislike') dislikeCurrentTrack() })
}

function useWide() {
  const [wide, set] = useState(window.innerWidth >= 1100)
  useEffect(() => { const f = () => set(window.innerWidth >= 1100); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f) }, [])
  return wide
}

function CaptchaModal() {
  const [c, setC] = useState<{ sid: string; imageDataUrl: string } | null>(null)
  const [key, setKey] = useState('')
  useEffect(() => {
    const off = [
      window.api.on('vk:captcha', (x) => { setC(x); setKey('') }),
      // ВК уже не ждёт ответа (таймаут, новая капча, закрытое окно) — убираем картинку
      window.api.on('vk:captchaDone', () => setC(null))
    ]
    return () => off.forEach((f) => f())
  }, [])
  if (!c) return null
  const send = (k: string) => { void window.api.invoke('vk:captchaAnswer', k); setC(null) }
  return (
    <div className="modal"><form className="box" onSubmit={(e) => { e.preventDefault(); send(key) }}>
      <h3>ВК просит капчу</h3>
      <div className="captcha"><img src={c.imageDataUrl} alt="капча" /></div>
      <input className="field" autoFocus placeholder="Символы с картинки" value={key} onChange={(e) => setKey(e.target.value)} />
      <div className="ta">
        <button type="button" className="btn-s" onClick={() => send('')}>Отмена</button>
        <button className="btn-s g">Отправить</button>
      </div>
    </form></div>
  )
}

function Toasts() {
  const toasts = useUi((s) => s.toasts)
  const close = (id: number) => useUi.setState({ toasts: useUi.getState().toasts.filter((x) => x.id !== id) })
  return <div className="toasts">{toasts.map((t) => (
    <div key={t.id} className={'toast' + (t.action ? ' act' : '')}>
      <span>{t.text}</span>
      {t.action && <button onClick={() => { t.action!.run(); close(t.id) }}>{t.action.label} →</button>}
      {t.action?.dismissLabel && <button onClick={() => close(t.id)}>{t.action.dismissLabel}</button>}
    </div>))}</div>
}

function Offline() {
  const [on, set] = useState(navigator.onLine)
  useEffect(() => {
    const a = () => set(true), b = () => set(false)
    window.addEventListener('online', a); window.addEventListener('offline', b)
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b) }
  }, [])
  return on ? null : <div className="offline">Нет подключения — играют только скачанные треки</div>
}

export function App() {
  const session = useUi((s) => s.session)
  const phone = isPhone()
  const wide = useWide()
  const hasTrack = usePlayer((s) => !!s.current)
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    boot()
    window.api.invoke('auth:session').then((s) => useUi.getState().setSession(s)).catch(() => useUi.getState().setSession({ loggedIn: false })).finally(() => setChecking(false))
    return window.api.on('auth:lost', () => { useUi.getState().setSession({ loggedIn: false }); useUi.getState().toast('Сессия ВК закончилась, войди снова') })
  }, [])

  useEffect(() => {
    if (!session?.loggedIn) return
    void useLibrary.getState().loadMine()
    void useLibrary.getState().loadPlaylists()
    void useWave.getState().load()
    void useSc.getState().load()
  }, [session?.loggedIn])

  useEffect(() => {
    if (!phone && session?.loggedIn && session.userId) {
      void useArtistSubscriptions.getState().load('vk', session.userId).catch(() => {})
    }
  }, [phone, session?.loggedIn, session?.userId])

  async function logout() {
    await window.api.invoke('auth:logout')
    player.getState().pause()
    useLibrary.getState().resetAccount()
    clearPlaylistCache()
    useUi.getState().setSession({ loggedIn: false })
  }

  if (checking) return <div style={{ height: '100%' }} />
  if (!session?.loggedIn) return <><Login onDone={(r) => useUi.getState().setSession({ loggedIn: true, userName: r.userName, avatar: r.avatar, userId: r.userId })} /><Toasts /><Offline /><Tooltips /></>

  if (phone) return (
    <div className="app phone">
      <PhoneHeader onLogout={logout} />
      <main className="main"><Pages onLogout={logout} /></main>
      <div>{hasTrack && <PhoneStage />}<BottomBar /></div>
      <Toasts /><Offline /><CaptchaModal /><DialogHost />
    </div>
  )

  return (
    <div className={'app' + (wide ? '' : ' narrow')}>
      {wide && <Stage />}
      <main className="main"><TopBar onLogout={logout} /><Pages onLogout={logout} /></main>
      {!wide && hasTrack && <MiniBar />}
      <Toasts /><Offline /><CaptchaModal /><DialogHost /><UpdateBanner /><Tooltips />
    </div>
  )
}
