import { useEffect, useState } from 'react'
import type { ScConnectionMode } from '../../shared/scConnection'
import { loadScConnection, openScSettings, setScConnection, useScConnection } from '../store/scConnection'
import { isPhone } from './layout'

export function ScConnectionButtons() {
  const mode = useScConnection((s) => s.state?.mode)
  const busy = useScConnection((s) => s.busy)
  const error = useScConnection((s) => s.state?.error)
  if (isPhone()) return null
  return <div className="sc-connection-actions">
    {(!mode || mode === 'system' || error) && <button className="btn-s sco" disabled={busy}
      onClick={() => void setScConnection({ mode: 'local', proxy: useScConnection.getState().state?.proxy ?? '' })}>
      {busy ? 'Проверяю…' : 'Включить ByeDPI'}
    </button>}
    <button className="btn-s" onClick={openScSettings}>Настроить подключение</button>
  </div>
}

const modes: { key: ScConnectionMode; label: string }[] = [
  { key: 'local', label: 'ByeDPI' },
  { key: 'alternate', label: 'ByeDPI · способ 2' },
  { key: 'proxy', label: 'Свой прокси' },
  { key: 'system', label: 'Обычное подключение' }
]

export function ScConnectionSettings() {
  const { state, busy, result, error } = useScConnection()
  const [chosen, setChosen] = useState<ScConnectionMode>()
  const [proxy, setProxy] = useState<string>()
  useEffect(() => { void loadScConnection() }, [])
  if (!state) return <div className="item"><div className="l"><span>Загружаю способы подключения…</span></div></div>
  const mode = chosen ?? state.mode
  const address = proxy ?? state.proxy
  return <form className="sc-connection-settings" onSubmit={(e) => {
    e.preventDefault()
    void setScConnection({ mode, proxy: mode === 'proxy' ? address : state.proxy })
  }}>
    <div className="item"><div className="l"><b>Подключение SoundCloud</b><span>ByeDPI запускается внутри Хвои. Выбранный способ сохраняется на этом компьютере.</span></div></div>
    <div className="seg sc sc-connection-modes" role="group" aria-label="Способ подключения">
      {modes.map(({ key, label }) => <button key={key} type="button" className={mode === key ? 'on' : ''}
        aria-pressed={mode === key} disabled={busy} onClick={() => setChosen(key)}>{label}</button>)}
    </div>
    {mode === 'proxy' && <label className="sc-connection-address">Адрес прокси
      <input className="filter" value={address} onChange={(e) => setProxy(e.target.value)}
        placeholder="socks5://127.0.0.1:1080" spellCheck={false} autoComplete="off" disabled={busy} required />
    </label>}
    <div className="sc-connection-actions">
      <button className="btn-s sco" disabled={busy}>{busy ? 'Проверяю…' : 'Применить и проверить'}</button>
      <button type="button" className="btn-s" disabled={busy} onClick={() => void setScConnection()}>Проверить текущее</button>
    </div>
    <div className="l sc-connection-status" aria-live="polite">
      <span>Текущее подключение — {modes.find(({ key }) => key === state.mode)?.label}</span>
      {(error || state.error) && <span className="sc-connection-error">{error || state.error}</span>}
      {result && <span>
        Сайт {result.site ? 'открылся' : 'недоступен'} · Поиск {result.catalog ? 'работает' : 'недоступен'} · Звук {result.audio ? 'загружается' : 'недоступен'}
      </span>}
    </div>
  </form>
}
