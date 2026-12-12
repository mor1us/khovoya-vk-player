import { EventEmitter } from 'node:events'
import type { BrowserWindow } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { bindWindowActivity } from '../src/main/system/windowActivity'

function setup() {
  const contents = Object.assign(new EventEmitter(), { send: vi.fn(), isDestroyed: () => false })
  const state = { visible: true, focused: true, minimized: false }
  const window = Object.assign(new EventEmitter(), {
    webContents: contents,
    isDestroyed: () => false,
    isVisible: () => state.visible,
    isFocused: () => state.focused,
    isMinimized: () => state.minimized
  })
  bindWindowActivity(window as unknown as BrowserWindow)
  return { window, state, contents }
}

describe('нагрузка окна после переключения в другое приложение', () => {
  it('пауза интерфейса при Alt+Tab без сворачивания, затем обычный режим по возврату', () => {
    const { window, state, contents } = setup()
    contents.emit('did-finish-load')
    state.focused = false
    window.emit('blur')
    state.focused = true
    window.emit('focus')
    expect(contents.send.mock.calls).toEqual([
      ['sys:state', { background: false, renderIdle: false }],
      ['sys:state', { background: false, renderIdle: true }],
      ['sys:state', { background: false, renderIdle: false }]
    ])
  })

  it('оставляет отрисовку на паузе в трее и при показе окна без фокуса', () => {
    const { window, state, contents } = setup()
    state.focused = false
    state.minimized = true
    window.emit('minimize')
    state.visible = false
    window.emit('hide')
    state.minimized = false
    window.emit('restore')
    state.visible = true
    window.emit('show')
    expect(contents.send.mock.calls).toEqual([
      ['sys:state', { background: true, renderIdle: true }],
      ['sys:state', { background: false, renderIdle: true }]
    ])
    contents.emit('did-finish-load')
    expect(contents.send).toHaveBeenLastCalledWith('sys:state', { background: false, renderIdle: true })
  })
})
