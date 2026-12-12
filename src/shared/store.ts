import type { Settings } from './types'
import { normalizeSettings, migrateSettings } from '../main/system/settingsLogic'

/** Маленькая ячейка хранилища: на компьютере — файл, на телефоне — Preferences. */
export type Slot<T> = { read(): T; write(v: T): void }

export type SettingsStore = {
  get(): Settings
  set(patch: Partial<Settings>): Settings
  onChange(f: (s: Settings) => void): void
}

/**
 * Настройки поверх двух ячеек: сами значения и отметки о сделанных разовых обновлениях.
 * Расчёт (`settingsLogic`) общий для обеих платформ — миграции не должны расходиться.
 */
export function makeSettings(slot: Slot<unknown>, migrations: Slot<Record<string, boolean>>, def: () => Settings): SettingsStore {
  let cache: Settings | null = null
  const listeners: ((s: Settings) => void)[] = []
  return {
    get(): Settings {
      if (cache) return cache
      const m = migrateSettings(slot.read(), migrations.read())
      cache = normalizeSettings(m.settings, def())
      try { if (m.settings) slot.write(cache); migrations.write(m.migrations) } catch { /* повторим миграцию при следующем запуске */ }
      return cache
    },
    set(patch: Partial<Settings>): Settings {
      const next = normalizeSettings({ ...this.get(), ...patch }, def())
      slot.write(next)
      cache = next
      listeners.forEach((f) => f(next))
      return next
    },
    onChange(f) { listeners.push(f) }
  }
}
