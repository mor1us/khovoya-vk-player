import { useEffect, useState } from 'react'
import { loadScConnection, openScSettings, setScConnection, useScConnection } from '../store/scConnection'
import { isPhone } from './layout'
import { useUi } from '../store/ui'

export function ScConnectionButtons() {
  const { state, busy } = useScConnection()
  if (isPhone()) return null
  return <div className="sc-connection-actions">
    {state?.mode !== 'proxy' && <button className="btn-s sco" disabled={busy || !state}
      onClick={() => void setScConnection({ mode: 'auto', proxy: state?.proxy ?? '' })}>
      {busy ? 'Проверяю…' : state?.mode === 'auto' ? 'Переподключить' : 'Включить автоподключение'}
    </button>}
    <button className="btn-s" onClick={openScSettings}>Настроить подключение</button>
  </div>
}

export function ScConnectionSettings() {
  const previous = useUi(s => s.history.at(-1)?.tab)
  const { state, busy, result, error, checkedAt } = useScConnection()
  const [proxy, setProxy] = useState<string>()
  useEffect(() => { void loadScConnection() }, [])
  if (!state) return <div className="item"><div className="l"><span>Загружаю настройки…</span></div></div>
  const auto = state.mode === 'auto'
  const personal = state.mode === 'proxy'
  const address = proxy ?? state.proxy
  const switchAuto = () => void setScConnection({ mode: auto ? 'system' : 'auto', proxy: state.proxy })
  return <div className="sc-connection-settings">
    <div className="item">
      <div className="l"><b>Автоподключение SoundCloud</b>
        <span>Включи один раз. Хвоя запомнит выбор и будет подключаться сама. Настройки Windows и ВК не изменятся.</span>
      </div>
      <button className={'tg' + (auto ? ' on' : '')} role="switch" aria-label="Автоподключение SoundCloud"
        aria-checked={auto} disabled={busy} onClick={switchAuto} />
    </div>
    <div className="sc-connection-status" aria-live="polite">
      <b>{auto ? 'Автоподключение включено' : personal ? 'Используется твой прокси' : 'Обычное подключение'}</b>
      {auto && <span>Для поиска адресов SoundCloud Хвоя использует DNS по HTTPS от Cloudflare.</span>}
      {(error || state.error) && <span className="sc-connection-error">{error || state.error}</span>}
      {result && <span>
        {checkedAt && new Date(checkedAt).toLocaleTimeString('ru-RU')} · Сайт {result.site ? 'открылся' : 'недоступен'} · Поиск {result.catalog ? 'работает' : 'недоступен'} · Звук {result.audio ? 'загружается' : result.audioTested === false || !result.catalog ? 'не проверен' : 'недоступен'}
      </span>}
    </div>
    <div className="sc-connection-actions">
      <button className="btn-s sco" disabled={busy}
        onClick={() => void setScConnection(auto ? { mode: 'auto', proxy: state.proxy } : undefined)}>
        {busy ? 'Проверяю…' : auto ? 'Переподключить и проверить' : 'Проверить подключение'}
      </button>
      {(previous === 'soundcloud' || previous === 'search') && <button className="btn-s" onClick={() => useUi.getState().back()}>{previous === 'search' ? 'К поиску' : 'К SoundCloud'}</button>}
    </div>
    <details className="sc-connection-extra" open={personal || undefined}>
      <summary>Свой прокси</summary>
      <form className="sc-connection-address" onSubmit={e => {
        e.preventDefault()
        void setScConnection({ mode: 'proxy', proxy: address })
      }}>
        <label htmlFor="sc-proxy">Адрес прокси без пароля</label>
        <input id="sc-proxy" className="filter" value={address} onChange={e => setProxy(e.target.value)}
          placeholder="socks5://127.0.0.1:1080" spellCheck={false} autoComplete="off" disabled={busy} required />
        <div className="sc-connection-actions">
          <button className="btn-s" disabled={busy}>Применить и проверить</button>
          {personal && <button type="button" className="btn-s" disabled={busy} onClick={() => void setScConnection({ mode: 'system', proxy: state.proxy })}>Отключить прокси</button>}
        </div>
      </form>
    </details>
  </div>
}
