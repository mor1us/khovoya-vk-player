import type { BrowserWindow } from 'electron'
import type { EventMap } from '../../shared/ipc'

/** Видимость нужна алгоритму Волны, фокус — отрисовке окна. */
export function bindWindowActivity(w: BrowserWindow) {
  let last: EventMap['sys:state'] | undefined
  const publish = (force = false) => {
    if (w.isDestroyed() || w.webContents.isDestroyed()) return
    const background = w.isMinimized() || !w.isVisible()
    const renderIdle = background || !w.isFocused()
    if (!force && last?.background === background && last?.renderIdle === renderIdle) return
    last = { background, renderIdle }
    w.webContents.send('sys:state', last)
  }
  const refresh = () => publish()
  w.on('focus', refresh)
  w.on('blur', refresh)
  w.on('show', refresh)
  w.on('hide', refresh)
  w.on('minimize', refresh)
  w.on('restore', refresh)
  // После F5 окно заново подписывается на события и должно получить текущее состояние.
  w.webContents.on('did-finish-load', () => publish(true))
}
