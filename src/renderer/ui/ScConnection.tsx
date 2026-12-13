import { useEffect, useState } from 'react'
import type { ScConnectionMode } from '../../shared/scConnection'
import { inspectZapret, loadScConnection, openScSettings, setScConnection, useScConnection } from '../store/scConnection'
import { useUpdates } from '../store/updates'
import { updateText } from '../../shared/updates'
import { isPhone } from './layout'
import { useUi } from '../store/ui'

export function ScConnectionButtons() {
  const mode = useScConnection((s) => s.state?.mode)
  const busy = useScConnection((s) => s.busy)
  const error = useScConnection((s) => s.state?.error)
  if (isPhone()) return null
  return <div className="sc-connection-actions">
    {mode === 'zapret' && <button className="btn-s sco" disabled={busy}
      title="Если Zapret не запущен, Windows запросит разрешение на запуск для доменов SoundCloud"
      onClick={() => void setScConnection(useScConnection.getState().state)}>
      {busy ? 'Проверяю…' : 'Запустить и проверить Zapret'}
    </button>}
    {(!mode || mode === 'system' || error) && <button className="btn-s sco" disabled={busy}
      onClick={() => void setScConnection({ mode: 'local', proxy: useScConnection.getState().state?.proxy ?? '' })}>
      {busy ? 'Проверяю…' : 'Включить ByeDPI'}
    </button>}
    <button className="btn-s" onClick={openScSettings}>Настроить подключение</button>
  </div>
}

const modes: { key: ScConnectionMode; label: string }[] = [
  { key: 'zapret', label: 'Zapret' },
  { key: 'local', label: 'ByeDPI' },
  { key: 'alternate', label: 'ByeDPI · способ 2' },
  { key: 'proxy', label: 'Свой прокси' },
  { key: 'system', label: 'Обычное подключение' }
]

function ZapretPanel({ alternate, change }: { alternate: boolean; change: (value: boolean) => void }) {
  const { zapret, busy } = useScConnection()
  const update = useUpdates(s => s.s)
  useEffect(() => { void inspectZapret() }, [])
  return <div className="sc-connection-status">
    <b>Zapret{zapret && ' · комплект ' + zapret.version}</b>
    <span>При первом запуске Хвоя скачает 1,8 МБ с GitHub. Windows запросит права администратора для Zapret.</span>
    <span>Профиль действует на домены SoundCloud во всех приложениях. Чтобы остановить его, закрой окно Zapret.</span>
    {zapret?.running ? <span>{zapret.started ? 'Профиль Хвои запущен.' : 'Zapret уже работает. Второй экземпляр не запустится. Если SoundCloud недоступен, закрой другой Zapret и обнови статус.'}</span>
      : <div className="seg sc sc-connection-modes" role="group" aria-label="Профиль Zapret">
        {['Основной', 'Запасной'].map((label, i) => <button key={label} type="button" className={alternate === !!i ? 'on' : ''}
          disabled={busy} aria-pressed={alternate === !!i} onClick={() => change(!!i)}>{label}</button>)}
      </div>}
    {zapret?.running === null && <span>Не удалось проверить, запущен ли Zapret.</span>}
    <div className="sc-connection-actions">
      <button type="button" className="btn-s" disabled={busy} onClick={() => void inspectZapret()}>Обновить статус</button>
      {update.status === 'ready' ? <button type="button" className="btn-s" disabled={busy} onClick={() => void window.api.invoke('upd:install')}>Перезапустить Хвою</button>
        : update.status === 'available' ? <button type="button" className="btn-s" disabled={busy} onClick={() => void window.api.invoke('upd:download')}>Скачать обновление Хвои</button>
          : <button type="button" className="btn-s" disabled={busy || update.status === 'checking' || update.status === 'downloading'}
            onClick={() => void window.api.invoke('upd:check')}>Проверить обновления Хвои</button>}
    </div>
    <span>Zapret обновляется вместе с Хвоей. {updateText(update)}</span>
  </div>
}

export function ScConnectionSettings() {
  const previous = useUi((s) => s.history.at(-1)?.tab)
  const { state, busy, result, error, zapret, launching, checkedAt } = useScConnection()
  const [alternate, setAlternate] = useState<boolean>()
  const [chosen, setChosen] = useState<ScConnectionMode>()
  const [proxy, setProxy] = useState<string>()
  useEffect(() => { void loadScConnection() }, [])
  if (!state) return <div className="item"><div className="l"><span>Загружаю способы подключения…</span></div></div>
  const mode = chosen ?? state.mode
  const address = proxy ?? state.proxy
  const zapretAlternate = alternate ?? state.zapretAlternate ?? false
  return <form className="sc-connection-settings" onSubmit={(e) => {
    e.preventDefault()
    void setScConnection({ mode, proxy: mode === 'proxy' ? address : state.proxy, zapretAlternate })
  }}>
    <div className="item"><div className="l"><b>Подключение SoundCloud</b><span>Выбранный способ сохраняется на этом компьютере.</span></div>
      {(previous === 'soundcloud' || previous === 'search') && <button className="btn-s" type="button" onClick={() => useUi.getState().back()}>{previous === 'search' ? 'К поиску' : 'К SoundCloud'}</button>}
    </div>
    <div className="seg sc sc-connection-modes" role="group" aria-label="Способ подключения">
      {modes.map(({ key, label }) => <button key={key} type="button" className={mode === key ? 'on' : ''}
        aria-pressed={mode === key} disabled={busy} onClick={() => setChosen(key)}>{label}</button>)}
    </div>
    {mode === 'zapret' && <ZapretPanel alternate={zapretAlternate} change={setAlternate} />}
    {mode === 'proxy' && <label className="sc-connection-address">Адрес прокси
      <input className="filter" value={address} onChange={(e) => setProxy(e.target.value)}
        placeholder="socks5://127.0.0.1:1080" spellCheck={false} autoComplete="off" disabled={busy} required />
    </label>}
    <div className="sc-connection-actions">
      <button className="btn-s sco" disabled={busy}>{launching ? 'Готовлю Zapret…' : busy ? 'Проверяю…' : mode === 'zapret' && !zapret?.running ? 'Запустить Zapret' : 'Применить и проверить'}</button>
      <button type="button" className="btn-s" disabled={busy} onClick={() => void setScConnection()}>Проверить текущее</button>
    </div>
    <div className="l sc-connection-status" aria-live="polite">
      <span>Выбранный способ — {modes.find(({ key }) => key === state.mode)?.label}</span>
      {(error || state.error) && <span className="sc-connection-error">{error || state.error}</span>}
      {result && <span>
        {checkedAt && new Date(checkedAt).toLocaleTimeString('ru-RU')} · Сайт {result.site ? 'открылся' : 'недоступен'} · Поиск {result.catalog ? 'работает' : 'недоступен'} · Звук {result.audio ? 'загружается' : result.audioTested === false || !result.catalog ? 'не проверен' : 'недоступен'}
      </span>}
    </div>
  </form>
}
