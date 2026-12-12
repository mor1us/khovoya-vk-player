const modifiers = ['Ctrl', 'Alt', 'Shift', 'Super'] as const
type Modifier = typeof modifiers[number]
const aliases: Record<string, Modifier> = { control: 'Ctrl', ctrl: 'Ctrl', cmdorctrl: 'Ctrl', commandorcontrol: 'Ctrl', alt: 'Alt', option: 'Alt', shift: 'Shift', super: 'Super', meta: 'Super', win: 'Super' }

const namedKeys = new Set(['Up', 'Down', 'Left', 'Right', 'Space', 'Enter', 'Home', 'End', 'PageUp', 'PageDown', 'Insert', 'Delete', 'Backspace'])
const namedByLowercase = new Map([...namedKeys].map((key) => [key.toLowerCase(), key]))

type KeyEvent = { key: string; code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }

export function shortcutModifiers(event: KeyEvent): Modifier[] {
  const held = [event.ctrlKey, event.altKey, event.shiftKey, event.metaKey]
  return modifiers.filter((_, i) => held[i])
}

export function shortcutKey(event: KeyEvent): string | undefined {
  const key = event.key.replace(/^Arrow/, '')
  if (key === ' ') return 'Space'
  if (namedKeys.has(key)) return key
  const physical = /^(?:Key|Digit)([A-Z0-9])$/.exec(event.code)?.[1]
  return physical ?? (/^F(?:[1-9]|1\d|2[0-4])$/.test(key) ? key : undefined)
}

export function joinShortcut(held: readonly Modifier[], keys: readonly string[]): string {
  return [...modifiers.filter((mod) => held.includes(mod)), ...keys].join('+')
}

export function displayShortcut(value: string): string {
  return value.split('+').map((part) => part === 'Super' ? 'Win' : part).join(' + ')
}

export function parseShortcut(value: string): { modifiers: Modifier[]; keys: string[] } | null {
  const used: Modifier[] = []
  const keys: string[] = []
  for (const part of value.split('+').map((part) => part.trim())) {
    const lower = part.toLowerCase()
    const modifier = Object.hasOwn(aliases, lower) ? aliases[lower] : undefined
    if (modifier) { if (!used.includes(modifier)) used.push(modifier); continue }
    const upper = part.toUpperCase()
    const simple = /^(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4]))$/.test(upper) ? upper : undefined
    const key = (lower === 'return' ? 'Enter' : namedByLowercase.get(lower)) ?? simple
    if (!key || keys.includes(key)) return null
    keys.push(key)
  }
  return keys.length > 0 && keys.length <= 2 ? { keys: keys.sort(), modifiers: modifiers.filter((mod) => used.includes(mod)) } : null
}
