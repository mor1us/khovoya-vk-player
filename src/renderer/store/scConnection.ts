import { create } from 'zustand'
import type { ScConnectionCheck, ScConnectionConfig, ScConnectionState, ZapretStatus } from '../../shared/scConnection'
import { useUi } from './ui'

type ConnectionStore = {
  state?: ScConnectionState
  busy: boolean
  revision: number
  result?: ScConnectionCheck
  checkedAt?: number
  error?: string
  zapret?: ZapretStatus
  launching?: boolean
}

export const useScConnection = create<ConnectionStore>(() => ({ busy: false, revision: 0 }))

export async function loadScConnection() {
  const { revision, busy } = useScConnection.getState()
  if (busy) return
  const state = await window.api.invoke('sc:connection').catch(() => undefined)
  if (state && useScConnection.getState().revision === revision && !useScConnection.getState().busy) useScConnection.setState({ state })
}

export async function inspectZapret() {
  const before = useScConnection.getState()
  if (before.busy) return
  const zapret = await window.api.invoke('sc:zapret', 'status').catch(() => undefined)
  const current = useScConnection.getState()
  if (!current.busy && before.zapret === current.zapret) useScConnection.setState({ zapret })
}

export async function setScConnection(config?: ScConnectionConfig) {
  if (useScConnection.getState().busy) return
  const launching = config?.mode === 'zapret'
  useScConnection.setState({ busy: true, launching, error: undefined, result: undefined })
  try {
    if (launching) {
      const zapret = await window.api.invoke('sc:zapret', config.zapretAlternate ? 'alternate' : 'start')
      useScConnection.setState({ zapret, launching: false })
      if (!zapret.running) throw new Error('Не удалось проверить, запущен ли Zapret. Повтори проверку.')
    }
    if (config) {
      const state = await window.api.invoke('sc:connection', config)
      useScConnection.setState({ state })
    }
    const result = await window.api.invoke('sc:checkConnection')
    useScConnection.setState((s) => ({ result, checkedAt: Date.now(), revision: s.revision + 1 }))
    if (config && result.catalog && result.audio) useUi.getState().toast('SoundCloud подключён')
    if (config && (!result.catalog || (!result.audio && result.audioTested !== false))) {
      useUi.getState().toast('SoundCloud: проверь другой способ подключения', { label: 'Настроить', run: openScSettings })
    }
  } catch (e) {
    const error = (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    useScConnection.setState({ error })
    useUi.getState().toast(error)
  } finally { useScConnection.setState({ busy: false, launching: false }) }
}

export function openScSettings() {
  useUi.setState({ soundCloudSettings: true })
  useUi.getState().go('settings')
}
