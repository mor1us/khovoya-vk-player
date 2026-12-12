import { describe, expect, it, vi } from 'vitest'
import { displayShortcut, joinShortcut, parseShortcut, shortcutKey, shortcutModifiers } from '../src/shared/shortcuts'
import { matchChords, planShortcuts } from '../src/main/system/shortcutChords'
import { readRawKey } from '../src/main/system/rawKeyboard'

describe('запись сочетания', () => {
  it('сохраняет Ctrl + Shift и клавишу по её физическому коду при русской раскладке', () => {
    const event = { key: 'Т', code: 'KeyN', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false }
    const value = joinShortcut(shortcutModifiers(event), [shortcutKey(event)!])
    expect(value).toBe('Ctrl+Shift+N')
    expect(displayShortcut(value)).toBe('Ctrl + Shift + N')
    expect(parseShortcut('Shift+Control+N')).toEqual({ modifiers: ['Ctrl', 'Shift'], keys: ['N'] })
  })

  it('различает пару, одиночную клавишу, дубликат и запрещённый F5', () => {
    const result = planShortcuts([
      { value: 'Ctrl+Shift+N', command: 'next' },
      { value: 'K+J', command: 'pause' },
      { value: 'J+K', command: 'like' },
      { value: 'F5+Q', command: 'previous' },
      { value: 'Ctrl+M', command: 'dislike' }
    ])
    expect(result.singles).toEqual([{ value: 'Ctrl+Shift+N', command: 'next' }, { value: 'Ctrl+M', command: 'dislike' }])
    expect(result.chords).toEqual([{ keys: [0x4a, 0x4b], modifiers: 0, command: 'pause' }])
    expect(result.failures).toEqual(['like', 'previous'])
  })

  it('выявляет конфликт пары с одиночным биндом на одну из её клавиш', () => {
    const result = planShortcuts([{ value: 'K+J', command: 'pause' }, { value: 'J', command: 'next' }])
    expect(result.singles).toEqual([{ value: 'J', command: 'next' }])
    expect(result.chords).toEqual([])
    expect(result.failures).toEqual(['pause'])
  })
})

describe('две обычные клавиши в фоне Windows', () => {
  const j = 0x4a, k = 0x4b
  it('срабатывает на второе нажатие, игнорирует автоповтор и снова работает после отпускания', () => {
    const run = vi.fn()
    const modifiers = vi.fn(() => 0)
    const input = matchChords([{ keys: [j, k], modifiers: 0, command: 'pause' }], modifiers, run)
    input.key(k, false)
    input.key(0x57, false) // клавиша игры
    expect(run).not.toHaveBeenCalled()
    expect(modifiers).not.toHaveBeenCalled()
    input.key(j, false)
    input.key(j, false)
    input.key(k, false)
    expect(run).toHaveBeenCalledTimes(1)
    input.key(k, true)
    input.key(k, false)
    expect(run.mock.calls).toEqual([['pause'], ['pause']])
  })

  it('проверяет модификаторы при втором нажатии и очищает удержание при отключении устройства', () => {
    const run = vi.fn()
    const modifiers = vi.fn(() => 1)
    const input = matchChords([{ keys: [j, k], modifiers: 0, command: 'pause' }, { keys: [j, k], modifiers: 1, command: 'next' }], modifiers, run)
    input.key(j, false)
    input.key(k, false)
    expect(run.mock.calls).toEqual([['next']])
    input.clear()
    modifiers.mockReturnValue(0)
    input.key(k, false)
    expect(run).toHaveBeenCalledTimes(1)
    input.key(j, false)
    expect(run.mock.calls).toEqual([['next'], ['pause']])
  })

  it('разбирает нажатие и отпускание в пакете, отвергает короткий ответ и ошибку Win32', () => {
    const header = 24
    const packet = Buffer.alloc(header + 16)
    packet.writeUInt32LE(1)
    packet.writeUInt16LE(0x24, header)
    packet.writeUInt16LE(j, header + 6)
    expect(readRawKey(packet, header, packet.length)).toEqual({ key: j, released: false })
    packet.writeUInt16LE(1, header + 2)
    expect(readRawKey(packet, header, packet.length)).toEqual({ key: j, released: true })
    expect(readRawKey(packet, header, 12)).toBeUndefined()
    expect(readRawKey(packet, header, 0xffffffff)).toBeUndefined()
  })
})
