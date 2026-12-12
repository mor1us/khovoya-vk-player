import { joinShortcut, parseShortcut } from '../../shared/shortcuts'

type Shortcut = NonNullable<ReturnType<typeof parseShortcut>>
type Binding<Command> = { value: string; command: Command }
type Chord<Command> = { command: Command; keys: readonly number[]; modifiers: number }

const virtualKeys: Record<string, number> = {
  Backspace: 0x08, Enter: 0x0d, Space: 0x20, PageUp: 0x21, PageDown: 0x22, End: 0x23,
  Home: 0x24, Left: 0x25, Up: 0x26, Right: 0x27, Down: 0x28, Insert: 0x2d, Delete: 0x2e
}
const modifierBits = { Ctrl: 1, Alt: 2, Shift: 4, Super: 8 } as const

const virtualKey = (key: string) => virtualKeys[key] ?? (key.length === 1 ? key.charCodeAt(0) : 0x6f + Number(key.slice(1)))
const modifierMask = (mods: Shortcut['modifiers']) => mods.reduce((mask, mod) => mask | modifierBits[mod], 0)

/** У зарегистрированной через Electron клавиши Windows может перехватить нажатие раньше полной пары. */
export function planShortcuts<Command>(bindings: Binding<Command>[]) {
  const parsed = bindings.filter(({ value }) => value).map((binding) => ({ ...binding, shortcut: parseShortcut(binding.value) }))
  const singles: Binding<Command>[] = []
  const chords: Chord<Command>[] = []
  const failures: Command[] = []
  const seen = new Set<string>()
  const singleKeys = new Set(parsed.flatMap(({ shortcut }) =>
    shortcut?.keys.length === 1 ? [joinShortcut(shortcut.modifiers, shortcut.keys)] : []))
  for (const { command, shortcut } of parsed) {
    if (!shortcut) { failures.push(command); continue }
    const key = joinShortcut(shortcut.modifiers, shortcut.keys)
    const pair = shortcut.keys.length === 2
    const overlaps = pair && shortcut.keys.some((part) => singleKeys.has(joinShortcut(shortcut.modifiers, [part])))
    if (shortcut.keys.includes('F5') || seen.has(key) || overlaps) {
      failures.push(command)
      continue
    }
    seen.add(key)
    if (pair) chords.push({ command, keys: shortcut.keys.map(virtualKey), modifiers: modifierMask(shortcut.modifiers) })
    else singles.push({ value: key, command })
  }
  return { singles, chords, failures }
}

/** Состояние только клавиш из настроенных пар. Действие срабатывает на втором нажатии один раз. */
export function matchChords<Command>(chords: Chord<Command>[], readModifiers: () => number, run: (command: Command) => void) {
  const used = new Set(chords.flatMap(({ keys }) => keys))
  const pressed = new Set<number>()
  return {
    key(key: number, released: boolean) {
      if (!used.has(key)) return
      if (released) { pressed.delete(key); return }
      if (pressed.has(key)) return
      pressed.add(key)
      if (pressed.size < 2) return
      const matches = chords.filter((chord) => chord.keys.includes(key) && chord.keys.every((part) => pressed.has(part)))
      if (!matches.length) return
      const mods = readModifiers()
      for (const chord of matches) if (chord.modifiers === mods) run(chord.command)
    },
    clear: () => pressed.clear()
  }
}
