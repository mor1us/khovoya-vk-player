import { app, globalShortcut, type BrowserWindow } from 'electron'
import type { EventMap } from '../../shared/ipc'
import type { SettingsStore } from '../../shared/store'
import { handle } from '../ipc/handlers'
import { matchChords, planShortcuts } from './shortcutChords'
import { connectRawKeyboard } from './rawKeyboard'

type Command = EventMap['tray:cmd']

export function setupShortcuts(w: BrowserWindow, settings: SettingsStore, log: (message: string) => void) {
  const run = (command: Command) => { if (!w.isDestroyed()) w.webContents.send('tray:cmd', command) }
  const registered: string[] = []
  let signatures: string[] = []
  let failures: Command[] = []
  let disconnectRaw: (() => void) | undefined
  let capturing = false

  const stop = () => {
    registered.splice(0).forEach((value) => globalShortcut.unregister(value))
    disconnectRaw?.()
    disconnectRaw = undefined
  }
  const apply = (force = false) => {
    const s = settings.get()
    const bindings: { value: string; command: Command }[] = [
      { value: s.previousTrackShortcut, command: 'previous' },
      { value: s.nextTrackShortcut, command: 'next' },
      { value: s.pauseTrackShortcut, command: 'pause' },
      { value: s.likeTrackShortcut, command: 'like' },
      { value: s.dislikeTrackShortcut, command: 'dislike' }
    ]
    const next = bindings.map(({ value }) => value)
    if (!force && next.every((value, i) => value === signatures[i])) return
    signatures = next
    stop()
    if (capturing) return
    const plan = planShortcuts(bindings)
    failures = plan.failures
    for (const { value, command } of plan.singles) {
      try {
        if (globalShortcut.register(value, () => run(command))) { registered.push(value); continue }
      } catch { /* Windows отказала в регистрации. */ }
      failures.push(command)
      log(`Не удалось включить сочетание клавиш «${value}»`)
    }
    if (!plan.chords.length) return
    try { disconnectRaw = connectRawKeyboard(w, (mods) => matchChords(plan.chords, mods, run)) }
    catch (error) {
      failures.push(...plan.chords.map(({ command }) => command))
      log(`Не удалось включить пары клавиш: ${(error as Error).message}`)
    }
  }
  const capture = (active: boolean) => {
    const next = active === true && w.isFocused()
    if (capturing === next) return
    capturing = next
    apply(true)
  }
  handle('settings:shortcutFailures', () => failures)
  handle('settings:shortcutCapture', capture)
  w.on('blur', () => capture(false))
  w.webContents.on('did-finish-load', () => capture(false))
  app.once('will-quit', stop)
  settings.onChange(() => apply())
  apply()
}
